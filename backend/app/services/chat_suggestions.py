"""Sugestões do chat tiradas dos seus dados, não de uma lista fixa.

No começo da conversa: o que pede atenção agora (aniversários, prazos, decisões para
reavaliar, hábitos do dia, caixa de entrada, pessoas sumidas). Depois de cada resposta:
próximos passos ligados ao que acabou de acontecer. Tudo calculado no servidor, sem chamar a IA.
"""

from __future__ import annotations

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Conflict, Extraction, Habit, InboxItem, JournalEntry, Person, Task
from app.services import reflection
from app.services.growth import habit_summary, reconnect_list

MAX_SUGGESTIONS = 4


def _count(db: Session, stmt) -> int:
    return db.scalar(stmt) or 0


def _first_name(name: str) -> str:
    return name.split(" ", 1)[0]


def _birthdays(db: Session, today: date, days: int = 14) -> list[tuple[int, Person]]:
    from app.services.people import next_birthday

    found = []
    for person in db.scalars(select(Person).where(Person.birth_day.is_not(None))):
        nxt = next_birthday(person, today)
        if nxt is not None and (nxt - today).days <= days:
            found.append(((nxt - today).days, person))
    return sorted(found, key=lambda item: item[0])


def starter_suggestions(db: Session, person: Person | None = None, today: date | None = None) -> list[str]:
    today = today or date.today()
    out: list[str] = []

    if person is not None:
        name = _first_name(person.name)
        out.append(f"O que eu sei sobre {name}?")
        days = next((d for d, p in _birthdays(db, today, 30) if p.id == person.id), None)
        if days is not None:
            out.append(f"Me ajuda a escolher um presente para o aniversário de {name}")
        out.append(f"Faz tempo que não falo com {name}? O que posso puxar de assunto?")
        out.append(f"Do que {name} não gosta?")
        return out[:MAX_SUGGESTIONS]

    birthdays = _birthdays(db, today)
    if birthdays:
        days, who = birthdays[0]
        when = "hoje" if days == 0 else "amanhã" if days == 1 else f"em {days} dias"
        out.append(f"{_first_name(who.name)} faz aniversário {when}. O que eu poderia dar de presente?")

    due_tasks = _count(db, select(func.count()).select_from(Task).where(
        Task.done.is_(False), Task.due_on.is_not(None), Task.due_on <= today))
    if due_tasks:
        out.append("O que tenho para fazer hoje?" if due_tasks == 1 else f"Tenho {due_tasks} tarefas para hoje ou atrasadas. Por onde começo?")

    from app.services.study import card_counts, weekly_progress

    cards_due = sum(due for _, due in card_counts(db, today).values())
    if cards_due:
        out.append("Quantos flashcards tenho para revisar hoje?")
    behind = sorted((p for p in weekly_progress(db, today) if p.remaining), key=lambda p: -p.remaining)
    if behind:
        out.append(f"Começa o timer de {behind[0].subject.name.lower()}")

    decisions = reflection.decisions_due(db, today, limit=1)
    if decisions:
        out.append(f"Quero contar como foi a decisão \"{decisions[0].title}\"")

    habits = [h for h in db.scalars(select(Habit).where(Habit.active.is_(True), Habit.cadence == "daily", Habit.kind == "build"))
              if not habit_summary(h, today, days=1)["done_today"]]
    if habits:
        out.append(f"Já fiz {habits[0].name.lower()} hoje" if len(habits) == 1 else "Quais hábitos ainda faltam hoje?")

    reconnect = reconnect_list(db, today, limit=1)
    if reconnect:
        out.append(f"Faz tempo que não falo com {_first_name(reconnect[0][0].name)}. Como posso puxar assunto?")

    inbox = _count(db, select(func.count()).select_from(InboxItem).where(InboxItem.status == "open"))
    if inbox:
        out.append(f"Me ajuda a organizar os {inbox} itens da caixa de entrada" if inbox > 1 else "O que tem na minha caixa de entrada?")

    if not _count(db, select(func.count()).select_from(JournalEntry).where(JournalEntry.day == today)):
        out.append("Quero escrever no diário de hoje")

    review = _count(db, select(func.count()).select_from(Extraction).where(Extraction.status == "pending")) + \
        _count(db, select(func.count()).select_from(Conflict).where(Conflict.status == "open"))
    if review:
        out.append("O que está esperando minha revisão?")

    if len(out) < 2:
        people = _count(db, select(func.count()).select_from(Person))
        out.extend(["Resume o que aconteceu na última semana", "Me lembra de algo que eu anotei e esqueci"] if people
                   else ["Quero cadastrar uma pessoa importante pra mim", "Anota uma ideia que eu tive"])
    return list(dict.fromkeys(out))[:MAX_SUGGESTIONS]


def follow_ups(kind: str, area: str = "people", people: list[str] | None = None, suggestions: list[str] | None = None) -> list[str]:
    """Próximos passos depois de uma resposta. ``kind``: chat, query ou action."""
    if suggestions:
        return suggestions[:3]
    names = [_first_name(n) for n in (people or [])][:2]
    if kind == "chat":
        return ["O que pede minha atenção hoje?", "Me lembra de algo que eu anotei e esqueci", "Anota uma ideia que eu tive"]
    if kind == "action" and area == "people" and names:
        name = names[0]
        return [f"O que eu sei sobre {name}?", f"Que presente combina com {name}?", f"Me lembra de falar com {name} essa semana"]
    if names:
        name = names[0]
        return [f"Que presente combina com {name}?", f"Do que {name} não gosta?", f"Quando falei com {name} pela última vez?"]
    return []
