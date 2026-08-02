import asyncio
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app import main
from app.database import get_connection, init_db
from app.services import settings


class FakeScheduler:
    def __init__(self):
        self.jobs = {}
        self.added = []
        self.removed = []
        self.rescheduled = []
        self.started = False
        self.stopped = False

    def get_job(self, job_id):
        return self.jobs.get(job_id)

    def add_job(self, function, trigger, *, seconds, id, replace_existing):
        self.added.append((function, trigger, seconds, id, replace_existing))
        self.jobs[id] = self._job(seconds)

    def remove_job(self, job_id):
        self.removed.append(job_id)
        self.jobs.pop(job_id, None)

    def reschedule_job(self, job_id, *, trigger, seconds):
        self.rescheduled.append((job_id, trigger, seconds))
        self.jobs[job_id] = self._job(seconds)

    def start(self):
        self.started = True

    def shutdown(self):
        self.stopped = True

    @staticmethod
    def _job(seconds):
        interval = SimpleNamespace(total_seconds=lambda: seconds)
        return SimpleNamespace(trigger=SimpleNamespace(interval=interval))


def test_screenshot_setting_defaults_off_and_init_preserves_explicit_choice():
    init_db()
    with get_connection() as connection:
        connection.execute("DELETE FROM settings WHERE key = 'screenshot_enabled'")

    settings.init_settings()
    assert settings.get_all_settings()["screenshot_enabled"] is False

    settings.set_setting("screenshot_enabled", True)
    settings.init_settings()
    assert settings.get_all_settings()["screenshot_enabled"] is True

    settings.set_setting("screenshot_enabled", False)


def test_disabled_startup_creates_no_screenshot_job_or_capture(monkeypatch):
    fake_scheduler = FakeScheduler()
    captured = []
    settings.set_setting("screenshot_enabled", False)
    monkeypatch.setattr(main, "scheduler", fake_scheduler)
    monkeypatch.setattr(main, "capture_screenshot", lambda **kwargs: captured.append(kwargs))
    for initializer in (
        "init_db",
        "cleanup_operational_events",
        "init_settings",
        "init_persona",
        "init_soul",
        "init_evolution",
        "start_evolution_background",
    ):
        monkeypatch.setattr(main, initializer, lambda: None)

    async def run_lifespan():
        async with main.lifespan(main.app):
            assert fake_scheduler.get_job("screenshot") is None
            assert captured == []

    asyncio.run(run_lifespan())
    assert fake_scheduler.started is True
    assert fake_scheduler.stopped is True


def test_settings_updates_add_reschedule_and_remove_job_immediately(monkeypatch):
    fake_scheduler = FakeScheduler()
    settings.set_setting("screenshot_enabled", False)
    settings.set_setting("screenshot_interval", 15)
    monkeypatch.setattr(main, "scheduler", fake_scheduler)
    client = TestClient(main.app)

    enabled = client.post(
        "/api/settings",
        json={"screenshot_enabled": True, "screenshot_interval": 30},
    )
    assert enabled.status_code == 200
    assert enabled.json()["screenshot_enabled"] is True
    assert fake_scheduler.added[0][2:] == (30, "screenshot", True)
    assert fake_scheduler.get_job("screenshot") is not None

    changed = client.post("/api/settings", json={"screenshot_interval": 45})
    assert changed.status_code == 200
    assert fake_scheduler.rescheduled[-1] == ("screenshot", "interval", 45)

    disabled = client.post("/api/settings", json={"screenshot_enabled": False})
    assert disabled.status_code == 200
    assert disabled.json()["screenshot_enabled"] is False
    assert fake_scheduler.removed == ["screenshot"]
    assert fake_scheduler.get_job("screenshot") is None


def test_scheduled_job_guard_never_captures_when_disabled(monkeypatch):
    captured = []
    settings.set_setting("screenshot_enabled", False)
    monkeypatch.setattr(main, "capture_screenshot", lambda **kwargs: captured.append(kwargs))

    main.scheduled_screenshot_job()

    assert captured == []


def test_manual_screenshot_remains_available_when_scheduling_is_disabled(monkeypatch):
    settings.set_setting("screenshot_enabled", False)
    captured = []

    def capture(*, save):
        captured.append(save)
        return {
            "id": 7,
            "timestamp": "2026-08-02T12:00:00",
            "image_path": None,
            "window_title": "Test window",
            "process_name": "test.exe",
            "vision_summary": None,
            "created_at": "2026-08-02T12:00:00",
        }, object()

    monkeypatch.setattr(main, "capture_screenshot", capture)
    response = TestClient(main.app).post("/screenshot")

    assert response.status_code == 200
    assert response.json()["id"] == 7
    assert captured == [True]

