import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import database
from app import main
from app.services import evolution, logs
from app.services.live_data import LiveDataUnavailable


@pytest.fixture(autouse=True)
def isolated_log_state():
    if database.DB_PATH.exists():
        database.DB_PATH.unlink()
    database.init_db()
    evolution.init_evolution()
    yield


@pytest.fixture
def client():
    with TestClient(main.app) as test_client:
        yield test_client


def insert_native_records():
    now = "2026-07-31T12:00:00Z"
    with database.get_connection() as conn:
        conn.execute(
            "INSERT INTO chat_messages (role, content, context_json, created_at) VALUES (?, ?, ?, ?)",
            ("user", "deploy status", '{"channel":"ops"}', now),
        )
        conn.execute(
            """INSERT INTO screenshots
               (timestamp, image_path, window_title, process_name, vision_summary, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (now, "shot.png", "Console", "pwsh.exe", "Build succeeded", now),
        )
        conn.execute(
            """INSERT INTO memory_facts
               (category, content, confidence, source, created_at) VALUES (?, ?, ?, ?, ?)""",
            ("preference", "Concise answers", 91, "chat", now),
        )
        revision_id = conn.execute(
            """INSERT INTO soul_revisions
               (created_at, provider, source_start_id, source_end_id, summary, old_hash,
                new_hash, status, old_content, new_content)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (now, "local", 1, 2, "Learned collaboration style", "old", "new", "applied", "a", "b"),
        ).lastrowid
        conn.execute(
            """INSERT INTO evolution_runs
               (revision_id, source_start_id, source_end_id, provider, output_json,
                status, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (revision_id, 1, 2, "local", "{}", "applied", now, now),
        )
        conn.execute(
            """INSERT INTO provider_health
               (provider, latency_ms, success_count, last_success_at, last_error, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            ("local", 42.5, 3, now, None, now),
        )
    logs.emit_event("system", "warning", "metrics.failed", "GPU unavailable")


def test_query_normalizes_every_declared_category_and_preserves_details():
    insert_native_records()

    page = logs.query_logs(limit=100)
    categories = {item.category for item in page.items}

    assert categories == {"chat", "screenshot", "memory", "soul", "evolution", "provider", "system"}
    chat = next(item for item in page.items if item.category == "chat")
    assert chat.source == "chat.user"
    assert chat.summary == "deploy status"
    assert chat.details == {"channel": "ops"}
    event = next(item for item in page.items if item.source == "metrics.failed")
    assert event.severity == "warning"
    assert event.timestamp.endswith("Z")


def test_filters_exclusive_cursor_and_invalid_cursor_api(client):
    for index in range(5):
        logs.emit_event(
            "provider",
            "warning" if index % 2 else "info",
            f"provider.event.{index}",
            f"Fallback marker {index}",
            details={"index": index},
        )

    first = client.get(
        "/api/logs",
        params={"category": "provider", "query": "fallback", "limit": 2},
    )
    assert first.status_code == 200
    first_payload = first.json()
    assert len(first_payload["items"]) == 2
    assert first_payload["next_cursor"]

    second = client.get(
        "/api/logs",
        params={
            "category": "provider",
            "query": "fallback",
            "limit": 2,
            "cursor": first_payload["next_cursor"],
        },
    )
    assert second.status_code == 200
    second_payload = second.json()
    assert len(second_payload["items"]) == 2
    assert {item["id"] for item in first_payload["items"]}.isdisjoint(
        item["id"] for item in second_payload["items"]
    )
    assert all(item["category"] == "provider" for item in second_payload["items"])
    assert client.get("/api/logs", params={"cursor": "not-a-cursor"}).status_code == 400


@pytest.mark.parametrize("format, suffix, content_type", [
    ("json", ".json", "application/json"),
    ("text", ".txt", "text/plain"),
])
def test_export_uses_identical_filters(client, format, suffix, content_type):
    logs.emit_event("system", "error", "weather.failed", "Needle weather failure")
    logs.emit_event("provider", "error", "provider.failed", "Needle provider failure")
    logs.emit_event("system", "info", "weather.ok", "Needle healthy weather")

    response = client.get(
        "/api/logs/export",
        params={"format": format, "category": "system", "severity": "error", "query": "needle"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith(content_type)
    assert response.headers["content-disposition"].endswith(f'jarvis-logs{suffix}"')
    if format == "json":
        items = response.json()
        assert [item["source"] for item in items] == ["weather.failed"]
    else:
        assert "weather.failed" in response.text
        assert "provider.failed" not in response.text
        assert "weather.ok" not in response.text


def test_retention_deletes_only_old_operational_events():
    reference = datetime(2026, 7, 31, tzinfo=timezone.utc)
    old = (reference - timedelta(days=91)).isoformat().replace("+00:00", "Z")
    fresh = (reference - timedelta(days=89)).isoformat().replace("+00:00", "Z")
    with database.get_connection() as conn:
        conn.execute(
            """INSERT INTO operational_events
               (category, severity, event_type, summary, created_at) VALUES (?, ?, ?, ?, ?)""",
            ("system", "info", "old.event", "old", old),
        )
        conn.execute(
            """INSERT INTO operational_events
               (category, severity, event_type, summary, created_at) VALUES (?, ?, ?, ?, ?)""",
            ("system", "info", "fresh.event", "fresh", fresh),
        )
        conn.execute(
            "INSERT INTO chat_messages (role, content, created_at) VALUES (?, ?, ?)",
            ("user", "historic chat", old),
        )
        conn.execute(
            """INSERT INTO soul_revisions
               (created_at, summary, old_hash, new_hash, status, old_content, new_content)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (old, "historic soul", "a", "b", "applied", "old", "new"),
        )

    assert logs.cleanup_operational_events(now=reference) == 1
    with database.get_connection() as conn:
        assert conn.execute("SELECT event_type FROM operational_events").fetchone()[0] == "fresh.event"
        assert conn.execute("SELECT COUNT(*) FROM chat_messages").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM soul_revisions").fetchone()[0] == 1


def test_required_backend_failures_are_persisted_and_queryable(client, monkeypatch):
    monkeypatch.setattr(main, "get_weather", lambda: (_ for _ in ()).throw(LiveDataUnavailable("offline")))
    monkeypatch.setattr(main, "get_news", lambda *_args: (_ for _ in ()).throw(LiveDataUnavailable("rss down")))
    assert client.get("/api/weather").status_code == 503
    assert client.get("/api/news", params={"scope": "world"}).status_code == 503

    monkeypatch.setattr(evolution, "get_chat_messages_after", lambda *_args: [{"id": 1}])
    monkeypatch.setattr(evolution, "_process_batch", lambda _rows: (_ for _ in ()).throw(RuntimeError("bad model")))
    assert evolution.run_evolution().state == "failed"

    monkeypatch.setattr(main, "_refresh_kimi_key", lambda: None)
    monkeypatch.setattr(main.kimi_client, "is_configured", lambda: True)
    monkeypatch.setattr(main.kimi_client, "chat", lambda _messages: {"error": "quota"})
    monkeypatch.setattr(main, "text_client", lambda: SimpleNamespace(chat=lambda _messages: {"content": "ok"}))
    monkeypatch.setattr(main, "build_chat_messages", lambda **_kwargs: [{"role": "user", "content": "hello"}])
    assert client.post("/chat", json={"message": "hello", "use_recent_screenshots": 0}).status_code == 200

    sources = {item.source for item in logs.query_logs(limit=100).items}
    assert {
        "weather.failed",
        "news.failed",
        "evolution.failed",
        "provider.fallback",
        "provider.selected",
    } <= sources


def test_event_ingest_validates_category_and_round_trips_details(client):
    response = client.post(
        "/api/events",
        json={
            "category": "system",
            "severity": "warning",
            "source": "metrics.failed",
            "summary": "PowerShell unavailable",
            "details": {"error": "spawn failed"},
            "entity_ref": "system-metrics",
        },
    )
    assert response.status_code == 201
    item = client.get("/api/logs", params={"query": "spawn failed"}).json()["items"][0]
    assert item["source"] == "metrics.failed"
    assert item["details"] == {"error": "spawn failed"}
    assert client.post(
        "/api/events",
        json={"category": "chat", "severity": "info", "source": "bad", "summary": "bad"},
    ).status_code == 422
