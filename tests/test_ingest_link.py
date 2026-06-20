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


if __name__ == "__main__":
    unittest.main()
