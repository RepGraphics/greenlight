import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {DesktopBridge} from '../shared/desktopcontracts'

const trpcIpcHandler = {
  invoke(op: { path: string; type: string; input: unknown }) {
    return ipcRenderer.invoke('trpc', op)
  },
}

const desktop: DesktopBridge = {
  artwork: {
    load: source => ipcRenderer.invoke('desktop:artwork:load', source),
  },
  preferences: {
    load: () => ipcRenderer.invoke('desktop:preferences:load'),
    save: value => ipcRenderer.invoke('desktop:preferences:save', value),
  },
  windowVisibility: {
    isVisible: () => ipcRenderer.invoke('desktop:window:visible'),
    subscribe: onChange => {
      const listener = (_event: IpcRendererEvent, visible: boolean) => onChange(visible)
      ipcRenderer.on('desktop:window:visibility', listener)
      return () => { ipcRenderer.removeListener('desktop:window:visibility', listener) }
    },
  },
  captureExport: {
    choose: count => ipcRenderer.invoke('desktop:capture-export:choose', count),
    write: (id, capture) => ipcRenderer.invoke('desktop:capture-export:write', {id, capture}),
    close: id => ipcRenderer.invoke('desktop:capture-export:close', id),
  },
  consoles: {
    wake: id => ipcRenderer.invoke('desktop:consoles:wake', id),
  },
  accounts: {
    list: () => ipcRenderer.invoke('desktop:accounts:list'),
    start: () => ipcRenderer.invoke('desktop:accounts:start'),
    finish: () => ipcRenderer.invoke('desktop:accounts:finish'),
    open: id => ipcRenderer.invoke('desktop:accounts:open', id),
    saveLibraryCollections: (id, collections) => ipcRenderer.invoke('desktop:accounts:save-library', {id, collections}),
    remove: id => ipcRenderer.invoke('desktop:accounts:remove', id),
    cancel: () => ipcRenderer.invoke('desktop:accounts:cancel'),
  },
}

contextBridge.exposeInMainWorld('greenlightDesktop', desktop)
contextBridge.exposeInMainWorld('trpcIpc', trpcIpcHandler)

export type TrpcIpcHandler = typeof trpcIpcHandler
