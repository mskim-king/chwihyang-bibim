"""Streamlit 에서 취향비빔을 실행한다.

화면(public/)은 Streamlit 구성요소로 보여 주고, 기존 Node 서버는 이 컴퓨터 안에서만 켠다.
화면이 보낸 요청을 파이썬이 받아 Node 서버에 묻고 답을 돌려준다. 인증키는 화면으로 가지 않는다.
"""
import atexit
import base64
import hashlib
import importlib
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor
from concurrent.futures import wait as wait_for
from pathlib import Path

import nodejs_wheel
import streamlit as st
import streamlit.components.v1 as components

import visits  # 아래 셋이 이 파일을 쓰므로 먼저 읽는다.
import policy
import report
import admin

ROOT = Path(__file__).resolve().parent


def refresh() -> None:
    """깃허브에서 새 코드를 받아도 이미 읽어 둔 파이썬 파일은 예전 그대로일 수 있다. 바뀌었으면 다시 읽는다."""
    parts = [visits, policy, report, admin]
    mark = hashlib.sha256(b"".join(Path(m.__file__).read_bytes() for m in parts)).hexdigest()
    if getattr(sys, "bibim_mark", "") == mark:
        return
    with sys.__dict__.setdefault("bibim_lock", threading.Lock()):
        if getattr(sys, "bibim_mark", "") != mark:
            for m in parts:
                importlib.reload(m)
            sys.bibim_mark = mark


refresh()
NODE = Path(nodejs_wheel.__file__).parent / ("node.exe" if os.name == "nt" else "bin/node")
KEYS = ("DATA_GO_KR_KEY", "KAKAO_JS_KEY", "KAKAO_REST_KEY", "KAKAO_DAILY_LIMIT", "KAKAO_MONTHLY_LIMIT", "GEMINI_API_KEY", "AI_KEY", "AI_URL", "AI_MODEL", "AI_DAILY_LIMIT")
LIVE = ("onnuri", "local", "parking", "rental")
PATH = re.compile(r"/api/[a-z-]{1,30}(\?[\w=&.,%-]{0,200})?")

st.set_page_config(page_title="취향비빔", page_icon="🥣", layout="wide")
ADMIN = "admin" in st.query_params  # 주소 뒤에 ?admin=1 을 붙이면 관리자 화면
if not ADMIN:
    st.markdown(
        """<style>
        header[data-testid="stHeader"], footer { display: none; }
        [data-testid="stMainBlockContainer"], .block-container { padding: 0 !important; max-width: none !important; }
        [data-testid="stVerticalBlock"] { gap: 0 !important; }
        iframe[title*="bibim"] { display: block; width: 100%; height: 100dvh !important; border: 0; }
        </style>""",
        unsafe_allow_html=True,
    )


def node_env() -> dict:
    env = dict(os.environ)
    try:
        for key in KEYS:
            if key in st.secrets:
                env[key] = str(st.secrets[key])
    except FileNotFoundError:
        pass  # Secrets 를 아직 넣지 않았으면 예시 장소로 실행한다.
    return env


def has_rows(file: Path) -> bool:
    """자료가 있고, 지금 지역 목록으로 받은 것인지 본다."""
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
        ids = re.findall(r"^  (\w+): \{\n    name:", (ROOT / "public" / "regions.js").read_text(encoding="utf-8"), re.M)
        rows = data["rows"]
        return data.get("regions") == ",".join(ids) and (any(rows.values()) if isinstance(rows, dict) else bool(rows))
    except (OSError, ValueError, KeyError):
        return False


def fetch_live(env: dict) -> None:
    """빠진 자료만 뒤에서 받는다. 서버가 새로 켜지면 파일이 사라지므로 켤 때마다 확인한다."""
    folder = Path(env.get("LIVE_DIR") or ROOT / "data" / "live")
    missing = [name for name in LIVE if not has_rows(folder / f"{name}.json") and not (name == "local" and has_rows(ROOT / "data" / "local.json"))]
    if env.get("DATA_GO_KR_KEY") and missing:
        subprocess.run([str(NODE), "scripts/fetch-data.mjs", *missing], cwd=ROOT, env=env, check=False)


@st.cache_resource
def running() -> dict:
    return {}


def settings_mark() -> str:
    """Secrets 나 서버 코드가 바뀌었는지 알아보는 표시. 바뀌면 서버를 다시 켠다."""
    env = node_env()
    mark = hashlib.sha256(json.dumps([env.get(k) for k in KEYS]).encode())
    for file in [ROOT / "server.mjs", ROOT / "public" / "regions.js", ROOT / "public" / "plan.js", ROOT / "public" / "same.js", ROOT / "public" / "hours.js", ROOT / "public" / "access.js", *sorted((ROOT / "lib").glob("*.mjs")), *sorted((ROOT / "scripts").glob("*.mjs"))]:
        mark.update(file.read_bytes())
    return mark.hexdigest()


@st.cache_resource(show_spinner=False, max_entries=1)
def start_server(mark: str) -> str:
    env = node_env()
    if old := running().pop("process", None):
        old.terminate()
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env.update(PORT=str(port), HOST="127.0.0.1", EXIT_WITH_PARENT="1")
    process = subprocess.Popen([str(NODE), "server.mjs"], cwd=ROOT, env=env, stdin=subprocess.PIPE)
    atexit.register(process.terminate)
    running()["process"] = process
    base = f"http://127.0.0.1:{port}"
    for _ in range(100):
        if process.poll() is not None:
            break
        try:
            urllib.request.urlopen(f"{base}/api/config", timeout=2).close()
            threading.Thread(target=fetch_live, args=(env,), daemon=True).start()
            return base
        except OSError:
            time.sleep(0.1)
    process.terminate()
    raise RuntimeError("앱 서버를 켜지 못했습니다. 로그를 확인하세요.")


