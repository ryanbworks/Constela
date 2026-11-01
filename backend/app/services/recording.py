"""A decisão de criar memória pertence ao servidor, não ao classificador da IA."""

import re

from app.services.text import normalize

NO_MEMORY = re.compile(r"\b(?:sem (?:criar |gerar )?(?:uma )?memoria|nao (?:crie|criar|gere|gerar|salve|salvar) (?:uma |como )?memoria|nao (?:quero|preciso|precisa|deve|e para)\b[^.!?\n]{0,60}\bmemoria|(?:so|somente|apenas) (?:no |o )?perfil)\b")
MEMORY_REQUEST = re.compile(r"\b(?:registre|registrar|salve|salvar|guarde|guardar|crie|criar)\s+(?:(?:isso|isto|esse relato|este relato)\s+)?(?:(?:como|uma|a)\s+){0,2}memoria\b")
# Evidência de um acontecimento vivido. "Ela gosta", "descobri que gosta" e
# datas de aniversário não passam por esta regra só por o modelo marcar is_event.
LIVED_EVENT = re.compile(r"\b(?:conheci|almocei|jantamos|jantei|viajei|viajamos|visitamos|visitei|encontrei|encontramos|passeamos|passeei|fomos|fui|comemoramos|comemorei)\b")


def should_save_memory(text: str, mode: str = "profile") -> bool:
    normalized = normalize(text)
    if NO_MEMORY.search(normalized) or mode == "profile":
        return False
    if mode == "memory":
        return True
    if MEMORY_REQUEST.search(normalized):
        return True
    return any(not re.search(r"\b(?:nao|nunca)\s+$", normalized[:m.start()]) for m in LIVED_EVENT.finditer(normalized))
