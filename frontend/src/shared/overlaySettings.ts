/** Overlay settings: shared by the main process and both windows. */

export type PanelSize = 'compact' | 'roomy'
export type Theme = 'dark' | 'light' | 'system'

/** Window background per theme, so a window never flashes the wrong colour while loading. */
export const THEME_BACKGROUNDS = { dark: '#1b232c', light: '#e3e7eb' } as const

export interface OverlaySettings {
  /** Colour theme for both windows; 'system' follows Windows. */
  theme: Theme
  /** Screen edge the tab sits on. */
  edge: 'left' | 'right'
  /** Tab position from the top of the screen, in percent (5–95). */
  position: number
  /** Tab opacity while you're not using it, in percent (30–100). */
  idleOpacity: number
  panelSize: PanelSize
  /** Close the panel when you click somewhere else (e.g. back into the game). */
  collapseOnBlur: boolean
  /** What the main window's close button does. */
  closeAction: 'overlay' | 'quit'
  /** Which mode the app opens in. */
  startIn: 'overlay' | 'app'
}

export const DEFAULT_SETTINGS: OverlaySettings = {
  theme: 'dark',
  edge: 'left',
  position: 50,
  idleOpacity: 70,
  panelSize: 'compact',
  collapseOnBlur: true,
  closeAction: 'overlay',
  startIn: 'app'
}

export const PANEL_SIZES: Record<PanelSize, { width: number; height: number }> = {
  compact: { width: 360, height: 560 },
  roomy: { width: 440, height: 680 }
}

/** Width and height of the collapsed tab, in pixels. */
export const TAB_SIZE = { width: 34, height: 104 }

const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback

/** Keep only known keys with valid values; anything else falls back to the default. */
export function sanitizeSettings(input: unknown): OverlaySettings {
  const s = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof OverlaySettings, unknown>>
  const d = DEFAULT_SETTINGS
  return {
    theme: s.theme === 'light' || s.theme === 'system' || s.theme === 'dark' ? s.theme : d.theme,
    edge: s.edge === 'right' ? 'right' : s.edge === 'left' ? 'left' : d.edge,
    position: clamp(s.position, 5, 95, d.position),
    idleOpacity: clamp(s.idleOpacity, 30, 100, d.idleOpacity),
    panelSize: s.panelSize === 'roomy' || s.panelSize === 'compact' ? s.panelSize : d.panelSize,
    collapseOnBlur: typeof s.collapseOnBlur === 'boolean' ? s.collapseOnBlur : d.collapseOnBlur,
    closeAction: s.closeAction === 'quit' || s.closeAction === 'overlay' ? s.closeAction : d.closeAction,
    startIn: s.startIn === 'overlay' || s.startIn === 'app' ? s.startIn : d.startIn
  }
}
