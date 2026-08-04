from __future__ import annotations

import base64
import json
from datetime import datetime, timedelta, timezone
from typing import Literal

from pydantic import BaseModel, Field

from ..database import get_connection


Category = Literal["chat", "screenshot", "memory", "soul", "evolution", "provider", "system"]
Severity = Literal["info", "warning", "error"]


class LogEntry(BaseModel):
    id: str
    category: Category
    severity: Severity
    timestamp: str
    source: str
    summary: str
    details: dict | None = None
    entity_ref: str | None = None


class LogPage(BaseModel):
    items: list[LogEntry] = Field(default_factory=list)
    next_cursor: str | None = None


class OperationalEvent(BaseModel):
    category: Literal["evolution", "provider", "system"]
    severity: Severity
    source: str = Field(min_length=1, max_length=120)
    summary: str = Field(min_length=1, max_length=1000)
    details: dict | None = None
    entity_ref: str | None = Field(default=None, max_length=300)


class InvalidLogCursor(ValueError):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def emit_event(
    category: Category,
    severity: Severity,
    source: str,
    summary: str,
    *,
    details: dict | None = None,
    entity_ref: str | None = None,
) -> int:
    payload = json.dumps(details, ensure_ascii=False, separators=(",", ":")) if details else None
    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO operational_events
               (category, severity, event_type, summary, details_json, entity_ref, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (category, severity, source, summary, payload, entity_ref, _now()),
        )
        return int(cursor.lastrowid)


def cleanup_operational_events(days: int = 90, *, now: datetime | None = None) -> int:
    reference = now or datetime.now(timezone.utc)
    cutoff = (reference - timedelta(days=days)).isoformat().replace("+00:00", "Z")
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM operational_events WHERE created_at < ?", (cutoff,))
        return max(0, cursor.rowcount)


def _decode_details(value: str | None) -> dict | None:
    if not value:
        return None
    try:
        decoded = json.loads(value)
        return decoded if isinstance(decoded, dict) else {"value": decoded}
    except (TypeError, json.JSONDecodeError):
        return {"raw": value}


def _native_entries() -> list[LogEntry]:
    with get_connection() as conn:
        chats = conn.execute("SELECT * FROM chat_messages").fetchall()
        screenshots = conn.execute("SELECT * FROM screenshots").fetchall()
        memories = conn.execute("SELECT * FROM memory_facts").fetchall()
        revisions = conn.execute("SELECT * FROM soul_revisions").fetchall()
        runs = conn.execute("SELECT * FROM evolution_runs").fetchall()
        providers = conn.execute("SELECT * FROM provider_health").fetchall()
        events = conn.execute("SELECT * FROM operational_events").fetchall()
    entries = [_chat_entry(row) for row in chats]
    entries.extend(_screenshot_entry(row) for row in screenshots)
    entries.extend(_memory_entry(row) for row in memories)
    entries.extend(_revision_entry(row) for row in revisions)
    entries.extend(_run_entry(row) for row in runs)
    entries.extend(_provider_entry(row) for row in providers)
    entries.extend(_event_entry(row) for row in events)
    return entries


def _chat_entry(row) -> LogEntry:
    return LogEntry(
        id=f"chat:{row['id']}", category="chat", severity="info",
        timestamp=row["created_at"], source=f"chat.{row['role']}", summary=row["content"],
        details=_decode_details(row["context_json"]), entity_ref=str(row["id"]),
    )


def _screenshot_entry(row) -> LogEntry:
    summary = row["vision_summary"] or row["window_title"] or "Screenshot captured"
    details = {key: row[key] for key in ("image_path", "window_title", "process_name") if row[key]}
    return LogEntry(
        id=f"screenshot:{row['id']}", category="screenshot", severity="info",
        timestamp=row["timestamp"], source="screenshot.capture", summary=summary,
        details=details or None, entity_ref=str(row["id"]),
    )


def _memory_entry(row) -> LogEntry:
    return LogEntry(
        id=f"memory:{row['id']}", category="memory", severity="info",
        timestamp=row["created_at"], source=f"memory.{row['category']}", summary=row["content"],
        details={"confidence": row["confidence"], "origin": row["source"]}, entity_ref=str(row["id"]),
    )


