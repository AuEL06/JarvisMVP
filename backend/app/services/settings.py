from datetime import datetime
from typing import Any, Dict, Optional

from ..database import get_connection

DEFAULT_SETTINGS = {
    "ollama_url": "http://localhost:11434",
    "vision_model": "qwen3-vl:8b-instruct",
    "text_model": "qwen2.5:7b",
    "screenshot_enabled": "false",
    "screenshot_interval": "15",
    "auto_start": "true",
    "chat_provider": "auto",
    "kimi_api_key": "",
}

ALLOWED_KEYS = set(DEFAULT_SETTINGS.keys())

SENSITIVE_KEYS = {"kimi_api_key"}


def _serialize(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def _deserialize_bool(value: Optional[str]) -> bool:
    if value is None:
        return False
    return value.lower() in ("true", "1", "yes", "on")


def get_setting(key: str, default: Optional[str] = None) -> str:
    if key not in ALLOWED_KEYS:
        raise ValueError(f"Unknown setting key: {key}")
    with get_connection() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else (default if default is not None else DEFAULT_SETTINGS[key])


def set_setting(key: str, value: Any):
    if key not in ALLOWED_KEYS:
        raise ValueError(f"Unknown setting key: {key}")
    now = datetime.now().isoformat()
    with get_connection() as conn:
        conn.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            (key, _serialize(value), now),
        )


def get_all_settings() -> Dict[str, Any]:
    settings = {k: v for k, v in DEFAULT_SETTINGS.items()}
    with get_connection() as conn:
        placeholders = ",".join("?" * len(ALLOWED_KEYS))
        rows = conn.execute(
            f"SELECT key, value FROM settings WHERE key IN ({placeholders})",
            tuple(ALLOWED_KEYS),
        ).fetchall()
    for row in rows:
        settings[row["key"]] = row["value"]
    return {
        "ollama_url": settings["ollama_url"],
        "vision_model": settings["vision_model"],
        "text_model": settings["text_model"],
        "screenshot_enabled": _deserialize_bool(settings["screenshot_enabled"]),
        "screenshot_interval": int(settings["screenshot_interval"]),
        "auto_start": _deserialize_bool(settings["auto_start"]),
        "chat_provider": settings["chat_provider"],
        "kimi_api_key_configured": bool(settings.get("kimi_api_key", "")),
    }


def update_settings(payload: Dict[str, Any]) -> Dict[str, Any]:
    for key, value in payload.items():
        if key in ALLOWED_KEYS and value is not None:
            set_setting(key, value)
    return get_all_settings()


def init_settings():
    for key, value in DEFAULT_SETTINGS.items():
        with get_connection() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                (key, value, datetime.now().isoformat()),
            )
