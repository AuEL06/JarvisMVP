from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[2]
SCAN_ROOTS = (ROOT / "src", ROOT / "backend" / "app")
TEXT_SUFFIXES = {".cjs", ".css", ".html", ".js", ".json", ".md", ".py", ".ts", ".tsx"}
MOJIBAKE_MARKERS = (
    "\ufffd",
    "锟斤拷",
    "绯荤粺",
    "瀵硅瘽",
    "閫氫俊",
    "璁剧疆",
    "鎵撳紑",
    "鐏甸瓊",
    "鏃ュ織",
    "涓嶅彲鐢",
    "Ã©",
    "â€™",
    "â€œ",
    "â€",
)


def source_files():
    for root in SCAN_ROOTS:
        for path in root.rglob("*"):
            if path.is_file() and path.suffix.lower() in TEXT_SUFFIXES:
                yield path


@pytest.mark.parametrize("path", list(source_files()), ids=lambda path: str(path.relative_to(ROOT)))
def test_source_is_strict_utf8_without_mojibake(path):
    raw = path.read_bytes()
    text = raw.decode("utf-8", errors="strict")
    found = [marker for marker in MOJIBAKE_MARKERS if marker in text]
    assert not found, f"{path} contains likely mojibake markers: {found}"


def test_utf8_inventory_covers_frontend_and_backend_sources():
    relative = {str(path.relative_to(ROOT)).replace("\\", "/") for path in source_files()}
    assert "src/App.tsx" in relative
    assert "src/components/hud/HUDLayout.tsx" in relative
    assert "src/components/jarvis/SettingsWindow.tsx" in relative
    assert "backend/app/main.py" in relative
    assert "backend/app/services/soul.py" in relative
