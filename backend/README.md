# Proset: backend

FastAPI + SQLite backend: it fetches pro CS2 crosshairs and settings from the web, stores them in SQLite, and serves them to the desktop app in `../frontend`. In production it runs on a server online that every user's app connects to. No game memory reading or injection.

All commands below run from this `backend` folder.

## Install

```powershell
python -m venv venv
.\venv\Scripts\python -m pip install -r requirements.txt
```

For development the venv must be at `backend\venv`: the desktop app (`npm run dev`) starts the backend from there.

## Run

To run it on its own:

```powershell
.\venv\Scripts\python -m uvicorn main:app --reload
```

- API docs: http://127.0.0.1:8000/docs (off until you set a password: `$env:DOCS_PASSWORD = "<password>"` before starting; the username is `admin`)
- A fetch runs once on startup and then every 24 hours (in a background thread).
- `app.db` and its tables are created automatically on startup (SQLite WAL mode).

## Deploying

### On Render (free)

`render.yaml` in the project root describes the service, so Render sets it up from the repository:

1. Put the project on GitHub (a private repository is fine).
2. On [render.com](https://render.com): **New > Blueprint**, connect GitHub, pick the repository, then **Apply**. Render builds `backend/Dockerfile` and starts the service.
3. When it shows **Live**, copy its address (e.g. `https://proset-api.onrender.com`) and open `<address>/health` in a browser to check it.
4. Put the address in `frontend\.env.production` and build the installer (see the main README).

Each push to GitHub that changes `backend/` deploys again by itself. The admin token for `POST /refresh` and the password for `/docs` (`DOCS_PASSWORD`, username `admin`) are under the service's **Environment** tab.

On the free plan:

- The server sleeps after 15 minutes without requests. The next request wakes it, which takes about a minute; the app shows "Connecting" meanwhile.
- There's no permanent disk, so each wake starts with an empty database and fetches the pro data again, about another minute. The lists fill in by themselves.

Render's paid plans (or Railway) stay awake and can keep `app.db` on a disk.

### With Docker on your own server

The server needs Docker (or Python 3.13). With Docker, from this folder:

```bash
docker build -t proset-backend .
docker run -d --restart unless-stopped -p 127.0.0.1:8000:8000 \
  -v cs2data:/data -e ADMIN_TOKEN=<a long random string> \
  -e DOCS_PASSWORD=<another long random string> proset-backend
```

- **HTTPS:** put a reverse proxy in front of port 8000 (Caddy, nginx, or your host's built-in one) so the app connects over `https://`.
- **Data:** `app.db` lives in the `/data` volume. It only holds the fetched pro data, which the next fetch rebuilds. Users' own saved settings are kept by the desktop app on each user's PC, not here.
- **One process only:** run a single Uvicorn worker. The scraper thread, its locks and the request counts live in that one process.
- **First start:** the database is empty until the first fetch finishes, about a minute.

Without Docker: `pip install -r requirements.txt`, set `CS2_OVERLAY_DATA_DIR`, then run `uvicorn main:app --host 0.0.0.0 --port 8000 --proxy-headers` under a service manager such as systemd.

### Optional environment variables

Set them in PowerShell before starting Uvicorn, for example:
`$env:FETCH_INTERVAL_HOURS = "6"`

| Variable | Default | Meaning |
| --- | --- | --- |
| `FETCH_INTERVAL_HOURS` | `24` | Hours between automatic fetches |
| `REQUEST_DELAY_SECONDS` | `2` | Minimum gap between requests to the source site |
| `MAX_PLAYERS` | `25` | How many player pages to check per fetch |
| `USER_AGENT` | `CS2OverlayCrosshairBot/1.0 ...` | Custom User-Agent header |
| `CS2_OVERLAY_DATA_DIR` | *(this folder)* | Where `app.db` is kept (`/data` in the Docker image) |
| `ADMIN_TOKEN` | *(empty: `/refresh` is off)* | Lets you start a fetch by hand: `POST /refresh` with `Authorization: Bearer <token>` |
| `DOCS_PASSWORD` | *(empty: the docs are off)* | Password for the API docs: `/docs`, `/redoc` and `/openapi.json`. Plain ASCII characters only |
| `DOCS_USERNAME` | `admin` | Username for the API docs |
| `FORWARDED_ALLOW_IPS` | *(private networks in the Docker image)* | Proxies whose `X-Forwarded-For` is believed. Add the ranges of any public proxy in front, such as Cloudflare |
| `CORS_ORIGINS` | *(empty: any `localhost` / `127.0.0.1` port)* | Comma-separated browser origins allowed to call the API, e.g. `http://localhost:5173`. An Electron page loaded from `file://` sends `null`. |

### Request limits

Each IP address gets this many requests per minute (set in `rate_limit.py`). Above that the answer is `429` with a `Retry-After` header.

| Endpoints | Limit |
| --- | --- |
| `/health` | 120 |
| `/crosshairs` and the settings endpoints, together | 60 |
| `/docs`, `/redoc`, `/openapi.json`, together | 10 |
| `/refresh` | 5 |

The proxy in front has to pass on the user's address, or all users share one limit. Caddy does this by itself; nginx needs `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`. Only allow port 8000 to be reached through the proxy (`-p 127.0.0.1:8000:8000`), otherwise people can fake their address.

### Who can call the API

- **Browser pages:** requests from a page whose origin isn't allowed (see `CORS_ORIGINS`) are refused with `403`. The desktop app sends its requests from Electron's main process, which sends no `Origin`, so it's unaffected, and so are tools like `curl`.
- **Read-only for users:** every endpoint except `/refresh` only reads pro data. Nothing users send is stored.
- **Manual fetch:** `POST /refresh` needs the admin token. It's off when `ADMIN_TOKEN` isn't set.
- **API docs:** `/docs`, `/redoc` and `/openapi.json` ask for a username and password. They're off when `DOCS_PASSWORD` isn't set.

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/crosshairs` | Latest pro crosshair codes (`?limit=` 1–200, default 10). Each has a `look` object decoded from the share code (colour, style, outline, dot…) for previews. For current codes `look.settings` has the values as set in CS2 and `look.pixels` their size at 1080p; `gap`, `size` and `thickness` stay in the old units so earlier app versions still draw them |
| GET | `/crosshairs/{id}` | One stored crosshair (404 if missing) |
| GET | `/video-settings` | Latest pro video-setting presets (`?limit=` 1–200, default 10) |
| GET | `/video-settings/{id}` | One stored video preset (404 if missing) |
| GET | `/fov-settings` | Latest pro viewmodel/FOV presets (`?limit=` 1–200, default 10) |
| GET | `/fov-settings/{id}` | One stored FOV preset (404 if missing) |
| GET | `/mouse-settings` | Latest pro sensitivity/DPI presets (`?limit=` 1–200, default 10) |
| GET | `/mouse-settings/{id}` | One stored mouse preset (404 if missing) |
| GET | `/health` | Health check and stored counts |
| POST | `/refresh` | Run a fetch now (needs `Authorization: Bearer <ADMIN_TOKEN>`); returns `added`, `updated`, `skipped`, `failed`, `removed` (`409` if a fetch is already running) |
Example:

```powershell
curl http://127.0.0.1:8000/crosshairs
curl -X POST http://127.0.0.1:8000/refresh -H "Authorization: Bearer <ADMIN_TOKEN>"
```

The old per-user endpoints (`/my-*`, `/device-id`) were removed. On startup the server drops their tables (`my_crosshair`, `my_video_settings`, `my_fov_settings`, `my_mouse_settings`) from an existing `app.db`.

## Where the data comes from

`https://prosettings.net/lists/cs2/` is the configured source: the first `MAX_PLAYERS` players of its pro list table, in its order. Each player page is fetched **once** and yields every row of its "Mouse" table (DPI, sensitivity, eDPI, zoom sensitivity, Hz…), its "Viewmodel" table (FOV, Offset X/Y/Z) and its "Video Settings" tables (resolution, aspect ratio, scaling mode, brightness, display mode and the advanced video settings).

The page doesn't contain the crosshair code itself; the site's script builds it in the browser from the crosshair table. `crosshair_code.py` does the same from that table's console variables (`cl_crosshair_length`, `cl_crosshair_gap`, …), producing the same code the site shows. These are codes in CS2's current format, `CS` plus 44 characters, used since CS2's September 2026 crosshair update; `CSGO-…` codes from before it no longer import. A player whose table has no `cl_crosshair_length` only has a crosshair from before the update listed, so they get no crosshair (their other settings are still stored).

Rows are matched on the player page's URL: new players are added, and existing rows get their code or settings and `last_seen_at` refreshed. Rows from earlier sources are removed, and after a run in which every page was read, so are players no longer on the list. On startup an `app.db` from before this change has its crosshairs table rebuilt; the fetch at startup fills it again. robots.txt is checked before every host/page and requests are spaced at least 2 seconds apart by default. `/refresh` reports `added`, `updated`, `video_added`, `video_updated`, `fov_added`, `fov_updated`, `mouse_added`, and `mouse_updated`.
