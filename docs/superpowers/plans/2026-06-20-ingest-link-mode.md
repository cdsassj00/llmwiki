# ingest `--link` 모드 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `tools/ingest.py` 에 `--link` 옵션을 추가해, 폴더/파일 인제스트 시 `raw/sources/` 보관본을 복사 대신 링크(심링크→하드링크→복사 자동 폴백)로 둬 디스크를 절약한다.

**Architecture:** 기존 인제스트 파이프라인(중복검사 → 보관 → 텍스트추출 → 매니페스트)을 그대로 두고, "보관" 단계의 `shutil.copy2` 한 줄을 `link_or_copy()` 헬퍼로 교체한다. 추출 텍스트는 항상 실제 파일로 떨어지므로 원본 링크가 깨져도 위키 컴파일에 영향이 없다. 기본 동작은 복사(불변 설계 유지)이고 링크는 opt-in.

**Tech Stack:** Python 3.13 (stdlib만 사용: `os`, `shutil`, `pathlib`, `argparse`). 테스트는 stdlib `unittest` (pytest 미설치, 새 의존성 추가 안 함).

## Global Constraints

- 새 런타임 의존성 추가 금지 — stdlib만 사용.
- 기본 동작(옵션 미지정)은 기존과 100% 동일한 **복사**여야 한다 (회귀 없음).
- `raw/extracted/<slug>.md` 추출본은 링크 방식과 무관하게 **항상 실제 파일**이어야 한다.
- 강제 모드(`--link symlink`, `--link hardlink`)는 실패 시 **조용히 복사로 폴백하지 않고** 에러를 낸다. `auto` 만 폴백한다.
- `auto` 폴백 순서: symlink → hardlink → copy.
- 심링크 타깃은 원본의 **절대경로**(`src.resolve()`)로 건다.
- 모든 콘솔/주석/문서 문자열은 한국어.

---

### Task 1: `link_or_copy()` 헬퍼 + `os` import 추가

**Files:**
- Modify: `tools/ingest.py` (상단 import 에 `os` 추가; `extract_text` 함수 정의 뒤, `# ── 메인 ──` 주석 앞에 `link_or_copy` 추가 — 대략 173행 부근)
- Create: `tests/test_ingest_link.py`

**Interfaces:**
- Consumes: 없음 (stdlib만)
- Produces: `link_or_copy(src: Path, dest: Path, mode: str) -> str`
  - `mode` ∈ {`"copy"`, `"symlink"`, `"hardlink"`, `"auto"`}
  - 반환값: 실제 사용된 방식 문자열 ∈ {`"copy"`, `"symlink"`, `"hardlink"`}
  - `copy`/`symlink`/`hardlink` 강제 모드는 실패 시 `OSError` 전파. `auto` 는 폴백.

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_ingest_link.py` 를 새로 만든다:

```python
#!/usr/bin/env python3
"""ingest.py 의 --link(보관 방식) 동작 테스트. stdlib unittest 사용.

실행:  python tests/test_ingest_link.py -v
"""
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

# tools/ 를 import 경로에 추가 (ingest.py 는 스크립트라 패키지가 아님)
TOOLS = Path(__file__).resolve().parent.parent / "tools"
sys.path.insert(0, str(TOOLS))

import ingest  # noqa: E402


class LinkOrCopyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="llmwiki_test_"))
        self.src = self.tmp / "원본.txt"
        self.src.write_text("hello", "utf-8")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_copy_mode(self):
        dest = self.tmp / "copy.txt"
        used = ingest.link_or_copy(self.src, dest, "copy")
        self.assertEqual(used, "copy")
        self.assertTrue(dest.exists())
        self.assertFalse(dest.is_symlink())
        self.assertEqual(dest.read_text("utf-8"), "hello")

    def test_hardlink_mode_same_volume(self):
        dest = self.tmp / "hard.txt"
        used = ingest.link_or_copy(self.src, dest, "hardlink")
        self.assertEqual(used, "hardlink")
        self.assertTrue(os.path.samefile(self.src, dest))

    def test_auto_succeeds_and_readable(self):
        dest = self.tmp / "auto.txt"
        used = ingest.link_or_copy(self.src, dest, "auto")
        self.assertIn(used, ("symlink", "hardlink", "copy"))
        self.assertEqual(Path(dest).read_text("utf-8"), "hello")

    def test_forced_symlink_never_silently_copies(self):
        dest = self.tmp / "sym.txt"
        try:
            used = ingest.link_or_copy(self.src, dest, "symlink")
        except OSError:
            return  # 환경이 심링크 미지원 → 예외(조용한 복사 아님)이므로 OK
        self.assertEqual(used, "symlink")
        self.assertTrue(Path(dest).is_symlink())


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `python tests/test_ingest_link.py -v`
Expected: FAIL — `AttributeError: module 'ingest' has no attribute 'link_or_copy'`

