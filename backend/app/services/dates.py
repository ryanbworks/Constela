"""Interpretação determinística de datas em português.

O modelo de linguagem identifica *a expressão* de data ("ontem", "semana passada");
este módulo converte a expressão em uma data real usando a data local. Isso é mais
confiável que pedir ao modelo pequeno que faça aritmética de calendário.
"""

from __future__ import annotations

import re
from datetime import date, timedelta

from app.services.text import normalize

MONTHS = {
    "janeiro": 1, "jan": 1, "fevereiro": 2, "fev": 2, "marco": 3, "mar": 3,
    "abril": 4, "abr": 4, "maio": 5, "mai": 5, "junho": 6, "jun": 6,
    "julho": 7, "jul": 7, "agosto": 8, "ago": 8, "setembro": 9, "set": 9,
    "outubro": 10, "out": 10, "novembro": 11, "nov": 11, "dezembro": 12, "dez": 12,
}  # fmt: skip

WEEKDAYS = {
    "segunda": 0, "terca": 1, "quarta": 2, "quinta": 3, "sexta": 4, "sabado": 5, "domingo": 6,
}  # fmt: skip

NUMBER_WORDS = {
    "um": 1, "uma": 1, "dois": 2, "duas": 2, "tres": 3, "quatro": 4, "cinco": 5,
    "seis": 6, "sete": 7, "oito": 8, "nove": 9, "dez": 10, "quinze": 15, "vinte": 20,
}  # fmt: skip


def _shift_months(base: date, months: int) -> date:
    month_index = base.month - 1 + months
    year = base.year + month_index // 12
    month = month_index % 12 + 1
    for day in (base.day, 30, 29, 28):
        try:
            return date(year, month, day)
        except ValueError:
            continue
    raise ValueError("data inválida")  # pragma: no cover


def _safe_date(year: int, month: int, day: int) -> date | None:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _past_or_this_year(month: int, day: int, today: date) -> date | None:
    """Datas sem ano referem-se ao passado (memórias), então recua um ano se cair no futuro."""
    candidate = _safe_date(today.year, month, day)
    if candidate and candidate > today:
        candidate = _safe_date(today.year - 1, month, day)
    return candidate


def _to_int(token: str) -> int | None:
    if token.isdigit():
        return int(token)
    return NUMBER_WORDS.get(token)


def resolve_date(expression: str | None, today: date | None = None) -> date | None:
    """Converte uma expressão de data em ``date``. Retorna ``None`` se não reconhecer."""
    if not expression:
        return None
    today = today or date.today()
    text = normalize(expression)

    # Formatos absolutos.
    if m := re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", text):
        return _safe_date(int(m[1]), int(m[2]), int(m[3]))
    if m := re.search(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b", text):
        year = int(m[3])
        year += 2000 if year < 100 else 0
        return _safe_date(year, int(m[2]), int(m[1]))
    if m := re.search(r"\b(\d{1,2})[/.-](\d{1,2})\b", text):
        return _past_or_this_year(int(m[2]), int(m[1]), today)
    month_names = "|".join(sorted(MONTHS, key=len, reverse=True))
    if m := re.search(rf"\b(\d{{1,2}})\s*(?:de\s+)?({month_names})\b(?:\s*(?:de\s+)?(\d{{4}}))?", text):
        day, month = int(m[1]), MONTHS[m[2]]
        if m[3]:
            return _safe_date(int(m[3]), month, day)
        return _past_or_this_year(month, day, today)

    # Expressões relativas simples.
    if re.search(r"\banteontem\b", text):
        return today - timedelta(days=2)
    if re.search(r"\bontem\b", text):
        return today - timedelta(days=1)
    if re.search(r"\bamanha\b", text):
        return today + timedelta(days=1)
    if re.search(r"\b(hoje|agora|hj)\b", text):
        return today

    # "há 3 dias", "3 semanas atrás", "faz dois meses".
    unit_pattern = r"(dia|dias|semana|semanas|mes|meses|ano|anos)"
    m = re.search(rf"\b(?:ha|faz|fazem)\s+(\w+)\s+{unit_pattern}\b", text) or re.search(
        rf"\b(\w+)\s+{unit_pattern}\s+atras\b", text
    )
    if m and (amount := _to_int(m[1])) is not None:
        unit = m[2]
        if unit.startswith("dia"):
            return today - timedelta(days=amount)
        if unit.startswith("semana"):
            return today - timedelta(weeks=amount)
        if unit.startswith("mes"):
            return _shift_months(today, -amount)
        return _shift_months(today, -12 * amount)

    if re.search(r"\bsemana passada\b", text):
        return today - timedelta(days=7)
    if re.search(r"\bmes passado\b", text):
        return _shift_months(today, -1)
    if re.search(r"\bano passado\b", text):
        return _shift_months(today, -12)

    # "dia 15" → dia 15 deste mês (ou do mês anterior, se ainda não chegou).
    if m := re.search(r"\bdia\s+(\d{1,2})\b", text):
        candidate = _safe_date(today.year, today.month, int(m[1]))
        if candidate and candidate > today:
            prev = _shift_months(today.replace(day=1), -1)
            candidate = _safe_date(prev.year, prev.month, int(m[1]))
        return candidate

    # "na sexta", "segunda passada", "no sábado" → ocorrência mais recente no passado.
    if m := re.search(r"\b(segunda|terca|quarta|quinta|sexta|sabado|domingo)\b", text):
        delta = (today.weekday() - WEEKDAYS[m[1]]) % 7
        return today - timedelta(days=delta or 7)

    return None


def parse_iso(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None
