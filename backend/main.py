"""One backend: fetch pro CS2 crosshairs and settings, store them, serve them.

Everything runs in this app: the scraper, the daily job, and the API.
No game memory reading or injection is involved.
"""

import json
import logging
import os
import re
import secrets
import threading
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
from bs4 import BeautifulSoup
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_redoc_html, get_swagger_ui_html
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from pydantic import BaseModel

import rate_limit
from crosshair_code import CODE_RE, encode_settings
from database import connect, init_db
from models import FovSettingOut, MouseSettingOut, VideoSettingOut
from routers.crosshairs import router as crosshairs_router

# ---------- Settings ----------

LIST_URL = "https://prosettings.net/lists/cs2/"
SOURCE = "prosettings.net"

USER_AGENT = os.getenv("USER_AGENT", "CS2OverlayCrosshairBot/1.0 (local overlay app)")
REQUEST_DELAY = float(os.getenv("REQUEST_DELAY_SECONDS", "2"))
INTERVAL = float(os.getenv("FETCH_INTERVAL_HOURS", "24")) * 3600
MAX_PLAYERS = int(os.getenv("MAX_PLAYERS", "25"))
TIMEOUT = 10.0

# Which web pages may call this API from a browser. By default only pages
# served from this machine (localhost / 127.0.0.1, any port). Set
# CORS_ORIGINS to a comma-separated list to allow exact origins instead,
# e.g. "http://localhost:5173,null" (an Electron file:// page sends "null").
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
LOCAL_ORIGIN_RE = r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$"

# POST /refresh runs a full scrape. On a public server only you may start
# one: send "Authorization: Bearer <ADMIN_TOKEN>". Unset = /refresh is off
# (the automatic fetch every FETCH_INTERVAL_HOURS still runs).
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")

# The API docs (/docs, /redoc, /openapi.json) ask for this username and
# password (plain ASCII characters only). No DOCS_PASSWORD = the docs are off.
DOCS_USERNAME = os.getenv("DOCS_USERNAME") or "admin"
DOCS_PASSWORD = os.getenv("DOCS_PASSWORD", "")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("crosshairs")

_robots_cache: dict[str, RobotFileParser | None] = {}
_last_request = 0.0
_request_lock = threading.Lock()
_fetch_all_lock = threading.Lock()  # One full fetch at a time.


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def require_admin(authorization: str | None = Header(None)) -> None:
    if not ADMIN_TOKEN:
        raise HTTPException(status_code=403, detail="Refresh is disabled (ADMIN_TOKEN not set)")
    if not secrets.compare_digest(authorization or "", f"Bearer {ADMIN_TOKEN}"):
        raise HTTPException(status_code=401, detail="Invalid admin token")


_docs_login = HTTPBasic(realm="Proset API docs", auto_error=False)


def require_docs_login(credentials: HTTPBasicCredentials | None = Depends(_docs_login)) -> None:
    if not DOCS_PASSWORD:
        raise HTTPException(status_code=403, detail="API docs are disabled (DOCS_PASSWORD not set)")
    # Compared as bytes: compare_digest refuses non-ASCII strings.
    if credentials is not None:
        user_ok = secrets.compare_digest(credentials.username.encode(), DOCS_USERNAME.encode())
        password_ok = secrets.compare_digest(credentials.password.encode(), DOCS_PASSWORD.encode())
        if user_ok and password_ok:
            return
    raise HTTPException(
        status_code=401,
        detail="Wrong or missing docs login",
        headers={"WWW-Authenticate": 'Basic realm="Proset API docs"'},
    )


# ---------- Setting kinds (video / FOV / mouse) ----------


@dataclass(frozen=True)
class SettingKind:
    """Everything that differs between the three kinds of settings."""

    key: str  # "video"
    path: str  # URL path, e.g. "video-settings"
    label: str  # Human name used in docs and 404s
    table: str  # Scraped pro presets
    out_model: type[BaseModel]
    columns: dict[str, str]  # DB column -> settings label it is copied from

    def column_values(self, settings: dict[str, str]) -> dict[str, str | None]:
        return {col: settings.get(label) for col, label in self.columns.items()}