- [ ] **Step 3: `os` import 추가**

`tools/ingest.py` 상단 import 블록에서 `import json` 아래(알파벳/논리 순서 무방)에 `import os` 를 추가한다. 현재:

```python
import argparse
import hashlib
import json
import re
import shutil
```

수정 후:

```python
import argparse
import hashlib
import json
import os
import re
import shutil
```

- [ ] **Step 4: `link_or_copy()` 구현**

`tools/ingest.py` 에서 `extract_text()` 함수 정의가 끝난 직후(주석 `# ── 메인 ───…` 바로 위)에 다음을 추가한다:

```python
def link_or_copy(src: Path, dest: Path, mode: str) -> str:
    """원본 src 를 dest 에 보관한다. 실제로 사용된 방식 문자열을 반환.

    mode:
      copy     - 항상 복사
      symlink  - 심볼릭 링크 (실패 시 OSError 전파)
      hardlink - 하드 링크 (실패 시 OSError 전파)
      auto     - symlink → hardlink → copy 순으로 시도, 첫 성공 방식을 반환
    """
    target = src.resolve()

    def _symlink() -> None:
        dest.unlink(missing_ok=True)
        os.symlink(target, dest)

    def _hardlink() -> None:
        dest.unlink(missing_ok=True)
        os.link(target, dest)

    def _copy() -> None:
        dest.unlink(missing_ok=True)
        shutil.copy2(src, dest)

    if mode == "copy":
        _copy()
        return "copy"
    if mode == "symlink":
        _symlink()
        return "symlink"
    if mode == "hardlink":
        _hardlink()
        return "hardlink"
    if mode == "auto":
        for name, fn in (("symlink", _symlink), ("hardlink", _hardlink), ("copy", _copy)):
            try:
                fn()
                return name
            except OSError:
                continue
        raise RuntimeError(f"보관 실패(모든 방식 실패): {src}")
    raise ValueError(f"알 수 없는 link 모드: {mode}")
```

- [ ] **Step 5: 테스트 통과 확인**

Run: `python tests/test_ingest_link.py -v`
Expected: PASS (4개 테스트). 단, 환경이 심링크를 지원하지 않으면 `test_forced_symlink_never_silently_copies` 는 조용히 return 되어도 PASS.

- [ ] **Step 6: 커밋**

```bash
git add tools/ingest.py tests/test_ingest_link.py
git commit -m "feat: ingest 보관 방식 link_or_copy 헬퍼 추가"
```

---

### Task 2: `--link` 옵션을 `ingest_one`/`main` 에 배선 + 매니페스트 기록 + 로그 + README

**Files:**
- Modify: `tools/ingest.py`
  - `ingest_one()` 시그니처/본문 (대략 190-225행)
  - `main()` 의 argparse 및 호출부 (대략 228-256행)
- Modify: `tests/test_ingest_link.py` (통합 테스트 클래스 추가)
- Modify: `README.md` ("### 1. 문서 넣기" 절)

**Interfaces:**
- Consumes: Task 1 의 `link_or_copy(src, dest, mode) -> str`
- Produces:
  - `ingest_one(path: Path, manifest: list[dict], link_mode: str = "copy") -> dict | None`
  - 매니페스트 엔트리에 추가 키: `"storage": str`(symlink|hardlink|copy), `"origin_path": str`(원본 절대경로)
  - CLI: `--link [auto|symlink|hardlink|copy]` (값 생략 시 `auto`, 옵션 자체 미지정 시 `copy`)

- [ ] **Step 1: 통합 테스트 작성 (실패 예상)**

`tests/test_ingest_link.py` 의 `if __name__ == "__main__":` 줄 **위**에 다음 클래스를 추가한다:

```python
class IngestOneManifestTest(unittest.TestCase):
    def setUp(self):
        self.ws = Path(tempfile.mkdtemp(prefix="llmwiki_ws_"))
        # 모듈 전역을 임시 워크스페이스로 교체
        self._saved = (ingest.ROOT, ingest.SOURCES, ingest.EXTRACTED, ingest.MANIFEST)
        ingest.ROOT = self.ws
        ingest.SOURCES = self.ws / "raw" / "sources"
        ingest.EXTRACTED = self.ws / "raw" / "extracted"
        ingest.MANIFEST = self.ws / ".llmwiki" / "manifest.json"
        self.doc = self.ws / "메모.txt"
        self.doc.write_text("내용입니다", "utf-8")

    def tearDown(self):
        ingest.ROOT, ingest.SOURCES, ingest.EXTRACTED, ingest.MANIFEST = self._saved
        shutil.rmtree(self.ws, ignore_errors=True)

    def test_manifest_records_storage_and_origin(self):
        entry = ingest.ingest_one(self.doc, [], "auto")
        self.assertIsNotNone(entry)
        self.assertIn(entry["storage"], ("symlink", "hardlink", "copy"))
        self.assertEqual(entry["origin_path"], str(self.doc.resolve()))

    def test_extracted_survives_origin_deletion(self):
        entry = ingest.ingest_one(self.doc, [], "auto")
        extracted = ingest.ROOT / entry["extracted_path"]
        self.doc.unlink()  # 원본 삭제
        self.assertTrue(extracted.exists())
        self.assertIn("내용입니다", extracted.read_text("utf-8"))

    def test_default_mode_is_copy(self):
        entry = ingest.ingest_one(self.doc, [])  # link_mode 생략
        self.assertEqual(entry["storage"], "copy")
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `python tests/test_ingest_link.py -v`
Expected: FAIL — `ingest_one()` 이 아직 `link_mode` 인자/`storage` 키를 모름 (`TypeError` 또는 `KeyError: 'storage'`)

- [ ] **Step 3: `ingest_one` 수정**

`tools/ingest.py` 의 `ingest_one` 를 아래로 교체한다 (시그니처에 `link_mode` 추가, `shutil.copy2` → `link_or_copy` + 보관 로그, 엔트리에 2개 키 추가):

```python
def ingest_one(path: Path, manifest: list[dict], link_mode: str = "copy") -> dict | None:
    digest = sha256(path)
    if any(m["sha256"] == digest for m in manifest):
        log(f"⏭  중복 건너뜀: {path.name}")
        return None

    slug = f"{slugify(path.name)}-{digest[:8]}"
    dest = SOURCES / f"{slug}{path.suffix.lower()}"
    SOURCES.mkdir(parents=True, exist_ok=True)
    EXTRACTED.mkdir(parents=True, exist_ok=True)

    storage = link_or_copy(path, dest, link_mode)
    icon = "🔗" if storage in ("symlink", "hardlink") else "📄"
    note = " — 링크 불가하여 복사함" if (link_mode == "auto" and storage == "copy") else ""
    log(f"{icon} 보관: {dest.relative_to(ROOT)} ({storage}{note})")

    log(f"📄 {path.name} → 텍스트 추출 중…")
    text = extract_text(path)
    if not text.strip():
        log(f"⚠️  텍스트 비어 있음: {path.name}")

    out_md = EXTRACTED / f"{slug}.md"
    header = (
        f"<!-- 원본: {path.name} | 형식: {path.suffix.lower()} "
        f"| 추출: {datetime.now().isoformat(timespec='seconds')} -->\n\n"
    )
    out_md.write_text(header + text, "utf-8")

    entry = {
        "id": digest[:12],
        "original_name": path.name,
        "source_path": str(dest.relative_to(ROOT)),
        "extracted_path": str(out_md.relative_to(ROOT)),
        "sha256": digest,
        "char_count": len(text),
        "storage": storage,
        "origin_path": str(path.resolve()),
        "status": "extracted",  # extracted → (에이전트가 컴파일하면) compiled
        "added_at": datetime.now(timezone.utc).isoformat(),
    }
    log(f"✅ 추출 완료: {out_md.relative_to(ROOT)} ({len(text):,}자)")
    return entry
