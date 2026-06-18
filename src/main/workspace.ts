import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
  statSync
} from 'fs'
import { join, basename, extname } from 'path'
import { createHash } from 'crypto'
import {
  SourceEntry,
  WikiTree,
  WikiNode,
  WikiPageType
} from '../shared/types'

// ─────────────────────────────────────────────────────────────
// 워크스페이스 = Karpathy 3-레이어 패턴을 담는 디렉터리
//   purpose.md / schema.md        → 스키마 레이어 (규칙)
//   raw/sources/                  → 원본 레이어 (불변)
//   wiki/                         → 컴파일된 위키 레이어
//   .llmwiki/manifest.json        → 소스 매니페스트 (앱 내부 상태)
// ─────────────────────────────────────────────────────────────

const DEFAULT_PURPOSE = `# 이 위키의 목적

이 지식 베이스의 방향성과 의도를 적어주세요. LLM은 소스를 컴파일할 때
이 문서를 읽고 무엇이 중요한지, 어떤 관점으로 정리할지 판단합니다.

예시: "AI/머신러닝 논문과 기술 문서를 정리해 핵심 개념·인물·기법을
상호 연결된 위키로 만든다. 실무에 바로 활용 가능한 수준의 요약을 지향한다."
`

const DEFAULT_SCHEMA = `# 위키 구조 규칙

## 페이지 타입
- **entities/** : 사람, 조직, 제품 등 고유한 개체
- **concepts/** : 이론, 기법, 용어 등 개념
- **sources/**  : 각 원본 문서의 요약 페이지

## 작성 규칙
1. 모든 페이지는 frontmatter(\`---\`)로 시작하며 \`type\`, \`title\`, \`sources\` 를 포함한다.
2. 다른 페이지를 참조할 때는 \`[[페이지 제목]]\` 형식의 위키링크를 사용한다.
3. 한 페이지는 하나의 주제만 다룬다. 이미 존재하는 페이지는 새 정보를 병합한다.
4. 사실과 추측을 구분하고, 출처가 불확실하면 검토 항목으로 표시한다.
5. 한국어로 작성한다.
`

export function ensureWorkspace(dir: string): void {
  mkdirSync(dir, { recursive: true })
  mkdirSync(join(dir, 'raw', 'sources'), { recursive: true })
  mkdirSync(join(dir, 'wiki', 'entities'), { recursive: true })
  mkdirSync(join(dir, 'wiki', 'concepts'), { recursive: true })
  mkdirSync(join(dir, 'wiki', 'sources'), { recursive: true })
  mkdirSync(join(dir, 'wiki', 'queries'), { recursive: true })
  mkdirSync(join(dir, '.llmwiki'), { recursive: true })

  writeIfAbsent(join(dir, 'purpose.md'), DEFAULT_PURPOSE)
  writeIfAbsent(join(dir, 'schema.md'), DEFAULT_SCHEMA)
  writeIfAbsent(join(dir, 'wiki', 'overview.md'), '# 개요\n\n아직 컴파일된 소스가 없습니다.\n')
  writeIfAbsent(join(dir, 'wiki', 'log.md'), '# 작업 로그\n')
  writeIfAbsent(manifestPath(dir), '[]')
  regenerateIndex(dir)
}

function writeIfAbsent(p: string, content: string): void {
  if (!existsSync(p)) writeFileSync(p, content, 'utf-8')
}

export function manifestPath(dir: string): string {
  return join(dir, '.llmwiki', 'manifest.json')
}

export function readManifest(dir: string): SourceEntry[] {
  try {
    return JSON.parse(readFileSync(manifestPath(dir), 'utf-8'))
  } catch {
    return []
  }
}

export function writeManifest(dir: string, entries: SourceEntry[]): void {
  writeFileSync(manifestPath(dir), JSON.stringify(entries, null, 2), 'utf-8')
}

export function sha256File(p: string): string {
  return createHash('sha256').update(readFileSync(p)).digest('hex')
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'untitled'
}

/** 원본 파일을 raw/sources 로 복사하고 매니페스트 항목 생성 (중복은 sha256으로 스킵) */
export function importSource(dir: string, filePath: string): SourceEntry | null {
  const sha = sha256File(filePath)
  const manifest = readManifest(dir)
  if (manifest.some((m) => m.sha256 === sha)) return null // 중복 스킵

  const name = basename(filePath)
  const ext = extname(name)
  const id = sha.slice(0, 12)
  const relPath = join('raw', 'sources', `${slugify(name)}-${id}${ext}`)
  const dest = join(dir, relPath)
  copyFileSync(filePath, dest)

  const entry: SourceEntry = {
    id,
    originalName: name,
    relPath,
    sha256: sha,
    status: 'queued',
    addedAt: new Date().toISOString(),
    compiledAt: null,
    error: null,
    charCount: 0
  }
  writeManifest(dir, [...manifest, entry])
  return entry
}

