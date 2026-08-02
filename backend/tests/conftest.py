import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest


_TEST_ROOT = Path(tempfile.mkdtemp(prefix="jarvismvp-pytest-"))
_BACKEND_DIR = Path(__file__).resolve().parents[1]
_APPDATA_DIR = _TEST_ROOT / "appdata"
_DB_DIR = _TEST_ROOT / "database"

if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))
_APPDATA_DIR.mkdir()
_DB_DIR.mkdir()
os.environ["APPDATA"] = str(_APPDATA_DIR)
os.environ["JARVIS_DB_DIR"] = str(_DB_DIR)
for module_name in tuple(sys.modules):
    if module_name == "app" or module_name.startswith("app."):
        del sys.modules[module_name]


@pytest.fixture(scope="session", autouse=True)
def isolated_storage():
    """Keep every backend test inside one disposable application sandbox."""
    yield {"root": _TEST_ROOT, "appdata": _APPDATA_DIR, "database": _DB_DIR}
    shutil.rmtree(_TEST_ROOT, ignore_errors=True)
