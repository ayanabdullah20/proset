import { type ReactNode } from 'react'
import { api, type ProSettings, type Settings, type SettingsKind } from '../api'
import { CopyButton, DetailHeading, LoadError, Roster, SecondaryButton, Spec, SplitView, usePicker, useServerList } from '../components/ProList'
import type { useMySaved } from '../mySaved'

export interface SettingsConfig {
  kind: SettingsKind
  /** Plural noun for empty states, e.g. "mouse settings". */
  noun: string
  /** Settings shown large at the top; the rest go in a list. */
  headline: string[]
  copyLabel: string
  /** Text put on the clipboard, or null when there is nothing to copy. */
  toCopy: (settings: Settings) => string | null
  copiedMessage: string
  /** Add derived values (e.g. eDPI) before showing. */
  prepare?: (settings: Settings) => Settings
  /** Extra tool under the values, e.g. the sensitivity calculator. */
  extra?: (settings: Settings, who: string) => ReactNode
}

interface Props {
  config: SettingsConfig
  notify: (message: string) => void
  mine: ReturnType<typeof useMySaved>
}

export function SettingsPage({ config, notify, mine }: Props) {
  const { kind } = config
  const { items: pros, error, retry } = useServerList(() => api.proSettings(kind), [kind])
  const picker = usePicker(pros)

  const asSaved = (p: ProSettings) => ({ kind, name: p.name, team: p.team, settings: p.settings })
  const isSaved = (p: ProSettings) => mine.isSaved(asSaved(p))

  // Hovered/clicked pro, else the first one.
  const pro = picker.picked ?? picker.sorted[0] ?? null
  const shown = pro ? { title: pro.name, subtitle: pro.team ?? 'Pro player', settings: pro.settings } : null
  const values = shown ? (config.prepare ?? ((s: Settings) => s))(shown.settings) : {}
  const big = config.headline.filter((k) => values[k])
  const rest = Object.entries(values).filter(([k]) => !config.headline.includes(k))
  const copyText = shown ? config.toCopy(shown.settings) : null

  const copy = async (settings: Settings, name: string) => {
    const text = config.toCopy(settings)
    if (!text) return
    await window.overlay.copy(text)
    notify(config.copiedMessage.replace('{name}', name))
  }

  if (error && pros === null) return <LoadError message={error} onRetry={retry} />

  return (
    <SplitView
      roster={
        <Roster
          noun={config.noun}
          picker={picker}
          loading={pros === null}
          isSaved={isSaved}
          copyLabel={config.copyLabel}
          canCopy={(p) => config.toCopy(p.settings) !== null}
          onCopy={(p) => copy(p.settings, `${p.name}'s`)}
          footer={<p className="text-sm text-muted">“Save as mine” keeps a player's settings in the My settings tab.</p>}
        />
      }
    >
      {shown ? (
        <>
          <DetailHeading title={shown.title} subtitle={shown.subtitle} />

          {big.length > 0 && (
            <section className="flex flex-wrap gap-3">
              {big.map((k) => (
                <Spec key={k} big label={k} value={values[k]} />
              ))}
            </section>
          )}

          {config.extra?.(values, shown.title)}

          {rest.length > 0 && (
            <dl className="grid grid-cols-1 gap-x-10 lg:grid-cols-2">
              {rest.map(([k, v]) => (
                <Spec key={k} label={k} value={v} />
              ))}
            </dl>
          )}

          <section className="chamfer flex flex-wrap items-center gap-3 bg-panel p-3 [--cut:12px]">
            <code className="min-w-0 flex-1 truncate px-1 font-mono text-sm text-muted">
              {copyText ? copyText.split('\n')[0] + (copyText.includes('\n') ? ' …' : '') : 'Nothing to copy for this player'}
            </code>
            <CopyButton disabled={!copyText} onCopy={() => pro && copy(pro.settings, `${pro.name}'s`)}>
              {config.copyLabel}
            </CopyButton>
            {pro && (
              <SecondaryButton onClick={() => mine.save(asSaved(pro))} disabled={isSaved(pro)}>
                {isSaved(pro) ? 'Saved in My settings' : 'Save as mine'}
              </SecondaryButton>
            )}
          </section>
        </>
      ) : (
        <p className="text-muted">Pick a player on the left to see their settings.</p>
      )}
    </SplitView>
  )
}
