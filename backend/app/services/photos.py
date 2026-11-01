"""Armazenamento de fotos de pessoas, com validação do conteúdo real do arquivo."""

from __future__ import annotations

import secrets
from pathlib import Path

from app.config import get_settings

# Assinaturas ("magic bytes") dos formatos aceitos: não confiamos na extensão nem no Content-Type.
_SIGNATURES: list[tuple[bytes, int, str]] = [
    (b"\xff\xd8\xff", 0, "jpg"),
    (b"\x89PNG\r\n\x1a\n", 0, "png"),
    (b"GIF87a", 0, "gif"),
    (b"GIF89a", 0, "gif"),
]

MEDIA_TYPES = {"jpg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp"}


class InvalidPhoto(ValueError):
    pass


def detect_format(data: bytes) -> str | None:
    for signature, offset, ext in _SIGNATURES:
        if data[offset : offset + len(signature)] == signature:
            return ext
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def save_photo(person_id: str, data: bytes, previous: str | None) -> str:
    settings = get_settings()
    if not data:
        raise InvalidPhoto("Arquivo vazio.")
    if len(data) > settings.max_photo_bytes:
        raise InvalidPhoto(f"A foto deve ter no máximo {settings.max_photo_bytes // (1024 * 1024)} MB.")
    ext = detect_format(data)
    if ext is None:
        raise InvalidPhoto("Formato não suportado. Envie JPG, PNG, WEBP ou GIF.")
    filename = f"{person_id}_{secrets.token_hex(4)}.{ext}"
    (settings.photos_dir / filename).write_bytes(data)
    if previous:
        delete_photo(previous)
    return filename


def photo_path(filename: str) -> Path | None:
    photos_dir = get_settings().photos_dir.resolve()
    path = (photos_dir / filename).resolve()
    # Impede caminhos fora da pasta de fotos.
    if path.parent != photos_dir or not path.is_file():
        return None
    return path


def delete_photo(filename: str) -> None:
    path = photo_path(filename)
    if path:
        path.unlink(missing_ok=True)
