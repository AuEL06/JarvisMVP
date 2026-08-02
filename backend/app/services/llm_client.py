import os
import time
from typing import List, Optional

import requests

from .logs import emit_event


KIMI_BASE_URL = "https://api.moonshot.cn/v1"
DEFAULT_TEXT_MODEL = "moonshot-v1-8k"


def _record_failure(error: str) -> None:
    try:
        emit_event(
            "provider", "warning", "provider.failed", "Kimi request failed",
            details={"provider": "kimi", "error": error}, entity_ref="kimi",
        )
    except Exception:
        pass


def _sanitize_messages(messages: List[dict]) -> List[dict]:
    """过滤掉 Kimi API 不认识的字段（如 Ollama 的 images）"""
    clean = []
    for m in messages:
        clean.append({
            "role": m.get("role", "user"),
            "content": m.get("content", ""),
        })
    return clean


class KimiClient:
    def __init__(self, api_key: Optional[str] = None):
        self._api_key = api_key

    def _get_key(self) -> Optional[str]:
        key = self._api_key or os.environ.get("KIMI_API_KEY") or os.environ.get("JARVIS_KIMI_KEY")
        return key if key else None

    def set_key(self, api_key: str):
        self._api_key = api_key.strip() if api_key else None

    def is_configured(self) -> bool:
        return bool(self._get_key())

    def chat(
        self,
        messages: List[dict],
        model: Optional[str] = None,
        temperature: float = 0.7,
        timeout: int = 60,
    ):
        key = self._get_key()
        if not key:
            return {"error": "Kimi API key not configured"}
        url = f"{KIMI_BASE_URL}/chat/completions"
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model or DEFAULT_TEXT_MODEL,
            "messages": _sanitize_messages(messages),
            "temperature": temperature,
        }
        try:
            resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
            if not resp.ok:
                detail = resp.text[:500]
                error = f"Kimi API {resp.status_code}: {detail}"
                _record_failure(error)
                return {"error": error}
            data = resp.json()
            content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
            return {"content": content}
        except Exception as e:
            _record_failure(str(e))
            return {"error": str(e)}

    def probe(self, timeout: int = 8) -> dict:
        started = time.perf_counter()
        result = self.chat(
            [{"role": "user", "content": "Reply with exactly: OK"}],
            temperature=0,
            timeout=timeout,
        )
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        if "error" in result:
            return {"healthy": False, "latency_ms": None, "error": result["error"]}
        return {"healthy": True, "latency_ms": latency_ms, "error": None}
