import { contextBridge, ipcRenderer } from 'electron'
import type {
  WikiAPI,
  Settings,
  WorkspaceInfo,
  SourceEntry,
  CompileProgress,
  CompileResult,
  WikiTree,
  ReviewItem
} from '../shared/types'

const api: WikiAPI = {
  selectWorkspace: () => ipcRenderer.invoke('workspace:select'),
  openWorkspace: (path: string) => ipcRenderer.invoke('workspace:open', path),
  getWorkspace: () => ipcRenderer.invoke('workspace:get'),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (s: Partial<Settings>) => ipcRenderer.invoke('settings:save', s),

  listSources: () => ipcRenderer.invoke('sources:list'),
  addSources: () => ipcRenderer.invoke('sources:add'),

  compileSource: (id: string) => ipcRenderer.invoke('compile:run', id),
  onCompileProgress: (cb: (p: CompileProgress) => void) => {
    const listener = (_e: unknown, p: CompileProgress): void => cb(p)
    ipcRenderer.on('compile:progress', listener)
    return () => ipcRenderer.removeListener('compile:progress', listener)
  },

  getWikiTree: () => ipcRenderer.invoke('wiki:tree'),
  readWikiPage: (relPath: string) => ipcRenderer.invoke('wiki:read', relPath),
  resolveWikiLink: (target: string) => ipcRenderer.invoke('wiki:resolveLink', target),

  getReviewItems: () => ipcRenderer.invoke('reviews:get')
}

contextBridge.exposeInMainWorld('wiki', api)

// 타입 보강은 renderer 쪽 d.ts 에서 처리
export type {
  WikiAPI,
  Settings,
  WorkspaceInfo,
  SourceEntry,
  CompileProgress,
  CompileResult,
  WikiTree,
  ReviewItem
}
