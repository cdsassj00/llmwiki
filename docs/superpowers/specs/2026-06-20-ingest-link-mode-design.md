# 폴더 인제스트 링크 모드 (`ingest --link`) 설계

- 날짜: 2026-06-20
- 대상 저장소: `llmwiki/` (inner repo)
- 상태: 승인됨

## 배경 / 문제

지금도 `python tools/ingest.py <폴더>` 로 폴더 안의 문서를 위키로 가져올 수 있다.
다만 동작이 **항상 원본 복사**로 고정돼 있다:

1. 원본을 `raw/sources/` 에 `shutil.copy2` 로 **복사**(불변 보관본)
2. 텍스트를 `raw/extracted/<slug>.md` 로 **추출**(에이전트가 읽는 입력)

원본 폴더가 이미 안전하게 있는 경우, `raw/sources/` 로의 복사는 **디스크를 두 배로** 쓴다.
사용자는 이 보관본을 복사 대신 **링크**로 두어 디스크를 절약하고 싶다.

## 목표

- 폴더(또는 파일)를 지정하면 그 문서가 위키로 들어온다 — 이건 기존과 동일.
- `raw/sources/` 의 보관본을 **복사 대신 링크**로 둘 수 있는 옵션을 제공한다.
- Windows 환경 제약(심볼릭 링크는 권한 필요)을 사용자가 신경 쓰지 않아도 항상 성공하게 한다.
- 기존 기본 동작(복사 = "불변 보관" 설계)은 **그대로 유지**한다. 링크는 opt-in.

## 비목표 (YAGNI)

- 폴더 watch / 실시간 자동 동기화
- 깨진 링크 자동 복구 도구
- `raw/extracted/` 추출본의 링크화 (추출본은 항상 실제 파일이어야 함 — 아래 안전성 참조)

## 접근 방식

선택지 A(채택): `ingest.py` 에 `--link` 옵션 추가.
선택지 B(기각): 별도 `link_docs.py` 신설 — 파일수집·추출·매니페스트 로직을 중복 구현해야 하므로 기각.

A는 기존 중복검사·추출·매니페스트 파이프라인을 전부 재사용하고 진입점이 하나로 유지된다.

## 상세 설계

### 1. CLI

```bash
python tools/ingest.py "D:/내문서폴더" --link          # auto: 심링크→하드링크→복사
python tools/ingest.py ~/Downloads/논문.pdf --link
python tools/ingest.py ~/Downloads --link copy        # 강제 복사(기본값과 동일)
python tools/ingest.py ~/Downloads                    # 옵션 없음 → 기존대로 복사
```

`argparse` 에 다음을 추가한다:

```python
ap.add_argument(
    "--link",
    nargs="?",
    const="auto",                 # 값 생략 시 auto
    default="copy",               # 옵션 자체를 안 주면 copy (기존 동작)
    choices=["auto", "symlink", "hardlink", "copy"],
    help="원본 보관 방식: auto(심링크→하드링크→복사 폴백), symlink, hardlink, copy(기본)",
)
```

- `--link` 미지정 → `copy` (기존 동작, 불변 설계 유지)
- `--link` (값 생략) → `auto`
- `--link symlink|hardlink|copy` → 해당 방식 강제

### 2. `link_or_copy(src, dest, mode) -> str` 헬퍼 신설

`ingest_one()` 안의 `shutil.copy2(path, dest)` 한 줄을 이 헬퍼 호출로 교체한다.
실제로 사용된 저장 방식 문자열(`"symlink" | "hardlink" | "copy"`)을 반환한다.

동작:

