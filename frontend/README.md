# Proset: desktop app

Electron + React + TypeScript, built with electron-vite and styled with Tailwind CSS.

All commands run from this `frontend` folder.

```powershell
npm install        # once
npm run dev        # start the app with live reload
npm run build      # production build into out/
npm start          # run the production build
npm run typecheck  # TypeScript check
npm run dist       # Windows installer into release\ (needs .env.production, see below)
```

**Server address:** the installer connects to the backend server named by `MAIN_VITE_API_URL` in `.env.production` (copy `.env.example`). Without it, the app uses `http://127.0.0.1:8000`, which is what `npm run dev` wants. `CS2_OVERLAY_API_URL` overrides both when the app starts.

If `npm install` didn't download Electron (error "Electron failed to install correctly"), run `node node_modules\electron\install.js`.

## How it fits together

- **`src/main/`**: Electron main process. Opens the window and sends the page's API calls to the server over IPC, so the page has no network or Node access.
  - **My settings:** what you save with **Save as mine** stays on this PC, in `%APPDATA%\Proset\my-settings.json`, never on the server. The uninstaller deletes that folder (`deleteAppDataOnUninstall`); updates keep it.
  - **Development:** if the server address is local, it starts `..\backend\venv\Scripts\python.exe -m uvicorn main:app` when that isn't already running, and stops it on exit.
  - Only one copy of the app runs at a time.
- **`src/preload/`**: exposes a small fixed API to the pages as `window.overlay`:
  - `request` and `copy`
  - My settings: `mine.list`, `mine.add`, `mine.remove`, `mine.onChange`
  - the overlay state and settings: `getState`, `onState`, `setSettings`, `setExpanded`
  - switching modes and quitting: `toOverlay`, `toApp`, `quit`
- **`src/renderer/`**: the React UI.
  - `api.ts`: typed backend calls
  - `mySaved.ts`: the My settings list (`useMySaved`); `crosshairCode.ts` decodes share codes on the PC for previews of saved crosshairs
  - `components/CrosshairPreview.tsx`: the crosshair "bench". It draws a crosshair from its decoded share code on a zoomed pixel grid (one square is one pixel at 1080p, approximately), against a light wall, a dark corner or the sky
  - `components/ProList.tsx`: the shared layout pieces (roster, split view, headings, buttons, spec rows)
  - `pages/`: one file per screen

## Overlay mode

The app has two modes, and only one is on screen at a time:

- **Full app:** the main window.
- **Overlay:** a small tab on the edge of the screen (left middle by default) that stays above other windows, including borderless or windowed games.
  - Clicking the tab opens a compact panel with the same four sections plus **Mine**. Each row shows the value that matters for that section (a tiny crosshair, eDPI or sensitivity, resolution, FOV), so players can be compared without opening them. Click a player to see more, then use **Copy** or **Save as mine**. **Mine** lists what you saved, to copy or remove.
  - A thin blue strip marks the screen edge the overlay is docked to. If the server isn't reachable yet (for example, it's still starting), the panel keeps retrying by itself.
  - The panel's buttons open the overlay settings, open the full app, or close the panel. **Esc** also closes it.

**Switching between modes:**

- **To the overlay:** use **Switch to overlay** in the full app's header, or close the main window. Closing can be set to quit instead.
- **To the full app:** use the expand button in the panel.
- **From anywhere:** **Ctrl+Shift+O** opens or closes the panel, and from the full app it switches to the overlay with the panel open.

**Overlay settings** (gear icon in the panel, or **Settings** in the full app):

- the screen edge, and how far down the tab sits
- how visible the tab is while idle
- the panel size
- whether the panel closes when you click elsewhere
- what closing the full app does
- which mode the app opens in

The settings save to `%APPDATA%\Proset\overlay-settings.json`. The overlay can't appear over a game running in exclusive fullscreen; use borderless windowed mode in CS2.

How it's built:

