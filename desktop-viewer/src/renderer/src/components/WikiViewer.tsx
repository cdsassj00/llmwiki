import Markdown from './Markdown'

interface Props {
  relPath: string | null
  content: string
  knownTitles: Set<string>
  onWikiLink: (title: string) => void
}

// frontmatter(--- … ---) 를 본문에서 제거
function stripFrontmatter(md: string): string {
  return md.replace(/^---\n[\s\S]*?\n---\n?/, '')
}

export default function WikiViewer({
  relPath,
  content,
  knownTitles,
  onWikiLink
}: Props): JSX.Element {
  if (!relPath) {
    return (
      <div className="empty">
        <h3>위키 페이지를 선택하세요</h3>
        <p>왼쪽에서 개념·개체·출처 페이지를 고르거나, 문서를 추가해 컴파일하세요.</p>
      </div>
    )
  }
  return (
    <Markdown
      content={stripFrontmatter(content)}
      knownTitles={knownTitles}
      onWikiLink={onWikiLink}
    />
  )
}
