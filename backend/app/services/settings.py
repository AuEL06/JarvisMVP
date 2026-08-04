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
    "chat_provider": "external",
    "external_api_protocol": "openai",
    "external_api_url": "https://api.openai.com/v1",
    "external_api_model": "gpt-5-mini",
    "external_api_key": "",
    # Legacy key retained only so existing Kimi installations can migrate once.
    "kimi_api_key": "",
}

ALLOWED_KEYS = set(DEFAULT_SETTINGS.keys())

SENSITIVE_KEYS = {"external_api_key", "kimi_api_key"}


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
        "external_api_protocol": settings["external_api_protocol"],
        "external_api_url": settings["external_api_url"],
        "external_api_model": settings["external_api_model"],
        "external_api_key_configured": bool(settings.get("external_api_key", "")),
    }


def update_settings(payload: Dict[str, Any]) -> Dict[str, Any]:
    if "kimi_api_key" in payload and "external_api_key" not in payload:
        payload = {
            **payload,
            "external_api_protocol": "openai",
            "external_api_url": "https://api.moonshot.cn/v1",
            "external_api_model": "moonshot-v1-8k",
            "external_api_key": payload["kimi_api_key"],
        }
    for key, value in payload.items():
        if key in ALLOWED_KEYS and value is not None:
            set_setting(key, value)
    if "external_api_key" in payload or "kimi_api_key" in payload:
        set_setting("kimi_api_key", "")
    return get_all_settings()


def init_settings():
    for key, value in DEFAULT_SETTINGS.items():
        with get_connection() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                (key, value, datetime.now().isoformat()),
            )
    _migrate_legacy_provider_settings()


def _migrate_legacy_provider_settings() -> None:
    provider = get_setting("chat_provider")
    if provider in ("auto", "kimi"):
        set_setting("chat_provider", "external")
    elif provider == "ollama":
        set_setting("chat_provider", "local")

    legacy_key = get_setting("kimi_api_key", "").strip()
    if legacy_key and not get_setting("external_api_key", "").strip():
        set_setting("external_api_protocol", "openai")
        set_setting("external_api_url", "https://api.moonshot.cn/v1")
        set_setting("external_api_model", "moonshot-v1-8k")
        set_setting("external_api_key", legacy_key)
        set_setting("kimi_api_key", "")

    if (
        get_setting("text_model") == "qwen3-vl:8b-instruct"
        and get_setting("vision_model") == "qwen3-vl:8b-instruct"
    ):
        set_setting("text_model", DEFAULT_SETTINGS["text_model"])