- `mode == "copy"`: `shutil.copy2(src, dest)` → `"copy"`
- `mode == "symlink"`: `os.symlink(src.resolve(), dest)` → 실패 시 예외 전파(강제 모드이므로)
- `mode == "hardlink"`: `os.link(src, dest)` → 실패 시 예외 전파
- `mode == "auto"`: 순서대로 시도하고 첫 성공 방식을 반환
  1. `os.symlink(src.resolve(), dest)` — Windows 권한 없음(`OSError`, WinError 1314) 등 실패 시 다음
  2. `os.link(src, dest)` — 다른 볼륨/드라이브(`OSError`) 등 실패 시 다음
  3. `shutil.copy2(src, dest)` — 항상 성공

세부:

- 심링크 타깃은 **원본의 절대경로**(`src.resolve()`)로 건다 → cwd/위치 변화에 견고.
- `dest` 가 이미 존재하면(이론상 중복검사로 안 오지만 방어적으로) 링크 생성 전에 제거.
- 강제 모드(`symlink`/`hardlink`)에서 실패하면 조용히 복사로 떨어지지 말고 **명확한 에러 메시지**로 알린다 (사용자가 의도적으로 그 방식을 골랐으므로).

### 3. 매니페스트 기록 확장

`ingest_one()` 이 만드는 항목에 두 필드를 추가한다:

```python
"storage": storage,              # "symlink" | "hardlink" | "copy"
"origin_path": str(path.resolve()),  # 원본 절대경로 (링크가 깨졌을 때 추적용)
```

기존 필드(`id`, `original_name`, `source_path`, `extracted_path`, `sha256`,
`char_count`, `status`, `added_at`)는 유지한다. 중복검사는 기존대로 `sha256` 기반.

### 4. 안전성 (핵심 불변식)

- 텍스트 추출은 인제스트 **시점에** 원본을 읽어 `raw/extracted/<slug>.md` 로 **실제 파일**로 떨어진다.
- 따라서 이후 원본을 옮기거나 삭제해도 **위키 컴파일·질의응답은 영향 없다** (에이전트는 추출본을 읽음).
- 링크가 대체하는 것은 `raw/sources/` 보관본뿐이며, 링크가 깨질 때 잃는 것은
  "원본 원파일을 다시 열어보는 기능" 하나뿐이다.
- 이 동작을 사용자가 인지하도록 콘솔에 방식 아이콘을 출력한다:
  `🔗 symlink` / `🔗 hardlink` / `📄 copy`.

### 5. 콘솔 출력

`ingest_one()` 의 성공 로그에 저장 방식을 포함한다. 예:

```
📄 논문.pdf → 텍스트 추출 중…
🔗 보관: raw/sources/논문-ab12cd34.pdf (symlink)
✅ 추출 완료: raw/extracted/논문-ab12cd34.md (12,345자)
```

`auto` 인데 심링크/하드링크가 안 돼 복사로 폴백된 경우, 그 사실이 로그에서 드러나야 한다
(예: `📄 보관: ... (copy — 링크 불가하여 복사함)`).

### 6. 문서 갱신

`README.md` 의 "### 1. 문서 넣기" 절에 `--link` 사용 예시 한 줄을 추가한다. 예:

```bash
python tools/ingest.py ~/Downloads --link      # 원본을 복사하지 않고 링크해 디스크 절약
```

## 영향 받는 파일

- `tools/ingest.py` — `--link` 인자, `link_or_copy()` 헬퍼, `ingest_one()` 수정, 로그
- `README.md` — 사용 예시 한 줄

## 테스트 / 검증

- `--link copy` 와 옵션 미지정이 기존과 동일하게 복사함 (회귀 없음)
- `--link hardlink` 가 같은 드라이브에서 하드링크 생성 (원본과 inode 공유 확인)
- `--link auto` 가 권한/드라이브 제약 시 단계적으로 폴백
- 매니페스트에 `storage` / `origin_path` 가 올바르게 기록됨
- 추출본(`raw/extracted/*.md`)은 항상 실제 파일이며, 링크 원본 삭제 후에도 존재함
- 중복(같은 sha256) 재인제스트 시 기존대로 건너뜀
