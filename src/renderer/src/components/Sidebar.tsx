import type { WikiTree, WikiNode } from '../../../shared/types'
import type { View } from '../App'

interface Props {
  tree: WikiTree
  view: View
  currentPage: string | null
  sourceCount: number
  reviewCount: number
  onSelectView: (v: View) => void
  onOpenPage: (relPath: string) => void
}

export default function Sidebar({
  tree,
  view,
  currentPage,
  sourceCount,
  reviewCount,
  onSelectView,
  onOpenPage
}: Props): JSX.Element {
  const item = (node: WikiNode): JSX.Element => (
    <div
      key={node.relPath}
      className={'nav-item' + (view === 'wiki' && currentPage === node.relPath ? ' active' : '')}
      onClick={() => onOpenPage(node.relPath)}
      title={node.title}
    >
      {node.title}
    </div>
  )

  const section = (label: string, nodes: WikiNode[]): JSX.Element => (
    <div className="nav-section">
      <div className="nav-title">
        {label} <span className="badge">{nodes.length}</span>
      </div>
      {nodes.length === 0 ? (
        <div className="nav-item" style={{ color: 'var(--text-dim)', cursor: 'default' }}>
          비어 있음
        </div>
      ) : (
        nodes.map(item)
      )}
    </div>
  )

  return (
    <div className="sidebar">
      <div className="nav-section">
        {tree.overview && item({ ...tree.overview, title: '📖 개요' })}
        {tree.index && item({ ...tree.index, title: '🗂 색인' })}
        {tree.log && item({ ...tree.log, title: '📝 로그' })}
      </div>

      {section('개념', tree.concepts)}
      {section('개체', tree.entities)}
      {section('출처', tree.sources)}

      <div className="nav-section">
        <div className="nav-title">관리</div>
        <div
          className={'nav-item' + (view === 'sources' ? ' active' : '')}
          onClick={() => onSelectView('sources')}
        >
          📥 소스 큐 <span className="badge">{sourceCount}</span>
        </div>
        <div
          className={'nav-item' + (view === 'reviews' ? ' active' : '')}
          onClick={() => onSelectView('reviews')}
        >
          ⚠️ 검토 항목 <span className="badge">{reviewCount}</span>
        </div>
        <div
          className={'nav-item' + (view === 'settings' ? ' active' : '')}
          onClick={() => onSelectView('settings')}
        >
          ⚙️ 설정
        </div>
      </div>
    </div>
  )
}
