import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { OverlaySettings } from '../../../shared/overlaySettings'
import { api, type Crosshair, type CrosshairLook, type ProSettings, type Settings, type SettingsKind } from '../api'
import { CrosshairPreview, type Backdrop } from '../components/CrosshairPreview'
import { OverlaySettingsForm } from '../components/OverlaySettingsForm'
import { ProsetMark } from '../components/ProsetMark'
import { decodeShareCode } from '../crosshairCode'
import { useMySaved, type NewSavedItem, type SavedItem } from '../mySaved'
import { useOverlayState } from '../overlayState'
import { MOUSE, VIDEO, VIEWMODEL } from '../pages/settingsConfigs'

type ListSection = 'crosshairs' | SettingsKind
type Section = ListSection | 'mine'
type Mine = ReturnType<typeof useMySaved>
type Notify = (text: string) => void

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'crosshairs', label: 'Crosshairs' },
  { id: 'mouse', label: 'Mouse' },
  { id: 'video', label: 'Video' },
  { id: 'fov', label: 'Viewmodel' },
  { id: 'mine', label: 'Mine' }
]
const CONFIGS = { mouse: MOUSE, video: VIDEO, fov: VIEWMODEL }

/**
 * The one value each row shows on the right, so players can be compared at a
 * glance: the first of these the player has.
 */
const ROW_VALUE: Record<SettingsKind, { key: string; unit?: string }[]> = {
  mouse: [
    { key: 'eDPI', unit: 'eDPI' },
    { key: 'Sensitivity', unit: 'sens' }
  ],
  video: [{ key: 'Resolution' }],
  fov: [{ key: 'FOV', unit: 'FOV' }]
}

const backdrop = () => (localStorage.getItem('backdrop') as Backdrop) || 'wall'
const press = 'transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] disabled:active:scale-100'

/** The overlay window: a small tab on the screen edge, or the open panel. */
export function OverlayApp() {
  const state = useOverlayState()
  if (!state) return null
  return state.expanded ? <Panel settings={state.settings} /> : <Tab settings={state.settings} />
}

/** The collapsed tab. Its rounded side faces into the screen. */
function Tab({ settings }: { settings: OverlaySettings }) {
  const left = settings.edge === 'left'
  return (
    <button
      onClick={() => window.overlay.setExpanded(true)}
      title="Open Proset (Ctrl+Shift+O)"
      aria-label="Open Proset"
      style={{ opacity: settings.idleOpacity / 100 }}
      className={`grid h-full w-full place-items-center border border-line bg-slate transition-[opacity,background-color] duration-150 hover:bg-panel hover:!opacity-100 focus-visible:!opacity-100 ${
        left ? 'rounded-r-md border-l-0' : 'rounded-l-md border-r-0'
      }`}
    >
      <ProsetMark className="h-6 w-auto" />
    </button>
  )
}

function Panel({ settings }: { settings: OverlaySettings }) {
  const [section, setSection] = useState<Section>(() => (sessionStorage.getItem('overlaySection') as Section) || 'crosshairs')
  const [showSettings, setShowSettings] = useState(false)
  const [status, setStatus] = useState<{ id: number; text: string } | null>(null)
  const timer = useRef<number>(undefined)
  const left = settings.edge === 'left'

  const notify = useCallback((text: string) => {
    setStatus({ id: Date.now(), text })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus(null), 2600)
  }, [])
  const mine = useMySaved(notify)

  const pick = (s: Section) => {
    setSection(s)
    setShowSettings(false)
    sessionStorage.setItem('overlaySection', s)
  }

  // Esc closes the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && window.overlay.setExpanded(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div
      className={`relative flex h-full animate-fade flex-col overflow-hidden border border-line bg-slate ${
        left ? 'rounded-r-lg border-l-0' : 'rounded-l-lg border-r-0'
      }`}
    >
      <header className="flex items-center gap-2 py-2 pl-4 pr-1.5">
        <ProsetMark className="h-5 w-auto" />
        <span className="font-display text-lg font-semibold tracking-tight">Proset</span>
        <div className="ml-auto flex items-center">
          <IconButton label="Overlay settings" pressed={showSettings} onClick={() => setShowSettings((v) => !v)}>
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
          </IconButton>
          <IconButton label="Open the full app" onClick={() => window.overlay.toApp()}>
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </IconButton>
          <IconButton label="Close the panel (Esc)" onClick={() => window.overlay.setExpanded(false)}>
            <path d={left ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
          </IconButton>
        </div>
      </header>

      {showSettings ? (
        <div className="min-h-0 flex-1 animate-settle overflow-y-auto border-t border-line p-4">
          <h2 className="mb-4 font-display text-2xl font-semibold">Settings</h2>
          <OverlaySettingsForm settings={settings} showQuit />
        </div>
      ) : (
        <>
          {/* The sections, as one switch with a marker that slides to the picked one. */}
          <SectionSwitch section={section} onPick={pick} />
          {section === 'mine' ? (
            <MineList mine={mine} notify={notify} />
          ) : (
            <PlayerList key={section} section={section} notify={notify} mine={mine} />
          )}
        </>
      )}

      <footer role="status" className="flex min-h-10 items-center gap-2 border-t border-line px-4 text-sm text-muted">
        {status ? (
          <span key={status.id} className="flex min-w-0 animate-settle items-center gap-2 text-ink">
            <svg viewBox="0 0 16 16" className="size-3.5 shrink-0 text-sight" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 8.5l3 3 7-7" />
            </svg>
            <span className="truncate">{status.text}</span>
          </span>
        ) : (
          <>
            <Kbd>Esc</Kbd> closes
            <span className="ml-auto flex items-center gap-2">
              <Kbd>Ctrl+Shift+O</Kbd> shows or hides
            </span>
          </>
        )}
      </footer>
    </div>
  )
}

