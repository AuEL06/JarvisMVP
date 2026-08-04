from pathlib import Path

import pytest

from app import database


def test_database_dir_prefers_explicit_override(monkeypatch, tmp_path):
    configured_dir = tmp_path / "configured"
    monkeypatch.setenv("JARVIS_DB_DIR", str(configured_dir))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "local"))
    monkeypatch.setenv("APPDATA", str(tmp_path / "roaming"))

    assert database.resolve_database_dir() == configured_dir


@pytest.mark.parametrize("environment_name", ["LOCALAPPDATA", "APPDATA"])
def test_database_dir_uses_available_appdata(monkeypatch, tmp_path, environment_name):
    app_data_dir = tmp_path / environment_name.lower()
    monkeypatch.delenv("JARVIS_DB_DIR", raising=False)
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    monkeypatch.delenv("APPDATA", raising=False)
    monkeypatch.setenv(environment_name, str(app_data_dir))

    resolved = database.resolve_database_dir()

    assert resolved == app_data_dir / "JarvisMVP" / "data"
    assert resolved.drive.lower() != "d:"


def test_database_dir_falls_back_to_home(monkeypatch, tmp_path):
    monkeypatch.delenv("JARVIS_DB_DIR", raising=False)
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    monkeypatch.delenv("APPDATA", raising=False)
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path))

    resolved = database.resolve_database_dir()

    assert resolved == tmp_path / "JarvisMVP" / "data"
    assert resolved.drive.lower() != "d:"
