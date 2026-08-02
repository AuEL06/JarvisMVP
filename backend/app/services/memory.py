import json
from datetime import datetime
from typing import List, Optional

from ..database import get_connection


def save_chat_message(role: str, content: str, context: Optional[dict] = None):
    now = datetime.now().isoformat()
    with get_connection() as conn:
        conn.execute(
            "INSERT INTO chat_messages (role, content, context_json, created_at) VALUES (?, ?, ?, ?)",
            (role, content, json.dumps(context, ensure_ascii=False) if context else None, now),
        )


def get_recent_chat_messages(limit: int = 20) -> List[dict]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM chat_messages ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [dict(row) for row in rows][::-1]


def get_chat_messages_after(message_id: int, limit: int = 100) -> List[dict]:
    bounded_limit = max(1, min(int(limit), 200))
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM chat_messages WHERE id > ? ORDER BY id ASC LIMIT ?",
            (max(0, int(message_id)), bounded_limit),
        ).fetchall()
    return [dict(row) for row in rows]


def count_chat_messages_after(message_id: int) -> int:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS count FROM chat_messages WHERE id > ?",
            (max(0, int(message_id)),),
        ).fetchone()
    return int(row["count"])


def save_memory_fact(category: str, content: str, confidence: int = 70, source: Optional[str] = None):
    now = datetime.now().isoformat()
    with get_connection() as conn:
        conn.execute(
            "INSERT INTO memory_facts (category, content, confidence, source, created_at) VALUES (?, ?, ?, ?, ?)",
            (category, content, confidence, source, now),
        )


def get_memory_facts(category: Optional[str] = None, limit: int = 50) -> List[dict]:
    with get_connection() as conn:
        if category:
            rows = conn.execute(
                "SELECT * FROM memory_facts WHERE category = ? ORDER BY created_at DESC LIMIT ?",
                (category, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM memory_facts ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [dict(row) for row in rows]