def _revision_entry(row) -> LogEntry:
    severity: Severity = "error" if row["status"] == "failed" else "info"
    details = {
        "status": row["status"], "provider": row["provider"],
        "source_start_id": row["source_start_id"], "source_end_id": row["source_end_id"],
        "old_hash": row["old_hash"], "new_hash": row["new_hash"],
    }
    return LogEntry(
        id=f"soul:{row['id']}", category="soul", severity=severity,
        timestamp=row["created_at"], source="soul.revision", summary=row["summary"],
        details=details, entity_ref=str(row["id"]),
    )


def _run_entry(row) -> LogEntry:
    severity: Severity = "error" if row["status"] == "failed" else "info"
    return LogEntry(
        id=f"evolution:{row['id']}", category="evolution", severity=severity,
        timestamp=row["created_at"], source="evolution.run",
        summary=f"Evolution run {row['status']}",
        details={"status": row["status"], "provider": row["provider"],
                 "source_start_id": row["source_start_id"], "source_end_id": row["source_end_id"]},
        entity_ref=str(row["revision_id"]),
    )


def _provider_entry(row) -> LogEntry:
    severity: Severity = "warning" if row["last_error"] else "info"
    summary = row["last_error"] or f"{row['provider']} provider is healthy"
    return LogEntry(
        id=f"provider:{row['provider']}", category="provider", severity=severity,
        timestamp=row["updated_at"], source="provider.health", summary=summary,
        details={"latency_ms": row["latency_ms"], "success_count": row["success_count"],
                 "last_success_at": row["last_success_at"]}, entity_ref=row["provider"],
    )


def _event_entry(row) -> LogEntry:
    return LogEntry(
        id=f"event:{row['id']}", category=row["category"], severity=row["severity"],
        timestamp=row["created_at"], source=row["event_type"], summary=row["summary"],
        details=_decode_details(row["details_json"]), entity_ref=row["entity_ref"],
    )


def _cursor(entry: LogEntry) -> str:
    raw = f"{entry.timestamp}|{entry.category}|{entry.id}".encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _decode_cursor(cursor: str) -> tuple[str, str, str]:
    try:
        padding = "=" * (-len(cursor) % 4)
        raw = base64.b64decode(cursor + padding, altchars=b"-_", validate=True).decode("utf-8")
        timestamp, category, entry_id = raw.split("|", 2)
        if not timestamp or category not in Category.__args__ or ":" not in entry_id:
            raise ValueError
        datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
        return timestamp, category, entry_id
    except (UnicodeDecodeError, ValueError) as error:
        raise InvalidLogCursor("Invalid log cursor") from error


def _matches(entry: LogEntry, category: str | None, severity: str | None, query: str | None) -> bool:
    if category and entry.category != category:
        return False
    if severity and entry.severity != severity:
        return False
    if not query:
        return True
    needle = query.casefold()
    haystack = " ".join((entry.source, entry.summary, entry.entity_ref or "", json.dumps(entry.details or {}, ensure_ascii=False)))
    return needle in haystack.casefold()


def query_logs(
    *, category: str | None = None, severity: str | None = None,
    query: str | None = None, cursor: str | None = None, limit: int = 50,
) -> LogPage:
    entries = [entry for entry in _native_entries() if _matches(entry, category, severity, query)]
    entries.sort(key=lambda item: (item.timestamp, item.category, item.id), reverse=True)
    if cursor:
        boundary = _decode_cursor(cursor)
        entries = [item for item in entries if (item.timestamp, item.category, item.id) < boundary]
    page = entries[:limit]
    next_cursor = _cursor(page[-1]) if len(entries) > limit else None
    return LogPage(items=page, next_cursor=next_cursor)


def export_logs(
    *, format: Literal["json", "text"], category: str | None = None,
    severity: str | None = None, query: str | None = None,
) -> tuple[str, str]:
    page = query_logs(category=category, severity=severity, query=query, limit=2_147_483_647)
    if format == "json":
        return json.dumps([item.model_dump(mode="json") for item in page.items], ensure_ascii=False, indent=2), "application/json"
    lines = [
        f"{item.timestamp}\t{item.severity.upper()}\t{item.category}\t{item.source}\t{item.summary}"
        for item in page.items
    ]
    return "\n".join(lines) + ("\n" if lines else ""), "text/plain; charset=utf-8"
