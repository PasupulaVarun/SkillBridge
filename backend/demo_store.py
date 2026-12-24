"""Short-lived, isolated demo databases for the single-process Render service."""
import secrets
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Lock

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

PREFIX = "sb.demo."
_lock = Lock()
_sessions = {}
_LIMIT = 48


def bearer(authorization):
    scheme, _, token = (authorization or "").partition(" ")
    return token.strip() if scheme.lower() == "bearer" else ""


def release(token):
    with _lock:
        row = _sessions.pop(token, None)
    if row:
        row[0].dispose()
        row[1].cleanup()


def open_session(token):
    with _lock:
        row = _sessions.get(token)
        if not row or row[2] <= datetime.now(timezone.utc):
            raise HTTPException(401, "Demo expired. Start a new demo.")
        return Session(row[0], info={"demo": True}, autoflush=False)


def create(metadata, populate, role):
    now = datetime.now(timezone.utc)
    with _lock:
        expired = [k for k, value in _sessions.items() if value[2] <= now]
    for key in expired:
        release(key)
    token = PREFIX + secrets.token_urlsafe(36)
    expires = now + timedelta(minutes=30)
    with _lock:
        if len(_sessions) >= _LIMIT:
            raise HTTPException(503, "Demo capacity reached. Please try again later.")
        folder = tempfile.TemporaryDirectory(prefix="sb-demo-")
        engine = create_engine("sqlite:///" + str(Path(folder.name) / "preview.sqlite"),
                               connect_args={"check_same_thread": False}, poolclass=NullPool)
        _sessions[token] = engine, folder, expires
    try:
        tables = [t for t in metadata.sorted_tables if t.name != "semantic_documents"]
        metadata.create_all(engine, tables=tables)
        with open_session(token) as session:
            user = populate(session, role, token, expires.isoformat())
        return {"user": user, "token": token, "expires_at": expires.isoformat()}
    except Exception:
        release(token)
        raise
