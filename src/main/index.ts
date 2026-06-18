import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron'
import { join } from 'path'
import {
  Settings,
  WorkspaceInfo,
  SourceEntry,
  CompileProgress
} from '../shared/types'
import { loadSettings, saveSettings } from './store'
import {
  ensureWorkspace,
  readManifest,
  importSource,
  getWikiTree,
  readWikiPage,
  resolveWikiLink,
  workspaceName
} from './workspace'
import { compileSource, readReviews } from './compiler'
import { SUPPORTED_EXTENSIONS } from './extract'

let mainWindow: BrowserWindow | null = null

// 현재 열린 워크스페이스 경로 (설정에도 영속화)
function currentWorkspace(): string | null {
  return loadSettings().workspacePath
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0f1115',
    title: 'LLM Wiki',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// ─────────────────────────────────────────────────────────────
// IPC 핸들러
// ─────────────────────────────────────────────────────────────

function registerIpc(): void {
  ipcMain.handle('workspace:select', async (): Promise<WorkspaceInfo | null> => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: '위키 워크스페이스 폴더 선택 (새 폴더 또는 기존 폴더)',
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    const dir = res.filePaths[0]
    ensureWorkspace(dir)
    saveSettings({ workspacePath: dir })
    return { path: dir, name: workspaceName(dir) }
  })

  ipcMain.handle('workspace:open', (_e, dir: string): WorkspaceInfo | null => {
    if (!dir) return null
    ensureWorkspace(dir)
    saveSettings({ workspacePath: dir })
    return { path: dir, name: workspaceName(dir) }
  })

  ipcMain.handle('workspace:get', (): WorkspaceInfo | null => {
    const dir = currentWorkspace()
    return dir ? { path: dir, name: workspaceName(dir) } : null
  })

  ipcMain.handle('settings:get', (): Settings => loadSettings())
  ipcMain.handle('settings:save', (_e, patch: Partial<Settings>): Settings =>
    saveSettings(patch)
  )

  ipcMain.handle('sources:list', (): SourceEntry[] => {
    const dir = currentWorkspace()
    return dir ? readManifest(dir) : []
  })

  ipcMain.handle('sources:add', async (): Promise<SourceEntry[]> => {
    const dir = currentWorkspace()
    if (!dir) return []
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: '추가할 문서 선택',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '지원 문서', extensions: SUPPORTED_EXTENSIONS }]
    })
    if (res.canceled) return []
    const added: SourceEntry[] = []
    for (const f of res.filePaths) {
      const entry = importSource(dir, f)
      if (entry) added.push(entry)
    }
    return added
  })

  ipcMain.handle('compile:run', async (_e, sourceId: string) => {
    const dir = currentWorkspace()
    if (!dir) return { sourceId, pagesWritten: [], reviewItems: [], error: '워크스페이스 없음' }
    const settings = loadSettings()
    const onProgress = (p: CompileProgress): void => {
      mainWindow?.webContents.send('compile:progress', p)
    }
    return compileSource(dir, settings, sourceId, onProgress)
  })

  ipcMain.handle('wiki:tree', () => {
    const dir = currentWorkspace()
    return dir
      ? getWikiTree(dir)
      : { overview: null, index: null, entities: [], concepts: [], sources: [], log: null }
  })

  ipcMain.handle('wiki:read', (_e, relPath: string): string => {
    const dir = currentWorkspace()
    return dir ? readWikiPage(dir, relPath) : ''
  })

  ipcMain.handle('wiki:resolveLink', (_e, target: string): string | null => {
    const dir = currentWorkspace()
    return dir ? resolveWikiLink(dir, target) : null
  })

  ipcMain.handle('reviews:get', () => {
    const dir = currentWorkspace()
    return dir ? readReviews(dir) : []
  })
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
