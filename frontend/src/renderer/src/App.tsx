import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { api } from './api'
import { Logo3DCanvas } from './components/Logo3DCanvas'
import { OverlaySettingsForm } from './components/OverlaySettingsForm'
import { ProsetMark } from './components/ProsetMark'
import { useMySaved } from './mySaved'
import { useOverlayState } from './overlayState'
import { CrosshairsPage } from './pages/CrosshairsPage'
import { MySettingsPage } from './pages/MySettingsPage'
import { SettingsPage } from './pages/SettingsPage'
import { MOUSE, VIDEO, VIEWMODEL } from './pages/settingsConfigs'

type Page = 'crosshairs' | 'mouse' | 'video' | 'fov' | 'mine'
type BackendState = 'starting' | 'online' | 'offline'

/** One stroke style for every icon in the rail (24px grid, 1.8 stroke). */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  )
}

const TABS: { id: Page; label: string; icon: ReactNode }[] = [
  {
    id: 'crosshairs',
    label: 'Crosshairs',
    icon: <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
  },
  {
    id: 'mouse',
    label: 'Mouse',
    icon: (
      <>
        <rect x="6.5" y="3" width="11" height="18" rx="5.5" />
        <path d="M12 3v6M6.5 9h11" />
      </>
    )
  },
  {
    id: 'video',
    label: 'Video',
    icon: (
      <>
        <rect x="3" y="4.5" width="18" height="12" rx="1.5" />
        <path d="M9 20h6M12 16.5V20" />
      </>
    )
  },
  {
    id: 'fov',
    label: 'Viewmodel',
    icon: <path d="M4 18 12 6l8 12M8 12h8" />
  },
  {
    id: 'mine',
    label: 'My settings',
    icon: <path d="M7 3.5h10v17l-5-3.6-5 3.6z" />
  }
]