/**
 * The sections as one switch. Each button is as wide as its label (so
 * "Crosshairs" and "Viewmodel" fit in the compact panel) and the marker
 * slides to the picked one, measured from the button.
 */
function SectionSwitch({ section, onPick }: { section: Section; onPick: (s: Section) => void }) {
  const buttons = useRef(new Map<Section, HTMLButtonElement>())
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    const measure = () => {
      const el = buttons.current.get(section)
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth })
    }
    measure()
    document.fonts.ready.then(measure)
  }, [section])

  return (
    <nav aria-label="Sections" className="px-3 pb-2">
      <div className="chamfer relative flex bg-panel p-1 [--cut:8px]">
        {thumb && (
          <span
            aria-hidden
            className="chamfer absolute inset-y-1 left-0 bg-raised transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] [--cut:6px]"
            style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }}
          />
        )}
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            ref={(el) => {
              if (el) buttons.current.set(s.id, el)
            }}
            onClick={() => onPick(s.id)}
            aria-current={section === s.id ? 'page' : undefined}
            className={`relative flex-auto whitespace-nowrap px-1.5 py-1.5 font-display text-[13px] font-medium transition-colors duration-200 ${
              section === s.id ? 'text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </nav>
  )
}

interface Row {
  id: number
  name: string
  team: string | null
  crosshair?: Crosshair
  pro?: ProSettings
}

/** What "Save as mine" stores for a row. */
function asSaved(row: Row, section: ListSection): NewSavedItem | null {
  if (row.crosshair) return { kind: 'crosshair', name: row.name, team: row.team, shareCode: row.crosshair.share_code }
  if (row.pro && section !== 'crosshairs') return { kind: section, name: row.name, team: row.team, settings: row.pro.settings }
  return null
}

/** Copy a crosshair code or a kind of settings, and say what to do with it. */
async function copyItem(item: NewSavedItem, notify: Notify) {
  if (item.kind === 'crosshair') {
    await window.overlay.copy(item.shareCode)
    notify(`Copied ${item.name}'s code. In CS2: Settings → Crosshair → Import`)
    return
  }
  const config = CONFIGS[item.kind]
  const text = config.toCopy(item.settings)
  if (!text) return
  await window.overlay.copy(text)
  notify(config.copiedMessage.replace('{name}', `${item.name}'s`))
}

const canCopyItem = (item: NewSavedItem) => item.kind === 'crosshair' || CONFIGS[item.kind].toCopy(item.settings) !== null

