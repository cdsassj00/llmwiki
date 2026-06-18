import Anthropic from '@anthropic-ai/sdk'
import { Settings } from '../shared/types'

// ─────────────────────────────────────────────────────────────
// Anthropic Claude 래퍼.
// 구조화된 출력을 위해 tool-use(강제 tool_choice)를 사용한다.
// ─────────────────────────────────────────────────────────────

export interface AnalysisEntity {
  name: string
  type: string
  description: string
}
export interface AnalysisConcept {
  name: string
  description: string
}
export interface SourceAnalysis {
  source_title: string
  summary: string
  entities: AnalysisEntity[]
  concepts: AnalysisConcept[]
  related_pages: string[]
  review_items: { note: string; suggested_query: string }[]
}

export interface GeneratedPage {
  category: 'entities' | 'concepts' | 'sources'
  title: string
  body: string
}
export interface Generation {
  pages: GeneratedPage[]
  review_items: { page: string; note: string; suggested_query: string }[]
}

function client(settings: Settings): Anthropic {
  if (!settings.apiKey) throw new Error('API 키가 설정되지 않았습니다. 설정에서 입력하세요.')
  return new Anthropic({ apiKey: settings.apiKey })
}

function firstToolInput<T>(msg: Anthropic.Message): T {
  const block = msg.content.find((b) => b.type === 'tool_use')
  if (!block || block.type !== 'tool_use') {
    throw new Error('LLM이 구조화된 결과를 반환하지 않았습니다.')
  }
  return block.input as T
}

const ANALYZE_TOOL: Anthropic.Tool = {
  name: 'record_analysis',
  description: '소스 문서 분석 결과를 기록한다.',
  input_schema: {
    type: 'object',
    properties: {
      source_title: { type: 'string', description: '이 소스를 가리키는 짧고 명확한 제목' },
      summary: { type: 'string', description: '소스의 핵심 내용 요약 (3~6문장, 한국어)' },
      entities: {
        type: 'array',
        description: '문서에 등장하는 주요 개체(사람/조직/제품 등)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            type: { type: 'string', description: 'person/organization/product 등' },
            description: { type: 'string' }
          },
          required: ['name', 'type', 'description']
        }
      },
      concepts: {
        type: 'array',
        description: '문서의 주요 개념/이론/기법',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            description: { type: 'string' }
          },
          required: ['name', 'description']
        }
      },
      related_pages: {
        type: 'array',
        description: '기존 색인에 있는 페이지 중 이 소스와 연결되는 페이지 제목 목록',
        items: { type: 'string' }
      },
      review_items: {
        type: 'array',
        description: '사람의 검토가 필요한 항목(모순, 불확실, 추가 조사 필요 등)',
        items: {
          type: 'object',
          properties: {
            note: { type: 'string' },
            suggested_query: { type: 'string', description: '추가 조사를 위한 검색어 제안' }
          },
          required: ['note', 'suggested_query']
        }
      }
    },
    required: ['source_title', 'summary', 'entities', 'concepts', 'related_pages', 'review_items']
  }
}

const GENERATE_TOOL: Anthropic.Tool = {
  name: 'write_wiki_pages',
  description: '위키 페이지를 생성하거나 갱신한다.',
  input_schema: {
    type: 'object',
    properties: {
      pages: {
        type: 'array',
        description: '작성/갱신할 위키 페이지 목록',
        items: {
          type: 'object',
          properties: {
            category: {
              type: 'string',
              enum: ['entities', 'concepts', 'sources'],
              description: '페이지가 속할 폴더'
            },
            title: { type: 'string', description: '페이지 제목 (위키링크 대상이 됨)' },
            body: {
              type: 'string',
              description:
                'frontmatter 없이 본문 마크다운만. 다른 페이지 참조는 [[제목]] 위키링크 사용. 한국어.'
            }
          },
          required: ['category', 'title', 'body']
        }
      },
      review_items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            page: { type: 'string' },
            note: { type: 'string' },
            suggested_query: { type: 'string' }
          },
          required: ['page', 'note', 'suggested_query']
        }
      }
    },
    required: ['pages', 'review_items']
  }
}

