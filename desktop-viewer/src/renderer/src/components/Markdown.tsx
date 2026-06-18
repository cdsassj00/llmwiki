import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface Props {
  content: string
  /** 존재하는 페이지 제목(소문자) 집합 — 끊긴 링크 표시용 */
  knownTitles: Set<string>
  /** 위키링크 클릭 시 제목 전달 */
  onWikiLink: (title: string) => void
}

// [[제목]] → [제목](wiki:제목) 으로 전처리
function preprocess(md: string): string {
  return md.replace(/\[\[([^\]]+)\]\]/g, (_m, inner: string) => {
    const title = inner.split('|')[0].trim()
    const label = (inner.includes('|') ? inner.split('|')[1] : inner).trim()
    return `[${label}](wiki:${encodeURIComponent(title)})`
  })
}

export default function Markdown({ content, knownTitles, onWikiLink }: Props): JSX.Element {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children, ...props }) {
            if (href && href.startsWith('wiki:')) {
              const title = decodeURIComponent(href.slice(5))
              const broken = !knownTitles.has(title.toLowerCase())
              return (
                <a
                  className={'wikilink' + (broken ? ' broken' : '')}
                  title={broken ? '아직 존재하지 않는 페이지' : title}
                  onClick={(e) => {
                    e.preventDefault()
                    if (!broken) onWikiLink(title)
                  }}
                >
                  {children}
                </a>
              )
            }
            return (
              <a href={href} {...props}>
                {children}
              </a>
            )
          }
        }}
      >
        {preprocess(content)}
      </ReactMarkdown>
    </div>
  )
}
