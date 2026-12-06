"""Test pure parser without requiring OCR binaries or Pillow on the CI runner."""
import ast
import re
import unittest
from pathlib import Path

tree = ast.parse(Path(__file__).with_name("read-new-card.py").read_text())
fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "parse_numbered_bench_rows")
scope = {"re": re}
exec(compile(ast.Module(body=[fn], type_ignores=[]), "<bench parser>", "exec"), scope)
parse = scope[fn.name]

class VariableBenchTests(unittest.TestCase):
    def test_six_in_two_rows(self):
        raw = "SUBS 5. 알란 음롱술라 6. 벤자민 니렌다 11. 해리 바튼\n49. 콤부카니 바냐 66. 조던 칠와 90. 마야미코 치우시와"
        rows = parse(raw)
        self.assertEqual([len(row) for row in rows], [3, 3])
        self.assertEqual([n for row in rows for n, _ in row], [5, 6, 11, 49, 66, 90])

    def test_no_fixed_count(self):
        self.assertEqual([len(r) for r in parse("SUBS 1. 선수 가나 2. 선수 다라\n3. 선수 마바")], [2, 1])

    def test_reject_incomplete_or_duplicate(self):
        for raw in ["SUBS 5. 알란 음롱술라", "5. 선수 가나\n6. 선수 다라", "SUBS 5. 선수 가나\n5. 선수 다라", "SUBS 5. 선수 가나\n6. x", "SUBS 5. 선수 가나\n6. 선수 다라\n7. 선수 마바"]:
            self.assertIsNone(parse(raw))

if __name__ == "__main__":
    unittest.main()
