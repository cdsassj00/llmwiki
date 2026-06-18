import {
  CompileProgress,
  CompileResult,
  ReviewItem,
  Settings,
  SourceEntry
} from '../shared/types'
import { extractText } from './extract'
import { analyzeSource, generatePages } from './llm'
import {
  appendLog,
  readManifest,
  readSchemaContext,
  readWikiPage,
  regenerateIndex,
  slugify,
  sourceAbsPath,
  updateSource,
  writeWikiPage,
  getWikiTree
} from './workspace'
import { join } from 'path'
import { existsSync, readFileSync, writeFileSync } from 'fs'

type ProgressFn = (p: CompileProgress) => void

// 검토 항목은 .llmwiki/reviews.json 에 누적 저장
function reviewsPath(dir: string): string {
  return join(dir, '.llmwiki', 'reviews.json')
}
export function readReviews(dir: string): ReviewItem[] {
  try {
    return JSON.parse(readFileSync(reviewsPath(dir), 'utf-8'))
  } catch {
    return []
  }
}
function addReviews(dir: string, items: ReviewItem[]): void {
  if (!items.length) return
  const all = [...readReviews(dir), ...items]
  writeFileSync(reviewsPath(dir), JSON.stringify(all, null, 2), 'utf-8')
}

function buildFrontmatter(type: string, title: string, sourceName: string): string {
  const now = new Date().toISOString()
  return [
    '---',
    `type: ${type}`,
    `title: "${title.replace(/"/g, "'")}"`,
    `sources:`,
    `  - "${sourceName.replace(/"/g, "'")}"`,
    `created: ${now}`,
    `updated: ${now}`,
    '---',
    ''
  ].join('\n')
}

const CATEGORY_TYPE: Record<string, string> = {
  entities: 'entity',
  concepts: 'concept',
  sources: 'source'
}

/**
 * 단일 소스를 컴파일하는 2단계 파이프라인:
 *   1) 분석(analyze) — 개체/개념/연결/검토항목 추출
 *   2) 생성(generate) — 위키 페이지 작성/병합
 * 이후 index.md 재생성 + 로그 기록.
 */
export async function compileSource(
  dir: string,
  settings: Settings,
  sourceId: string,
  onProgress: ProgressFn
): Promise<CompileResult> {
  const manifest = readManifest(dir)
  const entry = manifest.find((m) => m.id === sourceId)
  if (!entry) return { sourceId, pagesWritten: [], reviewItems: [], error: '소스를 찾을 수 없습니다.' }

  const emit = (phase: CompileProgress['phase'], message: string): void =>
    onProgress({ sourceId, phase, message })

  try {
    updateSource(dir, sourceId, { status: 'compiling', error: null })

    // 텍스트 추출
    emit('analyze', '문서에서 텍스트 추출 중…')
    const text = await extractText(sourceAbsPath(dir, entry))
    if (!text.trim()) throw new Error('문서에서 텍스트를 추출하지 못했습니다.')
    updateSource(dir, sourceId, { charCount: text.length })

    const { purpose, schema } = readSchemaContext(dir)
    const indexMarkdown = readWikiPage(dir, 'index.md')

    // 1단계: 분석
    emit('analyze', `소스 분석 중… (${settings.model})`)
    const analysis = await analyzeSource(settings, {
      purpose,
      schema,
      indexMarkdown,
      sourceText: text
    })

    // 연결된 기존 페이지 본문 수집 (병합을 위해)
    const tree = getWikiTree(dir)
    const allPages = [...tree.entities, ...tree.concepts, ...tree.sources]
    const relatedTitles = new Set(
      [
        ...analysis.related_pages,
        ...analysis.entities.map((e) => e.name),
        ...analysis.concepts.map((c) => c.name)
      ].map((t) => t.toLowerCase())
    )
    const existingPages = allPages
      .filter((p) => relatedTitles.has(p.title.toLowerCase()))
      .slice(0, 12)
      .map((p) => ({ title: p.title, content: readWikiPage(dir, p.relPath) }))

    // 2단계: 생성
    emit('generate', '위키 페이지 생성·병합 중…')
    const generation = await generatePages(settings, {
      purpose,
      schema,
      analysis,
      sourceName: entry.originalName,
      existingPages
    })

    // 파일 쓰기
    emit('write', `${generation.pages.length}개 페이지 기록 중…`)
    const pagesWritten: string[] = []
    for (const page of generation.pages) {
      const type = CATEGORY_TYPE[page.category] ?? 'concept'
      const relPath = join(page.category, `${slugify(page.title)}.md`)
      const fm = buildFrontmatter(type, page.title, entry.originalName)
      writeWikiPage(dir, relPath, fm + page.body.trim() + '\n')
      pagesWritten.push(relPath)
    }

    // 검토 항목 누적
    const reviewItems: ReviewItem[] = [
      ...analysis.review_items.map((r) => ({
        page: analysis.source_title,
        note: r.note,
        suggestedQuery: r.suggested_query
      })),
      ...generation.review_items.map((r) => ({
        page: r.page,
        note: r.note,
        suggestedQuery: r.suggested_query
      }))
    ]
    addReviews(dir, reviewItems)

    // 색인 재생성 + 개요/로그
    emit('index', '색인 재생성 중…')
    regenerateIndex(dir)
    updateOverview(dir)
    appendLog(
      dir,
      `소스 "${entry.originalName}" 컴파일 완료 → ${pagesWritten.length}개 페이지` +
        (reviewItems.length ? `, 검토 ${reviewItems.length}건` : '')
    )

    updateSource(dir, sourceId, {
      status: 'compiled',
      compiledAt: new Date().toISOString(),
      error: null
    })

    emit('done', '완료')
    return { sourceId, pagesWritten, reviewItems }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    updateSource(dir, sourceId, { status: 'error', error: msg })
    emit('error', msg)
    return { sourceId, pagesWritten: [], reviewItems: [], error: msg }
  }
}

/** 색인을 기반으로 overview.md 갱신 (결정론적, 토큰 절약) */
function updateOverview(dir: string): void {
  const tree = getWikiTree(dir)
  const compiled = readManifest(dir).filter((m: SourceEntry) => m.status === 'compiled').length
  const lines = [
    '# 개요',
    '',
    `> 자동 갱신됨 · ${new Date().toLocaleString('ko-KR')}`,
    '',
    `이 지식 베이스에는 **${compiled}개의 컴파일된 소스**로부터 만들어진`,
    `**개념 ${tree.concepts.length}개**, **개체 ${tree.entities.length}개**, **출처 ${tree.sources.length}개** 페이지가 있습니다.`,
    '',
    '## 주요 개념',
    ...(tree.concepts.slice(0, 15).map((c) => `- [[${c.title}]]`) || []),
    '',
    '## 주요 개체',
    ...(tree.entities.slice(0, 15).map((e) => `- [[${e.title}]]`) || [])
  ]
  writeWikiPage(dir, 'overview.md', lines.join('\n') + '\n')
}

export { existsSync }
