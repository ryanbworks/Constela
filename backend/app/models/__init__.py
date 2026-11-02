"""Modelos ORM. Importar este pacote registra todas as tabelas em ``Base.metadata``."""

from app.models.ai import AppSetting, Conflict, Conversation, Extraction, Message
from app.models.brain import NOTE_KINDS, JournalEntry, Link, Note
from app.models.embedding import Embedding
from app.models.inbox import InboxItem
from app.models.entity import Attribute, Entity, Person
from app.models.gift import Gift
from app.models.growth import GOAL_STATUSES, HABIT_CADENCES, PROJECT_KINDS, PROJECT_STATUSES, Goal, Habit, HabitCheck, Project, Task
from app.models.memory import Memory, MemoryEntity, MemoryRevision
from app.models.reflection import OUTCOME_RATINGS, Decision, Review
from app.models.relationship import RELATIONSHIP_TYPES, Relationship
from app.models.study import BLOCK_STATUSES, CARD_GRADES, CARD_SOURCES, SESSION_SOURCES, CardReview, Flashcard, StudyBlock, StudySession, Subject
from app.models.user import User, UserSession

__all__ = [
    "AppSetting",
    "Attribute",
    "Conflict",
    "Conversation",
    "Decision",
    "Embedding",
    "Entity",
    "Extraction",
    "GOAL_STATUSES",
    "Gift",
    "Goal",
    "HABIT_CADENCES",
    "Habit",
    "HabitCheck",
    "InboxItem",
    "JournalEntry",
    "Link",
    "Memory",
    "MemoryEntity",
    "MemoryRevision",
    "Message",
    "NOTE_KINDS",
    "OUTCOME_RATINGS",
    "Note",
    "PROJECT_KINDS",
    "PROJECT_STATUSES",
    "Person",
    "Project",
    "RELATIONSHIP_TYPES",
    "Relationship",
    "Review",
    "CARD_GRADES",
    "CARD_SOURCES",
    "CardReview",
    "Flashcard",
    "SESSION_SOURCES",
    "StudyBlock",
    "StudySession",
    "BLOCK_STATUSES",
    "Subject",
    "Task",
    "User",
    "UserSession",
]
