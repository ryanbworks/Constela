"""Repetição espaçada no estilo SM-2, com quatro respostas (como no Anki).

- **again** (errei): volta para hoje, ``reps`` zera, conta um lapso e a facilidade cai 0,20.
- **hard** (difícil): intervalo cresce pouco (×1,2), facilidade cai 0,15.
- **good** (bom): 1 dia, depois 3, depois intervalo × facilidade.
- **easy** (fácil): pula mais longe (×1,3 a mais) e a facilidade sobe 0,15.

A facilidade nunca fica abaixo de 1,3. Funções puras: recebem o estado e devolvem o próximo.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

MIN_EASE = 1.3
MAX_INTERVAL = 365 * 3


@dataclass(frozen=True)
class CardState:
    interval_days: int = 0
    ease: float = 2.5
    reps: int = 0
    lapses: int = 0


def schedule(state: CardState, grade: str, today: date) -> tuple[CardState, date]:
    """Próximo estado e a data de revisão depois de responder ``grade`` hoje."""
    if grade not in ("again", "hard", "good", "easy"):
        raise ValueError(f"resposta inválida: {grade}")
    ease = state.ease
    if grade == "again":
        new = CardState(interval_days=0, ease=max(MIN_EASE, ease - 0.2), reps=0, lapses=state.lapses + 1)
        return new, today
    previous = max(state.interval_days, 1)
    if grade == "hard":
        interval = 1 if state.reps == 0 else max(previous + 1, round(previous * 1.2))
        ease = max(MIN_EASE, ease - 0.15)
    elif grade == "good":
        interval = 1 if state.reps == 0 else 3 if state.reps == 1 else max(previous + 1, round(previous * ease))
    else:  # easy
        interval = 3 if state.reps == 0 else max(previous + 2, round(previous * ease * 1.3))
        ease = ease + 0.15
    interval = min(interval, MAX_INTERVAL)
    return CardState(interval_days=interval, ease=round(ease, 2), reps=state.reps + 1, lapses=state.lapses), today + timedelta(days=interval)


def preview(state: CardState, today: date) -> dict[str, int]:
    """Em quantos dias o card volta para cada resposta (para mostrar nos botões)."""
    return {grade: (schedule(state, grade, today)[1] - today).days for grade in ("again", "hard", "good", "easy")}
