import os
from pathlib import Path


def test_database_initializes_in_isolated_storage(isolated_storage):
    from app.database import DB_DIR, DB_PATH, init_db

    init_db()

    assert DB_DIR == isolated_storage["database"]
    assert DB_PATH.is_file()
    assert Path(os.environ["APPDATA"]) == isolated_storage["appdata"]
    assert DB_PATH.is_relative_to(isolated_storage["root"])