export function updateSource(dir: string, id: string, patch: Partial<SourceEntry>): void {
  const manifest = readManifest(dir)
  const next = manifest.map((m) => (m.id === id ? { ...m, ...patch } : m))
  writeManifest(dir, next)
}

// ─────────────────────────────────────────────────────────────
// 위키 페이지 읽기/쓰기
// ─────────────────────────────────────────────────────────────

function titleFromFile(p: string): string {
  try {
    const content = readFileSync(p, 'utf-8')
    const fm = content.match(/^---\n([\s\S]*?)\n---/)
    if (fm) {
      const t = fm[1].match(/title:\s*(.+)/)
      if (t) return t[1].trim().replace(/^["']|["']$/g, '')
    }
    const h = content.match(/^#\s+(.+)/m)
    if (h) return h[1].trim()
  } catch {
    /* ignore */
  }
  return basename(p, '.md')
}

function listMd(dir: string, type: WikiPageType, sub: string): WikiNode[] {
  const full = join(dir, 'wiki', sub)
  if (!existsSync(full)) return []
  return readdirSync(full)
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({
      relPath: join(sub, f),
      title: titleFromFile(join(full, f)),
      type
    }))
    .sort((a, b) => a.title.localeCompare(b.title, 'ko'))
}

export function getWikiTree(dir: string): WikiTree {
  const node = (rel: string, type: WikiPageType): WikiNode | null => {
    const p = join(dir, 'wiki', rel)
    return existsSync(p) ? { relPath: rel, title: titleFromFile(p), type } : null
  }
  return {
    overview: node('overview.md', 'overview'),
    index: node('index.md', 'index'),
    entities: listMd(dir, 'entity', 'entities'),
    concepts: listMd(dir, 'concept', 'concepts'),
    sources: listMd(dir, 'source', 'sources'),
    log: node('log.md', 'log')
  }
}

export function readWikiPage(dir: string, relPath: string): string {
  const p = join(dir, 'wiki', relPath)
  if (!existsSync(p)) return `# 페이지를 찾을 수 없습니다\n\n\`${relPath}\``
  return readFileSync(p, 'utf-8')
}

export function writeWikiPage(dir: string, relPath: string, content: string): void {
  const p = join(dir, 'wiki', relPath)
  mkdirSync(join(p, '..'), { recursive: true })
  writeFileSync(p, content, 'utf-8')
}

/** 제목 또는 경로로 위키 페이지를 찾아 상대경로 반환 (위키링크 해석용) */
export function resolveWikiLink(dir: string, target: string): string | null {
  const tree = getWikiTree(dir)
  const all = [...tree.entities, ...tree.concepts, ...tree.sources]
  if (tree.overview) all.push(tree.overview)
  if (tree.index) all.push(tree.index)
  const norm = target.trim().toLowerCase()
  const hit = all.find(
    (n) => n.title.toLowerCase() === norm || n.relPath.toLowerCase() === norm + '.md'
  )
  return hit ? hit.relPath : null
}

/** wiki/ 의 파일 트리로부터 index.md 를 결정론적으로 재생성 */
export function regenerateIndex(dir: string): void {
  const tree = getWikiTree(dir)
  const lines: string[] = ['# 색인 (Index)', '']
  lines.push(`> 자동 생성됨 · ${new Date().toLocaleString('ko-KR')}`, '')

  const section = (title: string, nodes: WikiNode[]): void => {
    lines.push(`## ${title} (${nodes.length})`, '')
    if (nodes.length === 0) lines.push('_없음_', '')
    for (const n of nodes) lines.push(`- [[${n.title}]]`)
    lines.push('')
  }
  section('개념 (Concepts)', tree.concepts)
  section('개체 (Entities)', tree.entities)
  section('출처 (Sources)', tree.sources)

  writeWikiPage(dir, 'index.md', lines.join('\n'))
}

export function appendLog(dir: string, message: string): void {
  const p = join(dir, 'wiki', 'log.md')
  const stamp = new Date().toLocaleString('ko-KR')
  const existing = existsSync(p) ? readFileSync(p, 'utf-8') : '# 작업 로그\n'
  writeFileSync(p, `${existing}\n- ${stamp} — ${message}`, 'utf-8')
}

export function readSchemaContext(dir: string): { purpose: string; schema: string } {
  const read = (f: string): string => {
    const p = join(dir, f)
    return existsSync(p) ? readFileSync(p, 'utf-8') : ''
  }
  return { purpose: read('purpose.md'), schema: read('schema.md') }
}

export function workspaceName(dir: string): string {
  return basename(dir)
}

export function sourceAbsPath(dir: string, entry: SourceEntry): string {
  return join(dir, entry.relPath)
}

export function fileSize(p: string): number {
  try {
    return statSync(p).size
  } catch {
    return 0
  }
}