```

- [ ] **Step 4: `main()` 의 argparse + 호출부 수정**

`tools/ingest.py` 의 `main()` 에서 argparse 설정과 `ingest_one` 호출을 수정한다.

`ap.add_argument("paths", ...)` 바로 아래에 추가:

```python
    ap.add_argument(
        "--link",
        nargs="?",
        const="auto",
        default="copy",
        choices=["auto", "symlink", "hardlink", "copy"],
        help="원본 보관 방식: 옵션 생략=copy, --link=auto(심링크→하드링크→복사 폴백), "
             "또는 symlink/hardlink/copy 강제. auto/심링크로 디스크 절약.",
    )
```

그리고 루프 안의 호출:

```python
            entry = ingest_one(f, manifest)
```

을 다음으로 바꾼다:

```python
            entry = ingest_one(f, manifest, args.link)
```

- [ ] **Step 5: 테스트 통과 확인**

Run: `python tests/test_ingest_link.py -v`
Expected: PASS (Task 1 의 4개 + 이번 3개 = 7개; 심링크 미지원 환경에서도 전부 PASS)

- [ ] **Step 6: 회귀 — 옵션 없이 실제 인제스트 동작 확인**

임시 텍스트 파일로 기본(복사) 경로가 깨지지 않았는지 수동 확인:

Run:
```bash
python -c "from pathlib import Path; Path('회귀테스트.txt').write_text('회귀 확인', 'utf-8')"
python tools/ingest.py 회귀테스트.txt
```
Expected: `📄 보관: raw/sources/회귀테스트-XXXXXXXX.txt (copy)` 와 `✅ 추출 완료: …` 출력.

정리:
```bash
git checkout -- .llmwiki/manifest.json 2>/dev/null || true
rm -f 회귀테스트.txt raw/sources/회귀테스트-*.txt raw/extracted/회귀테스트-*.md
```
(주: `raw/sources/*`·`raw/extracted/*`·`.llmwiki/manifest.json` 은 gitignore 되어 있어 커밋에 안 들어감.)

- [ ] **Step 7: README 에 사용 예시 추가**

`README.md` 의 "### 1. 문서 넣기" 절에서 아래 블록:

```bash
# 원본 보관 + 텍스트 추출 (파일 또는 폴더 단위)
python tools/ingest.py ~/Downloads/논문.pdf ~/문서/회의록.hwp
python tools/ingest.py ~/Downloads          # 폴더 전체
```

을 다음으로 교체한다 (마지막 줄 추가):

```bash
# 원본 보관 + 텍스트 추출 (파일 또는 폴더 단위)
python tools/ingest.py ~/Downloads/논문.pdf ~/문서/회의록.hwp
python tools/ingest.py ~/Downloads          # 폴더 전체
python tools/ingest.py ~/Downloads --link   # 원본을 복사 대신 링크해 디스크 절약
```

- [ ] **Step 8: 커밋**

```bash
git add tools/ingest.py tests/test_ingest_link.py README.md
git commit -m "feat: ingest --link 옵션(보관 링크 모드) 추가"
```

---

## Self-Review

**Spec coverage:**
- CLI `--link` (auto/symlink/hardlink/copy, 기본 copy) → Task 2 Step 4 ✓
- `link_or_copy()` 폴백 헬퍼 → Task 1 Step 4 ✓
- 매니페스트 `storage`/`origin_path` → Task 2 Step 3 ✓
- 안전성(추출본 실제 파일, 원본 삭제 후 생존) → Task 2 Step 1 `test_extracted_survives_origin_deletion` ✓
- 콘솔 보관 방식 출력(🔗/📄, auto 폴백 note) → Task 2 Step 3 ✓
- README 갱신 → Task 2 Step 7 ✓
- 기본 동작 회귀 없음 → Task 2 Step 5 `test_default_mode_is_copy` + Step 6 수동 확인 ✓

**Placeholder scan:** TBD/TODO 없음. 모든 코드 스텝에 실제 코드 포함. ✓

**Type consistency:** `link_or_copy(src, dest, mode) -> str` 시그니처가 Task 1 정의와 Task 2 호출(`link_or_copy(path, dest, link_mode)`)에서 일치. `ingest_one(..., link_mode="copy")` 기본값이 `main` 의 argparse `default="copy"` 와 일치. 반환 `storage` 문자열 집합 {symlink, hardlink, copy} 이 테스트 assert 와 일치. ✓
