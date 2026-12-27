"""이용 통계를 저장하고 읽는다. 이름, 연락처, 접속 주소, 기기 번호, 이용자 위치는 받지 않는다.

기본은 이 컴퓨터의 파일에 적는다. Streamlit Community Cloud 는 앱이 다시 켜지면 파일이 사라지므로,
Secrets 에 SUPABASE_URL 과 SUPABASE_KEY 를 넣으면 외부 저장소에도 함께 적고 거기서 읽는다.
"""
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import streamlit as st

ROOT = Path(__file__).resolve().parent
FILE = Path(os.environ.get("CACHE_DIR") or ROOT / ".cache") / "visits.jsonl"
KST = timezone(timedelta(hours=9))
REGIONS = dict(re.findall(r"^  (\w+): \{\n    name: '([^']+)'", (ROOT / "public" / "regions.js").read_text(encoding="utf-8"), re.M))
CATS = {"eat": "먹기", "see": "구경하기", "act": "체험하기", "shop": "장보기", "rest": "쉬어 가기"}
MODES = {"walk": "도보", "bus": "버스", "car": "자가용", "rental": "렌터카", "bike": "자전거"}
USES = {"start": "여행 시작", "food": "맛집 찾기", "hotel": "알뜰 숙소", "thrift": "할인 정보", "ease": "휠체어·유모차 안내", "ai": "AI에게 부탁", "group": "일행 취향 맞추기", "share": "코스 보내기", "english": "영어로 보기", "access": "기차·버스로 오가기", "money": "지역화폐 충전 안내", "left": "남은 지역화폐 쓰기"}
ORIGINS = dict(re.findall(r"^  (\w+): \{ name: '([^']+)', train", (ROOT / "public" / "access.js").read_text(encoding="utf-8"), re.M))
RIDES = {"train": "기차", "exp": "고속버스", "sub": "시외버스"}
PER_VISIT, PER_DAY, MAX_BYTES = 300, 20000, 20_000_000


def secret(name: str) -> str:
    try:
        return str(st.secrets.get(name, "")).strip()
    except FileNotFoundError:
        return ""


def word(v, n=40) -> str:
    return re.sub(r"[\x00-\x1f<>]", "", v).strip()[:n] if isinstance(v, str) else ""


def coord(v, low, high):
    return round(float(v), 4) if isinstance(v, (int, float)) and not isinstance(v, bool) and low < v < high else None


def clean(raw) -> dict | None:
    """정해 둔 항목만 남긴다. 모르는 값은 버린다."""
    try:
        x = json.loads(raw) if isinstance(raw, str) and len(raw) < 20000 else None
    except ValueError:
        return None
    if not isinstance(x, dict) or x.get("region") not in REGIONS:
        return None
    kind, out = x.get("type"), {"type": x.get("type"), "region": x["region"]}
    if kind == "use":
        return {**out, "what": x["what"]} if x.get("what") in USES else None
    if kind == "reach":  # 어디에서 오려고 했고, 바로 가는 편이 있었는지
        return {**out, "from": x["from"], "direct": x["direct"]} if x.get("from") in ORIGINS and isinstance(x.get("direct"), bool) else None
    if kind == "ride":  # 고른 기차나 버스와 도착 시각대
        hour = x.get("hour")
        return {**out, "from": x["from"], "kind": x["kind"], "hour": hour} if x.get("from") in ORIGINS and x.get("kind") in RIDES and isinstance(hour, int) and not isinstance(hour, bool) and 0 <= hour < 24 else None
    if kind == "stamp":  # 지역화폐를 썼다고 이용자가 직접 누른 도장
        return out
    if kind == "bus":  # 두 곳 사이에 한 번에 가는 시내버스가 있었는지
        a, b = word(x.get("from")), word(x.get("to"))
        return {**out, "from": a, "to": b, "found": x["found"]} if a and b and isinstance(x.get("found"), bool) else None
    trip = x.get("trip")
    if not isinstance(trip, str) or not re.fullmatch(r"[a-z0-9]{4,12}", trip):
        return None
    out["trip"] = trip
    if kind == "move":
        a, b = word(x.get("from")), word(x.get("to"))
        return {**out, "from": a, "to": b, "mode": x["mode"]} if a and b and x.get("mode") in MODES else None
    if kind == "pay":  # 코스에 담긴 가게가 지역화폐 가맹점 목록에 있었는지와 나눠 둔 예산
        if not isinstance(x.get("stops"), list):
            return None
        stops = [{"name": word(s.get("name")), "ok": s["ok"], "won": s["won"]} for s in x["stops"][:40] if isinstance(s, dict) and isinstance(s.get("ok"), bool) and isinstance(s.get("won"), int) and not isinstance(s["won"], bool) and 0 <= s["won"] <= 2_000_000]
        stops = [s for s in stops if s["name"]]
        return {**out, "stops": stops} if stops else None
    if kind != "trip" or x.get("stay") not in (1, 2, 3) or not isinstance(x.get("days"), list):
        return None
    days = []
    for d in x["days"][:3]:
        if not isinstance(d, dict) or d.get("region") not in REGIONS or not isinstance(d.get("stops"), list):
            return None
        stops = [{"name": word(s.get("name")), "cat": s.get("cat"), "lat": coord(s.get("lat"), 34, 37), "lng": coord(s.get("lng"), 125, 129)} for s in d["stops"][:15] if isinstance(s, dict) and s.get("cat") in CATS]
        days.append({"region": d["region"], "stops": [s for s in stops if s["name"]]})
    date, budget = x.get("date"), x.get("budget")
    return {**out, "near": x.get("near") if x.get("near") in REGIONS else None, "stay": x["stay"], "easy": x.get("easy") is True, "days": days,
            "date": date if isinstance(date, str) and re.fullmatch(r"20\d\d-\d\d-\d\d", date) else None,
            "budget": budget if isinstance(budget, int) and not isinstance(budget, bool) and 0 < budget <= 2_000_000 else None,
            "like": [k for k in x.get("like", []) if k in CATS][:5] if isinstance(x.get("like"), list) else []}


