/** Typed calls to the backend, sent through the Electron main process. */

export interface CrosshairLook {
  /** 'cs2' for codes since CS2's September 2026 update, 'legacy' before it. */
  format?: 'cs2' | 'legacy'
  style: string
  color: string
  red: number
  green: number
  blue: number
  alpha: number
  alpha_enabled: boolean
  gap: number
  size: number
  thickness: number
  outline_enabled: boolean
  outline_thickness: number
  center_dot: boolean
  t_style: boolean
  follow_recoil: boolean
  /** Screen pixels at 1080p (current codes only). */
  pixels?: { length: number; thickness: number; gap: number; outline: number } | null
  /** The values as set in CS2 (current codes only). */
  settings?: {
    length: number
    thickness: number
    gap: number
    outline: string
    screen_height: number
    outline_color: number[]
  } | null
}

export interface Crosshair {
  id: number
  name: string
  share_code: string
  player: string | null
  team: string | null
  source_url: string
  look: CrosshairLook | null
}

export type SettingsKind = 'mouse' | 'video' | 'fov'
export type Settings = Record<string, string>

export interface ProSettings {
  id: number
  name: string
  player: string | null
  team: string | null
  settings: Settings
}

export interface Health {
  status: string
  crosshairs: number
  [table: string]: number | string
}

export { SHARE_CODE_RE } from '../../shared/mySettings'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

function errorMessage(data: unknown, status: number): string {
  const detail = (data as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg)
  return `The server answered with an error (${status}). Try again in a minute.`
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: { status: number; data: unknown }
  try {
    res = await window.overlay.request(method, path, body)
  } catch {
    throw new ApiError(0, 'Server is not reachable')
  }
  if (res.status === 0 || res.status >= 400) throw new ApiError(res.status, errorMessage(res.data, res.status))
  return res.data as T
}

/** Your own saved settings are not here: they stay on this PC (see mySaved.ts). */
export const api = {
  health: () => call<Health>('GET', '/health'),
  crosshairs: () => call<Crosshair[]>('GET', '/crosshairs?limit=200'),
  proSettings: (kind: SettingsKind) => call<ProSettings[]>('GET', `/${kind}-settings?limit=200`)
}
