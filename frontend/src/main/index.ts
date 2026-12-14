/**
 * Electron main process: runs the two windows and forwards API calls from
 * them to the backend server (so the pages themselves never talk to the network).
 *
 * Two modes, never both on screen:
 * - Full app: the main window.
 * - Overlay: a small tab on the screen edge (left middle by default), always
 *   on top. Clicking it opens a compact panel; the panel can open the full app.
 * Closing the main window switches to the overlay (or quits, per the overlay
 * settings, which live in %APPDATA%\Proset\overlay-settings.json).
 * While it runs, Proset has an icon in the notification area (the hidden
 * icons by the clock): click it to open the app, or right-click it to open
 * the overlay, check for updates or quit. Updates come from the GitHub
 * releases and are only installed when the user agrees (see updater.ts).
 *
 * The backend runs separately, on a server. Its address is MAIN_VITE_API_URL,
 * baked in at build time from frontend\.env.production (see .env.example);
 * CS2_OVERLAY_API_URL overrides it when the app starts. Without either, it is
 * http://127.0.0.1:8000, and in development the app then starts the local
 * backend from ..\backend\venv if it isn't running.
 *
 * Settings saved with "Save as mine" stay on this PC only, in
 * %APPDATA%\Proset\my-settings.json. The uninstaller deletes that folder.
 */
import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, screen, shell, Tray } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import iconPath from '../../build/icon.png?asset'
import trayIconPath from '../../build/icon.ico?asset'
import { MAX_SAVED_ITEMS, sameSaved, sanitizeList, sanitizeNewItem, type SavedItem } from '../shared/mySettings'
import { checkForUpdatesNow, onAppShown, setUpUpdates } from './updater'
import { PANEL_SIZES, TAB_SIZE, THEME_BACKGROUNDS, sanitizeSettings, type OverlaySettings } from '../shared/overlaySettings'

const API_BASE = (
  process.env.CS2_OVERLAY_API_URL ||
  import.meta.env.MAIN_VITE_API_URL ||
  'http://127.0.0.1:8000'
).replace(/\/+$/, '')
const IS_LOCAL_API = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API_BASE)
const TOGGLE_SHORTCUT = 'CommandOrControl+Shift+O'
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE'])

let backend: ChildProcess | null = null
let mainWin: BrowserWindow | null = null
let overlayWin: BrowserWindow | null = null
let overlayExpanded = false
let quitting = false
let tray: Tray | null = null
let settings: OverlaySettings

/**
 * The app used to be called "CS2 Overlay" and kept its data in
 * %APPDATA%\cs2-overlay (or "CS2 Overlay" when installed). Move the user's
 * saved settings, overlay settings and page storage (backdrop, DPI) into this
 * app's folder, then delete the old folder, so the uninstaller (which only
 * knows the new name) still leaves nothing behind. The old folder is only
 * deleted once everything in it that matters was copied.
 */
function moveOldData(): void {
  const current = app.getPath('userData')
  for (const name of ['cs2-overlay', 'CS2 Overlay']) {
    const old = join(app.getPath('appData'), name)
    if (!existsSync(old) || resolve(old).toLowerCase() === resolve(current).toLowerCase()) continue
    try {
      mkdirSync(current, { recursive: true })
      for (const entry of ['my-settings.json', 'overlay-settings.json', 'Local Storage']) {
        const from = join(old, entry)
        const to = join(current, entry)
        if (existsSync(from) && !existsSync(to)) cpSync(from, to, { recursive: true })
      }
      rmSync(old, { recursive: true, force: true })
      console.log(`Moved data from ${old} to ${current}`)
    } catch (err) {
      // Keep the old folder; the next start tries again.
      console.error(`Could not move data from ${old}`, err)
    }
  }
}

// ---------- Overlay settings ----------

const settingsFile = () => join(app.getPath('userData'), 'overlay-settings.json')

