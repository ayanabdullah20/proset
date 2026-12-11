# Proset

A desktop companion for CS2: browse pro players' crosshairs and settings, and save your own. It never reads game memory or draws over the game.

The logo is in `frontend\build\icon.svg` (with `icon-small.svg` for small sizes). After changing it, run `npm run icons` in `frontend` to rebuild `icon.ico` and `icon.png`.

| Folder | What it is |
| --- | --- |
| [`backend/`](backend/README.md) | Python FastAPI + SQLite server that downloads and stores the pro data. It runs on your own server online. |
| [`frontend/`](frontend/README.md) | Electron + React desktop app that users install. It connects to that server. |

## Quick start (development, everything on this PC)

From this folder:

```powershell
npm run dev
```

That's all you need. You only need Python 3 and Node.js installed. `scripts/dev.mjs` does the rest:

1. It creates `backend\venv` and installs `backend\requirements.txt`. This happens on the first run, and again whenever that file changes.
2. It runs `npm install` in `frontend` the first time, and again whenever `frontend\package.json` changes.
3. It starts the app. The app starts the backend on `http://127.0.0.1:8000` and stops it when you close the window.

## Going live

1. **Put the backend on a server.** The simplest is Render's free plan, set up from `render.yaml` (see [Deploying](backend/README.md#deploying)). You get an HTTPS address such as `https://proset-api.onrender.com`.
2. **Point the app at it:** copy `frontend\.env.example` to `frontend\.env.production` and set `MAIN_VITE_API_URL` to that address.
3. **Build the installer:** run `npm run dist` in `frontend`. The result is `frontend\release\Proset-Setup-<version>.exe`, which contains only the app. Raise `version` in `frontend\package.json` for each new release.

To try a build against a different server without rebuilding, start the app with `$env:CS2_OVERLAY_API_URL = "https://..."` set. (The `CS2_OVERLAY_*` variable names were kept from before the rename, so existing setups keep working.)

What the installed app does:

- It installs for the current user, in `%LOCALAPPDATA%\Programs\Proset`, with Start menu and desktop shortcuts. No admin rights are needed.
- Settings saved with **Save as mine** stay on the user's PC, in `%APPDATA%\Proset\my-settings.json`, and appear in the **My settings** tab. The server never gets them.
- Uninstalling removes the app and that folder, so the saved settings go with it. Updating keeps them.
- The app was called "CS2 Overlay" before. On first start it moves anything saved under `%APPDATA%\cs2-overlay` (or `CS2 Overlay`) into `%APPDATA%\Proset` and deletes the old folder.
