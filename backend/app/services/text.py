"""Utilidades de texto: normalização para busca e comparação."""

from __future__ import annotations

import re
import unicodedata

_WS = re.compile(r"\s+")
_WORD = re.compile(r"[a-z0-9]+")

# Palavras muito comuns ignoradas na busca por palavras-chave.
STOPWORDS = frozenset(
    """
    a o as os um uma uns umas de do da dos das no na nos nas em por para pra pro com sem
    e ou mas que se ja nao sim eu voce ele ela eles elas me te lhe meu minha seu sua
    isso isto aquilo esse essa este esta qual quais quem como quando onde porque sobre
    tem ter foi era sao ser estar esta estou sei saber gosta gostar algum alguma
    mais menos muito pouco ate ao aos tudo nada qualquer coisa coisas fala falar
    the and of to is
    """.split()
)


def normalize(text: str | None) -> str:
    """Minúsculas, sem acentos e com espaços colapsados."""
    if not text:
        return ""
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return _WS.sub(" ", stripped.lower()).strip()


def keywords(text: str, min_len: int = 3) -> list[str]:
    """Palavras relevantes de uma frase, sem repetição, na ordem em que aparecem."""
    seen: dict[str, None] = {}
    for word in _WORD.findall(normalize(text)):
        if len(word) >= min_len and word not in STOPWORDS:
            seen.setdefault(word, None)
    return list(seen)


def contains_term(haystack_normalized: str, term: str) -> bool:
    """Verifica se ``term`` aparece como palavra(s) inteira(s) no texto já normalizado."""
    needle = normalize(term)
    if not needle:
        return False
    return re.search(rf"(?<![a-z0-9]){re.escape(needle)}(?![a-z0-9])", haystack_normalized) is not None


def clip(text: str, limit: int) -> str:
    text = text.strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"
