/**
 * In-app updates from the GitHub releases (see "publish" in package.json).
 *
 * The installed app checks a little after it starts and every few hours.
 * When there is a newer version it asks first; only if the user agrees is it
 * downloaded, and once downloaded the user picks between restarting now and
 * installing when Proset quits. Nothing happens in development builds.
 *
 * The question is never put over a game: if the full app isn't on screen,
 * a tray notification says an update is ready, and the question waits until
 * the user opens Proset.
 */
import { app, dialog, type BrowserWindow } from 'electron'
import electronUpdater, { type UpdateInfo } from 'electron-updater'

const { autoUpdater } = electronUpdater

const FIRST_CHECK_MS = 15_000
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

interface Hooks {
  /** The full app's window, if it is on screen. */
  visibleWindow: () => BrowserWindow | null
  /** A short notification from the tray icon. */
  notify: (title: string, content: string) => void
  /** Called just before quitting to install. */
  beforeInstall: () => void
}

let hooks: Hooks
let busy = false // A question is open, or a download is running.
let manualCheck = false
let pending: UpdateInfo | null = null // Found, not yet asked about.
let downloaded: UpdateInfo | null = null
let declined: string | null = null // The version the user said "Later" to.
let installOnQuit = false // The user said "When I quit" to the downloaded update.

async function ask(win: BrowserWindow | null, options: Electron.MessageBoxOptions): Promise<number> {
  const result = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options)
  return result.response
}

async function offerUpdate(info: UpdateInfo): Promise<void> {
  const win = hooks.visibleWindow()
  if (!win && !manualCheck) {
    if (pending?.version !== info.version) hooks.notify('Proset update available', `Version ${info.version} is ready. Open Proset to update.`)
    pending = info
    return
  }
  pending = null
  busy = true
  const choice = await ask(win, {
    type: 'info',
    title: 'Update available',
    message: `Proset ${info.version} is available`,
    detail: `You have version ${app.getVersion()}. Do you want to download and install the update now? Your saved settings are kept.`,
    buttons: ['Update', 'Later'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  if (choice !== 0) {
    declined = info.version
    busy = false
    return
  }
  hooks.visibleWindow()?.setProgressBar(0)
  autoUpdater.downloadUpdate().catch(() => {}) // Failures arrive as 'error'.
}

async function offerRestart(info: UpdateInfo): Promise<void> {
  const win = hooks.visibleWindow()
  win?.setProgressBar(-1)
  busy = true
  const choice = await ask(win, {
    type: 'info',
    title: 'Update ready',
    message: `Proset ${info.version} is ready to install`,
    detail: 'Restart Proset now to install it, or it will be installed the next time you quit Proset.',
    buttons: ['Restart now', 'When I quit'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  busy = false
  installOnQuit = choice !== 0
  if (choice === 0) {
    hooks.beforeInstall()
    // Silent install into the same folder, then start the new version.
    setImmediate(() => autoUpdater.quitAndInstall(true, true))
  }
}

function check(manual: boolean): void {
  if (busy) return
  if (downloaded) {
    if (manual) void offerRestart(downloaded)
    return
  }
  manualCheck = manual
  autoUpdater.checkForUpdates().catch(() => {}) // Failures arrive as 'error'.
}

/** Start checking for updates (installed app only). */
export function setUpUpdates(h: Hooks): void {
  hooks = h
  if (!app.isPackaged) return
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-available', (info) => {
    if (!manualCheck && declined === info.version) return // Already said "Later" to this one.
    void offerUpdate(info)
  })
  autoUpdater.on('update-not-available', () => {
    if (!manualCheck) return
    manualCheck = false
    void ask(hooks.visibleWindow(), {
      type: 'info',
      title: 'No update',
      message: "You're up to date",
      detail: `Proset ${app.getVersion()} is the latest version.`,
      buttons: ['OK'],
      noLink: true
    })
  })
  autoUpdater.on('download-progress', (p) => hooks.visibleWindow()?.setProgressBar(p.percent / 100))
  autoUpdater.on('update-downloaded', (info) => {
    downloaded = info
    busy = false
    manualCheck = false
    if (hooks.visibleWindow()) void offerRestart(info)
    else hooks.notify('Proset update ready', `Version ${info.version} will be installed when you quit Proset.`)
  })
  autoUpdater.on('error', (err) => {
    console.log('Update check failed: ' + String(err))
    hooks.visibleWindow()?.setProgressBar(-1)
    const wasBusy = busy
    busy = false
    if (!manualCheck && !wasBusy) return // A background check failing (offline, say) isn't worth a message.
    manualCheck = false
    void ask(hooks.visibleWindow(), {
      type: 'warning',
      title: 'Update failed',
      message: "Proset couldn't update",
      detail: 'Check your internet connection and try again later, or download the latest version from the GitHub releases page.',
      buttons: ['OK'],
      noLink: true
    })
  })

  setTimeout(() => check(false), FIRST_CHECK_MS)
  setInterval(() => check(false), CHECK_EVERY_MS)
}

/** "Check for updates" in the tray menu. */
export function checkForUpdatesNow(): void {
  if (!app.isPackaged) {
    void ask(hooks.visibleWindow(), {
      type: 'info',
      title: 'Updates',
      message: 'Updates only work in the installed app',
      detail: 'This is a development build.',
      buttons: ['OK'],
      noLink: true
    })
    return
  }
  check(true)
}

/** The full app was opened: ask about an update found while it was hidden. */
export function onAppShown(): void {
  if (busy) return
  if (downloaded) {
    if (!installOnQuit) void offerRestart(downloaded)
  } else if (pending) void offerUpdate(pending)
}
