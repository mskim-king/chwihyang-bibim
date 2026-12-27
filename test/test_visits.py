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
        tips = policy.ideas(trips, moves, uses, pairs, admin.extra(admin.example())); self.assertTrue(any('닿지 않는' in x[0] for x in tips)); self.assertGreaterEqual(len(tips), 4)
        self.assertTrue(any("이용이 적은" in x[0] for x in tips))
    def test_report(self):
        import io
        from datetime import datetime
        import openpyxl
        rows = admin.example(); trips, moves, uses = admin.split(rows); pairs = admin.steps_of(trips, None)
        trips[0]["days"][0]["stops"][0]["name"] = "=1+1"
        more = admin.extra(rows); now = datetime.now(); daily = admin.by_day(trips, 30, now)
        self.assertEqual(sum(v for _, v in daily), 120); self.assertEqual(len(daily), 30)
        data = report.build(trips, moves, uses, pairs, [("경기전", 3)], "기간", "전북 전체", datetime(2026, 12, 27), True, more, daily, admin.lost_of(more["bus"]), admin.pay_of(more["pay"]))
        book = openpyxl.load_workbook(io.BytesIO(data)); seen = openpyxl.load_workbook(io.BytesIO(data), data_only=True)
        self.assertEqual(book.sheetnames, ["요약", "지역별 이용", "관광 동선", "이동과 기능", "날짜와 취향", "교통", "지역화폐", "코스 목록", "정책 참고", "읽는 법"])
        self.assertEqual(seen["요약"]["A6"].value, 120); self.assertIn("예시", seen["코스 목록"]["A3"].value)
        self.assertTrue(all(c.data_type != "f" for r in book["코스 목록"].iter_rows() for c in r))
        report.build([], [], [], [], [], "기간", "전주", datetime(2026, 12, 27))
        one = visits.clean(json.dumps(TRIP)); report.build([{**one, "at": "2026-12-27T10:00:00+09:00", "budget": None, "date": None}], [], [], [], [], "기간", "전주", datetime(2026, 12, 27))
    def test_new_records(self):
        ok = lambda x: visits.clean(json.dumps({"region": "muju", **x}))
        self.assertEqual(ok({"type": "reach", "from": "seoul", "direct": False, "ip": "1"}), {"type": "reach", "region": "muju", "from": "seoul", "direct": False})
        self.assertEqual(ok({"type": "ride", "from": "busan", "kind": "exp", "hour": 11})["hour"], 11); self.assertFalse(ok({"type": "bus", "from": "가", "to": "나", "found": False})["found"])
        for x in ({"type": "reach", "from": "tokyo", "direct": True}, {"type": "reach", "from": "seoul", "direct": 1}, {"type": "ride", "from": "seoul", "kind": "exp", "hour": 24}, {"type": "ride", "from": "seoul", "kind": "exp", "hour": True}, {"type": "bus", "from": "", "to": "나", "found": True}): self.assertIsNone(ok(x))
        self.assertEqual(len(visits.ORIGINS), 7)
    def test_backup_and_restore(self):
        import tempfile
        old = visits.FILE
        with tempfile.TemporaryDirectory() as d:
            visits.FILE = Path(d) / "v.jsonl"
            try:
                rows = [{**visits.clean(json.dumps(TRIP)), "at": "2026-12-27T10:00:00+09:00"}, {"type": "use", "region": "jeonju", "what": "food", "at": "2026-12-27T10:01:00+09:00"}]
                data = visits.dump(rows) + b'{"type":"use","region":"seoul","what":"food","at":"2026-12-27T10:01:00+09:00"}\nxx\n{"type":"use","region":"jeonju","what":"food","at":"2999-01-01T00:00:00+09:00"}\n'
                self.assertEqual(visits.restore(data), (2, 3)); self.assertEqual(visits.restore(data), (0, 3))
                self.assertEqual(visits.dump(visits.load()[0]), visits.dump(rows))
            finally:
                visits.FILE = old
    def test_store_address_and_status(self):
        old, olds = visits.secret, visits.ask_store
        try:
            for raw in ("https://a.supabase.co", "https://a.supabase.co/", "https://a.supabase.co/rest/v1/", " https://a.supabase.co/rest/v1"):
                visits.secret = lambda n, raw=raw: raw if n == "SUPABASE_URL" else "sb_secret_x"
                self.assertEqual(visits.store()[0], "https://a.supabase.co")
            box = visits.shared()
            box["failed"] = ""; box.pop("probe", None); visits.ask_store = lambda *a: [{"at": "2026-12-27T12:00:00+00:00"}]
            self.assertEqual(visits.status(), {"ok": True, "detail": "연결됨, 마지막 저장 12월 27일 21:00:00"})
            box.pop("probe"); visits.ask_store = lambda *a: (_ for _ in ()).throw(visits.urllib.error.HTTPError("https://a.supabase.co", 404, "", {}, None))
            got = visits.status(); self.assertFalse(got["ok"]); self.assertIn("SQL", got["detail"]); self.assertNotIn("sb_secret_x", str(got))
            box.pop("probe"); visits.secret = lambda n: "https://a.supabase.co" if n == "SUPABASE_URL" else "sb_publishable_x"; self.assertIn("비밀 키", visits.status()["detail"]); box.pop("probe")
        finally:
            visits.secret, visits.ask_store = old, olds
    def test_local_currency(self):
        ok = lambda x: visits.clean(json.dumps({"region": "muju", **x}))
        self.assertEqual(ok({"type": "stamp", "phone": "010"}), {"type": "stamp", "region": "muju"})
        good = {"type": "pay", "trip": "abcd12", "stops": [{"name": "가게", "ok": False, "won": 9000, "tel": "1"}, {"name": "나쁨", "ok": 1, "won": 1}, {"name": "나쁨", "ok": True, "won": -1}, {"name": "", "ok": True, "won": 1}]}
        self.assertEqual(ok(good)["stops"], [{"name": "가게", "ok": False, "won": 9000}])
        for bad in ({"type": "pay", "trip": "abcd12", "stops": []}, {"type": "pay", "trip": "!", "stops": good["stops"]}, {"type": "pay", "trip": "abcd12", "stops": "x"}): self.assertIsNone(ok(bad))
        rows = [{**ok(good), "at": "1"}, {**ok(good), "at": "2", "stops": [{"name": "가게", "ok": False, "won": 5000}, {"name": "다른 가게", "ok": True, "won": 7000}]}]
        total, gap = admin.pay_of(rows)  # 같은 코스를 고치면 마지막 것만 센다
        self.assertEqual((total["all"], total["ok"], total["ok_won"]), (2, 1, 7000)); self.assertEqual(gap, [{"region": "muju", "name": "가게", "count": 1, "won": 5000}])
        self.assertEqual(admin.refund_plan(1000, 300000, 50, 100000), {"each": 100000, "budget": 100_000_000, "spend": 300_000_000, "ratio": 3.0})
        self.assertTrue(any("가맹점" in x[0] for x in policy.ideas(*admin.split(admin.example()), [], admin.extra(admin.example()))))
if __name__ == "__main__":
    unittest.main()
