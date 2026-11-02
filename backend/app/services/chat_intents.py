"""Triagem rápida da mensagem do chat, sem chamar a IA.

Um "oi" não precisa de busca no banco nem de classificação: vai direto para uma resposta
curta. Perguntas claras também pulam a classificação (nunca gravam nada). Só o resto, como
relatos e pedidos ("anota", "me lembra de…"), passa pelo classificador da IA.
"""

from __future__ import annotations

import re

from app.services.text import normalize

SMALL_TALK_WORDS = {
    "oi", "oie", "ola", "opa", "eai", "eae", "e", "ai", "salve", "hey", "hi", "hello", "fala",
    "bom", "boa", "dia", "tarde", "noite", "tudo", "bem", "bom?", "beleza", "blz", "suave",
    "como", "vai", "voce", "vc", "esta", "ta", "td", "contigo", "por", "ai?",
    "valeu", "obrigado", "obrigada", "brigado", "brigada", "obg", "vlw", "tmj", "muito",
    "ok", "okay", "certo", "show", "top", "legal", "massa", "perfeito", "otimo", "entendi",
    "tchau", "ate", "mais", "logo", "falou", "flw", "bjs", "abraco",
}
_LAUGH = re.compile(r"^(k{2,}|(ha){2,}h?|(he){2,}|(rs)+)$")
_REPEATED = re.compile(r"(.)\1{2,}")

# Pedidos para fazer algo: sempre passam pelo classificador, mesmo com "?" no fim
# ("pode anotar que a Marina gosta de café?").
# Só imperativo e infinitivo: "o que eu anotei?" continua sendo uma pergunta.
_STEMS = ("anot", "cri", "adicion", "registr", "salv", "guard", "marc", "cadastr", "agend", "coloc", "bot", "escrev", "inclu")
ACTION_VERBS = re.compile(
    r"\b(?:" + "|".join(_STEMS) + r")(?:a|e|ar|er|ir|ue|que|ua)\b|\b(?:marque|coloque|me lembr[ae]|lembr[ae]-me|lembrar)\b"
)
QUESTION_START = re.compile(
    r"^(quem|que|o que|oque|qual|quais|quando|onde|como|quanto|quantos|quantas|por que|porque|"
    r"pq|sera|me (diga|diz|fala|conta|conte|mostra|mostre|explica|recomenda|recomende|sugere|sugira|indica|indique|ajuda)|"
    r"sugira|sugere|recomende|recomenda|indique|indica|liste|lista|mostre|mostra|resuma|resume|"
    r"existe|tem alguem|tem algum|ja (registrei|anotei|falei|contei))\b"
)


def _word(token: str) -> str:
    return _REPEATED.sub(r"\1", token.strip("?!.,;:~ "))


def is_small_talk(text: str) -> bool:
    """Cumprimentos, agradecimentos e confirmações curtas ("oi", "bom dia!", "valeu")."""
    tokens = [t for t in normalize(text).replace("?", " ").replace("!", " ").split() if t]
    if not tokens or len(tokens) > 6:
        return False
    return all(_word(t) in SMALL_TALK_WORDS or _LAUGH.match(t) for t in tokens)


# Referência a alguém da conversa ("ela também…"): a mensagem é sobre uma pessoa.
REFERS_BACK = re.compile(
    r"\b(ela|ele|elas|eles|dela|dele|delas|deles|nela|nele|pra ela|pra ele|os dois|as duas|ambos|ambas|tambem|mesma|mesmo)\b"
)


def is_remark(text: str, mentions_someone: bool) -> bool:
    """Comentário solto, depois que a IA disse que não há nada a registrar.

    "Está incrível o projeto", "hoje choveu", "gostei da resposta": não é pergunta, não
    cita ninguém cadastrado, não se refere a alguém e não pede nada. Vai para a conversa,
    sem consultar os registros (consultar faria a IA tentar responder sobre alguém).
    """
    norm = normalize(text)
    return (bool(norm) and not mentions_someone and not is_plain_question(text)
            and not ACTION_VERBS.search(norm) and not REFERS_BACK.search(norm))


def is_plain_question(text: str) -> bool:
    """Pergunta ou pedido de consulta, sem pedido de registro."""
    norm = normalize(text)
    if not norm or ACTION_VERBS.search(norm):
        return False
    return text.strip().endswith("?") or QUESTION_START.match(norm) is not None
