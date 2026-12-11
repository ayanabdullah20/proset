import type { ReactNode } from 'react'
import type { OverlaySettings } from '../../../shared/overlaySettings'

interface Props {
  settings: OverlaySettings
  /** Show the "Quit Proset" button (the overlay has no close button of its own). */
  showQuit?: boolean
}

/** Overlay settings. Every change applies and saves at once. */
export function OverlaySettingsForm({ settings, showQuit = false }: Props) {
  const set = (patch: Partial<OverlaySettings>) => window.overlay.setSettings(patch)

  return (
    <div className="flex flex-col gap-5 text-sm">
      <Field label="Theme" hint={settings.theme === 'system' ? 'Follows your Windows colour setting.' : undefined}>
        <Segmented
          value={settings.theme}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' }
          ]}
          onChange={(theme) => set({ theme })}
        />
      </Field>

      <Field label="Screen edge">
        <Segmented
          value={settings.edge}
          options={[
            { value: 'left', label: 'Left edge' },
            { value: 'right', label: 'Right edge' }
          ]}
          onChange={(edge) => set({ edge })}
        />
      </Field>

      <Field label="Height on screen" hint={`${settings.position}% from the top`}>
        <input
          type="range"
          min={5}
          max={95}
          value={settings.position}
          onChange={(e) => set({ position: Number(e.target.value) })}
          aria-label="Tab height on screen, percent from the top"
          className="w-full accent-[var(--color-sight)]"
        />
      </Field>

      <Field label="Tab visibility when idle" hint={`${settings.idleOpacity}% until you point at it`}>
        <input
          type="range"
          min={30}
          max={100}
          value={settings.idleOpacity}
          onChange={(e) => set({ idleOpacity: Number(e.target.value) })}
          aria-label="Tab opacity when idle, percent"
          className="w-full accent-[var(--color-sight)]"
        />
      </Field>

      <Field label="Panel size">
        <Segmented
          value={settings.panelSize}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'roomy', label: 'Roomy' }
          ]}
          onChange={(panelSize) => set({ panelSize })}
        />
      </Field>

      <label className="flex cursor-pointer items-start justify-between gap-4">
        <span>
          <span className="block font-medium">Close the panel when I click elsewhere</span>
          <span className="text-muted">For example, back into the game.</span>
        </span>
        <input
          type="checkbox"
          checked={settings.collapseOnBlur}
          onChange={(e) => set({ collapseOnBlur: e.target.checked })}
          className="mt-1 size-4 shrink-0 accent-[var(--color-sight)]"
        />
      </label>

      <Field label="Closing the full app">
        <Segmented
          value={settings.closeAction}
          options={[
            { value: 'overlay', label: 'Switches to overlay' },
            { value: 'quit', label: 'Quits the app' }
          ]}
          onChange={(closeAction) => set({ closeAction })}
        />
      </Field>

      <Field label="Open in">
        <Segmented
          value={settings.startIn}
          options={[
            { value: 'app', label: 'Full app' },
            { value: 'overlay', label: 'Overlay' }
          ]}
          onChange={(startIn) => set({ startIn })}
        />
      </Field>

      <p className="text-muted">
        <kbd className="rounded-sm bg-raised px-1.5 py-0.5 text-ink">Ctrl+Shift+O</kbd> opens or closes the overlay panel from
        anywhere, even in game.
      </p>

      {showQuit && (
        <button
          onClick={() => window.overlay.quit()}
          className="self-start rounded-sm border border-line px-3 py-1.5 text-muted transition-colors hover:border-danger/60 hover:text-danger"
        >
          Quit Proset
        </button>
      )}
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <span className="block font-medium">{label}</span>
        {hint && <span className="text-muted">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  // Options are equal width, so the thumb slides by whole option widths.
  const at = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div className="relative flex rounded-sm border border-line p-0.5" role="radiogroup">
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 rounded-[1px] bg-raised transition-transform duration-200 ease-out"
        style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${at * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`relative flex-1 basis-0 rounded-[1px] px-2 py-1.5 transition-colors duration-200 ${
            value === o.value ? 'text-ink' : 'text-muted hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
