#!/usr/bin/env python3
"""다른 폴더에 흩어진 문서를 검색한다 (인제스트 전 탐색용).

파일명/확장자로 필터링해 후보 목록을 보여준다. 실제 가져오기는
`tools/ingest.py <경로>` 로 한다 (원본 보관 + 텍스트 추출).

사용법
  python tools/find_docs.py ~/Downloads
  python tools/find_docs.py ~/문서 --query 회의록 --ext hwp pdf
  python tools/find_docs.py ~/Downloads --query 2026 --json   # ingest 로 넘기기 좋은 형태
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

DEFAULT_EXT = [
    "pdf", "docx", "doc", "pptx", "ppt", "xlsx", "xls",
    "csv", "hwp", "hwpx", "txt", "md", "html",
]


def human_size(n: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024:
            return f"{n:.0f}{unit}"
        n /= 1024
    return f"{n:.0f}TB"


def main() -> int:
    ap = argparse.ArgumentParser(description="폴더에서 문서 검색")
    ap.add_argument("dir", help="검색할 폴더")
    ap.add_argument("--query", "-q", default="", help="파일명에 포함될 키워드")
    ap.add_argument("--ext", "-e", nargs="*", default=DEFAULT_EXT, help="확장자 필터")
    ap.add_argument("--json", action="store_true", help="경로만 JSON 배열로 출력")
    args = ap.parse_args()

    base = Path(args.dir).expanduser()
    if not base.is_dir():
        print(f"폴더가 없습니다: {base}")
        return 1

    exts = {("." + e.lstrip(".")).lower() for e in args.ext}
    q = args.query.lower()
    hits = [
        f for f in sorted(base.rglob("*"))
        if f.is_file() and f.suffix.lower() in exts and (q in f.name.lower() if q else True)
    ]

    if args.json:
        print(json.dumps([str(f) for f in hits], ensure_ascii=False, indent=2))
        return 0

    if not hits:
        print("일치하는 문서가 없습니다.")
        return 0

    print(f"📂 {base} 에서 {len(hits)}개 발견:\n")
    for f in hits:
        size = human_size(f.stat().st_size)
        print(f"  {f.suffix.lower():<6} {size:>8}  {f}")
    print(f"\n가져오려면:  python tools/ingest.py \"{base}\"  (또는 개별 경로 나열)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
