"""Backups completos (banco + fotos) em arquivos .zip, e restauração.

O banco é copiado com a API de backup do SQLite, que gera uma cópia consistente
mesmo com a aplicação em uso. Ao restaurar, a conta e as sessões atuais são
preservadas, para que restaurar um backup antigo não tranque o usuário fora.
"""

from __future__ import annotations

import json
import re
import shutil
import sqlite3
import tempfile
import zipfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app import __version__
from app.config import get_settings
from app.database import engine

NAME_PATTERN = re.compile(r"^segundo-cerebro-\d{8}-\d{6}[a-z\-]*?(-\d+)?\.zip$")
PRESERVED_TABLES = ("users", "user_sessions")


class BackupError(ValueError):
    pass


@dataclass
class BackupInfo:
    name: str
    size: int
    created_at: datetime
    automatic: bool


def _require_sqlite() -> None:
    if not get_settings().is_sqlite:
        raise BackupError("Backups integrados só estão disponíveis com SQLite. Use as ferramentas do seu banco.")


def new_name(suffix: str = "") -> str:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    name = f"segundo-cerebro-{stamp}{suffix}.zip"
    # Evita sobrescrever um backup criado no mesmo segundo.
    counter = 1
    while (get_settings().backups_dir / name).exists():
        name = f"segundo-cerebro-{stamp}{suffix}-{counter}.zip"
        counter += 1
    return name


def backup_path(name: str) -> Path:
    if not NAME_PATTERN.match(name):
        raise BackupError("Nome de backup inválido.")
    path = get_settings().backups_dir / name
    if not path.is_file():
        raise BackupError("Backup não encontrado.")
    return path


def create_backup(suffix: str = "") -> BackupInfo:
    _require_sqlite()
    settings = get_settings()
    name = new_name(suffix)
    target = settings.backups_dir / name
    with tempfile.TemporaryDirectory() as tmp:
        db_copy = Path(tmp) / "brain.db"
        src = sqlite3.connect(settings.db_path)
        dst = sqlite3.connect(db_copy)
        try:
            src.backup(dst)
            revision = None
            try:
                revision = dst.execute("SELECT version_num FROM alembic_version").fetchone()
            except sqlite3.Error:
                pass
        finally:
            dst.close()
            src.close()
        manifest = {
            "app": "segundo-cerebro",
            "app_version": __version__,
            "schema_revision": revision[0] if revision else None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("manifest.json", json.dumps(manifest, indent=2))
            zf.write(db_copy, "brain.db")
            for photo in sorted(settings.photos_dir.glob("*")):
                if photo.is_file():
                    zf.write(photo, f"photos/{photo.name}")
    return backup_info(target)


def backup_info(path: Path) -> BackupInfo:
    stat = path.stat()
    return BackupInfo(
        name=path.name,
        size=stat.st_size,
        created_at=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc),
        automatic="-auto" in path.name,
    )


def list_backups() -> list[BackupInfo]:
    paths = [p for p in get_settings().backups_dir.glob("segundo-cerebro-*.zip") if p.is_file()]
    return sorted((backup_info(p) for p in paths), key=lambda b: b.created_at, reverse=True)


def delete_backup(name: str) -> None:
    backup_path(name).unlink()


def prune_automatic(keep: int) -> None:
    autos = [b for b in list_backups() if b.automatic]
    for old in autos[keep:]:
        (get_settings().backups_dir / old.name).unlink(missing_ok=True)


def maybe_auto_backup() -> BackupInfo | None:
    """Cria um backup automático se o último tiver mais de ``SC_AUTO_BACKUP_HOURS`` horas."""
    settings = get_settings()
    if settings.auto_backup_hours <= 0 or not settings.is_sqlite or not settings.db_path.exists():
        return None
    latest = next(iter(list_backups()), None)
    if latest and datetime.now(timezone.utc) - latest.created_at < timedelta(hours=settings.auto_backup_hours):
        return None
    info = create_backup("-auto")
    prune_automatic(settings.auto_backup_keep)
    return info


def validate_zip(path: Path) -> zipfile.ZipFile:
    try:
        zf = zipfile.ZipFile(path)
    except zipfile.BadZipFile as exc:
        raise BackupError("O arquivo não é um backup válido (.zip).") from exc
    names = zf.namelist()
    if "brain.db" not in names or "manifest.json" not in names:
        zf.close()
        raise BackupError("O arquivo não é um backup do Segundo Cérebro.")
    total = sum(info.file_size for info in zf.infolist())
    if total > get_settings().max_backup_bytes * 4:
        zf.close()
        raise BackupError("Backup grande demais.")
    for name in names:
        if name not in ("brain.db", "manifest.json") and not re.match(r"^photos/[A-Za-z0-9_.\-]+$", name):
            zf.close()
            raise BackupError("O backup contém arquivos inesperados.")
    try:
        manifest = json.loads(zf.read("manifest.json"))
    except ValueError as exc:
        zf.close()
        raise BackupError("Manifesto do backup inválido.") from exc
    if manifest.get("app") != "segundo-cerebro":
        zf.close()
        raise BackupError("O arquivo não é um backup do Segundo Cérebro.")
    return zf


def restore_backup(path: Path) -> None:
    """Substitui o banco e as fotos pelo conteúdo do backup."""
    _require_sqlite()
    from app.migrate import run_migrations

    settings = get_settings()
    with validate_zip(path) as zf, tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        zf.extract("brain.db", tmp_dir)
        restored = tmp_dir / "brain.db"
        check = sqlite3.connect(restored)
        try:
            if check.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise BackupError("O banco dentro do backup está corrompido.")
        except sqlite3.DatabaseError as exc:
            raise BackupError("O banco dentro do backup está corrompido.") from exc
        finally:
            check.close()

        # Segurança: guarda o estado atual antes de sobrescrever.
        create_backup("-antes-restauracao")
        preserved = _read_tables(settings.db_path)

        engine.dispose()
        src = sqlite3.connect(restored)
        dst = sqlite3.connect(settings.db_path)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        engine.dispose()
        run_migrations()
        _write_tables(settings.db_path, preserved)

        # Fotos: substitui a pasta inteira.
        for photo in settings.photos_dir.glob("*"):
            if photo.is_file():
                photo.unlink()
        for name in zf.namelist():
            if name.startswith("photos/"):
                with zf.open(name) as src_file, open(settings.photos_dir / Path(name).name, "wb") as out:
                    shutil.copyfileobj(src_file, out)


def _read_tables(db_path: Path) -> dict[str, tuple[list[str], list[tuple]]]:
    conn = sqlite3.connect(db_path)
    try:
        result = {}
        for table in PRESERVED_TABLES:
            try:
                cursor = conn.execute(f"SELECT * FROM {table}")  # noqa: S608 - nomes fixos
            except sqlite3.Error:
                continue
            result[table] = ([c[0] for c in cursor.description], cursor.fetchall())
        return result
    finally:
        conn.close()


def _write_tables(db_path: Path, data: dict[str, tuple[list[str], list[tuple]]]) -> None:
    if not data.get("users", ([], []))[1]:
        return
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA foreign_keys=OFF")
        for table in reversed(PRESERVED_TABLES):
            conn.execute(f"DELETE FROM {table}")  # noqa: S608
        for table in PRESERVED_TABLES:
            if table not in data:
                continue
            columns, rows = data[table]
            placeholders = ", ".join("?" for _ in columns)
            conn.executemany(f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({placeholders})", rows)  # noqa: S608
        conn.commit()
    finally:
        conn.close()
