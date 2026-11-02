"""Chat ligado ao projeto inteiro: triagem rápida, ações em todas as áreas, sugestões e tempos."""

from datetime import date, timedelta

import httpx
import pytest

from app.services.chat_intents import is_plain_question, is_remark, is_small_talk
from tests.conftest import make_person
from tests.test_chat_actions import send


def act(fake, **data):
    fake.queue_json({"intent": "act", "act": data})


# ------------------------------------------------------------------ triagem
@pytest.mark.parametrize("text", ["oi", "Oiii!", "bom dia", "tudo bem?", "valeu kkkk", "ok"])
def test_small_talk_is_recognized(text):
    assert is_small_talk(text)


@pytest.mark.parametrize("text", ["oi, a Marina gosta de café", "e a Marina?", "Marina gosta de café"])
def test_content_is_not_small_talk(text):
    assert not is_small_talk(text)


@pytest.mark.parametrize("text,expected", [
    ("Marina gosta de café?", True),
    ("O que eu anotei sobre a Marina?", True),
    ("Me recomenda um presente pra Marina", True),
    ("Pode anotar que a Marina gosta de café?", False),
    ("me lembra de ligar pra Marina amanhã", False),
    ("Larissa gosta de animes", False),
])
def test_plain_questions(text, expected):
    assert is_plain_question(text) is expected


@pytest.mark.parametrize("text,mentions,expected", [
    ("Está incrível o projeto", False, True),
    ("Gostei muito de como você respondeu", False, True),
    ("Hoje choveu bastante", False, True),
    ("Larissa está incrível no trabalho novo", True, False),  # cita alguém: consulta
    ("Ela também gosta de gatos", False, False),  # refere-se a alguém
    ("O que eu sei sobre a Larissa?", True, False),  # pergunta
    ("Me lembra de algo que eu anotei", False, False),  # pedido
])
def test_remark_detection(text, mentions, expected):
    assert is_remark(text, mentions) is expected


def test_hello_skips_classifier_and_database_lookup(auth_client, fake_ollama):
    make_person(auth_client, "Marina", attributes=[{"kind": "like", "value": "gatos"}])
    events, answer, _ = send(auth_client, "oi")
    assert answer == "Resposta simulada."
    assert len(fake_ollama.requests) == 1  # só a resposta, sem classificar
    request = fake_ollama.requests[0]
    assert "format" not in request and request["options"]["num_predict"] == 160
    assert "gatos" not in str(request["messages"])  # não consultou o banco
    assert fake_ollama.embed_requests == []
    statuses = [d["message"] for e, d in events if e == "status"]
    assert "Procurando nos seus registros…" not in statuses
    done = events[-1][1]
    assert done["meta"]["path"] == "chat" and done["data_changed"] is False
    assert done["suggestions"]


def test_pending_registration_keeps_short_replies_in_the_full_flow(auth_client, fake_ollama):
    fake_ollama.queue_json({"intent": "clarify", "question": "De quem você está falando?"})
    _, answer, conv = send(auth_client, "Ela gosta de café")
    assert answer == "De quem você está falando?"
    fake_ollama.queue_json({"intent": "read"})
    send(auth_client, "ok", conv)
    assert "format" in fake_ollama.requests[1]  # "ok" pode ser a resposta: passa pelo classificador


# --------------------------------------------------------- ações no projeto
def test_chat_creates_note(auth_client, fake_ollama):
    act(fake_ollama, kind="note", title="App de receitas", text="app de receitas com IA")
    events, answer, _ = send(auth_client, "Anota a ideia: app de receitas com IA")
    assert "App de receitas" in answer and events[-1][1]["data_changed"] is True
    notes = auth_client.get("/api/notes").json()["items"]
    assert notes[0]["title"] == "App de receitas" and notes[0]["kind"] == "idea"
    detail = auth_client.get(f"/api/notes/{notes[0]['id']}").json()
    assert detail["body"] == "app de receitas com IA"  # sem o "Anota a ideia:"
    assert events[-1][1]["meta"]["path"] == "action"


def test_chat_creates_task_with_resolved_date(auth_client, fake_ollama):
    act(fake_ollama, kind="task", title="Comprar ração", date="amanhã")
    _, answer, _ = send(auth_client, "Me lembra de comprar ração amanhã")
    tomorrow = date.today() + timedelta(days=1)
    assert "Comprar ração" in answer and tomorrow.strftime("%d/%m/%Y") in answer
    tasks = auth_client.get("/api/tasks").json()
    assert tasks[0]["title"] == "Comprar ração" and tasks[0]["due_on"] == tomorrow.isoformat()


def test_invented_task_title_falls_back_to_user_text(auth_client, fake_ollama):
    act(fake_ollama, kind="task", title="Agendar dentista")
    send(auth_client, "Me lembra de comprar ração")
    assert auth_client.get("/api/tasks").json()[0]["title"] == "Comprar ração"


