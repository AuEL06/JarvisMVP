import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import main
from app.database import get_connection, init_db
from app.models import ChatRequest
from app.services import settings
from app.services.llm_client import ExternalApiClient, ExternalApiError


class FakeResponse:
    def __init__(self, lines=(), *, ok=True, status_code=200, body=None):
        self.lines = list(lines)
        self.ok = ok
        self.status_code = status_code
        self.body = body or {}
        self.closed = False
        self.decode_unicode = None

    def iter_lines(self, decode_unicode=True):
        self.decode_unicode = decode_unicode
        return iter(self.lines)

    def json(self):
        return self.body

    def close(self):
        self.closed = True


def test_openai_model_discovery_uses_models_endpoint_and_identifies_provider(monkeypatch):
    response = FakeResponse(body={"data": [{"id": "kimi-k2.7-code"}, {"id": "kimi-k2.6"}]})
    captured = {}

    def get(url, **kwargs):
        captured.update(url=url, **kwargs)
        return response

    monkeypatch.setattr("app.services.llm_client.requests.get", get)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://api.moonshot.cn/v1",
        model="",
        api_key="secret-key",
    )

    result = client.discover_models()

    assert result == {
        "provider": "Moonshot AI",
        "source": "api",
        "models": ["kimi-k2.6", "kimi-k2.7-code"],
        "warning": None,
    }
    assert captured["url"] == "https://api.moonshot.cn/v1/models"
    assert captured["headers"]["Authorization"] == "Bearer secret-key"
    assert response.closed is True


def test_anthropic_model_discovery_uses_native_headers(monkeypatch):
    response = FakeResponse(body={"data": [{"id": "claude-sonnet-test"}]})
    captured = {}

    def get(url, **kwargs):
        captured.update(url=url, **kwargs)
        return response

    monkeypatch.setattr("app.services.llm_client.requests.get", get)
    client = ExternalApiClient(
        protocol="anthropic",
        base_url="https://api.anthropic.com",
        model="",
        api_key="anthropic-secret",
    )

    result = client.discover_models()

    assert result["provider"] == "Anthropic"
    assert result["models"] == ["claude-sonnet-test"]
    assert captured["url"] == "https://api.anthropic.com/v1/models"
    assert captured["headers"]["x-api-key"] == "anthropic-secret"
    assert captured["headers"]["anthropic-version"] == "2023-06-01"


def test_model_discovery_uses_catalog_only_when_listing_is_unsupported(monkeypatch):
    response = FakeResponse(ok=False, status_code=404)
    monkeypatch.setattr("app.services.llm_client.requests.get", lambda *_args, **_kwargs: response)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://api.deepseek.com/v1",
        model="",
        api_key="secret-key",
    )

    result = client.discover_models()

    assert result["provider"] == "DeepSeek"
    assert result["source"] == "catalog"
    assert result["models"] == ["deepseek-chat", "deepseek-reasoner"]
    assert result["warning"]


def test_model_discovery_never_hides_authentication_errors_with_a_catalog(monkeypatch):
    response = FakeResponse(
        ok=False,
        status_code=401,
        body={"error": {"message": "invalid secret-key"}},
    )
    monkeypatch.setattr("app.services.llm_client.requests.get", lambda *_args, **_kwargs: response)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://api.moonshot.cn/v1",
        model="",
        api_key="secret-key",
    )

    with pytest.raises(ExternalApiError, match=r"HTTP 401: invalid \[redacted\]"):
        client.discover_models()


def test_model_discovery_endpoint_uses_stored_key_without_echoing_it(monkeypatch):
    init_db()
    settings.init_settings()
    previous = settings.get_setting("external_api_key")
    settings.set_setting("external_api_key", "stored-model-secret")
    captured = {}

    def discover(client, **_kwargs):
        captured["key"] = client._api_key
        return {"provider": "OpenAI", "source": "api", "models": ["gpt-test"], "warning": None}

    monkeypatch.setattr(ExternalApiClient, "discover_models", discover)
    try:
        response = TestClient(main.app).post("/api/models/discover", json={
            "protocol": "openai",
            "base_url": "https://api.openai.com/v1",
        })
        assert response.status_code == 200
        assert response.json()["models"] == ["gpt-test"]
        assert captured["key"] == "stored-model-secret"
        assert "stored-model-secret" not in response.text
    finally:
        settings.set_setting("external_api_key", previous)


def test_model_discovery_reports_explicit_missing_key():
    response = TestClient(main.app).post("/api/models/discover", json={
        "protocol": "openai",
        "base_url": "https://api.openai.com/v1",
        "api_key": "",
    })
    assert response.status_code == 400
    assert response.json()["detail"] == "Model discovery is not configured: missing API key"