VIDEO = SettingKind(
    "video", "video-settings", "video settings", "video_settings", VideoSettingOut,
    {"resolution": "Resolution", "aspect_ratio": "Aspect Ratio"},
)
FOV = SettingKind(
    "fov", "fov-settings", "FOV settings", "fov_settings", FovSettingOut,
    {"fov": "FOV", "offset_x": "Offset X", "offset_y": "Offset Y", "offset_z": "Offset Z"},
)
MOUSE = SettingKind(
    "mouse", "mouse-settings", "mouse settings", "mouse_settings", MouseSettingOut,
    {"sensitivity": "Sensitivity", "dpi": "DPI", "edpi": "eDPI"},
)
KINDS = (VIDEO, FOV, MOUSE)


# ---------- Polite fetching ----------


def _fetch(url: str) -> str:
    """GET a page as text (see _get)."""
    return _get(url).text


def _wait_turn() -> None:
    """Keep >= REQUEST_DELAY between any two requests to the source sites."""
    global _last_request
    with _request_lock:
        wait = REQUEST_DELAY - (time.monotonic() - _last_request)
        if wait > 0:
            time.sleep(wait)
        _last_request = time.monotonic()


def _get(url: str) -> httpx.Response:
    """GET with our User-Agent, a timeout, and >= REQUEST_DELAY between calls."""
    _wait_turn()
    response = httpx.get(
        url,
        headers={"User-Agent": USER_AGENT},
        timeout=TIMEOUT,
        follow_redirects=True,
    )
    response.raise_for_status()
    return response


def _allowed(url: str) -> bool:
    """Check the site's robots.txt once per host, then cache the parser."""
    root = f"{urlparse(url).scheme}://{urlparse(url).netloc}"
    if root not in _robots_cache:
        parser = RobotFileParser()
        try:
            parser.parse(_fetch(urljoin(root, "/robots.txt")).splitlines())
        except Exception as exc:
            log.warning("No usable robots.txt at %s (%s); allowing", root, exc)
            parser = None  # Be permissive if robots.txt itself is unreachable.
        _robots_cache[root] = parser
    parser = _robots_cache[root]
    return True if parser is None else parser.can_fetch(USER_AGENT, url)


# ---------- Scraping ----------


def _table_values(section) -> dict[str, str]:
    """Every "label: value" row in a settings section of a player page,
    nested tables included. Rows the site hides and unknown values are left out."""
    result: dict[str, str] = {}
    if section is None:
        return result
    for row in section.select("tr"):
        if "hide_game_settings_field" in (row.get("class") or []):
            continue
        label, value = row.find("th"), row.find("td")
        if label and value:
            key = label.get_text(" ", strip=True).rstrip(":")
            val = value.get_text(" ", strip=True)
            if key and val and val != "Unknown":
                result[key] = val
    return result


def _crosshair_settings(section) -> dict[str, str]:
    """The crosshair's console variables (cl_crosshair_length: "2", ...),
    read the way the site's own "copy code" button reads them."""
    result: dict[str, str] = {}
    body = section.find("tbody") if section is not None else None
    if body is None:
        return result
    for row in body.select(".format-number, .format-select"):
        cvar, value = row.get("data-field"), row.find("td")
        if cvar and value:
            text = value.get_text(strip=True)
            if text and text != "Unknown":
                result[cvar] = text
    return result


def _player_paths() -> list[str]:
    """Player page URLs from the CS2 pro list, in its order."""
    soup = BeautifulSoup(_fetch(LIST_URL), "html.parser")
    urls: list[str] = []
    for link in soup.select("#pro-list-table tbody tr span.name a[href]"):
        url = urljoin(LIST_URL, link["href"].split("?")[0])
        if "/players/" in url and url not in urls:
            urls.append(url)
    return urls


def scrape() -> tuple[list[dict], dict[str, list[dict]], int, int]:
    """Read each player page once.

    Returns (crosshairs, {kind key: presets}, skipped, failed).
    """
    crosshairs: list[dict] = []
    presets: dict[str, list[dict]] = {kind.key: [] for kind in KINDS}
    skipped = failed = 0
    for url in _player_paths()[:MAX_PLAYERS]:
        try:
            if not _allowed(url):
                log.info("Skip (robots): %s", url)
                skipped += 1
                continue
            page = BeautifulSoup(_fetch(url), "html.parser")

            player = url.rstrip("/").rsplit("/", 1)[-1]
            heading = page.find("h1")
            name = (heading.get_text(strip=True) if heading else "") or player
            team_cell = page.select_one("tr.field-team td")
            team_link = team_cell.find("a") if team_cell else None
            team = (team_link or team_cell).get_text(strip=True) if team_cell else None
            common = {"name": name, "player": player, "team": team or None,
                      "source": SOURCE, "source_url": url}

            found = {
                VIDEO.key: _table_values(page.select_one("#cs2_video_settings")),
                FOV.key: _table_values(page.select_one("#cs2_viewmodel")),
                MOUSE.key: _table_values(page.select_one("#cs2_mouse")),
            }
            for key, settings in found.items():
                if settings:
                    presets[key].append({**common, "settings": settings})

            cvars = _crosshair_settings(page.select_one("#cs2_crosshair"))
            # Without cl_crosshair_length the site only knows the player's
            # crosshair from before CS2's September 2026 update, which CS2
            # no longer imports.
            if "cl_crosshair_length" not in cvars:
                log.info("Skip (no current crosshair): %s", url)
                skipped += 1
                continue  # The settings above were still collected.
            code = encode_settings(cvars)
            if not CODE_RE.fullmatch(code):
                log.info("Skip (invalid share code): %s", url)
                skipped += 1
                continue
            crosshairs.append({**common, "share_code": code})
        except Exception as exc:
            failed += 1
            log.warning("Failed to fetch %s: %s", url, exc)
    return crosshairs, presets, skipped, failed