def test_chat_checks_habit_by_name(auth_client, fake_ollama):
    habit = auth_client.post("/api/habits", json={"name": "Treinar"}).json()
    act(fake_ollama, kind="habit_check", target="Treinar")
    _, answer, _ = send(auth_client, "Treinei hoje")
    assert "Marquei **Treinar** hoje" in answer
    habits = {h["id"]: h for h in auth_client.get("/api/habits").json()}
    assert habits[habit["id"]]["done_today"] is True
    # O classificador recebeu os hábitos existentes para reconhecer "treinei".
    assert "Treinar" in fake_ollama.requests[0]["messages"][-1]["content"]


def test_unknown_habit_asks_which_one(auth_client, fake_ollama):
    auth_client.post("/api/habits", json={"name": "Ler"})
    auth_client.post("/api/habits", json={"name": "Meditar"})
    act(fake_ollama, kind="habit_check", target="Nadar")
    events, answer, _ = send(auth_client, "Nadei hoje")
    assert answer.startswith("Qual hábito") and events[-1][1]["data_changed"] is False


def test_chat_writes_journal_and_appends(auth_client, fake_ollama):
    act(fake_ollama, kind="journal", text="Dia produtivo", mood=4)
    send(auth_client, "Hoje foi um dia produtivo")
    act(fake_ollama, kind="journal", text="Jantei fora")
    _, answer, _ = send(auth_client, "À noite jantei fora")
    assert answer == "Acrescentei ao diário de hoje."
    entry = auth_client.get(f"/api/journal/{date.today().isoformat()}").json()
    assert "dia produtivo" in entry["content"] and "jantei fora" in entry["content"]
    assert entry["mood"] == 4


@pytest.mark.parametrize("model_output", [
    {"intent": "record", "extraction": {"people": [], "relationships": []}},  # observado no qwen3.5:9b
    {"intent": "read"},
])
def test_explicit_journal_request_does_not_depend_on_the_model(auth_client, fake_ollama, model_output):
    fake_ollama.queue_json(model_output)
    _, answer, _ = send(auth_client, "Hoje foi um dia cansativo mas feliz, escreve no diário")
    assert answer == "Escrevi no diário de hoje."
    entry = auth_client.get(f"/api/journal/{date.today().isoformat()}").json()
    assert entry["content"] == "Hoje foi um dia cansativo mas feliz"


def test_chat_records_decision_with_review_date(auth_client, fake_ollama):
    act(fake_ollama, kind="decision", title="Trocar de emprego", text="quero crescer")
    _, answer, _ = send(auth_client, "Decidi trocar de emprego porque quero crescer")
    decisions = auth_client.get("/api/decisions").json()
    assert decisions[0]["title"] == "Trocar de emprego"
    assert "como foi?" in answer


@pytest.mark.parametrize("kind,check", [
    ("inbox", lambda c: c.get("/api/inbox").json()[0]["content"] == "artigo sobre sono"),
    ("goal", lambda c: c.get("/api/goals").json()[0]["name"] == "artigo sobre sono"),
    ("project", lambda c: c.get("/api/projects").json()[0]["name"] == "artigo sobre sono"),
])
def test_chat_creates_inbox_goal_project(auth_client, fake_ollama, kind, check):
    act(fake_ollama, kind=kind)
    events, _, _ = send(auth_client, "Guarda isso: artigo sobre sono")
    assert events[-1][1]["data_changed"] is True
    assert check(auth_client)


def test_record_without_people_but_with_action_runs_the_action(auth_client, fake_ollama):
    # Formato observado no qwen3.5:9b: intent "record" sem pessoas e a ação preenchida.
    fake_ollama.queue_json({"intent": "record", "extraction": {"people": [], "relationships": []},
                            "act": {"kind": "goal", "title": "Correr 10km", "date": "dezembro"}})
    _, answer, _ = send(auth_client, "Minha meta é correr 10km até dezembro")
    assert "Criei a meta **Correr 10km**" in answer
    assert auth_client.get("/api/people").json() == []


def test_task_links_project_named_in_message(auth_client, fake_ollama):
    project = auth_client.post("/api/projects", json={"name": "Constela"}).json()
    act(fake_ollama, kind="task", title="Terminar relatório", date="sexta")
    _, answer, _ = send(auth_client, "Preciso terminar o relatório do projeto Constela até sexta")
    assert "no projeto Constela" in answer
    assert auth_client.get("/api/tasks").json()[0]["project"]["id"] == project["id"]


def test_act_without_kind_saves_nothing(auth_client, fake_ollama):
    fake_ollama.queue_json({"intent": "act"})
    events, _, _ = send(auth_client, "Anota isso")
    assert events[-1][0] == "error"
    assert auth_client.get("/api/notes").json()["items"] == []


# ----------------------------------------------------------- sugestões e IA
def test_starter_suggestions_come_from_data(auth_client, fake_ollama):
    empty = auth_client.get("/api/ai/suggestions").json()["suggestions"]
    assert "Quero cadastrar uma pessoa importante pra mim" in empty
    today = date.today() + timedelta(days=2)
    make_person(auth_client, "Bia Souza", birth={"day": today.day, "month": today.month})
    auth_client.post("/api/tasks", json={"title": "Pagar conta", "due_on": date.today().isoformat()})
    suggestions = auth_client.get("/api/ai/suggestions").json()["suggestions"]
    assert suggestions[0].startswith("Bia faz aniversário em 2 dias")
    assert "O que tenho para fazer hoje?" in suggestions
    assert len(suggestions) <= 4


