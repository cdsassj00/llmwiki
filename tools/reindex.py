#!/usr/bin/env python3
"""wiki/ 파일 트리로부터 index.md 와 overview.md 를 결정론적으로 재생성한다.

LLM 토큰을 쓰지 않는다. 컴파일 후 또는 페이지를 수동 편집한 뒤 실행한다.

사용법
  python tools/reindex.py
"""
from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WIKI = ROOT / "wiki"


def title_of(md: Path) -> str:
    text = md.read_text("utf-8", errors="replace")
    m = re.search(r"^---\n(.*?)\n---", text, re.DOTALL)
    if m:
        t = re.search(r"^title:\s*(.+)$", m.group(1), re.MULTILINE)
        if t:
            return t.group(1).strip().strip("\"'")
    h = re.search(r"^#\s+(.+)$", text, re.MULTILINE)
    return h.group(1).strip() if h else md.stem


def pages(sub: str) -> list[tuple[str, Path]]:
    d = WIKI / sub
    if not d.is_dir():
        return []
    items = [(title_of(f), f) for f in d.glob("*.md")]
    return sorted(items, key=lambda x: x[0].lower())


def write_index() -> None:
    concepts, entities, sources = pages("concepts"), pages("entities"), pages("sources")
    lines = ["# 색인 (Index)", "", f"> 자동 생성 · {datetime.now():%Y-%m-%d %H:%M}", ""]

    def section(label: str, items: list[tuple[str, Path]]) -> None:
        lines.append(f"## {label} ({len(items)})")
        lines.append("")
        if not items:
            lines.append("_없음_")
        else:
            lines.extend(f"- [[{t}]]" for t, _ in items)
        lines.append("")

    section("개념 (Concepts)", concepts)
    section("개체 (Entities)", entities)
    section("출처 (Sources)", sources)
    (WIKI / "index.md").write_text("\n".join(lines), "utf-8")


def write_overview() -> None:
    concepts, entities, sources = pages("concepts"), pages("entities"), pages("sources")
    concept_lines = [f"- [[{t}]]" for t, _ in concepts[:20]] or ["_없음_"]
    entity_lines = [f"- [[{t}]]" for t, _ in entities[:20]] or ["_없음_"]
    lines = [
        "# 개요 (Overview)", "",
        f"> 자동 갱신 · {datetime.now():%Y-%m-%d %H:%M}", "",
        f"개념 **{len(concepts)}**, 개체 **{len(entities)}**, 출처 **{len(sources)}** 페이지.",
        "", "## 주요 개념", *concept_lines,
        "", "## 주요 개체", *entity_lines,
        "",
    ]
    (WIKI / "overview.md").write_text("\n".join(lines), "utf-8")


def main() -> int:
    WIKI.mkdir(exist_ok=True)
    write_index()
    write_overview()
    print("✅ index.md / overview.md 재생성 완료")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
