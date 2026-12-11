import { useCallback, useEffect, useState } from 'react'
import { sameSaved, type NewSavedItem, type SavedItem } from '../../shared/mySettings'

export type { NewSavedItem, SavedItem }

/** Electron prefixes errors from the main process; keep just the message. */
const cleanError = (err: unknown) =>
  err instanceof Error
    ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    : "My settings couldn't be updated. Try again."

/** The "Save as mine" list, kept in sync across both windows. */
export function useMySaved(notify: (text: string) => void) {
  const [items, setItems] = useState<SavedItem[] | null>(null)

  useEffect(() => {
    let alive = true
    window.overlay.mine.list().then((list) => alive && setItems(list))
    const off = window.overlay.mine.onChange(setItems)
    return () => {
      alive = false
      off()
    }
  }, [])

  const isSaved = useCallback((item: NewSavedItem) => !!items?.some((s) => sameSaved(s, item)), [items])

  const save = useCallback(
    async (item: NewSavedItem) => {
      try {
        setItems(await window.overlay.mine.add(item))
        notify(`Saved ${item.name}'s ${item.kind === 'crosshair' ? 'crosshair' : 'settings'} to My settings`)
      } catch (err) {
        notify(cleanError(err))
      }
    },
    [notify]
  )

  const remove = useCallback(
    async (item: SavedItem) => {
      try {
        setItems(await window.overlay.mine.remove(item.id))
        notify(`Removed ${item.name} from My settings`)
      } catch (err) {
        notify(cleanError(err))
      }
    },
    [notify]
  )

  return { items, isSaved, save, remove }
}