# ---------- Storing ----------


def upsert(table: str, key: str, rows: list[dict]) -> tuple[int, int]:
    """Insert new rows; for existing ones (matched on `key`) refresh every
    column and last_seen_at. Returns (added, updated).

    Table and column names come from this file only, never from requests.
    """
    now = _now()
    added = updated = 0
    with connect() as conn:
        for row in rows:
            row = {**row, "last_seen_at": now}
            cols = list(row)
            cursor = conn.execute(
                f"INSERT OR IGNORE INTO {table} ({', '.join(cols)}) "
                f"VALUES ({', '.join(':' + c for c in cols)})",
                row,
            )
            if cursor.rowcount:
                added += 1
            else:
                sets = ", ".join(f"{c} = :{c}" for c in cols if c != key)
                conn.execute(f"UPDATE {table} SET {sets} WHERE {key} = :{key}", row)
                updated += 1
    return added, updated


def prune(run_start: str, complete: bool) -> int:
    """Remove what the app should no longer show; returns the rows removed.

    Always: rows from earlier sources. After a complete run also anything it
    didn't see, such as players who left the list.
    """
    removed = 0
    with connect() as conn:
        for table in ("crosshairs", *(kind.table for kind in KINDS)):
            removed += conn.execute(f"DELETE FROM {table} WHERE source != ?", (SOURCE,)).rowcount
            if complete:
                removed += conn.execute(
                    f"DELETE FROM {table} WHERE last_seen_at < ?", (run_start,)
                ).rowcount
    return removed


def _preset_row(kind: SettingKind, item: dict) -> dict:
    settings = item["settings"]
    return {
        "name": item["name"],
        "player": item["player"],
        "team": item["team"],
        **kind.column_values(settings),
        "settings_json": json.dumps(settings, ensure_ascii=False),
        "source": item["source"],
        "source_url": item["source_url"],
    }


