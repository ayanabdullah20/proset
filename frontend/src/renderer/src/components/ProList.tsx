import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type ReactNode
} from 'react'

export interface ListItem {
  id: number
  name: string
  team: string | null
}

/**
 * Which item the detail area shows: the hovered row, else the clicked one.
 * Returns null when neither applies, so the page can fall back to the first one.
 */
export function usePicker<T extends ListItem>(items: T[] | null) {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [hoveredId, setHoveredId] = useState<number | null>(null)
  const sorted = useMemo(() => [...(items ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [items])
  const picked = sorted.find((i) => i.id === (hoveredId ?? selectedId)) ?? null
  return { sorted, picked, selectedId, hoveredId, setSelectedId, setHoveredId }
}

/** Roster on the left, the picked item on the right. */
export function SplitView({ roster, children }: { roster: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-72 shrink-0 flex-col border-r border-line bg-panel">{roster}</div>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full max-w-4xl flex-col gap-6 px-8 py-7">
          {children}
        </div>
      </div>
    </div>
  )
}

/** Player name and team, the top of every detail area. A new name settles into place. */
export function DetailHeading({ title, subtitle, aside }: { title: string; subtitle: string; aside?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-4 border-b border-line pb-4">
      <div key={title} className="min-w-0 animate-settle">
        <h1 className="truncate font-display text-5xl font-semibold leading-none tracking-tight">{title}</h1>
        <p className="mt-2 text-muted">{subtitle}</p>
      </div>
      {aside}
    </header>
  )
}

const press = 'transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] disabled:active:scale-100'

export function PrimaryButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`chamfer bg-sand px-5 py-2.5 font-display text-sm font-semibold text-on-sand [--cut:8px] hover:bg-sand-strong disabled:cursor-not-allowed disabled:opacity-40 ${press}`}
    >
      {children}
    </button>
  )
}

export function SecondaryButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`chamfer bg-raised px-5 py-2.5 font-display text-sm font-medium text-ink [--cut:8px] hover:bg-line disabled:cursor-default disabled:bg-transparent disabled:text-sight ${press}`}
    >
      {children}
    </button>
  )
}

