"""Regras de negócio de pessoas: busca, correspondência de nomes e aniversários."""

from __future__ import annotations

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Attribute, Person
from app.services.text import normalize

ATTRIBUTE_KINDS = ("interest", "like", "dislike", "preference", "trait", "skill", "care", "other")
OPPOSITE_KINDS = {"like": "dislike", "dislike": "like"}


def refresh_search_text(person: Person) -> None:
    parts = [person.name, *(person.nicknames or []), person.occupation, person.description]
    person.search_text = normalize(" ".join(p for p in parts if p))


def person_names(person: Person) -> list[str]:
    return [person.name, *(person.nicknames or [])]


def find_by_name(db: Session, name: str) -> list[Person]:
    """Pessoas cujo nome, primeiro nome ou apelido corresponde a ``name``.

    Usado para vincular nomes extraídos pela IA a pessoas já cadastradas.
    Correspondências exatas do nome completo vêm primeiro.
    """
    wanted = normalize(name)
    if not wanted:
        return []
    exact: list[Person] = []
    partial: list[Person] = []
    for person in db.scalars(select(Person)):
        names = [normalize(n) for n in person_names(person)]
        first_names = [n.split(" ")[0] for n in names if n]
        if wanted in names:
            exact.append(person)
        elif wanted in first_names or wanted.split(" ")[0] in names:
            partial.append(person)
    return exact + partial


def next_birthday(person: Person, today: date | None = None) -> date | None:
    if not person.birth_day or not person.birth_month:
        return None
    today = today or date.today()
    for year in (today.year, today.year + 1):
        day = person.birth_day
        if person.birth_month == 2 and day == 29:
            try:
                date(year, 2, 29)
            except ValueError:
                day = 28
        try:
            candidate = date(year, person.birth_month, day)
        except ValueError:
            return None
        if candidate >= today:
            return candidate
    return None


def birth_date_value(person: Person) -> dict | None:
    if not (person.birth_day or person.birth_month or person.birth_year):
        return None
    return {"day": person.birth_day, "month": person.birth_month, "year": person.birth_year}


def age_details(person: Person, today: date | None = None) -> tuple[int | None, int | None]:
    """Idade atual e idade no aniversário seguinte (inclui aniversário hoje).

    Usa a mesma convenção de next_birthday: 29/02 vira 28/02 em ano não bissexto.
    Uma data incompleta ou futura não autoriza deduzir a idade.
    """
    today = today or date.today()
    if not (person.birth_day and person.birth_month and person.birth_year):
        return None, None
    try:
        born = date(person.birth_year, person.birth_month, person.birth_day)
    except ValueError:
        return None, None
    if born > today:
        return None, None
    upcoming = next_birthday(person, today)
    if upcoming is None:
        return None, None
    current = today.year - born.year - (upcoming.year == today.year and upcoming > today)
    return current, upcoming.year - born.year


def format_birth(person: Person) -> str | None:
    if person.birth_day and person.birth_month:
        text = f"{person.birth_day:02d}/{person.birth_month:02d}"
        return f"{text}/{person.birth_year}" if person.birth_year else text
    if person.birth_year:
        return f"ano {person.birth_year}"
    return None


def add_attribute(
    db: Session,
    person: Person,
    kind: str,
    value: str,
    *,
    source: str = "manual",
    status: str = "confirmed",
    memory_id: str | None = None,
) -> Attribute | None:
    """Adiciona um atributo, ignorando duplicatas exatas (mesmo tipo e valor)."""
    normalized = normalize(value)
    if not normalized:
        return None
    for existing in person.attributes:
        if existing.kind == kind and existing.normalized == normalized:
            return None
    attribute = Attribute(
        entity_id=person.id,
        kind=kind,
        value=value.strip(),
        normalized=normalized,
        source=source,
        status=status,
        memory_id=memory_id,
    )
    db.add(attribute)
    person.attributes.append(attribute)
    return attribute


def find_opposite_attribute(person: Person, kind: str, value: str) -> Attribute | None:
    """Detecta contradições do tipo "gosta de X" x "não gosta de X"."""
    opposite = OPPOSITE_KINDS.get(kind)
    if not opposite:
        return None
    normalized = normalize(value)
    return next(
        (a for a in person.attributes if a.kind == opposite and a.normalized == normalized),
        None,
    )
