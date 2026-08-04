import json
import re
from datetime import datetime, timedelta
from typing import List, Optional

from ..database import get_connection


DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def validate_date(date: str) -> bool:
    return bool(DATE_RE.match(date))


def list_reports(limit: int = 30) -> List[dict]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM reports ORDER BY date DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def get_report(date: str) -> Optional[dict]:
    if not validate_date(date):
        raise ValueError("Invalid date format")
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM reports WHERE date = ?", (date,)).fetchone()
    return dict(row) if row else None


def save_report(
    date: str,
    title: str,
    summary: str = "",
    tags: Optional[List[str]] = None,
    content: str = "",
) -> dict:
    if not validate_date(date):
        raise ValueError("Invalid date format")
    now = datetime.now().isoformat()
    tags_json = json.dumps(tags or [], ensure_ascii=False)
    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO reports (date, title, summary, tags, content, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(date) DO UPDATE SET
               title=excluded.title,
               summary=excluded.summary,
               tags=excluded.tags,
               content=excluded.content,
               updated_at=excluded.updated_at""",
            (date, title, summary, tags_json, content, now, now),
        )
    return get_report(date)


def generate_daily_report_text(ollama_client, date: Optional[str] = None) -> str:
    target = date or datetime.now().strftime("%Y-%m-%d")
    start = f"{target}T00:00:00"
    end = f"{target}T23:59:59"
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT vision_summary, window_title, process_name, timestamp FROM screenshots "
            "WHERE timestamp >= ? AND timestamp <= ? AND vision_summary IS NOT NULL "
            "ORDER BY timestamp",
            (start, end),
        ).fetchall()
        chat_rows = conn.execute(
            "SELECT role, content, created_at FROM chat_messages "
            "WHERE created_at >= ? AND created_at <= ? ORDER BY created_at",
            (start, end),
        ).fetchall()
    summaries = [r["vision_summary"] for r in rows if r["vision_summary"]]
    if not summaries and not chat_rows:
        return "当天没有可用数据生成日报。"

    prompt_parts = [f"请根据以下 {target} 的屏幕观察记录和聊天记录生成一份简洁的中文日报。"]
    if summaries:
        prompt_parts.append("屏幕观察：")
        prompt_parts.extend([f"- {s}" for s in summaries[:30]])
    if chat_rows:
        prompt_parts.append("聊天记录摘要：")
        prompt_parts.extend([f"- [{r['created_at']}] {r['role']}：{r['content'][:120]}" for r in chat_rows[:20]])
    prompt_parts.append("请输出：标题（一行）、摘要（2-3 句话）、3-5 个标签、以及详细内容。")
    return ollama_client.text_chat("\n".join(prompt_parts))
