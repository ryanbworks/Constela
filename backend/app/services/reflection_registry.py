"""Integra o registro de decisões à busca por significado, aos backlinks e ao chat."""

from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Decision
from app.services.ai_context import _Builder, register_context_provider, register_fact_renderer
from app.services.links import SourceInfo, register_backlink_source
from app.services.reflection import RATING_LABELS, decision_texts, render_decision
from app.services.semantic import Described, register_source
from app.services.text import contains_term, normalize

DECISION_HINTS = ("decis", "decidi", "escolhi", "escolha", "aprendi", "aprendizado", "arrepend")
MAX_DECISIONS = 4


def decision_text(decision: Decision) -> str:
    return f"Decisão: {decision.title}. {decision_texts(decision)}"


def _decision_texts(db: Session) -> Iterator[tuple[str, str]]:
    for decision in db.scalars(select(Decision)):
        yield decision.id, decision_text(decision)


def _describe_decision(_db: Session, decision: Decision) -> Described:
    if decision.status == "reviewed":
        snippet = f"Decisão revisada · {RATING_LABELS.get(decision.outcome_rating or '', 'revisada')}"
    else:
        snippet = "Decisão aberta" + (f" · revisar em {decision.review_on.strftime('%d/%m/%Y')}" if decision.review_on else "")
    return Described(title=decision.title, snippet=snippet, href=f"/decisoes?abrir={decision.id}", date=decision.decided_on.isoformat())


def _decision_backlink(db: Session, decision_id: str) -> SourceInfo | None:
    decision = db.get(Decision, decision_id)
    if decision is None:
        return None
    return SourceInfo(
        title=decision.title, text=decision_texts(decision), href=f"/decisoes?abrir={decision.id}", date=decision.decided_on.isoformat()
    )


def decisions_provider(builder: _Builder, db: Session, question: str, words: list[str]) -> None:
    picked: list[Decision] = []
    if words:
        candidates = db.scalars(select(Decision).where(or_(*[Decision.search_text.contains(w) for w in words])).limit(100)).all()
        scored = [(sum(1 for w in words if contains_term(d.search_text, w)), d.decided_on, d) for d in candidates]
        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
        picked = [d for score, _, d in scored if score][:MAX_DECISIONS]
    if not picked and any(hint in normalize(question) for hint in DECISION_HINTS):
        # "Quais decisões eu tomei?" sem palavra-chave em comum: as mais recentes.
        picked = list(db.scalars(select(Decision).order_by(Decision.decided_on.desc()).limit(MAX_DECISIONS)))
    for decision in picked:
        render_decision(builder, db, decision.id)


register_source("decision", "Decisão", Decision, _decision_texts, _describe_decision)
register_backlink_source("decision", "Decisão", _decision_backlink)
register_fact_renderer("decision", render_decision)
register_context_provider(decisions_provider)
