"""Corrige categorias evidentes sem transformar opiniões em fatos."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.services.text import normalize

UNCERTAIN = re.compile(r"\b(parece|talvez|acho que|aparentemente|possivelmente|pode ser que|suspeito que)\b")
CARE = re.compile(r"\b(intoleran\w*|alerg\w*|restric\w* alimentar\w*|celiac\w*|nao pode consumir)\b")
AFFECTION = re.compile(r"\b(gosta\w* de mim|gostar de mim|interessad[ao] em mim|afim de mim|a fim de mim)\b")
LIKE = re.compile(r"^(?:gosta|gostar|adora|ama|curte|aprecia)\s+(?:(?:muito|bastante)\s+)?(?:de\s+)?(.+)$", re.I)
DISLIKE = re.compile(r"^(?:não gosta|nao gosta|não gostar|nao gostar|odeia|detesta)\s+(?:de\s+)?(.+)$", re.I)


@dataclass
class ClassifiedAttribute:
    kind: str
    value: str
    status: str


def classify_attribute(kind: str, value: str, status: str = "confirmed") -> ClassifiedAttribute:
    value = value.strip()
    norm = normalize(value)
    uncertain = bool(UNCERTAIN.search(norm))
    if uncertain:
        status = "interpretation"
    if CARE.search(norm):
        kind = "care"
    elif AFFECTION.search(norm):
        kind = "other"
    elif kind == "trait" and re.match(r"^(?:proxim[ao]s?|amig[ao]s?|irm[ao]s?|namorad[ao]s?)(?:\s|$)", norm):
        kind = "other"
    elif kind in {"trait", "other", "like", "dislike"}:
        dislike, like = DISLIKE.match(value), LIKE.match(value)
        if dislike:
            kind, value = "dislike", dislike.group(1).strip()
        elif like:
            kind, value = "like", like.group(1).strip()
        elif uncertain and kind == "trait":
            kind = "other"
    return ClassifiedAttribute(kind, value, status)
