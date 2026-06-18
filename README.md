# LLM Wiki

문서를 자동으로 **상호 연결된 위키 형태의 지식 베이스**로 컴파일하는 크로스플랫폼 데스크톱 애플리케이션입니다. Andrej Karpathy의 **LLM Wiki 패턴**을 구현했습니다.

매번 검색해서 답을 새로 만드는 전통적인 RAG와 달리, LLM Wiki는 소스를 **한 번 컴파일**해 영속적인 위키로 만들고, 새 문서가 들어올 때마다 기존 지식에 **점진적으로 병합**합니다. Karpathy의 비유처럼 — 원본 문서는 *소스 코드*, 위키는 *컴파일된 바이너리*입니다.

## 핵심 개념: 3-레이어 패턴

```
워크스페이스/
├── purpose.md          # ① 스키마 레이어 — 위키의 목적/방향
├── schema.md           #    구조 규칙(페이지 타입, 작성 규칙)
├── raw/sources/        # ② 원본 레이어 (불변) — 추가한 문서 원본
├── wiki/               # ③ 컴파일된 위키 레이어 (LLM 생성)
│   ├── overview.md     #    자동 갱신되는 전체 개요
│   ├── index.md        #    파일 트리로부터 결정론적으로 재생성되는 색인
│   ├── log.md          #    작업 로그
│   ├── concepts/       #    개념 페이지
│   ├── entities/       #    개체(사람/조직/제품) 페이지
│   └── sources/        #    각 원본 문서의 요약 페이지
└── .llmwiki/           # 앱 내부 상태(소스 매니페스트, 검토 항목)
```

## 컴파일 파이프라인 (2단계 인제스트)

각 소스는 두 번의 순차적 LLM 호출로 처리됩니다.

1. **분석(Analyze)** — 텍스트를 추출해 LLM에 전달하고, 개체·개념·기존 페이지와의 연결·검토가 필요한 항목(모순/불확실)을 구조화해 추출합니다.
2. **생성(Generate)** — 분석 결과와 연결된 기존 페이지 본문을 함께 전달해, 위키 페이지를 작성하거나 기존 페이지에 **병합**합니다. 페이지 간 참조는 `[[위키링크]]`로 연결됩니다.

이후 `index.md`와 `overview.md`를 재생성하고 `log.md`에 기록합니다. 동일 파일은 SHA256으로 중복 감지해 건너뜁니다.

## 기술 스택

- **Electron** (메인 프로세스: 파일 시스템 · 문서 파싱 · LLM 호출)
- **React 18 + TypeScript + Vite** (`electron-vite`)
- **Anthropic Claude** (`@anthropic-ai/sdk`, tool-use 기반 구조화 출력)
- 문서 추출: `pdf-parse`(PDF), `mammoth`(DOCX), 내장(TXT/MD/CSV/JSON)
- 렌더링: `react-markdown` + `remark-gfm`, `[[위키링크]]` 클릭 내비게이션

## 시작하기

```bash
npm install        # 의존성 설치
npm run dev        # 개발 모드 실행
```

1. 앱을 열고 **워크스페이스 폴더**를 선택/생성합니다 (위 구조가 자동 생성됨).
2. **설정**에서 Anthropic API 키를 입력합니다.
3. **＋ 문서 추가**로 TXT/MD/PDF/DOCX를 넣고 **컴파일**합니다.
4. 왼쪽 사이드바에서 생성된 개념·개체·출처 페이지를 탐색하고, `[[위키링크]]`로 이동합니다.

## 빌드 / 배포

```bash
npm run build      # 프로덕션 번들
npm run dist       # 플랫폼별 설치 파일 생성 (electron-builder)
```

## 동작 방식 메모

- API 키는 OS의 앱 설정 디렉터리(`userData/settings.json`)에만 저장되며, LLM 호출(Anthropic API) 외에는 외부로 전송되지 않습니다.
- 색인(`index.md`)과 개요(`overview.md`)는 토큰 절약을 위해 파일 트리에서 **결정론적으로** 생성됩니다. 본문 페이지만 LLM이 작성합니다.
- 검토 항목은 인제스트를 막지 않고 `.llmwiki/reviews.json`에 비동기로 누적됩니다.

## 라이선스

MIT
