import type { ReviewItem } from '../../../shared/types'

export default function ReviewPanel({ reviews }: { reviews: ReviewItem[] }): JSX.Element {
  return (
    <div>
      <div className="page-head">
        <h2>검토 항목</h2>
      </div>
      <p style={{ color: 'var(--text-dim)', maxWidth: 720 }}>
        컴파일 과정에서 LLM이 사람의 판단이 필요하다고 표시한 항목입니다 (모순, 불확실한 사실, 추가
        조사 필요 등). 컴파일을 막지 않고 비동기로 누적됩니다.
      </p>

      {reviews.length === 0 ? (
        <div className="empty">
          <h3>검토할 항목이 없습니다 ✅</h3>
        </div>
      ) : (
        reviews.map((r, i) => (
          <div className="review-item" key={i}>
            <div className="page">{r.page}</div>
            <div>{r.note}</div>
            {r.suggestedQuery && <div className="query">🔎 조사 제안: {r.suggestedQuery}</div>}
          </div>
        ))
      )}
    </div>
  )
}
