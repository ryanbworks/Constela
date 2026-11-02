"""Ações do chat fora de pessoas: notas, tarefas, diário, hábitos, decisões, caixa de entrada,
metas e projetos.

A IA só escolhe a ação e preenche campos simples; o servidor resolve datas, confere nomes de
hábitos e projetos que já existem e grava com as mesmas funções das telas.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Decision, Goal, Habit, InboxItem, Project, Subject, Task
from app.services import study
from app.services import reflection
from app.services.dates import resolve_date
from app.services.ai_context import sanitize
from app.services.extraction import _grounded
from app.services.growth import habit_summary, record_slip, refresh_goal, refresh_project, toggle_check
from app.services.journal import get_entry, upsert_entry
from app.services.notes import create_note
from app.services.text import clip, contains_term, keywords, normalize

STUDY_KINDS = ["study_log", "study_start", "study_stop", "flashcard", "study_plan"]
TOOL_KINDS = ["note", "task", "journal", "habit_check", "habit_slip", "decision", "inbox", "goal", "project", *STUDY_KINDS]

ACT_SCHEMA = {
    "type": "object",
    "properties": {
        "kind": {"type": "string", "enum": TOOL_KINDS},
        "title": {"type": "string"},
        "text": {"type": "string"},
        "date": {"type": "string"},
        "target": {"type": "string"},
        "mood": {"type": "integer", "minimum": 1, "maximum": 5},
        "minutes": {"type": "integer", "minimum": 1, "maximum": 720},
    },
    "required": ["kind"],
}

ACT_PROMPT = """- act: pedidos para organizar algo que NÃO é um fato sobre uma pessoa. Preencha act:
  note: "anota/salva essa ideia: ..." -> title curto e text com o conteúdo.
  task: "preciso/tenho que/me lembra de ... (amanhã)" -> title da tarefa; date com o prazo
    como o usuário escreveu ("amanhã", "sexta", "10/12"); target com o projeto, se citado.
  journal: o usuário quer escrever no diário ("hoje eu...", "anota no diário") -> text;
    mood de 1 a 5 só se ele disser como se sente.
  habit_check: o usuário conta que cumpriu um hábito ("treinei hoje", "li 20 páginas") ->
    target com o nome do hábito da lista <habitos>; date se não for hoje.
  habit_slip: o usuário conta que fez algo que quer evitar ("vi 1h de TikTok na cama,
    tava ansioso", "fumei hoje") -> target com o hábito de <evitar>, text com o motivo, date se não for hoje.
  decision: "decidi ..." sobre a própria vida -> title com a decisão, text com o motivo,
    date com quando quer reavaliar, se disser.
  inbox: "guarda isso pra ver depois" -> text.
  goal: "minha meta é ...", "quero conseguir ..." -> title, text com o porquê, date com o prazo.
  project: "comecei/vou começar o projeto ..." -> title, text com a descrição.
  study_log: o usuário conta que estudou ("estudei 45 min de inglês ontem") -> target com a
    matéria (de preferência da lista <materias>), minutes, date se não for hoje.
  study_start: "começa o timer de cálculo", "vou estudar inglês agora" -> target com a matéria.
  study_stop: "parei de estudar", "para o timer".
  flashcard: "cria um card: frente X, verso Y" -> title com a frente, text com o verso, target com a matéria.
  study_plan: "monta minha semana de estudos", "como organizo meus estudos?" -> sem outros campos.
  Relatos sobre pessoas (gostos, encontros, conexões) continuam sendo record.
  "Me lembra de" + verbo (comprar, ligar, pagar) é um lembrete: act task, mesmo com
  alguém em <foco>. "Me lembra o que/quem..." ou "me lembra de algo que eu..." é consulta: read.
Exemplos:
"Me lembra de comprar ração amanhã" -> act, task, title "Comprar ração", date "amanhã".
"Me lembra de ligar pra Larissa sexta" com foco ["Larissa"] -> act, task, title "Ligar pra Larissa", date "sexta".
"Me lembra do que a Larissa gosta" -> read.
"Anota a ideia: app de receitas com IA" -> act, note, title "App de receitas com IA".
"Treinei hoje" com <habitos>["Treinar"]</habitos> -> act, habit_check, target "Treinar".
"Decidi trocar de emprego porque quero crescer" -> act, decision.
"Estudei 40 min de inglês" -> act, study_log, target "inglês", minutes 40.
"Começa o timer de cálculo" -> act, study_start, target "cálculo".
"""

# Prefixos de comando que não fazem parte do conteúdo ("anota isso: ...").
_COMMAND = re.compile(
    r"^\s*(?:por favor,?\s*)?(?:pode\s+|voce pode\s+|você pode\s+)?"
    r"(?:anot[ae]r?|salv[ae]r?|guard[ae]r?|registr[ae]r?|cri[ae]r?|adicion[ae]r?|coloc[ae]r?|escrev[ae]r?)"
    r"(?:\s+(?:isso|isto|ai|aí|aqui|essa|esta|uma|um|a|o|na|no|nas|nos|como|minha|meu|pra mim|para mim))*"
    r"(?:\s+(?:nota|ideia|ideias|diario|diário|caixa de entrada|caixa|tarefa|lembrete|tarefas|notas))?"
    r"(?:\s+(?:que|de|sobre))?\s*[:,\-–]?\s*",
    re.IGNORECASE,
)

KIND_HREF = {"note": "/notas", "task": "/projetos", "journal": "/diario", "habit_check": "/metas",
             "decision": "/decisoes", "inbox": "/caixa-de-entrada", "goal": "/metas", "project": "/projetos"}


@dataclass
class ToolResult:
    answer: str
    changed: bool = True
    area: str = ""
    suggestions: list[str] = field(default_factory=list)


def tool_context(db: Session) -> str:
    """Nomes de hábitos e projetos ativos, para a IA reconhecer "treinei" ou "no projeto X"."""
    active = list(db.scalars(select(Habit).where(Habit.active.is_(True)).order_by(Habit.name).limit(60)))
    habits = [h.name for h in active if h.kind != "avoid"][:30]
    avoid = [h.name for h in active if h.kind == "avoid"][:30]
    projects = [p.name for p in db.scalars(select(Project).where(Project.status == "active").order_by(Project.name).limit(30))]
    subjects = [s.name for s in db.scalars(select(Subject).where(Subject.archived.is_(False)).order_by(Subject.name).limit(30))]
    # Só os nomes passam pela proteção contra injeção; as tags continuam tags.
    def clean(names: list[str]) -> str:
        return sanitize(str(names))

    return (f"<habitos>{clean(habits)}</habitos>\n<evitar>{clean(avoid)}</evitar>\n"
            f"<projetos>{clean(projects)}</projetos>\n<materias>{clean(subjects)}</materias>")


# Pedidos de lembrete: "me lembra de comprar ração" vira a tarefa "Comprar ração".
_REMINDER = re.compile(
    r"^\s*(?:por favor,?\s*)?(?:me lembr[ae]|lembr[ae]-me|lembrar|preciso|tenho que|tenho de|nao esquecer|não esquecer|nao posso esquecer|não posso esquecer)"
    r"(?:\s+(?:de|da|do|que))?\s*[:,\-–]?\s*",
    re.IGNORECASE,
)


# Pedido explícito de diário ("…, escreve no diário"; "anota no meu diário: …"). Não depende
# do modelo: é um pedido claro do usuário. Comparado ao texto normalizado (sem acentos).
JOURNAL_REQUEST = re.compile(
    r"\b(?:escrev\w*|anot\w*|coloc\w*|registr\w*|salv\w*|bot\w*|guard\w*)\b(?:\s+(?:isso|isto|ai|aqui))?"
    r"\s+(?:no|pro|para o|em|no meu|pro meu|para o meu|em meu)\s+diario\b"
)
_JOURNAL_COMMAND = re.compile(
    r"[\s,.;:–-]*\b(?:escrev|anot|coloc|registr|salv|bot|guard)\w*(?:\s+(?:isso|isto|ai|aí|aqui))?"
    r"\s+(?:no|pro|para o|em|no meu|pro meu|para o meu|em meu)\s+di[aá]rio\b[\s,.;:–-]*",
    re.IGNORECASE,
)


def journal_text(text: str) -> str:
    """O relato sem o pedido ("Hoje foi cansativo, escreve no diário" -> "Hoje foi cansativo")."""
    cleaned = _JOURNAL_COMMAND.sub(" ", text).strip(" ,.;:-–")
    return cleaned[:1].upper() + cleaned[1:] if cleaned else text.strip()


def _content(text: str) -> str:
    stripped = _COMMAND.sub("", text, count=1).strip()
    stripped = _REMINDER.sub("", stripped, count=1).strip()
    return stripped or text.strip()


def _title(text: str) -> str:
    return text[:1].upper() + text[1:]


def _pick(value: object, source: str, fallback: str, limit: int) -> str:
    """Usa o valor da IA só se tiver apoio na mensagem; senão, o próprio texto do usuário."""
    if isinstance(value, str) and value.strip() and _grounded(value, normalize(source)):
        return clip(value.strip(), limit)
    return clip(fallback, limit)


def _match(names: list[tuple[str, object]], target: str, source: str) -> list[object]:
    """Encontra itens pelo nome citado pela IA ou por palavras da mensagem."""
    wanted = normalize(target)
    exact = [obj for name, obj in names if normalize(name) == wanted]
    if exact:
        return exact
    words = set(keywords(f"{target} {source}", min_len=4))
    scored = []
    for name, obj in names:
        name_words = keywords(name, min_len=4)
        if name_words and any(w[:5] == n[:5] for w in words for n in name_words):
            scored.append(obj)
    return scored


def _when(expression: object, today: date, *, future: bool = False) -> date | None:
    if not isinstance(expression, str) or not expression.strip():
        return None
    day = resolve_date(expression, today)
    if day and future and day < today and day.year == today.year and len(expression) <= 12:
        # "sexta" ou "10/12" sem ano para um prazo: o próximo, não o passado.
        try:
            day = day.replace(year=today.year + 1) if (today - day).days > 6 else day + timedelta(days=7)
        except ValueError:
            pass
    return day


def _br(day: date) -> str:
    return day.strftime("%d/%m/%Y")


# ------------------------------------------------------------------ estudos
_DURATION = re.compile(
    r"\b(?:(\d{1,2})\s*(?:h|hr|hrs|hora|horas)(?:\s*(?:e\s*)?(\d{1,2})\s*(?:min|m|minuto|minutos)?)?|(\d{1,3})\s*(?:min|m|minuto|minutos)\b)"
)
_HALF_HOUR = re.compile(r"\b(?:meia hora|meia-hora)\b")
_HOUR_AND_HALF = re.compile(r"\b(?:uma hora e meia|1\s*h(?:ora)? e meia)\b")
_ONE_HOUR = re.compile(r"\b(?:uma hora)\b")


def parse_minutes(text: str) -> int | None:
    """Duração escrita pelo usuário: "45 min", "1h30", "2 horas", "meia hora", "uma hora e meia"."""
    norm = normalize(text)
    if _HOUR_AND_HALF.search(norm):
        return 90
    if m := _DURATION.search(norm):
        if m.group(3):
            return int(m.group(3))
        return int(m.group(1)) * 60 + int(m.group(2) or 0)
    if _HALF_HOUR.search(norm):
        return 30
    if _ONE_HOUR.search(norm):
        return 60
    return None


def _minutes_label(total: int) -> str:
    if total < 60:
        return f"{total} min"
    h, m = divmod(total, 60)
    return f"{h} h {m:02d}" if m else f"{h} h"


def _subject(db: Session, data: dict, text: str, *, create: bool) -> tuple[Subject | None, str | None]:
    """Matéria pelo nome que a IA indicou ou que aparece na mensagem. Com ``create``, uma
    matéria nova é criada se o nome estiver escrito na própria mensagem."""
    target = data.get("target") if isinstance(data.get("target"), str) else ""
    found = study.find_subjects(db, target) if target.strip() else []
    if not found:
        found = [s for s in db.scalars(select(Subject).where(Subject.archived.is_(False))) if contains_term(normalize(text), s.name)]
    if len(found) == 1:
        return found[0], None
    if len(found) > 1:
        return None, "De qual matéria? " + ", ".join(s.name for s in found[:6]) + "."
    if create and target.strip() and contains_term(normalize(text), target):
        subject = Subject(name=_title(target.strip())[:200], source="chat")
        db.add(subject)
        db.flush()
        subject.search_text = normalize(subject.name)
        return subject, None
    names = [s.name for s in db.scalars(select(Subject).where(Subject.archived.is_(False)).limit(6))]
    if names:
        return None, "Qual matéria? " + ", ".join(names) + "."
    return None, "Você ainda não tem matérias. Diga qual é, por exemplo: \"estudei 30 min de inglês\"."


def _study_tool(db: Session, kind: str, data: dict, text: str, today: date) -> ToolResult:
    if kind == "study_stop":
        try:
            session = study.stop_timer(db)
        except study.StudyError:
            return ToolResult("Nenhum timer está rodando.", changed=False, area="study")
        if session is None:
            return ToolResult("Parei o timer. Como foi menos de 1 minuto, não registrei uma sessão.", area="study")
        return ToolResult(f"Parei o timer: **{_minutes_label(session.minutes)}** de {db.get(Subject, session.subject_id).name}.",
                          area="study", suggestions=["Quanto estudei nesta semana?", "Monta minha semana de estudos"])
    if kind == "study_plan":
        progress = [p for p in study.weekly_progress(db, today) if p.remaining]
        if not progress:
            return ToolResult("Nenhuma matéria com meta pendente nesta semana. Defina uma meta semanal em Estudos e eu divido o tempo pelos dias.",
                              changed=False, area="study")
        from app.services import google_calendar, study_plan

        connected = google_calendar.is_connected(google_calendar.load(db))
        busy = google_calendar.busy_intervals(db) if connected else []
        blocks = study_plan.plan_week(db, busy)
        weekdays = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]
        if blocks:
            lines = [f"- {weekdays[b.starts_at.astimezone().weekday()]} {b.starts_at.astimezone():%H:%M}: {b.subject} ({b.minutes} min)" for b in blocks[:12]]
            where = " Os horários já desviam dos seus compromissos do Google." if connected else ""
            text_out = (f"Sugestão de blocos até domingo:{where}\n\n" + "\n".join(lines) +
                        "\n\nPara confirmar ou ajustar, abra **Estudos → Planejar semana**" + (" (aí eles vão para o Google Agenda)." if connected else "."))
        else:
            left = ", ".join(f"{p.subject.name} {_minutes_label(p.remaining)}" for p in sorted(progress, key=lambda p: -p.remaining))
            text_out = f"Faltam {left} nesta semana, mas não achei horário livre nas suas janelas de estudo. Ajuste os horários em Estudos → Planejar semana."
        return ToolResult(text_out, changed=False, area="study",
                          suggestions=[f"Começa o timer de {progress[0].subject.name.lower()}", "Quanto estudei nesta semana?"])

    subject, question = _subject(db, data, text, create=kind in ("study_log", "study_start"))
    if subject is None:
        return ToolResult(question or "Qual matéria?", changed=False, area="study")
    if kind == "study_start":
        session, previous = study.start_timer(db, subject)
        extra = f" Encerrei o de {db.get(Subject, previous.subject_id).name} com {_minutes_label(previous.minutes)}." if previous else ""
        return ToolResult(f"Timer de **{subject.name}** rodando.{extra} Me avisa quando parar.", area="study",
                          suggestions=["Parei de estudar"])
    if kind == "study_log":
        minutes = parse_minutes(text) or (data.get("minutes") if isinstance(data.get("minutes"), int) else None)
        if not minutes:
            return ToolResult(f"Quanto tempo você estudou de {subject.name}?", changed=False, area="study")
        day = _when(data.get("date"), today) or today
        try:
            study.log_session(db, subject, minutes, day, source="chat", notes=clip(text, 300))
        except study.StudyError as exc:
            return ToolResult(str(exc), changed=False, area="study")
        progress = next((p for p in study.weekly_progress(db, today) if p.subject.id == subject.id), None)
        when = "" if day == today else f" em {_br(day)}"
        tail = ""
        if progress and progress.target:
            tail = " Meta da semana cumprida!" if not progress.remaining else f" Faltam {_minutes_label(progress.remaining)} na semana."
        return ToolResult(f"Registrei **{_minutes_label(minutes)}** de {subject.name}{when}.{tail}", area="study",
                          suggestions=["Quanto estudei nesta semana?", f"Cria um card de {subject.name.lower()}"])
    # flashcard
    front = data.get("title") if isinstance(data.get("title"), str) else ""
    back = data.get("text") if isinstance(data.get("text"), str) else ""
    norm = normalize(text)
    if not front.strip() or not back.strip() or not (_grounded(front, norm) and _grounded(back, norm)):
        return ToolResult("Me diga a frente e o verso, por exemplo: \"cria um card de inglês: frente to borrow, verso pegar emprestado\".",
                          changed=False, area="study")
    db.add(study.new_card(subject, clip(front.strip(), 2000), clip(back.strip(), 2000), today=today, source_type="chat"))
    return ToolResult(f"Criei o card em {subject.name}: **{clip(front.strip(), 80)}**. Ele já entra na revisão de hoje.", area="study",
                      suggestions=["Quantos cards tenho para revisar?"])


def _slip(db: Session, data: dict, text: str, today: date) -> ToolResult:
    """Recaída num hábito de evitar: registra sem julgar e lembra do que já foi conquistado."""
    habits = list(db.scalars(select(Habit).where(Habit.active.is_(True), Habit.kind == "avoid")))
    if not habits:
        return ToolResult("Você ainda não tem um hábito do tipo Evitar. Crie um em Metas e hábitos (ex.: \"TikTok\") "
                          "e eu passo a contar os dias sem e os motivos das recaídas.", changed=False)
    found = _match([(h.name, h) for h in habits], str(data.get("target") or ""), text)
    if len(found) != 1:
        found = habits if len(habits) == 1 else found
    if len(found) != 1:
        return ToolResult("Qual hábito? " + ", ".join(h.name for h in (found or habits)[:6]) + ".", changed=False)
    habit = found[0]
    day = _when(data.get("date"), today) or today
    if day > today:
        return ToolResult("Não dá para registrar um dia que ainda não chegou.", changed=False)
    before = habit_summary(habit, today)["streak"]
    reason = data.get("text") if isinstance(data.get("text"), str) and _grounded(data["text"], normalize(text)) else ""
    record_slip(db, habit, day, clip(reason or text, 300))
    held = f" Antes disso foram {before} dia(s) sem." if before else ""
    why = f" Anotei o motivo: {clip(reason, 120)}." if reason else ""
    return ToolResult(f"Registrei, sem drama: a sequência de **{habit.name}** recomeça.{held}{why}", area="habit",
                      suggestions=[f"O que costuma me fazer cair em {habit.name.lower()}?", "O que posso fazer no lugar quando der vontade?"])


def run_tool(db: Session, data: dict, text: str, today: date | None = None) -> ToolResult:
    today = today or date.today()
    kind = data.get("kind")
    if kind in STUDY_KINDS:
        return _study_tool(db, kind, data, text, today)
    content = _content(text)
    if kind == "note":
        title = _pick(data.get("title"), text, _title(content.split("\n", 1)[0]), 120)
        note, _ = create_note(db, source="chat", name=title, body=content, kind="idea" if "ideia" in normalize(text) else "note")
        return ToolResult(f"Criei a nota **{note.name}**.", area="note",
                          suggestions=["Quais são minhas notas mais recentes?", "Relacione essa ideia com o que eu já anotei"])
    if kind == "task":
        title = _pick(data.get("title"), text, _title(content), 200)
        due = _when(data.get("date"), today, future=True)
        projects = list(db.scalars(select(Project).where(Project.status == "active")))
        project = None
        if isinstance(data.get("target"), str) and data["target"].strip():
            found = _match([(p.name, p) for p in projects], data["target"], text)
            project = found[0] if len(found) == 1 else None
        if project is None:
            # "relatório do projeto Constela": o nome do projeto aparece na própria mensagem.
            named = [p for p in projects if contains_term(normalize(text), p.name)]
            project = named[0] if len(named) == 1 else None
        db.add(Task(title=title, due_on=due, project_id=project.id if project else None, source="chat"))
        when = f" para {_br(due)}" if due else ""
        where = f" no projeto {project.name}" if project else ""
        return ToolResult(f"Anotei a tarefa **{title}**{when}{where}.", area="task",
                          suggestions=["O que tenho para fazer hoje?", "Quais tarefas estão atrasadas?"])
    if kind == "journal":
        entry = get_entry(db, today)
        content = journal_text(content)
        body = content if not entry or not entry.content.strip() else f"{entry.content.rstrip()}\n\n{content}"
        mood = data.get("mood") if isinstance(data.get("mood"), int) and 1 <= data["mood"] <= 5 else None
        upsert_entry(db, today, {"content": body, **({"mood": mood} if mood else {})})
        verb = "Acrescentei ao" if entry and entry.content.strip() else "Escrevi no"
        return ToolResult(f"{verb} diário de hoje.", area="journal",
                          suggestions=["Como foi minha semana até agora?", "Me faz uma pergunta para o diário"])
    if kind == "habit_slip":
        return _slip(db, data, text, today)
    if kind == "habit_check":
        habits = list(db.scalars(select(Habit).where(Habit.active.is_(True), Habit.kind == "build")))
        if not habits:
            return ToolResult("Você ainda não tem hábitos cadastrados. Crie um em Metas e depois é só me contar quando cumprir.", changed=False)
        found = _match([(h.name, h) for h in habits], str(data.get("target") or ""), text)
        if len(found) != 1:
            names = ", ".join(h.name for h in (found or habits)[:6])
            return ToolResult(f"Qual hábito você quer marcar? {names}.", changed=False)
        habit = found[0]
        day = _when(data.get("date"), today) or today
        if day > today:
            return ToolResult("Não dá para marcar um dia que ainda não chegou.", changed=False)
        toggle_check(db, habit, day, True)
        label = "hoje" if day == today else f"em {_br(day)}"
        return ToolResult(f"Marquei **{habit.name}** {label}.", area="habit",
                          suggestions=["Como estão meus hábitos esta semana?", "Qual hábito eu mais tenho deixado de lado?"])
    if kind == "decision":
        title = _pick(data.get("title"), text, content, 300)
        reasoning = data.get("text") if isinstance(data.get("text"), str) and _grounded(data["text"], normalize(text)) else ""
        review = _when(data.get("date"), today, future=True)
        decision = Decision(title=title, context=content, reasoning=reasoning, decided_on=today,
                            review_on=review if review and review > today else today + timedelta(days=30))
        db.add(decision)
        reflection.refresh_decision(db, decision)
        return ToolResult(f"Registrei a decisão **{decision.title}**. Vou te perguntar \"como foi?\" em {_br(decision.review_on)}.",
                          area="decision", suggestions=["Quais decisões estão esperando um \"como foi?\"", "O que aprendi com minhas últimas decisões?"])
    if kind == "inbox":
        db.add(InboxItem(content=content, title=clip(content.split("\n", 1)[0], 80), source="chat"))
        return ToolResult("Guardei na caixa de entrada para você organizar depois.", area="inbox",
                          suggestions=["O que tem na minha caixa de entrada?"])
    if kind == "goal":
        title = _pick(data.get("title"), text, content, 200)
        why = data.get("text") if isinstance(data.get("text"), str) and _grounded(data["text"], normalize(text)) else ""
        target = _when(data.get("date"), today, future=True)
        goal = Goal(name=title, why=why, target_date=target, source="chat")
        db.add(goal)
        refresh_goal(db, goal)
        when = f" até {_br(target)}" if target else ""
        return ToolResult(f"Criei a meta **{title}**{when}.", area="goal",
                          suggestions=["Que hábito me ajudaria nessa meta?", "Como estão minhas metas?"])
    if kind == "project":
        title = _pick(data.get("title"), text, content, 200)
        description = data.get("text") if isinstance(data.get("text"), str) and _grounded(data["text"], normalize(text)) else content
        project = Project(name=title, description=description, source="chat")
        db.add(project)
        refresh_project(db, project)
        return ToolResult(f"Criei o projeto **{title}**.", area="project",
                          suggestions=[f"Quais seriam os primeiros passos de {title}?", "Quais projetos estão ativos?"])
    raise ValueError(f"ação desconhecida: {kind}")