/** 1단계: 소스 분석 */
export async function analyzeSource(
  settings: Settings,
  args: { purpose: string; schema: string; indexMarkdown: string; sourceText: string }
): Promise<SourceAnalysis> {
  const sys = `당신은 지식 베이스 컴파일러입니다. 새 소스 문서를 분석해 위키에 통합할 준비를 합니다.
다음은 이 위키의 목적과 구조 규칙입니다.

# 목적
${args.purpose}

# 구조 규칙
${args.schema}

# 현재 색인 (기존 페이지 목록)
${args.indexMarkdown}

소스를 읽고 record_analysis 도구로 분석 결과를 기록하세요. 기존 페이지와의 연결을 적극적으로 찾으세요.`

  const msg = await client(settings).messages.create({
    model: settings.model,
    max_tokens: settings.maxTokens,
    system: sys,
    tools: [ANALYZE_TOOL],
    tool_choice: { type: 'tool', name: 'record_analysis' },
    messages: [
      {
        role: 'user',
        content: `다음 소스 문서를 분석하세요:\n\n<source>\n${truncate(args.sourceText, 120_000)}\n</source>`
      }
    ]
  })
  return firstToolInput<SourceAnalysis>(msg)
}

/** 2단계: 위키 페이지 생성/병합 */
export async function generatePages(
  settings: Settings,
  args: {
    purpose: string
    schema: string
    analysis: SourceAnalysis
    sourceName: string
    existingPages: { title: string; content: string }[]
  }
): Promise<Generation> {
  const existing = args.existingPages.length
    ? args.existingPages
        .map((p) => `### 기존 페이지: ${p.title}\n${p.content}`)
        .join('\n\n')
    : '(연결된 기존 페이지 없음)'

  const sys = `당신은 지식 베이스 컴파일러입니다. 분석 결과를 바탕으로 위키 페이지를 작성/갱신합니다.

# 목적
${args.purpose}

# 구조 규칙
${args.schema}

규칙:
- 분석에 등장한 각 개체는 entities/, 개념은 concepts/ 페이지로 작성합니다.
- 이 소스 자체의 요약은 sources/ 카테고리 페이지로 1개 작성합니다 (제목: "${args.analysis.source_title}").
- 기존 페이지가 제공되면 새 정보를 자연스럽게 병합한 전체 본문을 다시 작성합니다 (기존 내용을 잃지 마세요).
- 본문에서 다른 페이지를 언급할 때는 [[제목]] 위키링크를 사용합니다.
- frontmatter는 작성하지 마세요. 앱이 자동으로 추가합니다. 본문 마크다운만 작성하세요.`

  const userContent = `## 분석 결과
${JSON.stringify(args.analysis, null, 2)}

## 연결된 기존 페이지 (병합 대상)
${existing}

write_wiki_pages 도구로 페이지를 작성하세요. 소스 요약 페이지 1개 + 주요 개체/개념 페이지들을 포함하세요.`

  const msg = await client(settings).messages.create({
    model: settings.model,
    max_tokens: settings.maxTokens,
    system: sys,
    tools: [GENERATE_TOOL],
    tool_choice: { type: 'tool', name: 'write_wiki_pages' },
    messages: [{ role: 'user', content: userContent }]
  })
  return firstToolInput<Generation>(msg)
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + '\n\n…(이하 생략)…' : s
}

/** API 키 검증용 가벼운 호출 */
export async function verifyKey(settings: Settings): Promise<boolean> {
  await client(settings).messages.create({
    model: settings.model,
    max_tokens: 16,
    messages: [{ role: 'user', content: 'ping' }]
  })
  return true
}
