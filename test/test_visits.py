"""python -m unittest discover -s test  (streamlit 이 설치된 곳에서)"""
import json, sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import admin, policy, report, visits

TRIP = {"type": "trip", "trip": "abcd1234", "region": "jeonju", "near": "iksan", "stay": 1, "date": "2026-12-28", "budget": 50000, "like": ["eat", "x"], "easy": True, "days": [{"region": "jeonju", "stops": [{"name": "경기전<script>", "cat": "see", "lat": 35.81531234, "lng": 127.1498}, {"name": "직접 넣은 곳", "cat": "eat", "lat": None, "lng": None}, {"name": "남부시장", "cat": "shop", "lat": 35.81, "lng": 127.14}]}], "phone": "010-0000-0000"}

class Visits(unittest.TestCase):
    def test_keeps_only_known_fields(self):
        r = visits.clean(json.dumps(TRIP))
        self.assertNotIn("phone", r); self.assertEqual(r["like"], ["eat"])
        self.assertEqual(r["days"][0]["stops"][0], {"name": "경기전script", "cat": "see", "lat": 35.8153, "lng": 127.1498})
    def test_rejects_bad(self):
        for x in ("", "[]", "{", None, json.dumps({**TRIP, "region": "seoul"}), json.dumps({**TRIP, "trip": "A!"}), json.dumps({**TRIP, "stay": 9}), json.dumps({**TRIP, "days": [1]}), json.dumps({"type": "use", "region": "jeonju", "what": "hack"}), json.dumps({"type": "move", "trip": "abcd", "region": "jeonju", "from": "a", "to": "", "mode": "walk"}), "x" * 30000):
            self.assertIsNone(visits.clean(x))
        self.assertEqual(len(visits.REGIONS), 14)
    def test_counts_last_course_once(self):
        a = {**visits.clean(json.dumps(TRIP)), "at": "2026-12-27T10:00:00+09:00"}
        trips, moves, uses = admin.split([a, {**a, "at": "2026-12-27T11:00:00+09:00", "budget": 70000}])
        self.assertEqual([t["budget"] for t in trips], [70000])
        self.assertEqual([(x["name"], y["name"]) for x, y in admin.steps_of(trips, None)], [("경기전script", "남부시장")])
        self.assertEqual(admin.steps_of(trips, "iksan"), [])
    def test_policy_needs_enough(self):
        trips, moves, uses = admin.split(admin.example()); pairs = admin.steps_of(trips, None)
        self.assertEqual(policy.ideas(trips[:29], moves, uses, pairs), [])
        tips = policy.ideas(trips, moves, uses, pairs); self.assertGreaterEqual(len(tips), 4)
        self.assertTrue(any("이용이 적은" in x[0] for x in tips))
    def test_report(self):
        import io
        from datetime import datetime
        import openpyxl
        rows = admin.example(); trips, moves, uses = admin.split(rows); pairs = admin.steps_of(trips, None)
        trips[0]["days"][0]["stops"][0]["name"] = "=1+1"
        data = report.build(trips, moves, uses, pairs, [("경기전", 3)], "기간", "전북 전체", datetime(2026, 12, 27), True)
        book = openpyxl.load_workbook(io.BytesIO(data)); seen = openpyxl.load_workbook(io.BytesIO(data), data_only=True)
        self.assertEqual(book.sheetnames, ["요약", "지역별 이용", "관광 동선", "이동과 기능", "코스 목록", "정책 참고", "읽는 법"])
        self.assertEqual(seen["요약"]["A6"].value, 120); self.assertIn("예시", seen["코스 목록"]["A3"].value)
        self.assertTrue(all(c.data_type != "f" for r in book["코스 목록"].iter_rows() for c in r))
        report.build([], [], [], [], [], "기간", "전주", datetime(2026, 12, 27))
        one = visits.clean(json.dumps(TRIP)); report.build([{**one, "at": "2026-12-27T10:00:00+09:00", "budget": None, "date": None}], [], [], [], [], "기간", "전주", datetime(2026, 12, 27))
if __name__ == "__main__":
    unittest.main()
