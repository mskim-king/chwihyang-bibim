"""python -m unittest discover -s test  (streamlit 이 설치된 곳에서)"""
import json, sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import admin, visits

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
        self.assertEqual(admin.safe("=1+1"), "'=1+1")
if __name__ == "__main__":
    unittest.main()
