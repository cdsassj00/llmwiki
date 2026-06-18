// 메인 프로세스와 렌더러가 공유하는 타입 정의

export type LLMProvider = 'anthropic'

export interface Settings {
  provider: LLMProvider
  apiKey: string
  model: string
  /** 분석/생성 단계에 사용할 최대 출력 토큰 */
  maxTokens: number
  /** 마지막으로 연 워크스페이스 경로 */
  workspacePath: string | null
}

export const DEFAULT_SETTINGS: Settings = {
  provider: 'anthropic',
  apiKey: '',
  model: 'claude-sonnet-4-6',
  maxTokens: 8000,
  workspacePath: null
}

/** 사용 가능한 컴파일 모델 목록 (UI 드롭다운용) */
export const AVAILABLE_MODELS = [
  { id: 'claude-opus-4-8', label: 'Claude Opus 4.8 (최고 품질)' },
  { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6 (권장 · 빠름)' },
  { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5 (가장 빠름)' }
]

export type SourceStatus = 'queued' | 'compiling' | 'compiled' | 'error'

export interface SourceEntry {
  id: string
  /** 원본 파일명 */
  originalName: string
  /** raw/sources/ 내부의 상대 경로 */
  relPath: string
  sha256: string
  status: SourceStatus
  addedAt: string
  compiledAt: string | null
  error: string | null
  /** 추출된 문자 수 */
  charCount: number
}

export type WikiPageType = 'entity' | 'concept' | 'source' | 'index' | 'overview' | 'log'

export interface WikiNode {
  /** wiki/ 기준 상대 경로 (예: entities/foo.md) */
  relPath: string
  title: string
  type: WikiPageType
}

export interface WikiTree {
  overview: WikiNode | null
  index: WikiNode | null
  entities: WikiNode[]
  concepts: WikiNode[]
  sources: WikiNode[]
  log: WikiNode | null
}

export interface ReviewItem {
  page: string
  note: string
  suggestedQuery: string
}

/** 컴파일 진행 상황 이벤트 */
export interface CompileProgress {
  sourceId: string
  phase: 'analyze' | 'generate' | 'write' | 'index' | 'done' | 'error'
  message: string
}

/** 컴파일 결과 요약 */
export interface CompileResult {
  sourceId: string
  pagesWritten: string[]
  reviewItems: ReviewItem[]
  error?: string
}

export interface WorkspaceInfo {
  path: string
  name: string
}

// preload 가 노출하는 API 표면
export interface WikiAPI {
  selectWorkspace: () => Promise<WorkspaceInfo | null>
  openWorkspace: (path: string) => Promise<WorkspaceInfo | null>
  getWorkspace: () => Promise<WorkspaceInfo | null>

  getSettings: () => Promise<Settings>
  saveSettings: (settings: Partial<Settings>) => Promise<Settings>

  listSources: () => Promise<SourceEntry[]>
  addSources: () => Promise<SourceEntry[]>

  compileSource: (sourceId: string) => Promise<CompileResult>
  onCompileProgress: (cb: (p: CompileProgress) => void) => () => void

  getWikiTree: () => Promise<WikiTree>
  readWikiPage: (relPath: string) => Promise<string>
  resolveWikiLink: (target: string) => Promise<string | null>

  getReviewItems: () => Promise<ReviewItem[]>
}
