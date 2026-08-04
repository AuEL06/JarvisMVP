from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app
from app.services.settings import init_settings, set_setting


TOKEN = "test-launch-token"
AUTH = {"X-Jarvis-Token": TOKEN}

init_db()
init_settings()


def test_token_is_optional_in_explicit_development_mode(monkeypatch):
    monkeypatch.delenv("JARVIS_API_TOKEN", raising=False)
    response = TestClient(app).get("/api/settings")
    assert response.status_code == 200


def test_health_and_cors_preflight_are_public(monkeypatch):
    monkeypatch.setenv("JARVIS_API_TOKEN", TOKEN)
    client = TestClient(app)

    assert client.get("/health").status_code == 200
    response = client.options(
        "/api/settings",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "X-Jarvis-Token",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_protected_routes_reject_missing_and_wrong_tokens(monkeypatch):
    monkeypatch.setenv("JARVIS_API_TOKEN", TOKEN)
    client = TestClient(app)

    assert client.get("/api/settings").status_code == 401
    assert client.post("/api/models/discover", json={
        "protocol": "openai",
        "base_url": "https://api.openai.com/v1",
    }).status_code == 401
    assert client.get(
        "/api/settings", headers={"X-Jarvis-Token": "wrong-token"}
    ).status_code == 401
    assert client.get("/api/settings", headers=AUTH).status_code == 200


def test_cors_allows_only_documented_renderer_origins(monkeypatch):
    monkeypatch.setenv("JARVIS_API_TOKEN", TOKEN)
    client = TestClient(app)

    for origin in ("null", "http://localhost:5173", "http://127.0.0.1:5173"):
        response = client.get("/api/settings", headers={**AUTH, "Origin": origin})
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == origin

    response = client.get(
        "/api/settings", headers={**AUTH, "Origin": "https://attacker.example"}
    )
    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_settings_never_echo_stored_secret_and_report_configuration(monkeypatch):
    monkeypatch.setenv("JARVIS_API_TOKEN", TOKEN)
    init_db()
    init_settings()
    set_setting("external_api_key", "stored-super-secret")
    client = TestClient(app)

    response = client.get("/api/settings", headers=AUTH)
    assert response.status_code == 200
    assert response.json()["external_api_key_configured"] is True
    assert "external_api_key" not in response.json()
    assert "stored-super-secret" not in response.text

    updated = client.post(
        "/api/settings", headers=AUTH, json={"screenshot_interval": 25}
    )
    assert updated.status_code == 200
    assert updated.json()["external_api_key_configured"] is True
    assert "external_api_key" not in updated.json()
    assert "stored-super-secret" not in updated.text
