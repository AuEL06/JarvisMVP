import json
import time
from collections.abc import Iterator
from typing import Literal, Optional
from urllib.parse import urlparse

import requests


ExternalProtocol = Literal["openai", "anthropic"]


PROVIDER_HOSTS = (
    ("moonshot", "Moonshot AI"),
    ("openai.com", "OpenAI"),
    ("anthropic.com", "Anthropic"),
    ("deepseek.com", "DeepSeek"),
    ("dashscope.aliyuncs.com", "Alibaba Cloud Bailian"),
    ("openrouter.ai", "OpenRouter"),
    ("groq.com", "Groq"),
    ("mistral.ai", "Mistral AI"),
    ("siliconflow", "SiliconFlow"),
    ("googleapis.com", "Google Gemini"),
)

# Used only when a recognized provider explicitly does not implement model listing.
# The live API response remains the source of truth whenever it is available.
PROVIDER_CATALOGS = {
    "Moonshot AI": [
        "kimi-k2.5",
        "kimi-k2.6",
        "kimi-k2.7-code",
        "kimi-k2.7-code-highspeed",
        "kimi-k3",
        "moonshot-v1-8k",
        "moonshot-v1-8k-vision-preview",
        "moonshot-v1-32k",
        "moonshot-v1-32k-vision-preview",
        "moonshot-v1-128k",
        "moonshot-v1-128k-vision-preview",
        "moonshot-v1-auto",
    ],
    "DeepSeek": ["deepseek-chat", "deepseek-reasoner"],
}


class ExternalApiError(RuntimeError):
    pass


def _clean_messages(messages: list[dict]) -> list[dict[str, str]]:
    return [
        {
            "role": str(message.get("role", "user")),
            "content": str(message.get("content", "")),
        }
        for message in messages
    ]


def _safe_error(response, api_key: str) -> str:
    message = "request failed"
    try:
        body = response.json()
        error = body.get("error", body) if isinstance(body, dict) else body
        if isinstance(error, dict):
            message = str(error.get("message") or error.get("type") or message)
        elif error:
            message = str(error)
    except Exception:
        pass
    if api_key:
        message = message.replace(api_key, "[redacted]")
    return f"External API returned HTTP {response.status_code}: {message[:300]}"


def identify_provider(base_url: str, protocol: ExternalProtocol) -> str:
    host = (urlparse(base_url).hostname or "").lower()
    for marker, provider in PROVIDER_HOSTS:
        if marker in host:
            return provider
    return "Anthropic-compatible service" if protocol == "anthropic" else "OpenAI-compatible service"


def _model_ids(body: object) -> list[str]:
    data = body.get("data") if isinstance(body, dict) else None
    if data is None and isinstance(body, dict):
        data = body.get("models")
    if not isinstance(data, list):
        return []
    models = []
    for item in data:
        model_id = item.get("id") or item.get("name") if isinstance(item, dict) else item
        if isinstance(model_id, str) and model_id.strip():
            models.append(model_id.strip())
    return sorted(set(models), key=str.casefold)


def _sse_payloads(response) -> Iterator[str]:
    data_lines: list[str] = []
    # Some providers omit a charset on text/event-stream. requests then decodes
    # with ISO-8859-1 when decode_unicode=True, corrupting UTF-8 Chinese text.
    for raw_line in response.iter_lines(decode_unicode=False):
        if isinstance(raw_line, bytes):
            raw_line = raw_line.decode("utf-8", errors="replace")
        line = raw_line.strip() if raw_line else ""
        if not line or line.startswith("event:"):
            if data_lines:
                yield "\n".join(data_lines).strip()
                data_lines = []
            continue
        if line.startswith(":"):
            continue
        if line.startswith("data:"):
            data_lines.append(line[5:].lstrip())
    if data_lines:
        yield "\n".join(data_lines).strip()


def _sse_data(response) -> Iterator[dict]:
    valid_events = 0
    invalid_events = 0
    for data in _sse_payloads(response):
        if data in {"[DONE]", "DONE"}:
            return
        if not data or data.lower() in {"ping", "keep-alive", "keepalive"}:
            continue
        try:
            event = json.loads(data)
        except json.JSONDecodeError:
            invalid_events += 1
            continue
        if isinstance(event, dict):
            valid_events += 1
            yield event
    if invalid_events and not valid_events:
        raise ExternalApiError(
            f"External API returned malformed streaming data ({invalid_events} invalid event(s))"
        )


