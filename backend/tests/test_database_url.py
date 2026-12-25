"""Verify the driver chosen for Render and Docker without opening a connection."""
import sys
from pathlib import Path

import pytest
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


@pytest.mark.parametrize("scheme", ["postgres", "postgresql", "postgresql+psycopg"])
def test_database_driver(scheme):
    suffix = "://student:p%40ss@localhost:5432/testdb?sslmode=require"
    url = main.database_url(scheme + suffix)
    assert url == "postgresql+psycopg" + suffix
    assert make_url(url).get_driver_name() == "psycopg"


def test_no_silent_fallback(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    for value in ("", "invalid"):
        with pytest.raises(RuntimeError):
            main.database_url(value)
    assert main.database_url("sqlite:///local.db") == "sqlite:///local.db"