def test_openai_compatible_stream_normalizes_text_deltas(monkeypatch):
    response = FakeResponse([
        'data: {"choices":[{"delta":{"content":"Hel"}}]}',
        "",
        'data: {"choices":[{"delta":{"reasoning_content":"hidden reasoning"}}]}',
        "",
        'data: {"choices":[{"delta":{"content":"lo"}}]}',
        "",
        "data: [DONE]",
        "",
    ])
    captured = {}

    def post(url, **kwargs):
        captured.update(url=url, **kwargs)
        return response

    monkeypatch.setattr("app.services.llm_client.requests.post", post)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://example.test/v1",
        model="gpt-test",
        api_key="secret-key",
    )

    assert list(client.chat_stream([{"role": "user", "content": "hello"}])) == ["Hel", "lo"]
    assert captured["url"] == "https://example.test/v1/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer secret-key"
    assert captured["json"]["stream"] is True
    assert captured["json"]["model"] == "gpt-test"
    assert response.decode_unicode is False
    assert response.closed is True


def test_streaming_utf8_is_decoded_explicitly_instead_of_as_latin1(monkeypatch):
    response = FakeResponse([
        'data: {"choices":[{"delta":{"content":"你好，世界"}}]}'.encode("utf-8"),
        b"",
        b"data: [DONE]",
        b"",
    ])
    monkeypatch.setattr("app.services.llm_client.requests.post", lambda *_args, **_kwargs: response)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://example.test/v1",
        model="gpt-test",
        api_key="secret-key",
    )

    assert list(client.chat_stream([{"role": "user", "content": "hello"}])) == ["你好，世界"]
    assert response.decode_unicode is False


def test_sse_parser_joins_multiline_events_and_tolerates_one_bad_control_frame(monkeypatch):
    response = FakeResponse([
        'data: {"choices":[',
        'data: {"delta":{"content":"joined"}}]}',
        "",
        "data: provider-heartbeat",
        "",
        'data: {"choices":[{"delta":{"content":" ok"}}]}',
        "",
        "data: [DONE]",
        "",
    ])
    monkeypatch.setattr("app.services.llm_client.requests.post", lambda *_args, **_kwargs: response)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://example.test/v1",
        model="gpt-test",
        api_key="secret-key",
    )

    assert list(client.chat_stream([{"role": "user", "content": "hello"}])) == ["joined", " ok"]


def test_sse_parser_still_reports_a_completely_unparseable_stream(monkeypatch):
    response = FakeResponse(["data: definitely-not-json", ""])
    monkeypatch.setattr("app.services.llm_client.requests.post", lambda *_args, **_kwargs: response)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://example.test/v1",
        model="gpt-test",
        api_key="secret-key",
    )

    with pytest.raises(ExternalApiError, match=r"1 invalid event"):
        list(client.chat_stream([{"role": "user", "content": "hello"}]))


def test_anthropic_stream_uses_native_messages_contract(monkeypatch):
    response = FakeResponse([
        'event: message_start',
        'data: {"type":"message_start"}',
        'event: content_block_delta',
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Claude"}}',
        'event: message_stop',
        'data: {"type":"message_stop"}',
    ])
    captured = {}

    def post(url, **kwargs):
        captured.update(url=url, **kwargs)
        return response

    monkeypatch.setattr("app.services.llm_client.requests.post", post)
    client = ExternalApiClient(
        protocol="anthropic",
        base_url="https://api.anthropic.test",
        model="claude-test",
        api_key="anthropic-secret",
    )

    chunks = list(client.chat_stream([
        {"role": "system", "content": "Be concise"},
        {"role": "user", "content": "hello"},
    ]))

    assert chunks == ["Claude"]
    assert captured["url"] == "https://api.anthropic.test/v1/messages"
    assert captured["headers"]["x-api-key"] == "anthropic-secret"
    assert captured["headers"]["anthropic-version"] == "2023-06-01"
    assert captured["json"]["system"] == "Be concise"
    assert captured["json"]["messages"] == [{"role": "user", "content": "hello"}]


def test_external_errors_are_explicit_and_redact_the_key(monkeypatch):
    response = FakeResponse(
        ok=False,
        status_code=401,
        body={"error": {"message": "invalid secret-key"}},
    )
    monkeypatch.setattr("app.services.llm_client.requests.post", lambda *_args, **_kwargs: response)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://example.test/v1",
        model="gpt-test",
        api_key="secret-key",
    )

    with pytest.raises(ExternalApiError, match=r"HTTP 401: invalid \[redacted\]"):
        list(client.chat_stream([{"role": "user", "content": "hello"}]))