class ExternalApiClient:
    def __init__(
        self,
        *,
        protocol: ExternalProtocol,
        base_url: str,
        model: str,
        api_key: Optional[str],
    ):
        self.protocol = protocol
        self.base_url = base_url.strip().rstrip("/")
        self.model = model.strip()
        self._api_key = api_key.strip() if api_key else ""

    def is_configured(self) -> bool:
        return bool(self.base_url and self.model and self._api_key)

    def _require_configured(self) -> None:
        missing = []
        if not self.base_url:
            missing.append("API address")
        if not self.model:
            missing.append("model")
        if not self._api_key:
            missing.append("API key")
        if missing:
            raise ExternalApiError(f"External API is not configured: missing {', '.join(missing)}")

    def _redact(self, message: object) -> str:
        text = str(message)
        return text.replace(self._api_key, "[redacted]") if self._api_key else text

    def discover_models(self, *, timeout: int = 15) -> dict:
        if not self.base_url:
            raise ExternalApiError("Model discovery is not configured: missing API address")
        if not self._api_key:
            raise ExternalApiError("Model discovery is not configured: missing API key")
        parsed = urlparse(self.base_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ExternalApiError("External API address must be an absolute HTTP(S) URL")

        provider = identify_provider(self.base_url, self.protocol)
        endpoint = self._models_endpoint()
        headers = {"Accept": "application/json"}
        if self.protocol == "anthropic":
            headers.update({
                "x-api-key": self._api_key,
                "anthropic-version": "2023-06-01",
            })
        else:
            headers["Authorization"] = f"Bearer {self._api_key}"

        response = requests.get(endpoint, headers=headers, timeout=(5, timeout))
        try:
            if not response.ok:
                catalog = PROVIDER_CATALOGS.get(provider)
                if response.status_code in {404, 405, 501} and catalog:
                    return {
                        "provider": provider,
                        "source": "catalog",
                        "models": catalog,
                        "warning": "该提供方未开放模型列表接口，当前显示内置厂家目录；实际权限以调用结果为准。",
                    }
                raise ExternalApiError(_safe_error(response, self._api_key))
            models = _model_ids(response.json())
            if not models:
                raise ExternalApiError("External API returned no recognizable model IDs")
            return {"provider": provider, "source": "api", "models": models, "warning": None}
        except (ValueError, TypeError) as error:
            raise ExternalApiError("External API returned malformed model-list data") from error
        finally:
            response.close()

    def _models_endpoint(self) -> str:
        base = self.base_url
        if base.endswith("/models"):
            return base
        for suffix in ("/chat/completions", "/v1/messages"):
            if base.endswith(suffix):
                base = base[:-len(suffix)]
        if self.protocol == "anthropic" and not base.endswith("/v1"):
            base = f"{base}/v1"
        return f"{base}/models"

    def chat_stream(self, messages: list[dict], *, timeout: int = 120) -> Iterator[str]:
        self._require_configured()
        if self.protocol == "anthropic":
            yield from self._anthropic_stream(messages, timeout=timeout)
            return
        if self.protocol != "openai":
            raise ExternalApiError(f"Unsupported external API protocol: {self.protocol}")
        yield from self._openai_stream(messages, timeout=timeout)

    def chat(self, messages: list[dict], *, timeout: int = 120, **_kwargs) -> dict:
        try:
            return {"content": "".join(self.chat_stream(messages, timeout=timeout))}
        except Exception as error:
            return {"error": str(error)}

    def text_chat(self, prompt: str, system_prompt: Optional[str] = None) -> str:
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})
        result = self.chat(messages)
        if result.get("error"):
            return f"对话失败：{result['error']}"
        return result.get("content", "")

    def probe(self, timeout: int = 8) -> dict:
        started = time.perf_counter()
        result = self.chat(
            [{"role": "user", "content": "Reply with exactly: OK"}],
            timeout=timeout,
        )
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        if "error" in result:
            return {"healthy": False, "latency_ms": None, "error": result["error"]}
        return {"healthy": True, "latency_ms": latency_ms, "error": None}

    def _openai_stream(self, messages: list[dict], *, timeout: int) -> Iterator[str]:
        endpoint = self.base_url
        if not endpoint.endswith("/chat/completions"):
            endpoint = f"{endpoint}/chat/completions"
        response = requests.post(
            endpoint,
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": self.model,
                "messages": _clean_messages(messages),
                "stream": True,
            },
            stream=True,
            timeout=(10, timeout),
        )
        try:
            if not response.ok:
                raise ExternalApiError(_safe_error(response, self._api_key))
            for event in _sse_data(response):
                if event.get("error"):
                    error = event["error"]
                    message = error.get("message") if isinstance(error, dict) else str(error)
                    raise ExternalApiError(f"External API stream failed: {self._redact(message)}")
                choices = event.get("choices") or []
                delta = choices[0].get("delta", {}) if choices else {}
                content = delta.get("content") if isinstance(delta, dict) else None
                if isinstance(content, str) and content:
                    yield content
        finally:
            response.close()

    def _anthropic_stream(self, messages: list[dict], *, timeout: int) -> Iterator[str]:
        endpoint = self.base_url
        if not endpoint.endswith("/v1/messages"):
            endpoint = f"{endpoint}/v1/messages"
        system_parts = []
        conversation = []
        for message in _clean_messages(messages):
            if message["role"] == "system":
                system_parts.append(message["content"])
                continue
            role = "assistant" if message["role"] == "assistant" else "user"
            conversation.append({"role": role, "content": message["content"]})
        payload = {
            "model": self.model,
            "messages": conversation,
            "max_tokens": 2048,
            "stream": True,
        }
        if system_parts:
            payload["system"] = "\n\n".join(system_parts)
        response = requests.post(
            endpoint,
            headers={
                "x-api-key": self._api_key,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
            },
            json=payload,
            stream=True,
            timeout=(10, timeout),
        )
        try:
            if not response.ok:
                raise ExternalApiError(_safe_error(response, self._api_key))
            for event in _sse_data(response):
                if event.get("type") == "error":
                    error = event.get("error") or {}
                    message = error.get("message") if isinstance(error, dict) else str(error)
                    raise ExternalApiError(f"Anthropic stream failed: {self._redact(message)}")
                delta = event.get("delta") or {}
                if delta.get("type") == "text_delta" and isinstance(delta.get("text"), str):
                    yield delta["text"]
        finally:
            response.close()
