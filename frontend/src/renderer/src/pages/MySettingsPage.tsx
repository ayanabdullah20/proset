import { useState } from 'react'
import type { Settings } from '../api'
import { CrosshairPreview, type Backdrop } from '../components/CrosshairPreview'
import { CopyButton, DetailHeading, SecondaryButton, Spec, SplitView } from '../components/ProList'
import { decodeShareCode } from '../crosshairCode'
import type { SavedItem, useMySaved } from '../mySaved'
import { LookSpecs } from './CrosshairsPage'
import { MOUSE, VIDEO, VIEWMODEL } from './settingsConfigs'

const CONFIGS = { mouse: MOUSE, video: VIDEO, fov: VIEWMODEL }
const GROUPS: { kind: SavedItem['kind']; label: string }[] = [
  { kind: 'crosshair', label: 'Crosshairs' },
  { kind: 'mouse', label: 'Mouse' },
  { kind: 'video', label: 'Video' },
  { kind: 'fov', label: 'Viewmodel' }
]

interface Props {
  notify: (message: string) => void
  mine: ReturnType<typeof useMySaved>
}

/** Everything saved with "Save as mine". Works without the server: it's all on this PC. */
export function MySettingsPage({ notify, mine }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const items = mine.items ?? []
  const shown = items.find((i) => i.id === selectedId) ?? items[0] ?? null

  return (
    <SplitView
      roster={
        <>
          <div className="border-b border-line p-3">
            <h2 className="font-display text-xl font-semibold">My settings</h2>
            <p className="text-xs text-muted">Saved on this PC only. Uninstalling the app deletes them.</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {mine.items === null ? (
              <p className="px-4 py-6 text-sm text-muted">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">Nothing saved yet.</p>
            ) : (
              GROUPS.map(({ kind, label }) => {
                const group = items.filter((i) => i.kind === kind)
                if (group.length === 0) return null
                return (
                  <section key={kind} className="pb-2">
                    <h3 className="flex items-baseline gap-2 px-4 pb-1 pt-3 font-display text-base font-semibold text-muted">
                      {label}
                      <span className="text-xs font-normal">{group.length}</span>
                    </h3>
                    <ul>
                      {group.map((item) => {
                        const selected = item.id === shown?.id
                        return (
                          <li key={item.id} className={`transition-colors duration-150 ${selected ? 'bg-raised' : ''}`}>
                            <button
                              onClick={() => setSelectedId(item.id)}
                              aria-current={selected || undefined}
                              className="flex w-full items-baseline gap-2 py-2 pl-4 pr-3 text-left outline-offset-[-2px] transition-colors duration-150 hover:bg-raised"
                            >
                              <span className={`truncate font-medium ${selected ? 'text-sight' : ''}`}>{item.name}</span>
                              <span className="ml-auto shrink-0 truncate text-xs text-muted">{item.team ?? ''}</span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )
              })
            )}
          </div>
        </>
      }
    >
      {shown ? (
        <SavedDetail key={shown.id} item={shown} notify={notify} onRemove={() => mine.remove(shown)} />
      ) : (
        <p className="text-muted">Pick a player in any tab and choose “Save as mine” to keep their settings here.</p>
      )}
    </SplitView>
  )
}

function SavedDetail({ item, notify, onRemove }: { item: SavedItem; notify: (m: string) => void; onRemove: () => void }) {
  const savedOn = new Date(item.savedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  const subtitle = item.team ? `${item.team}, saved ${savedOn}` : `Saved ${savedOn}`

  if (item.kind === 'crosshair') {
    const look = decodeShareCode(item.shareCode)
    const backdrop = (localStorage.getItem('backdrop') as Backdrop) || 'wall'
    return (
      <>
        <DetailHeading title={item.name} subtitle={subtitle} />
        <section className="flex flex-wrap items-start gap-7">
          <CrosshairPreview look={look} backdrop={backdrop} interactive scene3d />
          {look ? <LookSpecs look={look} /> : <p className="max-w-56 text-sm text-muted">This code can't be read, so there's no preview. Copying it still works.</p>}
        </section>
        <section className="chamfer flex flex-wrap items-center gap-3 bg-panel p-3 [--cut:12px]">
          <code className="min-w-0 flex-1 truncate px-1 font-mono text-sm text-muted">{item.shareCode}</code>
          <CopyButton
            onCopy={async () => {
              await window.overlay.copy(item.shareCode)
              notify('Copied the code. In CS2: Settings → Crosshair → Import')
            }}
          >
            Copy code
          </CopyButton>
          <SecondaryButton onClick={onRemove}>Remove</SecondaryButton>
        </section>
      </>
    )
  }

  const config = CONFIGS[item.kind]
  const values: Settings = (config.prepare ?? ((s: Settings) => s))(item.settings)
  const big = config.headline.filter((k) => values[k])
  const rest = Object.entries(values).filter(([k]) => !config.headline.includes(k))
  const copyText = config.toCopy(item.settings)

  return (
    <>
      <DetailHeading title={item.name} subtitle={subtitle} />
      {big.length > 0 && (
        <section className="flex flex-wrap gap-3">
          {big.map((k) => (
            <Spec key={k} big label={k} value={values[k]} />
          ))}
        </section>
      )}
      {config.extra?.(values, item.name)}
      {rest.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-10 lg:grid-cols-2">
          {rest.map(([k, v]) => (
            <Spec key={k} label={k} value={v} />
          ))}
        </dl>
      )}
      <section className="chamfer flex flex-wrap items-center gap-3 bg-panel p-3 [--cut:12px]">
        <code className="min-w-0 flex-1 truncate px-1 font-mono text-sm text-muted">
          {copyText ? copyText.split('\n')[0] + (copyText.includes('\n') ? ' …' : '') : 'Nothing to copy'}
        </code>
        <CopyButton
          disabled={!copyText}
          onCopy={async () => {
            if (!copyText) return
            await window.overlay.copy(copyText)
            notify(config.copiedMessage.replace('{name}', `${item.name}'s`))
          }}
        >
          {config.copyLabel}
        </CopyButton>
        <SecondaryButton onClick={onRemove}>Remove</SecondaryButton>
      </section>
    </>
  )
}
