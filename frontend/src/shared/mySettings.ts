/**
 * Settings the user saved with "Save as mine". They live only on this PC, in
 * %APPDATA%\Proset\my-settings.json (the uninstaller deletes that folder).
 * Used by the main process (to check what pages send) and by the pages.
 */

export type SavedKind = 'crosshair' | 'mouse' | 'video' | 'fov'

interface SavedBase {
  /** Random ID, made when saved. */
  id: string
  /** The player it came from, or a name the user gave it. */
  name: string
  team: string | null
  /** ISO time it was saved. */
  savedAt: string
}

export type SavedItem =
  | (SavedBase & { kind: 'crosshair'; shareCode: string })
  | (SavedBase & { kind: 'mouse' | 'video' | 'fov'; settings: Record<string, string> })

/** What a page sends to save: everything but the ID and time. */
export type NewSavedItem =
  | Omit<Extract<SavedItem, { kind: 'crosshair' }>, 'id' | 'savedAt'>
  | Omit<Extract<SavedItem, { kind: 'mouse' | 'video' | 'fov' }>, 'id' | 'savedAt'>

export const SAVED_KINDS: SavedKind[] = ['crosshair', 'mouse', 'video', 'fov']
/** CS2 crosshair codes: "CS" + 44 characters since CS2's September 2026
 * update; older CSGO-xxxxx-… codes are still accepted for saved lists. */
export const SHARE_CODE_RE = /^(CS[A-Za-z0-9]{44}|CSGO(-[A-Za-z0-9]{5}){5})$/

const MAX_ITEMS = 500
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null)

/** A clean copy of what a page sent, or null if it isn't a valid item. */
export function sanitizeNewItem(raw: unknown): NewSavedItem | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const kind = r.kind as SavedKind
  if (!SAVED_KINDS.includes(kind)) return null
  const name = str(r.name, 80)?.trim() || 'Untitled'
  const team = str(r.team, 80)
  if (kind === 'crosshair') {
    const shareCode = str(r.shareCode, 64)?.trim() ?? ''
    return SHARE_CODE_RE.test(shareCode) ? { kind, name, team, shareCode } : null
  }
  if (!r.settings || typeof r.settings !== 'object' || Array.isArray(r.settings)) return null
  const settings: Record<string, string> = {}
  for (const [k, v] of Object.entries(r.settings as Record<string, unknown>).slice(0, 100)) {
    if (typeof v === 'string') settings[k.slice(0, 80)] = v.slice(0, 200)
  }
  return { kind, name, team, settings }
}

/** The saved list read back from disk, dropping anything damaged. */
export function sanitizeList(raw: unknown): SavedItem[] {
  if (!Array.isArray(raw)) return []
  const out: SavedItem[] = []
  for (const r of raw.slice(0, MAX_ITEMS)) {
    const item = sanitizeNewItem(r)
    const id = str(r?.id, 64)
    const savedAt = str(r?.savedAt, 40)
    if (item && id && savedAt) out.push({ ...item, id, savedAt } as SavedItem)
  }
  return out
}

/** Same crosshair code, or the same settings of the same kind. */
export function sameSaved(a: NewSavedItem, b: NewSavedItem): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'crosshair' || b.kind === 'crosshair') {
    return a.kind === 'crosshair' && b.kind === 'crosshair' && a.shareCode === b.shareCode
  }
  const ka = Object.keys(a.settings)
  return ka.length === Object.keys(b.settings).length && ka.every((k) => a.settings[k] === b.settings[k])
}

export { MAX_ITEMS as MAX_SAVED_ITEMS }