export function App() {
  const [page, setPage] = useState<Page>('crosshairs')
  const [backend, setBackend] = useState<BackendState>('starting')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const overlay = useOverlayState()
  const [reloadKey, setReloadKey] = useState(0)
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)
  const toastTimer = useRef<number>(undefined)

  const notify = useCallback((text: string) => {
    setToast({ id: Date.now(), text })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2800)
  }, [])
  const mine = useMySaved(notify)

  // The server may be slow to answer when the window opens (a free Render
  // server takes about a minute to wake up), so keep saying "connecting" for
  // about 90 s of failed checks before calling it offline. Polling continues either way:
  // every 2 s until connected, then every 30 s.
  useEffect(() => {
    let cancelled = false
    let failures = 0
    let timer: number | undefined
    const check = async () => {
      let delay = 2000
      try {
        await api.health()
        delay = 30000
        if (!cancelled) {
          failures = 0
          setBackend('online')
        }
      } catch {
        failures += 1
        if (!cancelled) setBackend((s) => (s === 'starting' && failures < 45 ? 'starting' : 'offline'))
      }
      if (!cancelled) timer = window.setTimeout(check, delay)
    }
    check()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  // The server downloads new pro data by itself; this just fetches the lists again.
  const reload = () => {
    setReloadKey((k) => k + 1)
    notify('Reloaded the player lists')
  }

  // Esc closes the settings drawer.
  useEffect(() => {
    if (!settingsOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSettingsOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [settingsOpen])

  return (
    <div className="flex h-full">
      <Rail
        page={page}
        onPick={setPage}
        backend={backend}
        settingsOpen={settingsOpen}
        onReload={reload}
        onToggleSettings={() => setSettingsOpen((v) => !v)}
      />

      <main className="relative min-w-0 flex-1">
        {/* Switching sections fades the new screen in. */}
        <div key={page} className="h-full animate-fade">
          {page === 'mine' ? (
            <MySettingsPage notify={notify} mine={mine} />
          ) : backend !== 'online' ? (
            <ServerWaiting state={backend} />
          ) : page === 'crosshairs' ? (
            <CrosshairsPage key={reloadKey} notify={notify} mine={mine} />
          ) : (
            <SettingsPage key={`${page}-${reloadKey}`} config={{ mouse: MOUSE, video: VIDEO, fov: VIEWMODEL }[page]} notify={notify} mine={mine} />
          )}
        </div>

        {settingsOpen && overlay && (
          <>
            <div className="absolute inset-0 z-10 animate-fade bg-black/30" onClick={() => setSettingsOpen(false)} aria-hidden />
            <aside
              aria-label="Settings"
              className="absolute inset-y-0 left-0 z-20 w-96 animate-drawer overflow-y-auto border-r border-line bg-panel p-6 shadow-2xl shadow-(color:--shadow)"
            >
              <div className="mb-5 flex items-baseline justify-between">
                <h2 className="font-display text-2xl font-semibold">Settings</h2>
                <button onClick={() => setSettingsOpen(false)} className="text-sm text-muted hover:text-ink">
                  Close
                </button>
              </div>
              <OverlaySettingsForm settings={overlay.settings} />
            </aside>
          </>
        )}
      </main>

      {toast && (
        <div
          key={toast.id}
          role="status"
          className="chamfer pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 animate-toast bg-raised px-5 py-2.5 text-sm shadow-xl shadow-(color:--shadow) [--cut:8px]"
        >
          {toast.text}
        </div>
      )}
    </div>
  )
}

const press = 'transition-[background-color,color,transform] duration-150 active:scale-[0.96]'

/**
 * The left rail, as in game companion apps: the mark, the sections with
 * labelled icons, and at the bottom the server status and app actions.
 * A tile slides to the picked section.
 */
function Rail({
  page,
  onPick,
  backend,
  settingsOpen,
  onReload,
  onToggleSettings
}: {
  page: Page
  onPick: (p: Page) => void
  backend: BackendState
  settingsOpen: boolean
  onReload: () => void
  onToggleSettings: () => void
}) {
  const buttons = useRef(new Map<Page, HTMLButtonElement>())
  const [tile, setTile] = useState<{ top: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const measure = () => {
      const el = buttons.current.get(page)
      if (el) setTile({ top: el.offsetTop, height: el.offsetHeight })
    }
    measure()
    document.fonts.ready.then(measure)
  }, [page])

  return (
    <nav aria-label="Sections" className="flex w-[84px] shrink-0 flex-col items-stretch border-r border-line bg-deep pb-3">
      <div className="grid h-16 place-items-center" title="Proset">
        <ProsetMark zeroIn className="h-7 w-auto" />
      </div>

      <div className="relative flex flex-col gap-1 px-2">
        {tile && (
          <span
            aria-hidden
            className="chamfer absolute inset-x-2 top-0 bg-raised transition-[transform,height] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] [--cut:9px]"
            style={{ transform: `translateY(${tile.top}px)`, height: tile.height }}
          />
        )}
        {TABS.map((tab) => {
          const active = page === tab.id
          return (
            <button
              key={tab.id}
              ref={(el) => {
                if (el) buttons.current.set(tab.id, el)
              }}
              onClick={() => onPick(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center gap-1 py-2.5 ${press} ${active ? 'text-sight' : 'text-muted hover:text-ink'}`}
            >
              <Icon>{tab.icon}</Icon>
              <span className="font-display text-xs font-medium leading-none">{tab.label}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-auto flex flex-col items-stretch gap-1 px-2">
        <ServerStatus state={backend} />
        <RailButton label="Reload" onClick={onReload} disabled={backend !== 'online'} title="Fetch the player lists again">
          <path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" />
        </RailButton>
        <RailButton label="Settings" onClick={onToggleSettings} pressed={settingsOpen}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
        </RailButton>
        <RailButton
          label="Overlay"
          onClick={() => window.overlay.toOverlay()}
          title="Hide this window and show the small overlay tab on the screen edge (Ctrl+Shift+O)"
        >
          <rect x="3" y="4" width="18" height="16" rx="1.5" />
          <path d="M15 4v16" />
        </RailButton>
      </div>
    </nav>
  )
}

function RailButton({
  label,
  title,
  onClick,
  pressed,
  disabled,
  children
}: {
  label: string
  title?: string
  onClick: () => void
  pressed?: boolean
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-pressed={pressed}
      disabled={disabled}
      className={`chamfer flex flex-col items-center gap-1 py-2 [--cut:9px] disabled:opacity-40 ${press} ${
        pressed ? 'bg-raised text-sight' : 'text-muted hover:bg-raised/60 hover:text-ink'
      }`}
    >
      <Icon>{children}</Icon>
      <span className="font-display text-xs font-medium leading-none">{label}</span>
    </button>
  )
}

function ServerStatus({ state }: { state: BackendState }) {
  const styles = {
    online: ['bg-emerald-400', 'Online', 'Server online'],
    starting: ['bg-amber-300 animate-pulse', 'Connecting', 'Connecting to the server'],
    offline: ['bg-red-400', 'Offline', 'Server offline']
  } as const
  const [dot, label, full] = styles[state]
  return (
    <span className="mb-1 flex items-center justify-center gap-1.5 text-xs text-muted" title={full} role="status" aria-label={full}>
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  )
}

function ServerWaiting({ state }: { state: BackendState }) {
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div className="max-w-sm">
        <Logo3DCanvas size={220} />
        {state === 'starting' ? (
          <>
            <p className="mt-2 text-muted">Connecting to the server…</p>
            <p className="mt-1 text-sm text-muted">If nobody has used it for a while, it takes about a minute to start.</p>
          </>
        ) : (
          <>
            <p className="mb-2 mt-2 font-display text-2xl font-semibold">Can't reach the server</p>
            <p className="text-muted">
              Check your internet connection. The server may also be down for a moment. This screen reconnects by itself.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
