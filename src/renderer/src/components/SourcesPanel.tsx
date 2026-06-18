import type { SourceEntry, CompileProgress } from '../../../shared/types'

interface Props {
  sources: SourceEntry[]
  compilingId: string | null
  progress: CompileProgress | null
  onAdd: () => void
  onCompile: (id: string) => void
}

const STATUS_LABEL: Record<SourceEntry['status'], string> = {
  queued: '대기',
  compiling: '컴파일 중',
  compiled: '완료',
  error: '오류'
}

export default function SourcesPanel({
  sources,
  compilingId,
  progress,
  onAdd,
  onCompile
}: Props): JSX.Element {
  const compileAll = (): void => {
    sources
      .filter((s) => s.status === 'queued' || s.status === 'error')
      .forEach((s) => onCompile(s.id))
  }
  const pending = sources.filter((s) => s.status === 'queued' || s.status === 'error').length

  return (
    <div>
      <div className="page-head">
        <h2>소스 큐</h2>
        <div className="spacer" />
        <button onClick={onAdd}>＋ 문서 추가</button>
        <button className="primary" onClick={compileAll} disabled={!!compilingId || pending === 0}>
          대기 중 전체 컴파일 ({pending})
        </button>
      </div>

      {sources.length === 0 && (
        <div className="empty">
          <h3>아직 추가된 문서가 없습니다</h3>
          <p>TXT · Markdown · PDF · DOCX 문서를 추가하면 위키로 컴파일할 수 있습니다.</p>
          <button className="primary" onClick={onAdd}>
            ＋ 첫 문서 추가
          </button>
        </div>
      )}

      {sources.map((s) => {
        const busy = compilingId === s.id
        return (
          <div className="source-row" key={s.id}>
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div className="name">{s.originalName}</div>
              <div className="meta">
                {new Date(s.addedAt).toLocaleString('ko-KR')}
                {s.charCount > 0 && ` · ${s.charCount.toLocaleString()}자`}
                {s.error && <span style={{ color: 'var(--red)' }}> · {s.error}</span>}
                {busy && progress && (
                  <span style={{ color: 'var(--yellow)' }}> · {progress.message}</span>
                )}
              </div>
            </div>
            <span className={'status ' + s.status}>
              {busy && <span className="spin" style={{ marginRight: 6 }} />}
              {STATUS_LABEL[s.status]}
            </span>
            <button onClick={() => onCompile(s.id)} disabled={!!compilingId}>
              {s.status === 'compiled' ? '재컴파일' : '컴파일'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