def test_person_suggestions(auth_client):
    person = make_person(auth_client, "Marina")
    suggestions = auth_client.get(f"/api/ai/suggestions?person_id={person['id']}").json()["suggestions"]
    assert suggestions[0] == "O que eu sei sobre Marina?"


def test_chat_announces_model_loading(auth_client, fake_ollama):
    original = fake_ollama.handler

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/ps":
            return httpx.Response(200, json={"models": []})
        return original(request)

    fake_ollama.handler = handler  # type: ignore[method-assign]
    from app.services import ollama
    ollama.transport_override = httpx.MockTransport(handler)
    events, _, _ = send(auth_client, "oi")
    ai = next(d for e, d in events if e == "ai")
    assert ai == {"kind": "normal", "label": "IA Normal", "model": "qwen3:4b", "loaded": False}
    assert any(d["message"].startswith("Carregando qwen3:4b") for e, d in events if e == "status")


def test_warmup_reports_and_loads(auth_client, fake_ollama):
    from app.services import ollama
    loads = []
    original = fake_ollama.handler

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/ps":
            return httpx.Response(200, json={"models": []})
        if request.url.path == "/api/chat":
            import json
            body = json.loads(request.content)
            loads.append(body)
            return httpx.Response(200, json={"message": {"content": ""}, "done": True, "done_reason": "load"})
        return original(request)

    ollama.transport_override = httpx.MockTransport(handler)
    result = auth_client.post("/api/ai/warmup").json()
    assert result["ai"] == "normal" and result["model"] == "qwen3:4b" and result["loaded"] is False
    assert loads and loads[0]["messages"] == [] and loads[0]["options"]["num_ctx"] == 4096


def test_warmup_when_ai_is_off(auth_client, fake_ollama):
    fake_ollama.available = False
    result = auth_client.post("/api/ai/warmup").json()
    assert result["ai"] is None and result["error"]


def test_previous_people_only_focus_actions_when_message_refers_back(auth_client, fake_ollama):
    make_person(auth_client, "Larissa", attributes=[{"kind": "like", "value": "animes"}])
    _, _, conv = send(auth_client, "Do que a Larissa gosta?")
    act(fake_ollama, kind="task", title="Comprar ração", date="amanhã")
    send(auth_client, "Me lembra de comprar ração amanhã", conv)
    assert "<foco>[]</foco>" in fake_ollama.requests[-1]["messages"][-1]["content"]
    fake_ollama.queue_json({"intent": "read"})
    send(auth_client, "Ela também gosta de gatos", conv)
    assert "Larissa" in fake_ollama.requests[-2]["messages"][-1]["content"].split("</foco>")[0]


# ------------------------------------------------- conversa e pergunta pendente
def test_compliment_is_answered_as_conversation(auth_client, fake_ollama):
    make_person(auth_client, "Larissa", attributes=[{"kind": "like", "value": "animes"}])
    fake_ollama.queue_json({"intent": "read"})
    events, answer, _ = send(auth_client, "Está incrível o projeto")
    assert answer == "Resposta simulada."
    reply = fake_ollama.requests[-1]
    assert "format" not in reply and reply["options"]["num_predict"] == 160
    assert "animes" not in str(reply["messages"])  # não consultou os registros
    assert events[-1][1]["meta"]["path"] == "chat"
    assert auth_client.get("/api/ai/extractions").json() == []


def test_pending_question_only_holds_for_the_next_message(auth_client, fake_ollama):
    fake_ollama.queue_json({"intent": "clarify", "question": "De quem você está falando?"})
    _, _, conv = send(auth_client, "Ela gosta de café")
    assert len(auth_client.get("/api/ai/extractions").json()) == 1
    fake_ollama.queue_json({"intent": "read"})
    _, answer, _ = send(auth_client, "Está incrível o projeto", conv)
    assert answer == "Resposta simulada."
    assert auth_client.get("/api/ai/extractions").json() == []  # a pergunta antiga caiu
    fake_ollama.queue_json({"intent": "read"})
    send(auth_client, "Hoje choveu bastante", conv)
    classifier = [r for r in fake_ollama.requests if "format" in r][-1]
    assert "<pendente>" not in classifier["messages"][-1]["content"]


def test_same_clarifying_question_is_never_repeated(auth_client, fake_ollama):
    fake_ollama.queue_json({"intent": "clarify", "question": "De quem você está falando?"})
    _, _, conv = send(auth_client, "conexão pls")
    fake_ollama.queue_json({"intent": "clarify", "question": "De quem você está falando?"})
    _, answer, _ = send(auth_client, "Gabriel, Wagner e Pedro", conv)
    assert answer == "Resposta simulada."
    assert auth_client.get("/api/ai/extractions").json() == []