def fetch_all(wait: bool = True) -> dict[str, int] | None:
    """One full pass over all sources; a failure never stops the API.

    With wait=False, returns None at once if a fetch is already running.
    """
    if not _fetch_all_lock.acquire(blocking=wait):
        return None
    try:
        result = {"added": 0, "updated": 0, "skipped": 0, "failed": 0, "removed": 0}
        for kind in KINDS:
            result[f"{kind.key}_added"] = result[f"{kind.key}_updated"] = 0

        try:
            run_start = _now()
            crosshairs, presets, result["skipped"], result["failed"] = scrape()
            result["added"], result["updated"] = upsert("crosshairs", "source_url", crosshairs)
            for kind in KINDS:
                rows = [_preset_row(kind, item) for item in presets[kind.key]]
                added, updated = upsert(kind.table, "source_url", rows)
                result[f"{kind.key}_added"], result[f"{kind.key}_updated"] = added, updated
            # Only a run that read every page, and found a sane number of
            # players (not a page whose layout changed), may drop players it
            # didn't see.
            complete = len(crosshairs) >= max(1, MAX_PLAYERS // 2) and result["failed"] == 0
            result["removed"] = prune(run_start, complete)
        except Exception as exc:
            log.exception("Player fetch failed: %s", exc)
            result["failed"] += 1

        log.info("Fetch done: %s", result)
        return result
    finally:
        _fetch_all_lock.release()


def _fetch_loop() -> None:
    """Run once at startup, then every FETCH_INTERVAL_HOURS."""
    while True:
        fetch_all()
        time.sleep(INTERVAL)


# ---------- App ----------


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    threading.Thread(target=_fetch_loop, name="crosshair-fetcher", daemon=True).start()
    yield


# FastAPI's own docs pages are public, so they're turned off here and served
# behind a password below.
app = FastAPI(
    title="CS2 Pro Crosshairs",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


def _origin_allowed(origin: str) -> bool:
    if CORS_ORIGINS:
        return origin in CORS_ORIGINS
    return re.fullmatch(LOCAL_ORIGIN_RE, origin) is not None


@app.middleware("http")
async def reject_foreign_origins(request: Request, call_next):
    """CORS alone only hides responses; a random website could still fire
    simple requests (like POST /refresh) at this local server. Requests that
    carry a browser Origin we don't trust are refused outright. Tools like
    curl send no Origin and are unaffected."""
    origin = request.headers.get("origin")
    if origin and not _origin_allowed(origin):
        return JSONResponse(status_code=403, content={"detail": "Origin not allowed"})
    return await call_next(request)


@app.middleware("http")
async def limit_requests(request: Request, call_next):
    """Refuse an IP address that sends too many requests (see rate_limit.py)."""
    host = request.client.host if request.client else "unknown"
    wait = rate_limit.check(host, request.url.path)
    if wait is not None:
        return JSONResponse(
            status_code=429,
            content={"detail": f"Too many requests. Try again in {wait} seconds."},
            headers={"Retry-After": str(wait)},
        )
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=None if CORS_ORIGINS else LOCAL_ORIGIN_RE,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(crosshairs_router)


# Report invalid request data as 400 instead of FastAPI's default 422.
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    return JSONResponse(status_code=400, content={"detail": jsonable_encoder(exc.errors())})


@app.get("/openapi.json", include_in_schema=False, dependencies=[Depends(require_docs_login)])
def openapi_schema():
    return JSONResponse(app.openapi())


@app.get("/docs", include_in_schema=False, dependencies=[Depends(require_docs_login)])
def swagger_docs():
    return get_swagger_ui_html(openapi_url="/openapi.json", title=f"{app.title} - docs")


@app.get("/redoc", include_in_schema=False, dependencies=[Depends(require_docs_login)])
def redoc_docs():
    return get_redoc_html(openapi_url="/openapi.json", title=f"{app.title} - docs")


@app.get("/health", tags=["health"])
def health():
    tables = {"crosshairs": "crosshairs"}
    tables.update({kind.table: kind.table for kind in KINDS})
    with connect() as conn:
        counts = {
            name: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            for name, table in tables.items()
        }
    return {"status": "ok", **counts}


@app.post("/refresh", tags=["admin"], dependencies=[Depends(require_admin)])
def refresh():
    """Trigger a fetch now (409 if one is already running). Needs
    `Authorization: Bearer <ADMIN_TOKEN>`."""
    result = fetch_all(wait=False)
    if result is None:
        raise HTTPException(status_code=409, detail="A fetch is already running")
    return result


# ---------- Pro presets, per kind ----------
# Users' own saved settings are not kept here: the desktop app stores them on
# the user's PC.


def _decode(row, json_col: str, field: str) -> dict:
    data = dict(row)
    data[field] = json.loads(data.pop(json_col))
    return data


def _add_setting_routes(kind: SettingKind) -> None:
    """Register GET list / GET one for pro presets, e.g. /video-settings."""
    pro_tag = kind.label.lower()

    def latest(limit: int = Query(10, ge=1, le=200)):
        with connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM {kind.table} ORDER BY last_seen_at DESC, id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [_decode(row, "settings_json", "settings") for row in rows]

    def get_one(settings_id: int):
        with connect() as conn:
            row = conn.execute(
                f"SELECT * FROM {kind.table} WHERE id = ?", (settings_id,)
            ).fetchone()
        if row is None:
            label = kind.label[0].upper() + kind.label[1:]
            raise HTTPException(status_code=404, detail=f"{label} not found")
        return _decode(row, "settings_json", "settings")

    k = kind.key
    app.get(f"/{kind.path}", response_model=list[kind.out_model], tags=[pro_tag],
            name=f"latest_{k}_settings",
            description=f"The most recently seen pro {kind.label} presets "
                        f"(`?limit=` 1-200, default 10).")(latest)
    app.get(f"/{kind.path}/{{settings_id}}", response_model=kind.out_model, tags=[pro_tag],
            name=f"get_{k}_settings")(get_one)


for _kind in KINDS:
    _add_setting_routes(_kind)
