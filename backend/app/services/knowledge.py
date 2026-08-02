import json
import re
from datetime import datetime
from typing import List, Optional

from ..database import get_connection


SLUG_RE = re.compile(r"^[\w\u4e00-\u9fa5\-]+$")


def validate_slug(slug: str) -> bool:
    return bool(SLUG_RE.match(slug)) and len(slug) <= 120


def list_knowledge(category: Optional[str] = None, limit: int = 100) -> List[dict]:
    with get_connection() as conn:
        if category:
            rows = conn.execute(
                "SELECT * FROM knowledge WHERE category = ? ORDER BY updated_at DESC LIMIT ?",
                (category, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM knowledge ORDER BY updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
    return [dict(row) for row in rows]


def get_knowledge(slug: str) -> Optional[dict]:
    if not validate_slug(slug):
        raise ValueError("Invalid slug format")
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM knowledge WHERE slug = ?", (slug,)).fetchone()
    return dict(row) if row else None


def save_knowledge(
    slug: str,
    title: str,
    category: str = "",
    summary: str = "",
    content: str = "",
    tags: Optional[List[str]] = None,
) -> dict:
    if not validate_slug(slug):
        raise ValueError("Invalid slug format")
    now = datetime.now().isoformat()
    tags_json = json.dumps(tags or [], ensure_ascii=False)
    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO knowledge (slug, title, category, summary, content, tags, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(slug) DO UPDATE SET
               title=excluded.title,
               category=excluded.category,
               summary=excluded.summary,
               content=excluded.content,
               tags=excluded.tags,
               updated_at=excluded.updated_at""",
            (slug, title, category, summary, content, tags_json, now, now),
        )
    return get_knowledge(slug)


def delete_knowledge(slug: str) -> bool:
    if not validate_slug(slug):
        raise ValueError("Invalid slug format")
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM knowledge WHERE slug = ?", (slug,))
    return cursor.rowcount > 0
