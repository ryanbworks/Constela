"""Dados demonstrativos OPCIONAIS.

Só são criados quando o usuário pede explicitamente (Configurações → Dados de demonstração).
Tudo recebe ``source="demo"`` e a categoria "Demonstração", aparece com selo no
frontend e pode ser removido de uma vez sem afetar os dados reais.
"""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import Entity, Gift, Memory, MemoryEntity, Person, Relationship
from app.services.memories import create_memory, delete_memory
from app.services.people import add_attribute, refresh_search_text
from app.services.photos import delete_photo

DEMO_CATEGORY = "Demonstração"

_PEOPLE = [
    {
        "key": "ana",
        "name": "Ana Exemplo",
        "nicknames": ["Aninha"],
        "categories": ["Amigos"],
        "occupation": "Ilustradora",
        "birth": (14, 3, None),
        "attrs": [("like", "gatos"), ("like", "chá verde"), ("interest", "aquarela"), ("dislike", "filmes de terror")],
    },
    {
        "key": "bruno",
        "name": "Bruno Exemplo",
        "nicknames": [],
        "categories": ["Trabalho"],
        "occupation": "Engenheiro de dados",
        "birth": None,
        "attrs": [("interest", "corrida"), ("like", "café especial"), ("preference", "presentes práticos")],
    },
    {
        "key": "carla",
        "name": "Carla Exemplo",
        "nicknames": ["Cacá"],
        "categories": ["Família"],
        "occupation": None,
        "birth": (2, 12, 1990),
        "attrs": [("like", "jardinagem"), ("interest", "livros de fantasia"), ("dislike", "perfumes fortes")],
    },
    {
        "key": "davi",
        "name": "Davi Exemplo",
        "nicknames": [],
        "categories": ["Amigos"],
        "occupation": "Músico",
        "birth": None,
        "attrs": [("like", "jazz"), ("interest", "vinil")],
    },
]

_RELATIONSHIPS = [
    ("ana", "davi", "friendship", "amigos de infância"),
    ("bruno", "ana", "work", "colegas de projeto"),
    ("carla", "ana", "family", "primas"),
]

_MEMORIES = [
    ("Almocei com a Ana Exemplo. Ela contou que adotou mais um gato e está estudando aquarela.", ["ana"], 3, "event"),
    ("O Bruno Exemplo vai correr a meia maratona no mês que vem.", ["bruno"], 10, "note"),
    ("A Carla Exemplo comentou que está terminando uma saga de fantasia e quer começar outra.", ["carla"], 20, "note"),
    ("Show do Davi Exemplo com a Ana Exemplo na plateia. Ele tocou músicas autorais de jazz.", ["davi", "ana"], 35, "event"),
]


def has_demo(db: Session) -> bool:
    return (db.scalar(select(func.count()).select_from(Entity).where(Entity.source == "demo")) or 0) > 0


def load_demo(db: Session) -> int:
    if has_demo(db):
        return 0
    today = date.today()
    people: dict[str, Person] = {}
    for spec in _PEOPLE:
        person = Person(
            name=spec["name"],
            nicknames=spec["nicknames"],
            categories=[*spec["categories"], DEMO_CATEGORY],
            occupation=spec["occupation"],
            source="demo",
            description="Pessoa fictícia criada pelos dados de demonstração.",
        )
        if spec["birth"]:
            person.birth_day, person.birth_month, person.birth_year = spec["birth"]
        refresh_search_text(person)
        db.add(person)
        db.flush()
        for kind, value in spec["attrs"]:
            add_attribute(db, person, kind, value, source="demo")
        people[spec["key"]] = person

    for a, b, rel_type, label in _RELATIONSHIPS:
        db.add(Relationship(source_id=people[a].id, target_id=people[b].id, type=rel_type, label=label, source="demo"))

    for content, keys, days_ago, kind in _MEMORIES:
        create_memory(
            db,
            content=content,
            entity_ids=[people[k].id for k in keys],
            kind=kind,
            occurred_on=today - timedelta(days=days_ago),
            source="demo",
        )
    db.add(Gift(person_id=people["ana"].id, description="Caneca com estampa de gato", occasion="Aniversário",
                given_on=today - timedelta(days=200)))
    db.flush()
    return len(people)


def clear_demo(db: Session) -> int:
    memory_ids = db.scalars(select(Memory.id).where(Memory.source == "demo")).all()
    for memory_id in memory_ids:
        memory = db.get(Memory, memory_id)
        if memory:
            delete_memory(db, memory)
    people = db.scalars(select(Person).where(Person.source == "demo")).all()
    for person in people:
        if person.photo_file:
            delete_photo(person.photo_file)
        db.execute(delete(MemoryEntity).where(MemoryEntity.entity_id == person.id))
        db.delete(person)
    db.flush()
    return len(people)
