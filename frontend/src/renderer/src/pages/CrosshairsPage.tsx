import { useState } from 'react'
import { api, SHARE_CODE_RE, type Crosshair, type CrosshairLook } from '../api'
import { BACKDROPS, CrosshairPreview, reticlePixels, type Backdrop } from '../components/CrosshairPreview'
import { CopyButton, DetailHeading, LoadError, Roster, SecondaryButton, Spec, SplitView, usePicker, useServerList } from '../components/ProList'
import type { useMySaved } from '../mySaved'

interface Props {
  notify: (message: string) => void
  mine: ReturnType<typeof useMySaved>
}

const asSaved = (c: Crosshair) => ({ kind: 'crosshair' as const, name: c.name, team: c.team, shareCode: c.share_code })

export function CrosshairsPage({ notify, mine }: Props) {
  const { items: pros, error, retry } = useServerList(() => api.crosshairs(), [])
  const [backdrop, setBackdrop] = useState<Backdrop>(() => (localStorage.getItem('backdrop') as Backdrop) || 'wall')
  const picker = usePicker(pros)

  const pickBackdrop = (b: Backdrop) => {
    setBackdrop(b)
    localStorage.setItem('backdrop', b)
  }

  // Hovered/clicked pro, else the first one.
  const pro = picker.picked ?? picker.sorted[0] ?? null
  const saved = pro ? mine.isSaved(asSaved(pro)) : false

  const copy = async (code: string, who: string) => {
    await window.overlay.copy(code)
    notify(`Copied ${who} code. In CS2: Settings → Crosshair → Import`)
  }

  if (error && pros === null) return <LoadError message={error} onRetry={retry} />

  return (
    <SplitView
      roster={
        <Roster
          noun="crosshairs"
          picker={picker}
          loading={pros === null}
          isSaved={(c) => mine.isSaved(asSaved(c))}
          copyLabel="Copy code"
          onCopy={(c) => copy(c.share_code, `${c.name}'s`)}
          footer={<SaveOwnCode onSave={(shareCode) => mine.save({ kind: 'crosshair', name: 'My crosshair', team: null, shareCode })} />}
        />
      }
    >
      {pro ? (
        <>
          <DetailHeading title={pro.name} subtitle={pro.team ?? 'Pro player'} />

          <section className="flex flex-wrap items-start gap-7">
            <div className="space-y-3">
              <CrosshairPreview look={pro.look} backdrop={backdrop} interactive scene3d />
              {pro.look && <p className="text-xs text-muted">Point at the preview to aim. Click to test fire.</p>}
              <div className="flex items-center gap-1 text-sm" role="radiogroup" aria-label="Preview backdrop">
                <span className="mr-2 text-muted">Test on</span>
                {BACKDROPS.map((b) => (
                  <button
                    key={b.id}
                    role="radio"
                    aria-checked={backdrop === b.id}
                    onClick={() => pickBackdrop(b.id)}
                    className={`rounded-sm px-2.5 py-1 transition-[background-color,color,transform] duration-150 active:scale-95 ${
                      backdrop === b.id ? 'bg-raised text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
            {pro.look ? <LookSpecs look={pro.look} /> : <p className="max-w-56 text-sm text-muted">This code can't be read, so there's no preview. Copying it still works.</p>}
          </section>

          <section className="chamfer flex flex-wrap items-center gap-3 bg-panel p-3 [--cut:12px]">
            <code className="min-w-0 flex-1 truncate px-1 font-mono text-sm text-muted">{pro.share_code}</code>
            <CopyButton onCopy={() => copy(pro.share_code, `${pro.name}'s`)}>Copy code</CopyButton>
            <SecondaryButton onClick={() => mine.save(asSaved(pro))} disabled={saved}>
              {saved ? 'Saved in My settings' : 'Save as mine'}
            </SecondaryButton>
          </section>
        </>
      ) : (
        <p className="text-muted">Pick a player on the left, or paste your own code below the list.</p>
      )}
    </SplitView>
  )
}

/** What the code sets, in game terms and in pixels on the grid. */
export function LookSpecs({ look }: { look: CrosshairLook }) {
  const px = reticlePixels(look)
  const swatch = `rgb(${look.red} ${look.green} ${look.blue})`
  const set = look.settings
  return (
    <div className="min-w-56 flex-1 space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Spec big label="Gap" value={set ? set.gap : look.gap} />
        <Spec big label={set ? 'Length' : 'Size'} value={set ? set.length : look.size} />
        <Spec big label="Thickness" value={set ? set.thickness : look.thickness} />
      </div>
      <dl>
        <Spec
          label="Colour"
          value={
            <span className="inline-flex items-center gap-2">
              <span className="size-3 rounded-full ring-1 ring-black/40" style={{ background: swatch }} />
              {look.color}
            </span>
          }
        />
        <Spec label="Style" value={look.style} />
        <Spec label="Outline" value={set ? set.outline : look.outline_enabled ? `On, ${look.outline_thickness}` : 'Off'} />
        <Spec label="Centre dot" value={look.center_dot ? 'On' : 'Off'} />
        <Spec label="T shape" value={look.t_style ? 'On' : 'Off'} />
        <Spec label="Opacity" value={look.alpha_enabled ? `${Math.round((look.alpha / 255) * 100)}%` : 'Full'} />
        {set && <Spec label="Screen height" value={`${set.screen_height} px`} />}
      </dl>
      {look.format === 'legacy' && (
        <p className="text-xs text-muted">This is a code from before CS2's September 2026 crosshair update, which CS2 no longer imports.</p>
      )}
      <p className="text-xs text-muted">
        On the grid, one square is one pixel at 1080p: arms {px.length} px long, {px.thickness} px thick, {px.gap} px from the centre.
      </p>
    </div>
  )
}

/** Under the list: a box to paste your own code into My settings. */
function SaveOwnCode({ onSave }: { onSave: (code: string) => Promise<void> }) {
  const [code, setCode] = useState('')
  const trimmed = code.trim()
  const valid = SHARE_CODE_RE.test(trimmed)

  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!valid) return
        await onSave(trimmed)
        setCode('')
      }}
    >
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Paste your code: CS…"
        aria-label="Your crosshair share code"
        className={`min-w-0 flex-1 rounded-sm border bg-slate px-2.5 py-1.5 font-mono text-xs outline-none placeholder:font-sans placeholder:text-sm placeholder:text-muted ${
          trimmed && !valid ? 'border-danger/70' : 'border-line focus:border-sight'
        }`}
      />
      <button type="submit" disabled={!valid} className="rounded-sm border border-line px-3 text-sm hover:border-muted disabled:opacity-40">
        Save
      </button>
    </form>
  )
}
