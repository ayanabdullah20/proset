"""SQLite storage for the single CS2 crosshair backend (no ORM, just sqlite3)."""

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

# Where app.db lives. The installed app sets
# CS2_OVERLAY_DATA_DIR to its user data folder (%APPDATA%\Proset), since
# Program Files isn't writable; in development they sit next to this file.
DATA_DIR = Path(os.getenv("CS2_OVERLAY_DATA_DIR") or Path(__file__).resolve().parent)
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "app.db"


def get_connection() -> sqlite3.Connection:
    """A new connection; row_factory gives us dict-like rows."""
    # check_same_thread=False: FastAPI may open the connection in one
    # threadpool thread and use it in another within the same request.
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


@contextmanager
def connect():
    """Commit on success, roll back on error, always close."""
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_db():
    """FastAPI dependency version of connect()."""
    with connect() as conn:
        yield conn


# Tables of removed features: the smoke lineups, and users' own saved
# settings (the desktop app now keeps those on the user's PC).
OLD_TABLES = (
    "smoke_images", "custom_lineups", "smoke_videos", "smoke_lineups",
    "my_crosshair", "my_video_settings", "my_fov_settings", "my_mouse_settings",
)


def _drop_old_tables() -> None:
    """Drop the tables of removed features and give the space back to the
    disk (VACUUM can't run inside a transaction)."""
    conn = sqlite3.connect(DB_PATH, isolation_level=None)
    try:
        dropped = False
        for table in OLD_TABLES:
            exists = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)
            ).fetchone()
            if exists:
                conn.execute(f"DROP TABLE {table}")
                dropped = True
        if dropped:
            conn.execute("VACUUM")
    finally:
        conn.close()


def init_db() -> None:
    """Enable WAL and create the tables/indexes on startup."""
    _drop_old_tables()
    with connect() as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS crosshairs (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                name         TEXT NOT NULL,
                share_code   TEXT NOT NULL UNIQUE,
                player       TEXT,
                team         TEXT,
                source       TEXT NOT NULL,
                source_url   TEXT NOT NULL,
                created_at   TEXT NOT NULL DEFAULT (datetime('now')),
                last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_crosshairs_player ON crosshairs(player);
            CREATE INDEX IF NOT EXISTS idx_crosshairs_name ON crosshairs(name);

            -- Pro video settings from the same player pages.
            CREATE TABLE IF NOT EXISTS video_settings (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                name         TEXT NOT NULL,
                player       TEXT,
                team         TEXT,
                resolution   TEXT,
                aspect_ratio TEXT,
                settings_json TEXT NOT NULL,
                source       TEXT NOT NULL,
                source_url   TEXT NOT NULL UNIQUE,
                created_at   TEXT NOT NULL DEFAULT (datetime('now')),
                last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_video_player ON video_settings(player);
            CREATE INDEX IF NOT EXISTS idx_video_name ON video_settings(name);

            -- Pro viewmodel / FOV settings from the same player pages.
            CREATE TABLE IF NOT EXISTS fov_settings (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                name         TEXT NOT NULL,
                player       TEXT,
                team         TEXT,
                fov          TEXT,
                offset_x     TEXT,
                offset_y     TEXT,
                offset_z     TEXT,
                settings_json TEXT NOT NULL,
                source       TEXT NOT NULL,
                source_url   TEXT NOT NULL UNIQUE,
                created_at   TEXT NOT NULL DEFAULT (datetime('now')),
                last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_fov_player ON fov_settings(player);
            CREATE INDEX IF NOT EXISTS idx_fov_name ON fov_settings(name);

            -- Pro mouse settings (in-game sens, DPI, eDPI) from the same pages.
            CREATE TABLE IF NOT EXISTS mouse_settings (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                name         TEXT NOT NULL,
                player       TEXT,
                team         TEXT,
                sensitivity  TEXT,
                dpi          TEXT,
                edpi         TEXT,
                settings_json TEXT NOT NULL,
                source       TEXT NOT NULL,
                source_url   TEXT NOT NULL UNIQUE,
                created_at   TEXT NOT NULL DEFAULT (datetime('now')),
                last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_mouse_player ON mouse_settings(player);
            CREATE INDEX IF NOT EXISTS idx_mouse_name ON mouse_settings(name);
            """
        )