/** A searchable list of pros; clicking a player opens their details under the row. */
function PlayerList({ section, notify, mine }: { section: ListSection; notify: Notify; mine: Mine }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [reload, setReload] = useState(0)

  // Load the list; while the server can't be reached (e.g. it's still
  // starting) or has no players yet, keep trying every few seconds.
  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    const load = async () => {
      try {
        let list: Row[]
        if (section === 'crosshairs') {
          list = (await api.crosshairs()).map((c) => ({ id: c.id, name: c.name, team: c.team, crosshair: c }))
        } else {
          list = (await api.proSettings(section)).map((p) => ({ id: p.id, name: p.name, team: p.team, pro: p }))
        }
        if (cancelled) return
        setRows(list.sort((a, b) => a.name.localeCompare(b.name)))
        setError(null)
        if (list.length === 0) timer = window.setTimeout(load, 5000)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Could not load the list')
        timer = window.setTimeout(load, 3000)
      }
    }
    load()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [section, reload])

  const q = query.trim().toLowerCase()
  const filtered = useMemo(() => (rows ?? []).filter((r) => !q || `${r.name} ${r.team ?? ''}`.toLowerCase().includes(q)), [rows, q])

  if (error && rows === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center text-sm">
        <span className="size-6 animate-spin rounded-full border-2 border-line border-t-sight" aria-hidden />
        <p className="text-muted">
          {error === 'Server is not reachable' ? "Can't reach the server yet." : error} Trying again every few seconds.
        </p>
        <button onClick={() => setReload((n) => n + 1)} className={`rounded-sm border border-line px-3 py-1.5 hover:border-muted ${press}`}>
          Try now
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="px-3 pb-2">
        <label className="flex items-center gap-2 border border-line bg-panel px-2.5 transition-colors focus-within:border-sight">
          <svg viewBox="0 0 16 16" className="size-3.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={rows ? `Search ${rows.length} players or teams` : 'Search players'}
            aria-label="Search players"
            className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-muted"
          />
        </label>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto pb-2">
        {rows === null ? (
          <li className="px-4 py-4 text-sm text-muted">Loading players…</li>
        ) : filtered.length === 0 ? (
          <li className="px-4 py-4 text-sm text-muted">{rows.length ? `No player or team matches “${query}”.` : 'No players yet. Try again in a minute.'}</li>
        ) : (
          filtered.map((row) => {
            const item = asSaved(row, section)
            if (!item) return null
            const open = row.id === openId
            const saved = mine.isSaved(item)
            return (
              <ListRow key={row.id} name={row.name} team={row.team} saved={saved} open={open} onToggle={() => setOpenId(open ? null : row.id)} value={<RowValue item={item} look={row.crosshair?.look} />}>
                <RowDetail item={item} look={row.crosshair?.look ?? null}>
                  <ActionButton primary disabled={!canCopyItem(item)} onClick={() => copyItem(item, notify)}>
                    {item.kind === 'crosshair' ? 'Copy code' : CONFIGS[item.kind].copyLabel}
                  </ActionButton>
                  <ActionButton disabled={saved} onClick={() => mine.save(item)}>
                    {saved ? 'Saved' : 'Save as mine'}
                  </ActionButton>
                </RowDetail>
              </ListRow>
            )
          })
        )}
      </ul>
    </>
  )
}

const KIND_LABELS: Record<SavedItem['kind'], string> = { crosshair: 'Crosshairs', mouse: 'Mouse', video: 'Video', fov: 'Viewmodel' }

/** The overlay's view of My settings: copy or remove what you saved. */
function MineList({ mine, notify }: { mine: Mine; notify: Notify }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const items = mine.items

  if (items === null) return <p className="flex-1 px-4 py-4 text-sm text-muted">Loading…</p>
  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
        <Reticle className="size-6 text-line" />
        <p className="text-sm text-muted">Nothing saved yet. Open a player and choose “Save as mine”.</p>
      </div>
    )
  }

  return (
    <ul className="min-h-0 flex-1 overflow-y-auto pb-2">
      {(Object.keys(KIND_LABELS) as SavedItem['kind'][]).map((kind) => {
        const group = items.filter((i) => i.kind === kind)
        if (group.length === 0) return null
        return (
          <li key={kind}>
            <h3 className="flex items-baseline gap-2 px-4 pb-1 pt-2 font-display text-base font-semibold text-muted">
              {KIND_LABELS[kind]}
              <span className="font-sans text-xs font-normal">{group.length}</span>
            </h3>
            <ul>
              {group.map((item) => {
                const open = item.id === openId
                const look = item.kind === 'crosshair' ? decodeShareCode(item.shareCode) : null
                return (
                  <ListRow key={item.id} name={item.name} team={item.team} open={open} onToggle={() => setOpenId(open ? null : item.id)} value={<RowValue item={item} look={look} />}>
                    <RowDetail item={item} look={look}>
                      <ActionButton primary disabled={!canCopyItem(item)} onClick={() => copyItem(item, notify)}>
                        {item.kind === 'crosshair' ? 'Copy code' : CONFIGS[item.kind].copyLabel}
                      </ActionButton>
                      <ActionButton onClick={() => mine.remove(item)}>Remove</ActionButton>
                    </RowDetail>
                  </ListRow>
                )
              })}
            </ul>
          </li>
        )
      })}
    </ul>
  )
}

