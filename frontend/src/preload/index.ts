/** Exposes a tiny, fixed API to the pages as window.overlay. */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { NewSavedItem, SavedItem } from '../shared/mySettings'
import type { OverlaySettings } from '../shared/overlaySettings'

export interface OverlayState {
  settings: OverlaySettings
  /** Whether the overlay panel is open (false = just the tab). */
  expanded: boolean
}

const overlay = {
  request: (method: string, path: string, body?: unknown) =>
    ipcRenderer.invoke('api', method, path, body) as Promise<{ status: number; data: unknown }>,
  copy: (text: string) => ipcRenderer.invoke('clipboard:write', text) as Promise<void>,

  /** "Save as mine": settings kept in a file on this PC. */
  mine: {
    list: () => ipcRenderer.invoke('mine:list') as Promise<SavedItem[]>,
    add: (item: NewSavedItem) => ipcRenderer.invoke('mine:add', item) as Promise<SavedItem[]>,
    remove: (id: string) => ipcRenderer.invoke('mine:remove', id) as Promise<SavedItem[]>,
    /** Called whenever the saved list changes (in either window). Returns an unsubscribe function. */
    onChange: (listener: (items: SavedItem[]) => void) => {
      const handler = (_e: IpcRendererEvent, items: SavedItem[]) => listener(items)
      ipcRenderer.on('mine:changed', handler)
      return () => ipcRenderer.removeListener('mine:changed', handler)
    }
  },

  getState: () => ipcRenderer.invoke('overlay:get-state') as Promise<OverlayState>,
  /** Called whenever the settings or the panel state change. Returns an unsubscribe function. */
  onState: (listener: (state: OverlayState) => void) => {
    const handler = (_e: IpcRendererEvent, state: OverlayState) => listener(state)
    ipcRenderer.on('overlay:state', handler)
    return () => ipcRenderer.removeListener('overlay:state', handler)
  },
  setSettings: (patch: Partial<OverlaySettings>) =>
    ipcRenderer.invoke('overlay:set-settings', patch) as Promise<OverlaySettings>,
  setExpanded: (expanded: boolean) => ipcRenderer.invoke('overlay:set-expanded', expanded) as Promise<void>,
  /** Hide the full app and show the overlay tab. */
  toOverlay: () => ipcRenderer.invoke('mode:overlay') as Promise<void>,
  /** Hide the overlay and show the full app. */
  toApp: () => ipcRenderer.invoke('mode:app') as Promise<void>,
  quit: () => ipcRenderer.invoke('app:quit') as Promise<void>
}

contextBridge.exposeInMainWorld('overlay', overlay)

export type OverlayBridge = typeof overlay