function loadSettings(): OverlaySettings {
  try {
    return sanitizeSettings(JSON.parse(readFileSync(settingsFile(), 'utf8')))
  } catch {
    return sanitizeSettings({})
  }
}

function saveSettings(next: OverlaySettings): void {
  settings = next
  try {
    writeFileSync(settingsFile(), JSON.stringify(settings, null, 2), 'utf8')
  } catch (err) {
    console.error('Could not save overlay settings', err)
  }
  applyTheme()
  layoutOverlay()
  broadcast()
}

/**
 * The theme setting drives Electron's own theme, so the pages' CSS
 * (prefers-color-scheme), scrollbars and form controls all follow it, and
 * 'system' tracks Windows.
 */
function applyTheme(): void {
  nativeTheme.themeSource = settings.theme
  mainWin?.setBackgroundColor(themeBackground())
}

const themeBackground = () => THEME_BACKGROUNDS[nativeTheme.shouldUseDarkColors ? 'dark' : 'light']

/** Tell both windows the current settings and overlay state. */
function broadcast(): void {
  const state = { settings, expanded: overlayExpanded }
  for (const w of [mainWin, overlayWin]) {
    if (w && !w.isDestroyed()) w.webContents.send('overlay:state', state)
  }
}

// ---------- My settings ("Save as mine"), kept on this PC ----------

const mySettingsFile = () => join(app.getPath('userData'), 'my-settings.json')
let mySaved: SavedItem[] = []

function loadMySaved(): SavedItem[] {
  try {
    return sanitizeList(JSON.parse(readFileSync(mySettingsFile(), 'utf8')))
  } catch {
    return []
  }
}

/** Write the list and tell both windows. Throws if the file can't be written. */
function storeMySaved(next: SavedItem[]): SavedItem[] {
  writeFileSync(mySettingsFile(), JSON.stringify(next, null, 2), 'utf8')
  mySaved = next
  for (const w of [mainWin, overlayWin]) {
    if (w && !w.isDestroyed()) w.webContents.send('mine:changed', mySaved)
  }
  return mySaved
}

// ---------- Backend (development) ----------

async function backendHealthy(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

/** Development only: start ..\backend if the app points at this PC. */
async function startLocalBackend(): Promise<void> {
  if (app.isPackaged || !IS_LOCAL_API || (await backendHealthy())) return
  const dir = resolve(app.getAppPath(), '..', 'backend')
  const python = join(dir, 'venv', 'Scripts', 'python.exe')
  if (!existsSync(python)) {
    console.error(`Backend venv not found at ${python}; start the backend yourself.`)
    return
  }
  const port = new URL(API_BASE).port || '80'
  backend = spawn(python, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', port], {
    cwd: dir,
    windowsHide: true,
    stdio: 'inherit'
  })
  backend.on('exit', (code) => {
    console.log(`Backend exited (${code})`)
    backend = null
  })
}

// ---------- Windows ----------

const webPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false
}

function loadPage(w: BrowserWindow, view: 'app' | 'overlay'): void {
  if (process.env.ELECTRON_RENDERER_URL) w.loadURL(`${process.env.ELECTRON_RENDERER_URL}?view=${view}`)
  else w.loadFile(join(__dirname, '../renderer/index.html'), { query: { view } })
  // Links (e.g. a player's source page) open in the normal browser.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
}

function createMainWindow(): BrowserWindow {
  const w = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 860,
    minHeight: 620,
    backgroundColor: themeBackground(),
    title: 'Proset',
    icon: iconPath,
    autoHideMenuBar: true,
    show: false,
    webPreferences
  })
  // The close button switches to the overlay unless the settings say quit.
  w.on('close', (e) => {
    if (quitting || settings.closeAction === 'quit') return
    e.preventDefault()
    showOverlay(false)
  })
  w.on('closed', () => (mainWin = null))
  loadPage(w, 'app')
  return w
}

