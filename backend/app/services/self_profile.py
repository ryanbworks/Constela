"""Perfil "Eu": quem é o dono do Constela (missão, valores, forças, áreas da vida).

Fica em ``app_settings`` (um único registro). Serve de contexto para a pergunta do
dia do diário, para as revisões e para perguntas em primeira pessoa no chat.
"""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.models import AppSetting

SETTINGS_KEY = "self_profile"
SUGGESTED_LIFE_AREAS = [
    "Saúde", "Carreira", "Finanças", "Relacionamentos", "Família",
    "Amizades", "Aprendizado", "Lazer", "Espiritualidade", "Casa",
]  # fmt: skip


def _clean_list(values: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for value in values:
        value = " ".join(str(value).split())[:120]
        if value and value.lower() not in seen:
            seen[value.lower()] = value
    return list(seen.values())[:30]


class SelfProfile(BaseModel):
    display_name: str = Field("", max_length=100)
    about: str = Field("", max_length=4000)
    mission: str = Field("", max_length=1000)
    values: list[str] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    growth_areas: list[str] = Field(default_factory=list)
    life_areas: list[str] = Field(default_factory=list)

    @field_validator("values", "strengths", "growth_areas", "life_areas")
    @classmethod
    def _lists(cls, value: list[str]) -> list[str]:
        return _clean_list(value)

    @field_validator("display_name", "about", "mission")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()

    @property
    def is_empty(self) -> bool:
        return not any([self.about, self.mission, self.values, self.strengths, self.growth_areas, self.life_areas])


def get_self_profile(db: Session) -> SelfProfile:
    row = db.get(AppSetting, SETTINGS_KEY)
    if row and isinstance(row.value, dict):
        try:
            return SelfProfile(**row.value)
        except ValueError:
            pass
    return SelfProfile()


def save_self_profile(db: Session, profile: SelfProfile) -> SelfProfile:
    row = db.get(AppSetting, SETTINGS_KEY)
    data = profile.model_dump()
    if row:
        row.value = data
    else:
        db.add(AppSetting(key=SETTINGS_KEY, value=data))
    db.commit()
    return profile


def profile_lines(profile: SelfProfile) -> list[str]:
    """Frases curtas do perfil, para o contexto da IA (vazias são omitidas)."""
    lines = []
    if profile.mission:
        lines.append(f"Missão do usuário: {profile.mission}")
    if profile.values:
        lines.append(f"Valores do usuário: {', '.join(profile.values)}")
    if profile.strengths:
        lines.append(f"Pontos fortes do usuário: {', '.join(profile.strengths)}")
    if profile.growth_areas:
        lines.append(f"Pontos que o usuário quer desenvolver: {', '.join(profile.growth_areas)}")
    if profile.life_areas:
        lines.append(f"Áreas da vida que o usuário acompanha: {', '.join(profile.life_areas)}")
    if profile.about:
        lines.append(f"Sobre o usuário: {profile.about[:600]}")
    return lines
