"""Recuperação de contexto para a IA.

Em vez de enviar o banco inteiro ao modelo, seleciona apenas os fatos relevantes
para a pergunta: pessoas citadas (por nome ou apelido), memórias com palavras-chave
em comum e atributos correspondentes. Cada fato recebe um código ([F1], [F2]...)
para que a resposta possa citá-lo e o usuário conferir a origem.

Proteção contra prompt injection: o conteúdo registrado é tratado como *dado*.
Ele vai dentro de ``<dados>...</dados>``, e os sinais ``<`` e ``>`` do conteúdo são
trocados por ``‹`` e ``›`` para que nenhuma memória consiga fechar o bloco ou
imitar instruções do sistema.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import Attribute, Memory, MemoryEntity, Person, Relationship
from app.services.people import format_birth, next_birthday, person_names
from app.services.text import clip, contains_term, keywords, normalize

if TYPE_CHECKING:
    from app.services.semantic import Hit

KIND_LABELS = {
    "interest": "tem interesse em",
    "like": "gosta de",
    "dislike": "NÃO gosta de",
    "preference": "prefere",
    "trait": "característica",
    "skill": "habilidade",
    "care": "restrição ou cuidado",
    "other": "informação",
}
REL_LABELS = {
    "friendship": "amizade",
    "family": "família",
    "work": "trabalho",
    "romantic": "relacionamento amoroso",
    "acquaintance": "conhecido(a)",
    "other": "outro",
}
STATUS_LABELS = {"interpretation": " (interpretação, não confirmada)", "suggestion": " (sugestão)"}

MAX_PEOPLE = 4
MEMORIES_PER_PERSON = 10
MAX_KEYWORD_MEMORIES = 8
MEMORY_CHARS = 400


def sanitize(text: str | None) -> str:
    """Neutraliza delimitadores dentro de dados do usuário."""
    if not text:
        return ""
    return text.replace("<", "‹").replace(">", "›").replace("\r", "")


@dataclass
class Fact:
    ref: str
    text: str
    person_ids: list[str] = field(default_factory=list)
    label: str = ""

    def as_dict(self) -> dict:
        return {"label": self.label, "ref": self.ref, "text": self.text, "person_ids": self.person_ids}


@dataclass
class Context:
    facts: list[Fact]
    people: list[Person]
    notes: list[str] = field(default_factory=list)

    def render(self) -> str:
        lines = [f"[{f.label}] {sanitize(f.text)}" for f in self.facts]
        for note in self.notes:
            lines.append(f"(observação do sistema: {note})")
        if not lines:
            lines.append("(nenhum fato registrado relacionado à pergunta)")
        return "<dados>\n" + "\n".join(lines) + "\n</dados>"


def _date_br(value: date | None) -> str:
    return value.strftime("%d/%m/%Y") if value else ""


# ------------------------------------------------------------- pessoas citadas
def find_mentioned_people(db: Session, text: str) -> tuple[list[Person], list[str]]:
    """Pessoas citadas no texto. Retorna também avisos de nomes ambíguos."""
    normalized = normalize(text)
    full_matches: list[Person] = []
    first_name_hits: dict[str, list[Person]] = {}
    for person in db.scalars(select(Person)):
        names = [normalize(n) for n in person_names(person) if n]
        if any(contains_term(normalized, n) for n in names):
            full_matches.append(person)
            continue
        first = names[0].split(" ")[0] if names else ""
        if len(first) >= 3 and contains_term(normalized, first):
            first_name_hits.setdefault(first, []).append(person)

    notes = []
    result = list(full_matches)
    matched_first_names = {normalize(p.name).split(" ")[0] for p in full_matches}
    for first, people in first_name_hits.items():
        if first in matched_first_names:
            continue  # o nome completo de alguém já foi citado
        result.extend(people)
        if len(people) > 1:
            names = ", ".join(p.name for p in people)
            notes.append(f"o nome '{first}' corresponde a mais de uma pessoa: {names}. Peça para o usuário esclarecer.")
    return result, notes


# ------------------------------------------------------------------ montagem
class _Builder:
    def __init__(self, db: Session, budget_chars: int):
        self.db = db
        self.budget = budget_chars
        self.used = 0
        self.facts: list[Fact] = []
        self.refs: set[str] = set()

    def add(self, ref: str, text: str, person_ids: list[str] | None = None) -> bool:
        if ref in self.refs:
            return True
        if self.used + len(text) > self.budget:
            return False
        self.refs.add(ref)
        self.used += len(text) + 8
        self.facts.append(Fact(ref=ref, text=text, person_ids=person_ids or [], label=f"F{len(self.facts) + 1}"))
        return True

    def person_profile(self, person: Person, *, with_gifts: bool) -> None:
        parts = [f"Pessoa: {person.name}"]
        if person.nicknames:
            parts.append(f"apelidos: {', '.join(person.nicknames)}")
        if person.categories:
            parts.append(f"categorias: {', '.join(person.categories)}")
        if person.occupation:
            parts.append(f"ocupação: {person.occupation}")
        if birth := format_birth(person):
            parts.append(f"aniversário: {birth}")
        if person.description:
            parts.append(f"descrição: {clip(person.description, 300)}")
        if person.notes:
            parts.append(f"anotações: {clip(person.notes, 300)}")
        self.add(f"person:{person.id}", "; ".join(parts), [person.id])

        for attr in sorted(person.attributes, key=lambda a: a.created_at):
            label = KIND_LABELS.get(attr.kind, attr.kind)
            status = STATUS_LABELS.get(attr.status, "")
            self.add(f"attr:{attr.id}", f"{person.name} {label}: {attr.value}{status}", [person.id])

        rels = self.db.scalars(
            select(Relationship).where(or_(Relationship.source_id == person.id, Relationship.target_id == person.id))
        ).all()
        for rel in rels:
            other = rel.target_entity if rel.source_id == person.id else rel.source_entity
            kind = REL_LABELS.get(rel.type, rel.type)
            detail = f" ({rel.label})" if rel.label else ""
            if rel.directed and rel.label:
                src, dst = rel.source_entity.name, rel.target_entity.name
                text = f"{src} é {rel.label} de {dst} — {kind}"
            else:
                text = f"{person.name} e {other.name}: {kind}{detail}"
            self.add(f"rel:{rel.id}", text + STATUS_LABELS.get(rel.status, ""), [person.id, other.id])

        if with_gifts:
            for gift in person.gifts:
                verb = "O usuário deu a" if gift.direction == "given" else "O usuário recebeu de"
                extra = []
                if gift.occasion:
                    extra.append(f"ocasião: {gift.occasion}")
                if gift.given_on:
                    extra.append(f"em {_date_br(gift.given_on)}")
                if gift.reaction:
                    extra.append(f"reação: {clip(gift.reaction, 150)}")
                suffix = f" ({'; '.join(extra)})" if extra else ""
                self.add(f"gift:{gift.id}", f"{verb} {person.name}: {gift.description}{suffix}", [person.id])

    def memory(self, memory: Memory) -> bool:
        names = []
        ids = []
        for link in memory.links:
            entity = self.db.get(Person, link.entity_id)
            if entity:
                names.append(entity.name)
                ids.append(entity.id)
        when = _date_br(memory.occurred_on) or f"registrada em {_date_br(memory.created_at.date())}"
        about = f" sobre {', '.join(names)}" if names else ""
        status = STATUS_LABELS.get(memory.status, "")
        text = f"Memória ({when}){about}{status}: \"{clip(memory.content, MEMORY_CHARS)}\""
        return self.add(f"memory:{memory.id}", text, ids)


# Outros tipos de item (notas, diário...) registram aqui como viram fatos para a IA.
FactRenderer = Callable[["_Builder", Session, str], None]
FACT_RENDERERS: dict[str, FactRenderer] = {}


def register_fact_renderer(owner_type: str, renderer: FactRenderer) -> None:
    FACT_RENDERERS[owner_type] = renderer


# Provedores extras de contexto (notas, diário, perfil "Eu"...): recebem a pergunta e as
# palavras-chave e acrescentam fatos ao construtor.
ContextProvider = Callable[["_Builder", Session, str, list[str]], None]
CONTEXT_PROVIDERS: list[ContextProvider] = []


def register_context_provider(provider: ContextProvider) -> None:
    CONTEXT_PROVIDERS.append(provider)


MAX_RELATED_PEOPLE = 2


def _add_related(builder: "_Builder", db: Session, hits: list["Hit"], seen: set[str], people: list[Person]) -> None:
    """Fatos encontrados pela busca por significado (complementam nomes e palavras-chave)."""
    known_people = {p.id for p in people}
    added_people = 0
    for hit in hits:
        if hit.owner_type == "memory":
            memory = db.get(Memory, hit.owner_id)
            if memory is not None and memory.id not in seen and builder.memory(memory):
                seen.add(memory.id)
        elif hit.owner_type == "person":
            person = db.get(Person, hit.owner_id)
            if person is not None and person.id not in known_people and added_people < MAX_RELATED_PEOPLE:
                builder.person_profile(person, with_gifts=False)
                known_people.add(person.id)
                added_people += 1
        elif renderer := FACT_RENDERERS.get(hit.owner_type):
            renderer(builder, db, hit.owner_id)


def _keyword_memories(db: Session, words: list[str], exclude: set[str], limit: int) -> list[Memory]:
    if not words:
        return []
    candidates = db.scalars(
        select(Memory).where(or_(*[Memory.search_text.contains(w) for w in words])).order_by(Memory.created_at.desc()).limit(200)
    ).all()
    scored = []
    for memory in candidates:
        if memory.id in exclude:
            continue
        score = sum(1 for w in words if contains_term(memory.search_text, w))
        if score:
            scored.append((score, memory.created_at, memory))
    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [m for _, _, m in scored[:limit]]


def build_context(
    db: Session,
    question: str,
    *,
    focus_ids: list[str] | None = None,
    budget_chars: int = 6000,
    include_gifts: bool | None = None,
    related: list["Hit"] | None = None,
) -> Context:
    """Seleciona os fatos relevantes para responder ``question``."""
    mentioned, notes = find_mentioned_people(db, question)
    people: list[Person] = []
    for person in mentioned + [p for pid in (focus_ids or []) if (p := db.get(Person, pid))]:
        if person not in people:
            people.append(person)
    people = people[:MAX_PEOPLE]

    normalized_q = normalize(question)
    wants_gifts = include_gifts if include_gifts is not None else "present" in normalized_q
    builder = _Builder(db, budget_chars)

    total_people = db.scalar(select(func.count()).select_from(Person)) or 0
    builder.add("stats", f"O usuário tem {total_people} pessoa(s) cadastrada(s) no Segundo Cérebro.")

    # 1. Perfis das pessoas citadas (com presentes se a pergunta for sobre presentes).
    for person in people:
        builder.person_profile(person, with_gifts=wants_gifts or len(people) == 1)

    # 2. Memórias recentes de cada pessoa citada.
    seen: set[str] = set()
    for person in people:
        memories = db.scalars(
            select(Memory)
            .join(MemoryEntity)
            .where(MemoryEntity.entity_id == person.id)
            .order_by(func.coalesce(Memory.occurred_on, func.date(Memory.created_at)).desc())
            .limit(MEMORIES_PER_PERSON)
        ).all()
        for memory in memories:
            if builder.memory(memory):
                seen.add(memory.id)

    # 3. Memórias com palavras-chave da pergunta (ex.: "viagem", "gatos").
    person_words = {w for p in people for n in person_names(p) for w in normalize(n).split()}
    words = [w for w in keywords(question) if w not in person_words]
    for memory in _keyword_memories(db, words, seen, MAX_KEYWORD_MEMORIES):
        if builder.memory(memory):
            seen.add(memory.id)

    # 3b. Itens parecidos em significado ("mudar de emprego" encontra "trocar de área").
    if related:
        _add_related(builder, db, related, seen, people)

    # 4. Sem pessoa citada: procura atributos com as palavras-chave ("quem gosta de gatos?").
    if not people and words:
        attrs = db.scalars(
            select(Attribute).where(or_(*[Attribute.normalized.contains(w) for w in words])).limit(30)
        ).all()
        for attr in attrs:
            owner = db.get(Person, attr.entity_id)
            if owner:
                label = KIND_LABELS.get(attr.kind, attr.kind)
                builder.add(f"attr:{attr.id}", f"{owner.name} {label}: {attr.value}{STATUS_LABELS.get(attr.status, '')}", [owner.id])

    # 5. Perguntas sobre aniversários.
    if "aniversari" in normalized_q or "nasceu" in normalized_q or "idade" in normalized_q:
        today = date.today()
        upcoming = []
        for person in db.scalars(select(Person).where(Person.birth_day.is_not(None))):
            nxt = next_birthday(person, today)
            if nxt:
                upcoming.append((nxt, person))
        for nxt, person in sorted(upcoming, key=lambda item: item[0])[:10]:
            builder.add(
                f"birthday:{person.id}",
                f"Próximo aniversário de {person.name}: {_date_br(nxt)} (em {(nxt - today).days} dias)",
                [person.id],
            )

    # 6. Outros módulos: notas, diário, perfil "Eu", metas...
    for provider in CONTEXT_PROVIDERS:
        provider(builder, db, question, words)

    return Context(facts=builder.facts, people=people, notes=notes)