@st.cache_resource
def shared() -> dict:
    return {"lock": threading.Lock(), "day": "", "count": 0, "pool": ThreadPoolExecutor(max_workers=2), "failed": ""}


def record(raw) -> bool:
    row = clean(raw)
    used = st.session_state.get("visit_logs", 0)
    if not row or used >= PER_VISIT:
        return False
    st.session_state["visit_logs"] = used + 1
    row["at"] = datetime.now(KST).isoformat(timespec="seconds")
    box = shared()
    with box["lock"]:
        if box["day"] != row["at"][:10]:
            box.update(day=row["at"][:10], count=0)
        if box["count"] >= PER_DAY:
            return False
        box["count"] += 1
        try:
            FILE.parent.mkdir(parents=True, exist_ok=True)
            if not FILE.exists() or FILE.stat().st_size < MAX_BYTES:
                with FILE.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(row, ensure_ascii=False) + "\n")
        except OSError:
            pass
    url, key = store()
    if url:
        box["pool"].submit(send, url, key, row)  # 이용자가 저장을 기다리지 않게 뒤에서 보낸다.
    return True


def store() -> tuple[str, str]:
    url, key = re.sub(r"/(rest/v1/?)?$", "", secret("SUPABASE_URL").strip()), secret("SUPABASE_KEY").strip()  # 뒤에 /rest/v1 이 붙은 주소도 받는다.
    return (url, key) if re.fullmatch(r"https?://[\w.:-]+", url) and key else ("", "")


def ask_store(url: str, key: str, query: str, data=None):
    headers = {"apikey": key, "Content-Type": "application/json", "Prefer": "return=minimal"}
    if not key.startswith("sb_"):  # 예전 방식 키는 두 곳에 모두 넣어야 한다.
        headers["Authorization"] = f"Bearer {key}"
    request = urllib.request.Request(f"{url}/rest/v1/visits{query}", data=None if data is None else json.dumps(data, ensure_ascii=False).encode(), headers=headers, method="GET" if data is None else "POST")
    with urllib.request.urlopen(request, timeout=10) as res:
        text = res.read()
    return json.loads(text) if text else None


WHY = {401: "비밀 키가 맞지 않습니다", 403: "표를 읽고 쓸 권한이 없습니다. grant 줄까지 실행했는지 보세요", 404: "visits 표가 없습니다. SQL을 실행했는지 보세요"}