/** The main Copy action: it confirms with a tick for a moment after copying. */
export function CopyButton({ onCopy, disabled, children }: { onCopy: () => Promise<void> | void; disabled?: boolean; children: ReactNode }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <PrimaryButton
      disabled={disabled}
      onClick={async () => {
        await onCopy()
        setCopied(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 1400)
      }}
    >
      <span className="inline-grid">
        {/* Both labels share one grid cell so the button keeps its width. */}
        <span className={`col-start-1 row-start-1 transition-[opacity,transform] duration-200 ${copied ? '-translate-y-1 opacity-0' : ''}`}>
          {children}
        </span>
        <span
          aria-hidden={!copied}
          className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 transition-[opacity,transform] duration-200 ${
            copied ? '' : 'translate-y-1 opacity-0'
          }`}
        >
          <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 8.5l3 3 7-7" />
          </svg>
          Copied
        </span>
      </span>
    </PrimaryButton>
  )
}

/**
 * A value that rolls to its new number when another player is picked
 * (e.g. 1.91 to 2.4). Non-numbers such as "1920x1080" just swap.
 */
export function RollingValue({ value }: { value: ReactNode }) {
  const target = typeof value === 'string' || typeof value === 'number' ? String(value) : null
  const [shown, setShown] = useState(target)
  const from = useRef(target)

  useEffect(() => {
    const prev = from.current
    from.current = target
    const isNumber = (s: string | null): s is string => s !== null && s.trim() !== '' && Number.isFinite(Number(s))
    const start = Number(prev)
    const end = Number(target)
    if (!isNumber(prev) || !isNumber(target) || start === end || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(target)
      return
    }
    const decimals = (target.split('.')[1] ?? '').length
    const began = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / 380)
      const eased = 1 - (1 - t) ** 3
      setShown(t === 1 ? target : (start + (end - start) * eased).toFixed(decimals))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target])

  return <>{target === null ? value : shown}</>
}

interface RosterProps<T extends ListItem> {
  noun: string
  picker: ReturnType<typeof usePicker<T>>
  loading: boolean
  /** Whether this player's settings are already in My settings. */
  isSaved: (item: T) => boolean
  copyLabel: string
  canCopy?: (item: T) => boolean
  onCopy: (item: T) => void
  footer?: ReactNode
}

/** Searchable list of pros. Hover a row to preview, click (or arrow keys) to keep it. */
export function Roster<T extends ListItem>({
  noun,
  picker,
  loading,
  isSaved,
  copyLabel,
  canCopy = () => true,
  onCopy,
  footer
}: RosterProps<T>) {
  const [query, setQuery] = useState('')
  const { sorted, selectedId, hoveredId, setSelectedId, setHoveredId } = picker
  const q = query.trim().toLowerCase()
  const filtered = q ? sorted.filter((i) => `${i.name} ${i.team ?? ''}`.toLowerCase().includes(q)) : sorted

  // Where the gliding highlight sits: the hovered row, else the picked one.
  const rows = useRef(new Map<number, HTMLLIElement>())
  const [glide, setGlide] = useState<{ top: number; height: number } | null>(null)
  const activeId = hoveredId ?? selectedId
  useLayoutEffect(() => {
    const el = activeId === null ? undefined : rows.current.get(activeId)
    setGlide(el ? { top: el.offsetTop, height: el.offsetHeight } : null)
  }, [activeId, filtered.length, q, loading])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    if (filtered.length === 0) return
    const at = filtered.findIndex((i) => i.id === selectedId)
    const next = e.key === 'ArrowDown' ? Math.min(at + 1, filtered.length - 1) : Math.max(at - 1, 0)
    setSelectedId(filtered[next].id)
    document.getElementById(`row-${filtered[next].id}`)?.focus()
  }

  return (
    <>
      <div className="border-b border-line p-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={loading ? 'Search players' : `Search ${sorted.length} players`}
          aria-label="Search players"
          className="w-full rounded-sm border border-line bg-slate px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-sight"
        />
      </div>

      <ul className="relative min-h-0 flex-1 overflow-y-auto py-1" onMouseLeave={() => setHoveredId(null)} onKeyDown={onKeyDown}>
        {/* One highlight that glides to the row under the mouse (or the picked one). */}
        <li
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 bg-raised transition-[transform,height,opacity] duration-200 ease-out"
          style={glide ? { transform: `translateY(${glide.top}px)`, height: glide.height } : { opacity: 0 }}
        />
        {loading ? (
          <li className="px-4 py-6 text-sm text-muted">Loading players…</li>
        ) : sorted.length === 0 ? (
          <li className="px-4 py-6 text-sm text-muted">
            No {noun} yet. The server downloads them about a minute after it starts, and this list fills in by itself.
          </li>
        ) : filtered.length === 0 ? (
          <li className="px-4 py-6 text-sm text-muted">No player or team matches “{query}”.</li>
        ) : (
          filtered.map((item) => {
            const selected = item.id === selectedId
            const shown = item.id === (hoveredId ?? selectedId)
            const copyable = canCopy(item)
            return (
              <li
                key={item.id}
                ref={(el) => {
                  if (el) rows.current.set(item.id, el)
                  else rows.current.delete(item.id)
                }}
                onMouseEnter={() => setHoveredId(item.id)}
                className="group relative flex items-center"
              >
                <button
                  id={`row-${item.id}`}
                  onClick={() => setSelectedId(item.id)}
                  aria-current={selected || undefined}
                  className="flex min-w-0 flex-1 items-baseline gap-2 py-2 pl-4 pr-2 text-left outline-offset-[-2px]"
                >
                  <span className={`truncate font-medium ${selected ? 'text-sight' : ''}`}>{item.name}</span>
                  {isSaved(item) && <span className="shrink-0 text-xs text-sight">saved</span>}
                  <span className="ml-auto shrink-0 truncate text-xs text-muted">{item.team ?? ''}</span>
                </button>
                <button
                  onClick={() => onCopy(item)}
                  disabled={!copyable}
                  title={copyable ? `${copyLabel} for ${item.name}` : 'Nothing to copy for this player'}
                  className={`mr-2 shrink-0 rounded-sm px-2 py-1 text-xs font-semibold text-sand transition-[opacity,background-color,color,transform] duration-150 hover:bg-sand hover:text-on-sand focus-visible:opacity-100 active:scale-95 disabled:invisible ${
                    shown ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  Copy
                </button>
              </li>
            )
          })
        )}
      </ul>
      {footer && <div className="border-t border-line p-3">{footer}</div>}
    </>
  )
}

/**
 * Loads a list from the server. While it can't be reached, it keeps trying
 * every 3 s; while the server has no players yet, every 5 s.
 */
export function useServerList<T>(load: () => Promise<T[]>, deps: unknown[]) {
  const [items, setItems] = useState<T[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    const run = async () => {
      try {
        const list = await load()
        if (cancelled) return
        setItems(list)
        setError(null)
        if (list.length === 0) timer = window.setTimeout(run, 5000)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'The list could not be loaded.')
        timer = window.setTimeout(run, 3000)
      }
    }
    run()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt])

  return { items, error, retry: () => setAttempt((n) => n + 1) }
}

/** Shown in place of a page whose list failed to load: what happened, and that it retries. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div className="max-w-sm space-y-3">
        <p className="font-display text-2xl font-semibold">The list didn't load</p>
        <p className="text-muted">{message} Trying again every few seconds.</p>
        <SecondaryButton onClick={onRetry}>Try now</SecondaryButton>
      </div>
    </div>
  )
}

/** A label/value pair in a detail area. */
export function Spec({ label, value, big = false }: { label: string; value: ReactNode; big?: boolean }) {
  // Big values are stat tiles, cut at the corner like the logo.
  return big ? (
    <div className="chamfer min-w-28 bg-panel px-4 pb-3 pt-2.5 [--cut:12px]">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-display text-3xl font-semibold leading-tight tabular-nums">
        <RollingValue value={value} />
      </div>
    </div>
  ) : (
    <div className="flex justify-between gap-3 border-b border-line/70 py-1.5 text-sm">
      <dt className="truncate text-muted">{label}</dt>
      <dd className="shrink-0 text-right font-medium">{value}</dd>
    </div>
  )
}