def test_stream_error_events_also_redact_the_key(monkeypatch):
    response = FakeResponse([
        'data: {"error":{"message":"stream rejected secret-key"}}',
    ])
    monkeypatch.setattr("app.services.llm_client.requests.post", lambda *_args, **_kwargs: response)
    client = ExternalApiClient(
        protocol="openai",
        base_url="https://example.test/v1",
        model="gpt-test",
        api_key="secret-key",
    )

    with pytest.raises(ExternalApiError, match=r"stream rejected \[redacted\]"):
        list(client.chat_stream([{"role": "user", "content": "hello"}]))


def test_chat_stream_emits_incremental_ndjson_and_records_one_complete_reply(monkeypatch):
    recorded = []
    fake_client = SimpleNamespace(chat_stream=lambda _messages: iter(["first ", "token"]))
    monkeypatch.setattr(
        main,
        "selected_text_client",
        lambda: ("external", "openai", "gpt-test", fake_client),
    )
    monkeypatch.setattr(main, "_messages_for_chat", lambda _request: [{"role": "user", "content": "hello"}])
    monkeypatch.setattr(main, "_record_chat_success", lambda *args, **kwargs: recorded.append((args, kwargs)))

    response = TestClient(main.app).post("/chat/stream", json={"message": "hello"})
    events = [json.loads(line) for line in response.text.splitlines()]

    assert response.status_code == 200
    assert [event["type"] for event in events] == ["start", "delta", "delta", "done"]
    assert "".join(event.get("content", "") for event in events) == "first token"
    assert recorded[0][0][1] == "first token"
    assert recorded[0][1]["time_to_first_token_ms"] >= 0


def test_chat_stream_reports_selected_provider_failure_without_fallback(monkeypatch):
    def fail(_messages):
        raise RuntimeError("provider unavailable")
        yield "unreachable"

    fake_client = SimpleNamespace(chat_stream=fail)
    monkeypatch.setattr(
        main,
        "selected_text_client",
        lambda: ("external", "anthropic", "claude-test", fake_client),
    )
    monkeypatch.setattr(main, "_messages_for_chat", lambda _request: [])
    monkeypatch.setattr(main, "_record_chat_failure", lambda *_args: "provider unavailable")

    response = TestClient(main.app).post("/chat/stream", json={"message": "hello"})
    events = [json.loads(line) for line in response.text.splitlines()]

    assert [event["type"] for event in events] == ["start", "error"]
    assert events[-1]["message"] == "provider unavailable"
    assert all(event.get("provider") != "local" for event in events)


def test_legacy_kimi_settings_migrate_to_external_without_echoing_the_key():
    init_db()
    with get_connection() as connection:
        before = [tuple(row) for row in connection.execute("SELECT key, value, updated_at FROM settings")]
        connection.execute("DELETE FROM settings")
        connection.executemany(
            "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
            [
                ("chat_provider", "auto", "2026-08-02T00:00:00"),
                ("kimi_api_key", "legacy-secret", "2026-08-02T00:00:00"),
                ("text_model", "qwen3-vl:8b-instruct", "2026-08-02T00:00:00"),
                ("vision_model", "qwen3-vl:8b-instruct", "2026-08-02T00:00:00"),
            ],
        )
    try:
        settings.init_settings()
        public = settings.get_all_settings()
        assert public["chat_provider"] == "external"
        assert public["external_api_protocol"] == "openai"
        assert public["external_api_url"] == "https://api.moonshot.cn/v1"
        assert public["external_api_model"] == "moonshot-v1-8k"
        assert public["external_api_key_configured"] is True
        assert public["text_model"] == "qwen2.5:7b"
        assert "legacy-secret" not in json.dumps(public)
        assert settings.get_setting("kimi_api_key") == ""
    finally:
        with get_connection() as connection:
            connection.execute("DELETE FROM settings")
            connection.executemany(
                "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                before,
            )


def test_chat_request_does_not_send_screenshot_context_by_default():
    assert ChatRequest(message="hello").use_recent_screenshots == 0


def test_provider_selection_is_explicit_and_never_uses_auto():
    keys = ["chat_provider", "text_model", "external_api_protocol", "external_api_model"]
    previous = {key: settings.get_setting(key) for key in keys}
    try:
        settings.set_setting("chat_provider", "local")
        settings.set_setting("text_model", "qwen-local")
        provider, protocol, model, _client = main.selected_text_client()
        assert (provider, protocol, model) == ("local", "ollama", "qwen-local")

        settings.set_setting("chat_provider", "external")
        settings.set_setting("external_api_protocol", "anthropic")
        settings.set_setting("external_api_model", "claude-test")
        provider, protocol, model, _client = main.selected_text_client()
        assert (provider, protocol, model) == ("external", "anthropic", "claude-test")

        response = TestClient(main.app).post("/api/settings", json={"chat_provider": "auto"})
        assert response.status_code == 422
    finally:
        for key, value in previous.items():
            settings.set_setting(key, value)