def ask(base: str, request: dict) -> dict:
    path, method, body = request.get("path"), request.get("method"), request.get("body")
    if not isinstance(path, str) or not PATH.fullmatch(path) or method not in ("GET", "POST"):
        return {"ok": False, "body": {"error": "잘못된 요청입니다"}}
    data = body.encode() if method == "POST" and isinstance(body, str) else (b"" if method == "POST" else None)
    try:
        with urllib.request.urlopen(urllib.request.Request(base + path, data=data, method=method), timeout=180) as res:
            got = json.load(res)
        if path == "/api/check":  # 이용 기록 저장소는 파이썬이 다루므로 여기서 덧붙인다.
            got["items"].append({"name": "이용 기록 저장소 (Supabase)", "optional": True, "needsData": False, "saved": "", **visits.status()})
        return {"ok": True, "body": got}
    except urllib.error.HTTPError as e:
        try:
            return {"ok": False, "body": json.load(e)}
        except ValueError:
            return {"ok": False, "body": {}}
    except (OSError, ValueError):
        return {"ok": False, "body": {"error": "서버가 답하지 않았어요. 잠시 뒤 다시 해 주세요"}}


if ADMIN:
    admin.show(lambda path: ask(start_server(settings_mark()), {"path": path, "method": "GET"}))
    st.stop()

# 화면 파일이 바뀌면 주소도 바뀌게 해서, 휴대폰이 저장해 둔 예전 파일을 쓰지 않게 한다.
version = hashlib.sha256(b"".join(f.read_bytes() for f in sorted((ROOT / "public").glob("*")) if f.is_file())).hexdigest()[:10]
bibim = components.declare_component(f"bibim_{version}", path=str(ROOT / "public"))
if "jobs" in st.session_state:
    base = start_server(settings_mark())
else:  # 처음 들어왔을 때만, 서버가 켜지는 동안 고명 색이 바뀌는 비빔밥을 보여 준다.
    page = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
    bowl = re.search(r'<svg class="bowl".*?</svg>', page, re.S).group(0)
    colors = ("#D9381E", "#F08A3C", "#FFC531", "#4E9A6A", "#8C5A3C", "#A8D08D")
    frames = "".join(f"{i * 100 // 6}%,{i * 100 // 6 + 12}% {{ fill: {c}; }}" for i, c in enumerate(colors)) + f"100% {{ fill: {colors[0]}; }}"
    delays = "".join(f".bowl .t{i} {{ animation-delay: -{i * 0.6:.1f}s; }}" for i in range(6))
    # 화면 글에는 svg 를 바로 넣을 수 없어 그림 주소로 바꿔 넣는다.
    motion = f"<style>@keyframes garnish {{ {frames} }} .dish {{ animation: garnish 3.6s linear infinite; }} {delays.replace('.bowl ', '')}</style>"
    picture = base64.b64encode(bowl.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1).replace(">", ">" + motion, 1).encode()).decode()
    wait = st.empty()
    wait.markdown(f"<div style='height:90dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;color:#1D2A44;font-weight:700;font-size:19px'><img alt='' width='132' height='132' src='data:image/svg+xml;base64,{picture}'><span>취향비빔을 준비하고 있어요</span></div>", unsafe_allow_html=True)
    base = start_server(settings_mark())
    wait.empty()


@st.cache_resource
def workers() -> ThreadPoolExecutor:
    return ThreadPoolExecutor(max_workers=24)


# 화면은 아직 답을 받지 못한 요청을 모두 보낸다. 같은 번호는 한 번만 묻는다.
# 느린 요청(버스 찾기 등)이 다른 요청을 막지 않게 따로 맡겨 두고, 하나라도 끝나면 먼저 전한 뒤 다시 돌아와 나머지를 기다린다.
sent = st.session_state.get("bibim") or []
wanted = {r["id"]: r for r in sent[:20] if isinstance(r, dict) and isinstance(r.get("id"), str)} if isinstance(sent, list) else {}
jobs = {k: v for k, v in st.session_state.get("jobs", {}).items() if k in wanted}
for key, request in wanted.items():
    if key not in jobs:
        jobs[key] = Future()
        if request.get("path") == "/api/log":
            jobs[key].set_result({"ok": True, "body": {"saved": visits.record(request.get("body"))}})
        else:
            jobs[key] = workers().submit(ask, base, request)
st.session_state["jobs"] = jobs
told = st.session_state.get("told", set()) & set(jobs)
while True:
    ready = {k for k, f in jobs.items() if f.done()}
    if ready - told or len(ready) == len(jobs):
        break
    wait_for([f for f in jobs.values() if not f.done()], timeout=0.2, return_when=FIRST_COMPLETED)
    st.session_state["beat"] = time.time()  # 이때 화면에서 새 요청이 왔으면 처음부터 다시 돌아 바로 받아 준다.
done = {k: jobs[k].result() for k in ready}
st.session_state["told"] = ready
# 친구가 보낸 코스 주소(?plan=...)는 글자만 확인해 화면에 넘긴다. 내용은 화면에서 다시 검사한다.
shared = st.query_params.get("plan", "")
bibim(answers=done, shared=shared if re.fullmatch(r"[A-Za-z0-9_-]{10,6000}", shared) else "", key="bibim", default=[])
if len(ready) < len(jobs):
    time.sleep(0.12)  # 바로 다시 돌면 아직 보내지 않은 답이 지워진다. 화면에 닿을 틈을 준다.
    st.rerun()
