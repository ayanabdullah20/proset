import { useState } from 'react'
import type { Settings } from '../api'
import type { SettingsConfig } from './SettingsPage'

const num = (v: string | undefined) => (v !== undefined && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : null)

/** eDPI = sensitivity × DPI, used when the source doesn't list it. */
function withEdpi(s: Settings): Settings {
  const sens = num(s.Sensitivity)
  const dpi = num(s.DPI)
  if (s.eDPI || sens === null || dpi === null) return s
  return { ...s, eDPI: String(Math.round(sens * dpi * 100) / 100) }
}

/** "To match this eDPI at your DPI, use sensitivity X". */
function SensitivityCalculator({ edpi, who }: { edpi: number; who: string }) {
  const [dpi, setDpi] = useState(() => localStorage.getItem('myDpi') ?? '800')
  const myDpi = num(dpi)
  const sens = myDpi && myDpi > 0 ? Math.round((edpi / myDpi) * 1000) / 1000 : null
  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-panel px-4 py-3">
      <label htmlFor="my-dpi" className="text-muted">
        At your mouse DPI
      </label>
      <input
        id="my-dpi"
        value={dpi}
        inputMode="numeric"
        onChange={(e) => {
          setDpi(e.target.value)
          localStorage.setItem('myDpi', e.target.value)
        }}
        className="w-20 rounded-sm border border-line bg-slate px-2 py-1 text-center outline-none focus:border-sight"
      />
      <span className="text-muted">set sensitivity to</span>
      <span className="font-display text-3xl font-semibold leading-none text-sight">{sens ?? '–'}</span>
      <span className="text-muted">to aim like {who}.</span>
    </section>
  )
}

export const MOUSE: SettingsConfig = {
  kind: 'mouse',
  noun: 'mouse settings',
  headline: ['Sensitivity', 'DPI', 'eDPI'],
  copyLabel: 'Copy command',
  toCopy: (s) => (num(s.Sensitivity) !== null ? `sensitivity ${s.Sensitivity}` : null),
  copiedMessage: "Copied {name}'s sensitivity. Paste it into the CS2 console (~)",
  prepare: withEdpi,
  extra: (s, who) => {
    const edpi = num(s.eDPI)
    if (edpi) return <SensitivityCalculator key={who} edpi={edpi} who={who} />
    // Name what's missing: usually only the DPI is.
    const missing = num(s.Sensitivity) === null ? (num(s.DPI) === null ? 'sensitivity and DPI' : 'sensitivity') : 'DPI'
    return (
      <p className="text-muted">
        {missing === 'sensitivity and DPI'
          ? `${who}'s sensitivity and DPI aren't listed, so they can't be converted to your DPI.`
          : `${who}'s ${missing} isn't listed, so it can't be converted to your DPI.`}
      </p>
    )
  }
}

/** Viewmodel labels on the source → CS2 console commands. */
const VIEWMODEL_COMMANDS: Record<string, string> = {
  FOV: 'viewmodel_fov',
  'Offset X': 'viewmodel_offset_x',
  'Offset Y': 'viewmodel_offset_y',
  'Offset Z': 'viewmodel_offset_z',
  Presetpos: 'viewmodel_presetpos'
}

export const VIEWMODEL: SettingsConfig = {
  kind: 'fov',
  noun: 'viewmodel settings',
  headline: ['FOV', 'Offset X', 'Offset Y', 'Offset Z'],
  copyLabel: 'Copy commands',
  toCopy: (s) => {
    const parts = Object.entries(VIEWMODEL_COMMANDS)
      .filter(([label]) => num(s[label]) !== null)
      .map(([label, command]) => `${command} ${s[label]}`)
    return parts.length ? parts.join('; ') : null
  },
  copiedMessage: "Copied {name}'s viewmodel commands. Paste them into the CS2 console (~)"
}

export const VIDEO: SettingsConfig = {
  kind: 'video',
  noun: 'video settings',
  headline: ['Resolution', 'Aspect Ratio', 'Scaling Mode'],
  copyLabel: 'Copy settings',
  toCopy: (s) =>
    Object.keys(s).length
      ? Object.entries(s)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n')
      : null,
  copiedMessage: "Copied {name}'s video settings as text"
}
