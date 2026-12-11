import { useEffect, useState } from 'react'
import type { OverlayState } from '../../preload'

/** The overlay settings and panel state, kept in sync with the main process. */
export function useOverlayState(): OverlayState | null {
  const [state, setState] = useState<OverlayState | null>(null)
  useEffect(() => {
    let alive = true
    window.overlay.getState().then((s) => alive && setState(s))
    const off = window.overlay.onState(setState)
    return () => {
      alive = false
      off()
    }
  }, [])
  return state
}