/** One player: name and team on the left, their key value on the right. Opens in place. */
function ListRow({
  name,
  team,
  saved = false,
  open,
  onToggle,
  value,
  children
}: {
  name: string
  team: string | null
  saved?: boolean
  open: boolean
  onToggle: () => void
  value: ReactNode
  children: ReactNode
}) {
  return (
    <li className={`transition-colors duration-200 ${open ? 'bg-panel' : ''}`}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="group flex w-full items-center gap-3 px-4 py-2 text-left outline-offset-[-2px] transition-colors duration-150 hover:bg-raised"
      >
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-display text-[17px] font-semibold leading-tight transition-colors ${open ? 'text-sight' : ''}`}>{name}</span>
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className="truncate">{team ?? 'No team listed'}</span>
            {saved && <span className="shrink-0 text-sight">saved</span>}
          </span>
        </span>
        {value}
        <svg
          viewBox="0 0 16 16"
          className={`size-3 shrink-0 text-muted transition-transform duration-200 group-hover:text-ink ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      {open && children}
    </li>
  )
}

/** The value shown at the end of a row: a tiny crosshair, or one number. */
function RowValue({ item, look }: { item: NewSavedItem; look?: CrosshairLook | null }) {
  if (item.kind === 'crosshair') {
    return (
      <span className="chamfer shrink-0 overflow-hidden [--cut:6px]">
        <CrosshairPreview look={look ?? null} backdrop={backdrop()} size={34} zoom={2} grid={false} />
      </span>
    )
  }
  const values: Settings = (CONFIGS[item.kind].prepare ?? ((s: Settings) => s))(item.settings)
  const pick = ROW_VALUE[item.kind].find((c) => values[c.key])
  if (!pick) return <span className="shrink-0 text-xs text-muted">Not listed</span>
  return (
    <span className="flex shrink-0 items-baseline gap-1">
      <span className="font-display text-lg font-semibold leading-none">{values[pick.key]}</span>
      {pick.unit && <span className="text-[11px] text-muted">{pick.unit}</span>}
    </span>
  )
}

/** What opens under a row: the crosshair bench or the main values, then the actions. */
function RowDetail({ item, look, children }: { item: NewSavedItem; look: CrosshairLook | null; children: ReactNode }) {
  let body: ReactNode
  if (item.kind === 'crosshair') {
    body = (
      <div className="flex items-center gap-4">
        <CrosshairPreview look={look} backdrop={backdrop()} size={128} zoom={6} interactive />
        <dl className="flex-1 text-sm">
          {look ? (
            <>
              <MiniSpec label="Gap" value={look.gap} />
              <MiniSpec label="Size" value={look.size} />
              <MiniSpec label="Thickness" value={look.thickness} />
              <MiniSpec label="Colour" value={look.color} />
            </>
          ) : (
            <p className="text-muted">This code can't be read, so there's no preview.</p>
          )}
        </dl>
      </div>
    )
  } else {
    const config = CONFIGS[item.kind]
    const values: Settings = (config.prepare ?? ((s: Settings) => s))(item.settings)
    const shown = config.headline.filter((k) => values[k])
    const edpi = Number(values.eDPI)
    const myDpi = Number(localStorage.getItem('myDpi') ?? '800')
    body = (
      <>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {shown.map((k) => (
            <div key={k}>
              <div className="text-xs text-muted">{k}</div>
              <div className="font-display text-2xl font-semibold leading-tight">{values[k]}</div>
            </div>
          ))}
          {shown.length === 0 && <p className="text-sm text-muted">No main values listed for this player.</p>}
        </div>
        {item.kind === 'mouse' && edpi > 0 && myDpi > 0 && (
          <p className="chamfer bg-slate px-3 py-2 text-sm text-muted [--cut:7px]">
            At your {myDpi} DPI, set sensitivity to <span className="font-display text-lg font-semibold text-sight">{Math.round((edpi / myDpi) * 1000) / 1000}</span>
          </p>
        )}
      </>
    )
  }
  return (
    <div className="flex animate-settle flex-col gap-3 px-4 pb-4 pt-1">
      {body}
      <div className="flex gap-2">{children}</div>
    </div>
  )
}

function ActionButton({ primary = false, disabled, onClick, children }: { primary?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`chamfer flex-1 px-3 py-2 font-display text-sm [--cut:7px] ${press} ${
        primary
          ? 'bg-sand font-semibold text-on-sand hover:bg-sand-strong disabled:opacity-40'
          : 'bg-raised hover:bg-line disabled:bg-transparent disabled:text-sight'
      }`}
    >
      {children}
    </button>
  )
}

function MiniSpec({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-2 border-b border-line/60 py-0.5">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-[3px] border border-line bg-panel px-1.5 py-px font-sans text-[11px] text-ink">{children}</kbd>
}

function IconButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className={`group grid size-8 place-items-center rounded-sm transition-colors hover:bg-raised ${pressed ? 'text-sight' : 'text-muted hover:text-ink'}`}
    >
      <svg viewBox="0 0 24 24" className="size-4 transition-transform duration-300 group-active:scale-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  )
}

function Reticle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M10 1v6M10 13v6M1 10h6M13 10h6" />
    </svg>
  )
}