function createOverlayWindow(): BrowserWindow {
  const w = new BrowserWindow({
    ...TAB_SIZE,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    title: 'Proset',
    icon: iconPath,
    webPreferences
  })
  // 'screen-saver' keeps it above borderless/windowed games too.
  w.setAlwaysOnTop(true, 'screen-saver')
  w.on('blur', () => {
    if (overlayExpanded && settings.collapseOnBlur) setExpanded(false)
  })
  w.on('closed', () => (overlayWin = null))
  loadPage(w, 'overlay')
  return w
}

/** Place the overlay on its edge: just the tab, or the open panel. */
function layoutOverlay(): void {
  if (!overlayWin || overlayWin.isDestroyed()) return
  const area = screen.getPrimaryDisplay().workArea
  const panel = PANEL_SIZES[settings.panelSize]
  const size = overlayExpanded
    ? { width: panel.width, height: Math.min(panel.height, area.height - 16) }
    : TAB_SIZE
  const x = settings.edge === 'left' ? area.x : area.x + area.width - size.width
  const y = area.y + Math.round(((area.height - size.height) * settings.position) / 100)
  overlayWin.setBounds({ x, y, ...size })
}

function setExpanded(expanded: boolean): void {
  overlayExpanded = expanded
  layoutOverlay()
  if (expanded) overlayWin?.focus()
  broadcast()
}

/** Overlay mode: hide the full app, show the tab (open or closed). */
function showOverlay(expanded: boolean): void {
  mainWin?.hide()
  if (!overlayWin) overlayWin = createOverlayWindow()
  overlayExpanded = expanded
  layoutOverlay()
  overlayWin.show()
  if (expanded) overlayWin.focus()
  broadcast()
}

/** Full-app mode: hide the overlay, show the main window. */
function showApp(): void {
  overlayWin?.hide()
  overlayExpanded = false
  if (!mainWin) mainWin = createMainWindow()
  if (mainWin.isMinimized()) mainWin.restore()
  mainWin.show()
  mainWin.focus()
  broadcast()
  onAppShown()
}

/** Ctrl+Shift+O: open or close the overlay panel (switching from the full app if needed). */
function toggleShortcut(): void {
  if (mainWin?.isVisible()) showOverlay(true)
  else if (overlayWin?.isVisible()) setExpanded(!overlayExpanded)
  else showOverlay(true)
}

/** The icon in the notification area, with a menu to open or quit the app. */
function createTray(): void {
  const image = nativeImage.createFromPath(trayIconPath)
  tray = new Tray(image.isEmpty() ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }) : image)
  tray.setToolTip('Proset')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Proset', click: () => showApp() },
      { label: 'Open overlay', click: () => showOverlay(true) },
      { label: 'Check for updates', click: () => checkForUpdatesNow() },
      { type: 'separator' },
      { label: 'Quit Proset', click: () => app.quit() }
    ])
  )
  tray.on('click', () => showApp())
  tray.on('balloon-click', () => showApp())
}

/** Dev aid: CS2_OVERLAY_SCREENSHOT=path.png saves a screenshot of the visible window and quits. */
function setUpScreenshot(): void {
  const shot = process.env.CS2_OVERLAY_SCREENSHOT
  if (!shot) return
  const target = () => (overlayWin?.isVisible() ? overlayWin : mainWin)!
  setTimeout(async () => {
    const script = process.env.CS2_OVERLAY_SCREENSHOT_JS
    try {
      if (script) {
        console.log('SCRIPT RESULT ' + JSON.stringify(await target().webContents.executeJavaScript(script)))
        await new Promise((r) => setTimeout(r, 1500))
      }
      writeFileSync(shot, (await target().webContents.capturePage()).toPNG())
    } catch (err) {
      console.log('SCRIPT ERROR ' + String(err))
    } finally {
      app.quit() // Always close, even if the script failed.
    }
  }, Number(process.env.CS2_OVERLAY_SCREENSHOT_DELAY ?? 4000))
}

// ---------- IPC: the only things the pages are allowed to ask for ----------