def status() -> dict:
    """외부 저장소 연결 상태. 주소와 키, 기록 내용은 넣지 않는다. 1분 동안 같은 답을 준다."""
    box, now = shared(), time.time()
    if box.get("probe") and now - box["probe"][0] < 60:
        return box["probe"][1]
    url, key = store()
    if not url:
        half = secret("SUPABASE_URL") or secret("SUPABASE_KEY")
        out = {"ok": False, "detail": "SUPABASE_URL 이나 SUPABASE_KEY 가 빠졌거나 모양이 다릅니다" if half else "연결하지 않음. 앱 안의 파일에 적고 있습니다"}
    elif not key.startswith(("sb_secret_", "eyJ")):
        kind = "공개 키(sb_publishable_)를 넣었습니다" if key.startswith("sb_publishable_") else "계정용 토큰(sbp_)을 넣었습니다" if key.startswith("sbp_") else "키 모양이 다릅니다. 데이터베이스 비밀번호나 키 이름을 넣지 않았는지 보세요"
        out = {"ok": False, "detail": f"{kind}. 비밀 키(sb_secret_로 시작)가 필요합니다"}
    elif "..." in key or "•" in key or "*" in key:
        out = {"ok": False, "detail": "가려진 키를 그대로 복사했습니다. 눈 모양이나 복사 버튼을 눌러 전체 키를 넣으세요"}
    else:
        try:
            got = ask_store(url, key, "?select=at&order=id.desc&limit=1")
            last = f"마지막 저장 {datetime.fromisoformat(got[0]['at']).astimezone(KST):%m월 %d일 %H:%M:%S}" if got else "아직 저장한 기록 없음"
            out = {"ok": not box["failed"], "detail": f"읽기는 되지만 적지 못했습니다 ({box['failed']})" if box["failed"] else f"연결됨, {last}"}
        except urllib.error.HTTPError as e:
            out = {"ok": False, "detail": WHY.get(e.code, f"오류 {e.code}")}
        except (OSError, ValueError, KeyError, TypeError):
            out = {"ok": False, "detail": "저장소가 답하지 않습니다. 주소가 맞는지, 프로젝트가 멈추지 않았는지 보세요"}
    box["probe"] = (now, out)
    return out


def send(url: str, key: str, row: dict) -> None:
    try:
        ask_store(url, key, "", {"data": row})
        shared()["failed"] = ""
    except (OSError, ValueError) as e:
        shared()["failed"] = f"오류 {e.code}" if isinstance(e, urllib.error.HTTPError) else "연결 실패"


def from_file() -> list[dict]:
    rows = []
    try:
        for line in FILE.read_text(encoding="utf-8").splitlines():
            try:
                rows.append(json.loads(line))
            except ValueError:
                continue
    except OSError:
        pass
    return [r for r in rows if isinstance(r, dict)]


def load() -> tuple[list[dict], str]:
    """기록과, 어디에서 읽었는지를 돌려준다."""
    url, key = store()
    if url:
        try:
            rows = []
            for page in range(30):
                got = ask_store(url, key, f"?select=data&order=id.desc&limit=1000&offset={page * 1000}")
                rows += [r["data"] for r in got if isinstance(r.get("data"), dict)]
                if len(got) < 1000:
                    break
            return rows, "store"
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass
    return from_file(), "broken" if url else "file"


def dump(rows: list[dict]) -> bytes:
    """되살릴 수 있는 백업 파일. 한 줄에 기록 하나."""
    return "".join(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n" for r in rows).encode()


def left_behind(rows: list[dict]) -> list[dict]:
    """외부 저장소를 쓰는데 앱 안의 파일에만 남은 기록 (연결하기 전 것이나 보내지 못한 것)"""
    have = {json.dumps(r, ensure_ascii=False, sort_keys=True) for r in rows}
    return [r for r in from_file() if json.dumps(r, ensure_ascii=False, sort_keys=True) not in have]


def restore(data: bytes, to_file: bool = True) -> tuple[int, int]:
    """백업 파일을 되살린다. 이미 있는 기록은 건너뛴다. (되살린 수, 버린 수)"""
    have, fresh, bad = {json.dumps(r, ensure_ascii=False, sort_keys=True) for r in load()[0]}, [], 0
    for line in data.decode("utf-8", "replace").splitlines()[:100000]:
        try:
            raw = json.loads(line)
            at = datetime.fromisoformat(raw["at"]).astimezone(KST)
            row = clean(line)
        except (ValueError, KeyError, TypeError):
            bad += 1
            continue
        if not row or at > datetime.now(KST) + timedelta(minutes=5):
            bad += 1
            continue
        row["at"] = at.isoformat(timespec="seconds")
        mark = json.dumps(row, ensure_ascii=False, sort_keys=True)
        if mark not in have:
            have.add(mark)
            fresh.append(row)
    if fresh:
        if to_file:
            with shared()["lock"]:
                FILE.parent.mkdir(parents=True, exist_ok=True)
                with FILE.open("a", encoding="utf-8") as f:
                    f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in fresh)
        url, key = store()
        if url:
            for i in range(0, len(fresh), 500):
                ask_store(url, key, "", [{"data": r} for r in fresh[i:i + 500]])
    return len(fresh), bad
