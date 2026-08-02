import os
import sqlite3
from pathlib import Path
from contextlib import contextmanager
from datetime import datetime

def resolve_database_dir() -> Path:
    configured_dir = os.environ.get("JARVIS_DB_DIR")
    if configured_dir:
        return Path(configured_dir).expanduser()

    for environment_name in ("LOCALAPPDATA", "APPDATA"):
        app_data_dir = os.environ.get(environment_name)
        if app_data_dir:
            return Path(app_data_dir) / "JarvisMVP" / "data"

    return Path.home() / "JarvisMVP" / "data"


DB_DIR = resolve_database_dir()
DB_PATH = DB_DIR / "jarvis.db"
SCREENSHOTS_DIR = DB_DIR / "screenshots"

SCHEMA_SQL = """
            CREATE TABLE IF NOT EXISTS screenshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                image_path TEXT,
                window_title TEXT,
                process_name TEXT,
                vision_summary TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                context_json TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS memory_facts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                content TEXT NOT NULL,
                confidence INTEGER DEFAULT 70,
                source TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS persona_dimensions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                dimension TEXT NOT NULL UNIQUE,
                score INTEGER DEFAULT 50,
                description TEXT,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS soul_revisions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                provider TEXT,
                source_start_id INTEGER,
                source_end_id INTEGER,
                summary TEXT NOT NULL,
                old_hash TEXT NOT NULL,
                new_hash TEXT NOT NULL,
                status TEXT NOT NULL,
                old_content TEXT NOT NULL,
                new_content TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS evolution_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                state TEXT NOT NULL DEFAULT 'idle',
                last_processed_id INTEGER NOT NULL DEFAULT 0,
                provider TEXT,
                started_at TEXT,
                finished_at TEXT,
                error TEXT
            );

            CREATE TABLE IF NOT EXISTS evolution_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                revision_id INTEGER NOT NULL UNIQUE,
                source_start_id INTEGER NOT NULL,
                source_end_id INTEGER NOT NULL,
                provider TEXT NOT NULL,
                output_json TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                finished_at TEXT
            );

            CREATE TABLE IF NOT EXISTS provider_health (
                provider TEXT PRIMARY KEY,
                latency_ms REAL,
                success_count INTEGER NOT NULL DEFAULT 0,
                last_success_at TEXT,
                last_error TEXT,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS operational_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                severity TEXT NOT NULL,
                event_type TEXT NOT NULL,
                summary TEXT NOT NULL,
                details_json TEXT,
                entity_ref TEXT,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_operational_events_created
                ON operational_events(created_at DESC, id DESC);
            CREATE INDEX IF NOT EXISTS idx_operational_events_filters
                ON operational_events(category, severity, created_at DESC);

            CREATE TABLE IF NOT EXISTS reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                summary TEXT,
                tags TEXT,
                content TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS knowledge (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slug TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                category TEXT,
                summary TEXT,
                content TEXT,
                tags TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
        """


def init_db():
    DB_DIR.mkdir(parents=True, exist_ok=True)
    SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)

    with get_connection() as conn:
        conn.executescript(SCHEMA_SQL)


@contextmanager
def get_connection():
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
