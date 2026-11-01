"""Modelos ORM. Importar este pacote registra todas as tabelas em ``Base.metadata``."""

from app.models.ai import AppSetting, Conflict, Conversation, Extraction, Message
from app.models.brain import NOTE_KINDS, JournalEntry, Link, Note
from app.models.embedding import Embedding
from app.models.inbox import InboxItem
from app.models.entity import Attribute, Entity, Person
from app.models.gift import Gift
from app.models.memory import Memory, MemoryEntity, MemoryRevision
from app.models.relationship import RELATIONSHIP_TYPES, Relationship
from app.models.user import User, UserSession

__all__ = [
    "AppSetting",
    "Attribute",
    "Conflict",
    "Conversation",
    "Embedding",
    "Entity",
    "Extraction",
    "Gift",
    "InboxItem",
    "JournalEntry",
    "Link",
    "Memory",
    "MemoryEntity",
    "MemoryRevision",
    "Message",
    "NOTE_KINDS",
    "Note",
    "Person",
    "RELATIONSHIP_TYPES",
    "Relationship",
    "User",
    "UserSession",
]