- **Windows:** `src/main/index.ts` runs both windows.
- **Pages:** both windows load the same page. With `?view=overlay` it renders `src/renderer/src/overlay/OverlayApp.tsx` instead of the full app.
- **Settings:** `src/shared/overlaySettings.ts` defines the settings, used by both sides.

## Design

The look is called the "zeroing bench". The design tokens are in `styles.css`:

- **Colours:** slate gunmetal, range-sand (`sand`) for the main action on a screen, and sight-blue (`sight`) for what's selected or focused.
- **Fonts:** Chakra Petch for player names, headings and big numbers (its cut corners match the logo), Barlow for everything else. Both are bundled from `@fontsource`, so they work offline.
- **Cut corners:** buttons, stat tiles and panels lose their top-right and bottom-left corners like the P in the logo (`.chamfer` in `styles.css`, size set with `--cut`).
- **Monospace:** used only for share codes and console commands.
- **Themes:** dark (gunmetal) and light (cool range concrete), or **System** to follow Windows. It's the first option in Settings, saved with the overlay settings. The main process sets Electron's `nativeTheme.themeSource`, so `styles.css` switches on `prefers-color-scheme` and both windows change together.
- **The 3D range** (`three/range.ts`, Three.js): in the main app the crosshair sits on a lit concrete wall with crates. Aiming moves the camera a little, so the crates shift against the wall; a click leaves a shot mark where it lands and kicks the camera up. Changing the backdrop glides the light and camera (Sky tilts up over the wall). The crosshair stays a pixel-exact SVG on top. The scene draws only while something moves, then stops.
- **The 3D logo** (`three/logo3d.ts`): while the app connects, the P turns into view and the crosshair arms lock on.
- **Three.js loads on demand**, the first time one of those appears, so start-up and the overlay don't carry it. The overlay never uses WebGL: it sits on top of the game and shouldn't take GPU time from it.
- **Motion:** only where it shows what changed. The rail tile slides to the picked section, the roster highlight follows the mouse, numbers roll to the next player's values, Copy confirms with a tick, the drawer and toast slide in. The logo's arms close in once on launch. All of it, 3D included, is turned off when Windows has animations disabled.

## Screens

The rail on the left switches screens; its bottom holds the server status, Reload, Settings and the switch to the overlay. Every screen has the same layout: a searchable roster, then the picked player.

- **Picking a player:** hover a row to preview it, click it (or use the arrow keys) to keep it.
- **Copy:** each row has a quick Copy button.
- **Save as mine:** adds the player's settings to the **My settings** tab. Rows already saved say "saved".

| Screen | Detail area | Actions |
| --- | --- | --- |
| Crosshairs | The 3D range with backdrop choice, gap, size and thickness, the other settings, and the code. Paste your own code under the roster to save it | Copy code, Save as mine |
| Mouse | Sensitivity, DPI and eDPI (worked out when missing), plus a calculator: "at your mouse DPI, set sensitivity to X" | Copy command (`sensitivity …`), Save as mine |
| Video | Resolution, aspect ratio and scaling, then every other video setting | Copy settings (as text), Save as mine |
| Viewmodel | FOV and offsets, then presetpos and bob | Copy commands (`viewmodel_fov …; …`), Save as mine |
| My settings | Everything you saved, grouped by kind, newest first. Works even when the server is offline | Copy, Remove |

The settings screens are one component (`pages/SettingsPage.tsx`), configured per kind in `pages/settingsConfigs.tsx`. My settings is `pages/MySettingsPage.tsx`.

Shortcut: **Ctrl+Shift+O** opens or closes the overlay panel (see Overlay mode).

## Dev aid

`CS2_OVERLAY_SCREENSHOT=C:\path\shot.png` saves a screenshot of the visible window after loading and quits. Options:

- `CS2_OVERLAY_SCREENSHOT_DELAY`: how long to wait first, in milliseconds.
- `CS2_OVERLAY_SCREENSHOT_JS`: a script to run in the page before the screenshot.
- `CS2_OVERLAY_START=overlay` or `app`: which mode to start in, overriding the setting.
- `CS2_OVERLAY_EXPANDED=1`: start with the overlay panel open.
