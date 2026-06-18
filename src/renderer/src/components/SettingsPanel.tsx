import { useState } from 'react'
import type { Settings } from '../../../shared/types'
import { AVAILABLE_MODELS } from '../../../shared/types'

interface Props {
  settings: Settings
  onSave: (patch: Partial<Settings>) => void
}

export default function SettingsPanel({ settings, onSave }: Props): JSX.Element {
  const [apiKey, setApiKey] = useState(settings.apiKey)
  const [model, setModel] = useState(settings.model)
  const [maxTokens, setMaxTokens] = useState(settings.maxTokens)
  const [showKey, setShowKey] = useState(false)

  const dirty =
    apiKey !== settings.apiKey || model !== settings.model || maxTokens !== settings.maxTokens

  return (
    <div style={{ maxWidth: 640 }}>
      <div className="page-head">
        <h2>설정</h2>
      </div>

      <div className="field">
        <label>LLM 제공자</label>
        <select value="anthropic" disabled>
          <option value="anthropic">Anthropic Claude</option>
        </select>
      </div>

      <div className="field">
        <label>Anthropic API 키</label>
        <div className="row">
          <input
            type={showKey ? 'text' : 'password'}
            placeholder="sk-ant-..."
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <button onClick={() => setShowKey((v) => !v)} style={{ whiteSpace: 'nowrap' }}>
            {showKey ? '숨김' : '표시'}
          </button>
        </div>
        <div style={{ color: 'var(--text-dim)', fontSize: 12, marginTop: 6 }}>
          키는 이 컴퓨터의 앱 설정 파일에만 저장되며 외부로 전송되지 않습니다 (LLM 호출 시
          Anthropic API 제외).
        </div>
      </div>

      <div className="field">
        <label>컴파일 모델</label>
        <select value={model} onChange={(e) => setModel(e.target.value)}>
          {AVAILABLE_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label>최대 출력 토큰 (단계별): {maxTokens.toLocaleString()}</label>
        <input
          type="range"
          min={2000}
          max={16000}
          step={1000}
          value={maxTokens}
          onChange={(e) => setMaxTokens(Number(e.target.value))}
        />
      </div>

      <button
        className="primary"
        disabled={!dirty}
        onClick={() => onSave({ apiKey, model, maxTokens })}
      >
        설정 저장
      </button>
    </div>
  )
}
