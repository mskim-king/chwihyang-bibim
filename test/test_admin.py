"""관리자 로그인 시험. python -m unittest discover -s test  (streamlit 이 설치된 곳에서)"""
import sys, time, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
ROOT = str(Path(__file__).resolve().parent.parent)
sys.path.insert(0, ROOT)
from streamlit.testing.v1 import AppTest
import admin

PASSWORD = "test-only-password"
PAGE = f"""
import sys
sys.path.insert(0, {ROOT!r})
import admin, streamlit as st
if admin.login():
    st.write("들어왔어요")
"""

class Login(unittest.TestCase):
    def setUp(self):
        admin.guard.clear()
        self.addCleanup(admin.guard.clear)
        # time.sleep 을 통째로 바꾸면 시험 도구까지 멈추므로 admin 이 보는 time 만 바꾼다.
        wait = patch("admin.time", SimpleNamespace(time=time.time, sleep=lambda _: None)); wait.start(); self.addCleanup(wait.stop)
    def open(self, password=PASSWORD):
        page = AppTest.from_string(PAGE, default_timeout=30)
        page.secrets["ADMIN_PASSWORD"] = password
        return page.run()
    def enter(self, page, typed):
        page.text_input[0].input(typed)
        return page.button[0].click().run()
    def inside(self, page):
        self.assertFalse(page.exception)
        return any(x.value == "들어왔어요" for x in page.markdown)
    def test_right_password(self):
        self.assertTrue(self.inside(self.enter(self.open(), PASSWORD)))
    def test_wrong_password(self):
        for typed in ("", "wrong", PASSWORD + " ", PASSWORD.upper(), "비밀번호"):
            page = self.enter(self.open(), typed)
            self.assertFalse(self.inside(page), typed); self.assertIn("맞지 않아요", page.error[0].value)
    def test_short_password_never_opens(self):
        for password in ("", "1234567"):
            page = self.open(password)
            self.assertFalse(self.inside(page)); self.assertEqual(len(page.text_input), 0)
    def test_changed_password_logs_out(self):
        page = self.enter(self.open(), PASSWORD); self.assertTrue(self.inside(page))
        page.secrets["ADMIN_PASSWORD"] = "another-password"
        self.assertFalse(self.inside(page.run()))
    def test_blocks_after_ten_failures(self):
        for _ in range(10):
            self.enter(self.open(), "wrong")
        page = self.enter(self.open(), "wrong")
        self.assertFalse(self.inside(page)); self.assertIn("잠시 막았어요", page.error[0].value)

if __name__ == "__main__":
    unittest.main()