ipcMain.handle('api', async (_event, method: string, path: string, body?: unknown) => {
  if (!ALLOWED_METHODS.has(method) || typeof path !== 'string' || !/^\/[\w\-/?=&.]*$/.test(path)) {
    throw new Error('Request not allowed')
  }
  let res: Response
  try {
    const headers: Record<string, string> = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    res = await fetch(API_BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    })
  } catch {
    // Server down or no internet: status 0 tells the page without logging an error.
    return { status: 0, data: { detail: 'Server is not reachable' } }
  }
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  return { status: res.status, data }
})

ipcMain.handle('clipboard:write', (_event, text: string) => {
  clipboard.writeText(String(text).slice(0, 2000))
})

ipcMain.handle('mine:list', () => mySaved)
ipcMain.handle('mine:add', (_event, raw: unknown) => {
  const item = sanitizeNewItem(raw)
  if (!item) throw new Error('These settings could not be saved')
  if (mySaved.some((s) => sameSaved(s, item))) return mySaved
  if (mySaved.length >= MAX_SAVED_ITEMS) throw new Error(`You can keep up to ${MAX_SAVED_ITEMS} saved settings`)
  return storeMySaved([{ ...item, id: randomUUID(), savedAt: new Date().toISOString() } as SavedItem, ...mySaved])
})
ipcMain.handle('mine:remove', (_event, id: unknown) => storeMySaved(mySaved.filter((s) => s.id !== id)))

ipcMain.handle('overlay:get-state',() => ({ settings, expanded: overlayExpanded }))
ipcMain.handle('overlay:set-settings', (_event, patch: unknown) => {
  saveSettings(sanitizeSettings({ ...settings, ...(patch && typeof patch === 'object' ? patch : {}) }))
  return settings
})
ipcMain.handle('overlay:set-expanded', (_event, expanded: boolean) => setExpanded(Boolean(expanded)))
ipcMain.handle('mode:overlay', () => showOverlay(false))
ipcMain.handle('mode:app', () => showApp())
ipcMain.handle('app:quit', () => app.quit())

// ---------- App lifecycle ----------

// One copy at a time; opening it again shows the full app.
const isFirstCopy = app.requestSingleInstanceLock()
if (!isFirstCopy) app.quit()
app.on('second-instance', () => showApp())

app.whenReady().then(async () => {
  if (!isFirstCopy) return
  // Groups the app's windows under its own name and icon on the taskbar.
  if (process.platform === 'win32') app.setAppUserModelId('com.proset.app')
  moveOldData()
  settings = loadSettings()
  nativeTheme.themeSource = settings.theme
  nativeTheme.on('updated', () => mainWin?.setBackgroundColor(themeBackground()))
  mySaved = loadMySaved()
  await startLocalBackend()

  const startIn = process.env.CS2_OVERLAY_START === 'overlay' || process.env.CS2_OVERLAY_START === 'app'
    ? process.env.CS2_OVERLAY_START
    : settings.startIn
  if (startIn === 'overlay') {
    overlayWin = createOverlayWindow()
    overlayWin.once('ready-to-show', () => showOverlay(process.env.CS2_OVERLAY_EXPANDED === '1'))
  } else {
    mainWin = createMainWindow()
    mainWin.once('ready-to-show', () => showApp())
  }
  setUpScreenshot()
  createTray()
  setUpUpdates({
    visibleWindow: () => (mainWin && mainWin.isVisible() && !mainWin.isMinimized() ? mainWin : null),
    notify: (title, content) => tray?.displayBalloon({ title, content, iconType: 'info' }),
    beforeInstall: () => (quitting = true)
  })

  globalShortcut.register(TOGGLE_SHORTCUT, toggleShortcut)
  // Keep the tab on screen when displays or the taskbar change.
  screen.on('display-metrics-changed', layoutOverlay)
})

app.on('before-quit', () => (quitting = true))

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  tray?.destroy()
  tray = null
  if (backend && !backend.killed) backend.kill()
})

// Both windows only close for real when quitting.
app.on('window-all-closed', () => app.quit())
