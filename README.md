<p align="center">
  <img src="frontend/build/icon.png" width="96" alt="Proset logo">
</p>

<h1 align="center">Proset</h1>

<p align="center">
  Pro players' CS2 crosshairs, mouse, video and viewmodel settings in one Windows app,<br>
  with a small overlay you can open on top of the game.
</p>

<p align="center">
  <a href="https://github.com/ayanabdullah20/proset/releases/latest"><b>Download for Windows</b></a>
</p>

![Crosshairs screen: the player list, apEX's crosshair on the 3D range, and its settings](docs/screenshots/crosshairs.png)

## Download and install

1. Open the [latest release](https://github.com/ayanabdullah20/proset/releases/latest) and download `Proset-Setup-<version>.exe`.
2. Run it. It installs for your Windows user only, so it doesn't need admin rights.
3. Windows SmartScreen may say "Windows protected your PC" because the installer isn't code-signed. Click **More info**, then **Run anyway**.

Proset runs on Windows 10 and 11. The player data comes from a server, so it needs an internet connection; the first start after a quiet spell can take a minute while the server wakes up.

## Features

- **Crosshairs.** 25 pros' crosshair share codes. Each one is decoded and drawn on a lit 3D firing range: point at it to aim, click to test fire, and switch between a light wall, a dark corner and the sky. The crosshair is drawn pixel for pixel as it looks at 1080p. **Copy code** puts the `CS…` code on the clipboard for CS2's crosshair import. These are codes in the format CS2 uses since its September 2026 crosshair update; older `CSGO-…` codes no longer import.
- **Mouse.** Sensitivity, DPI and eDPI per player, plus a converter: enter your own DPI and it gives the sensitivity that matches the pro's eDPI.
- **Video and viewmodel.** Resolution, aspect ratio and scaling mode, the rest of each player's video settings, and FOV and offsets with a **Copy commands** button for the console.
- **My settings.** **Save as mine** keeps any player's settings in your own list. It's stored on your PC only, works without the server, and you can also paste your own crosshair code into it.
- **Overlay.** A small tab on the edge of the screen. Open it with a click or **Ctrl+Shift+O** to look up and copy settings while CS2 is running. It works with CS2 in windowed or borderless mode, not exclusive fullscreen.
- **Dark and light themes,** or follow Windows.
- **Tray icon and updates.** Proset has an icon among the hidden icons by the clock: click it to open the app, or right-click it to open the overlay, check for updates or quit. New versions are offered in the app; nothing is installed without asking.

| | |
| --- | --- |
| ![The mouse screen with stat tiles and the DPI converter](docs/screenshots/mouse.png) | ![The overlay panel on the edge of the screen](docs/screenshots/overlay.png) |
| Mouse settings and the DPI converter | The in-game overlay |
| ![The 3D range tilted up to the sky backdrop, with shot marks](docs/screenshots/range-sky.png) | ![The light theme with the dark-corner backdrop](docs/screenshots/light-theme.png) |
| The sky backdrop after test fire | Light theme, dark-corner backdrop |

## Privacy

- Proset doesn't read game memory, inject anything into CS2 or draw over the game itself; the overlay is a separate window.
- Your saved settings stay in `%APPDATA%\Proset` on your PC. The server only sends pro data out and stores nothing from users.
- Uninstalling removes the app and that folder.

## How it's built

| Part | Folder | Built with |
| --- | --- | --- |
| Desktop app | [`frontend/`](frontend/README.md) | Electron, React 19, TypeScript, Tailwind CSS 4, Three.js for the 3D range and logo |
| Server | [`backend/`](backend/README.md) | Python, FastAPI, SQLite; deployed on [Render](https://render.com) with Docker |

The server reads the public player pages on [prosettings.net](https://prosettings.net/lists/cs2/) once a day, checking robots.txt and waiting at least 2 seconds between requests. It builds each player's crosshair code from the crosshair settings listed on the page, stores the codes and settings and serves them to the app. The app asks the server for the lists through Electron's main process; the pages themselves never touch the network.

The logo and app icon are drawn in SVG (`frontend/build/icon.svg`, plus `icon-small.svg` for 16 to 48 px). After changing them, run `npm run icons` in `frontend` to rebuild `icon.ico` and `icon.png`.

## Running it from source

You need Python 3 and Node.js. From the project folder:

```powershell
npm run dev
```

`scripts/dev.mjs` does the rest:

1. It creates `backend\venv` and installs `backend\requirements.txt`. This happens on the first run, and again whenever that file changes.
2. It runs `npm install` in `frontend` the first time, and again whenever `frontend\package.json` changes.
3. It starts the app. The app starts the backend on `http://127.0.0.1:8000` and stops it when you close the window.

## Publishing a release

1. **Server:** the backend runs on Render's free plan (see [Deploying](backend/README.md#deploying)). Pushing a change under `backend/` deploys it again.
2. **Server address:** copy `frontend\.env.example` to `frontend\.env.production` and set `MAIN_VITE_API_URL` to the server's address.
3. **Installer:** raise `version` in `frontend\package.json`, then run `npm run dist` in `frontend`. The result is `frontend\release\Proset-Setup-<version>.exe`.
4. **GitHub:** create a release for that version, tagged `v<version>` (for example `v0.2.0`), and attach three files from `frontend\release`: `Proset-Setup-<version>.exe`, `Proset-Setup-<version>.exe.blockmap` and `latest.yml`. The installer is too large to commit (GitHub's limit is 100 MB per file), so it lives on the Releases page. Publish it as a normal release, not a draft or pre-release.

Installed copies (0.2.0 and later) check the latest GitHub release a little after they start and every 6 hours, using `latest.yml`. When it has a newer version, the app asks whether to update; if the user agrees it downloads the update and offers to restart now or install it when Proset quits. If only the overlay is on screen, as during a game, a tray notification appears instead and the question waits until Proset is opened. **Check for updates** in the tray icon's menu checks at once.

To try a build against a different server without rebuilding, start the app with `$env:CS2_OVERLAY_API_URL = "https://..."` set. The `CS2_OVERLAY_*` names are from the app's earlier name and still work.

What the installer sets up:

- The app in `%LOCALAPPDATA%\Programs\Proset`, with Start menu and desktop shortcuts.
- Saved settings in `%APPDATA%\Proset\my-settings.json`. Updating keeps them; uninstalling deletes them.
- On first start, anything saved by the old "CS2 Overlay" version (`%APPDATA%\cs2-overlay`) moves to `%APPDATA%\Proset`.

## Credits

Made by [ayanabdullah20](https://github.com/ayanabdullah20). Player settings come from [prosettings.net](https://prosettings.net/lists/cs2/). Proset isn't affiliated with or endorsed by Valve; Counter-Strike and CS2 are trademarks of Valve Corporation.
