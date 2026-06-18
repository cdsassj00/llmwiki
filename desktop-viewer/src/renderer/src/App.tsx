import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  Settings,
  WorkspaceInfo,
  SourceEntry,
  WikiTree,
  ReviewItem,
  CompileProgress
} from '../../shared/types'
import Sidebar from './components/Sidebar'
import WikiViewer from './components/WikiViewer'
import SourcesPanel from './components/SourcesPanel'
import SettingsPanel from './components/SettingsPanel'
import ReviewPanel from './components/ReviewPanel'

export type View = 'wiki' | 'sources' | 'reviews' | 'settings'

const EMPTY_TREE: WikiTree = {
  overview: null,
  index: null,
  entities: [],
  concepts: [],
  sources: [],
  log: null
}

export default function App(): JSX.Element {
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [view, setView] = useState<View>('wiki')
  const [tree, setTree] = useState<WikiTree>(EMPTY_TREE)
  const [currentPage, setCurrentPage] = useState<string | null>(null)
  const [pageContent, setPageContent] = useState('')
  const [sources, setSources] = useState<SourceEntry[]>([])
  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [compilingId, setCompilingId] = useState<string | null>(null)
  const [progress, setProgress] = useState<CompileProgress | null>(null)
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>()

  const showToast = useCallback((msg: string, error = false) => {
    setToast({ msg, error })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3200)
  }, [])

  const knownTitles = useMemo(() => {
    const s = new Set<string>()
    for (const n of [...tree.entities, ...tree.concepts, ...tree.sources]) {
      s.add(n.title.toLowerCase())
    }
    if (tree.overview) s.add(tree.overview.title.toLowerCase())
    if (tree.index) s.add(tree.index.title.toLowerCase())
    return s
  }, [tree])

  const refreshTree = useCallback(async () => {
    setTree(await window.wiki.getWikiTree())
  }, [])
  const refreshSources = useCallback(async () => {
    setSources(await window.wiki.listSources())
  }, [])
  const refreshReviews = useCallback(async () => {
    setReviews(await window.wiki.getReviewItems())
  }, [])

  const openPage = useCallback(async (relPath: string) => {
    const content = await window.wiki.readWikiPage(relPath)
    setCurrentPage(relPath)
    setPageContent(content)
    setView('wiki')
  }, [])

  const handleWikiLink = useCallback(
    async (title: string) => {
      const rel = await window.wiki.resolveWikiLink(title)
      if (rel) openPage(rel)
      else showToast(`"${title}" 페이지를 찾을 수 없습니다`, true)
    },
    [openPage, showToast]
  )

  // 초기 로드 + 컴파일 진행 이벤트 구독
  useEffect(() => {
    ;(async () => {
      const [s, ws] = await Promise.all([window.wiki.getSettings(), window.wiki.getWorkspace()])
      setSettings(s)
      setWorkspace(ws)
    })()
    const off = window.wiki.onCompileProgress((p) => setProgress(p))
    return off
  }, [])

  // 워크스페이스가 정해지면 데이터 로드
  useEffect(() => {
    if (!workspace) return
    ;(async () => {
      await Promise.all([refreshTree(), refreshSources(), refreshReviews()])
    })()
  }, [workspace, refreshTree, refreshSources, refreshReviews])

  // 워크스페이스 로드 후 개요 페이지 자동 표시
  useEffect(() => {
    if (workspace && tree.overview && !currentPage) {
      openPage(tree.overview.relPath)
    }
  }, [workspace, tree.overview, currentPage, openPage])

  const chooseWorkspace = async (): Promise<void> => {
    const ws = await window.wiki.selectWorkspace()
    if (ws) {
      setWorkspace(ws)
      setCurrentPage(null)
      showToast(`워크스페이스 열림: ${ws.name}`)
    }
  }

  const addSources = async (): Promise<void> => {
    const added = await window.wiki.addSources()
    await refreshSources()
    setView('sources')
    if (added.length) showToast(`${added.length}개 문서 추가됨`)
    else showToast('새로 추가된 문서가 없습니다 (중복이거나 취소됨)')
  }

  const compile = async (id: string): Promise<void> => {
    if (!settings?.apiKey) {
      showToast('먼저 설정에서 API 키를 입력하세요', true)
      setView('settings')
      return
    }
    setCompilingId(id)
    setProgress(null)
    try {
      const result = await window.wiki.compileSource(id)
      if (result.error) showToast(`컴파일 실패: ${result.error}`, true)
      else showToast(`컴파일 완료 · ${result.pagesWritten.length}개 페이지`)
    } finally {
      setCompilingId(null)
      setProgress(null)
      await Promise.all([refreshTree(), refreshSources(), refreshReviews()])
    }
  }

  const saveSettings = async (patch: Partial<Settings>): Promise<void> => {
    const next = await window.wiki.saveSettings(patch)
    setSettings(next)
    showToast('설정 저장됨')
  }

  if (!workspace) {
    return (
      <div className="app" style={{ gridTemplateColumns: '1fr' }}>
        <div className="topbar">
          <div className="brand">
            LLM <span>Wiki</span>
          </div>
        </div>
        <div className="main" style={{ gridColumn: '1 / -1' }}>
          <div className="empty">
            <h3>워크스페이스를 선택하세요</h3>
            <p>
              문서를 위키로 컴파일할 폴더를 고르세요. 새 폴더를 만들면 자동으로
              <br />
              <code>purpose.md</code>, <code>schema.md</code>, <code>raw/</code>, <code>wiki/</code>{' '}
              구조가 생성됩니다.
            </p>
            <button className="primary" onClick={chooseWorkspace}>
              📂 워크스페이스 선택 / 생성
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">
          LLM <span>Wiki</span>
        </div>
        <div className="ws">· {workspace.name}</div>
        <div className="spacer" />
        {progress && (
          <span className="ws">
            <span className="spin" /> {progress.message}
          </span>
        )}
        <button onClick={addSources}>＋ 문서 추가</button>
        <button onClick={chooseWorkspace}>워크스페이스 변경</button>
      </div>

      <Sidebar
        tree={tree}
        view={view}
        currentPage={currentPage}
        sourceCount={sources.length}
        reviewCount={reviews.length}
        onSelectView={setView}
        onOpenPage={openPage}
      />

      <div className="main">
        {view === 'wiki' && (
          <WikiViewer
            relPath={currentPage}
            content={pageContent}
            knownTitles={knownTitles}
            onWikiLink={handleWikiLink}
          />
        )}
        {view === 'sources' && (
          <SourcesPanel
            sources={sources}
            compilingId={compilingId}
            progress={progress}
            onAdd={addSources}
            onCompile={compile}
          />
        )}
        {view === 'reviews' && <ReviewPanel reviews={reviews} />}
        {view === 'settings' && settings && (
          <SettingsPanel settings={settings} onSave={saveSettings} />
        )}
      </div>

      {toast && <div className={'toast' + (toast.error ? ' error' : '')}>{toast.msg}</div>}
    </div>
  )
}
