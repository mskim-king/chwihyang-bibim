"""관리자 화면. 주소 뒤에 ?admin=1 을 붙여 연다. 비밀번호는 Secrets 의 ADMIN_PASSWORD 에만 둔다."""
import hmac
import random
import time
from collections import Counter
from datetime import datetime, timedelta
from statistics import median

import altair as alt
import pandas as pd
import pydeck as pdk
import streamlit as st

import policy
import report
import visits
from visits import CATS, KST, MODES, ORIGINS, REGIONS, RIDES, USES

INK, BAR = "#1D2A44", "#2468C8"
STAY = {1: "당일", 2: "1박 2일", 3: "2박 3일"}
HIDE = policy.HIDE
WEEK = "월화수목금토일"


@st.cache_resource
def guard() -> dict:
    return {"fails": []}


def login() -> bool:
    want = visits.secret("ADMIN_PASSWORD")
    if len(want) < 8:
        st.info("관리자 비밀번호를 아직 정하지 않았어요. Streamlit 의 Settings, Secrets 에 아래처럼 8자 이상으로 넣어 주세요. 비밀번호는 깃허브나 채팅에 적지 마세요.")
        st.code('ADMIN_PASSWORD = "여기에 직접 정한 비밀번호"', language="toml")
        return False
    if st.session_state.get("admin") == want:
        return True
    fails = guard()["fails"] = [t for t in guard()["fails"] if time.time() - t < 600]
    with st.form("login"):
        typed = st.text_input("관리자 비밀번호", type="password")
        if st.form_submit_button("들어가기", type="primary"):
            if len(fails) >= 10:
                st.error("여러 번 틀려서 잠시 막았어요. 10분 뒤에 다시 해 주세요.")
            elif hmac.compare_digest(typed.encode(), want.encode()):
                st.session_state["admin"] = want
                st.rerun()
            else:
                fails.append(time.time())
                time.sleep(1)
                st.error("비밀번호가 맞지 않아요.")
    return False


def example() -> list[dict]:
    """화면 모양을 보기 위한 가짜 기록. 실제 이용 기록과 섞지 않는다."""
    pick, now, rows = random.Random(7), datetime.now(KST), []
    place = {
        "jeonju": [("경기전", "see", 35.8153, 127.1498), ("전주한옥마을", "see", 35.8147, 127.1526), ("남부시장", "shop", 35.8118, 127.1476), ("오목대", "see", 35.8137, 127.1552), ("전주향교", "see", 35.8106, 127.1575)],
        "gunsan": [("경암동 철길마을", "see", 35.9816, 126.7364), ("근대역사박물관", "act", 35.9908, 126.7118), ("초원사진관", "see", 35.9874, 126.7087), ("군산공설시장", "shop", 35.9843, 126.7195)],
        "iksan": [("미륵사지", "see", 36.0123, 127.0307), ("왕궁리유적", "see", 35.9728, 127.0547), ("익산중앙시장", "shop", 35.9415, 126.9476)],
        "namwon": [("광한루원", "see", 35.4034, 127.3795), ("춘향테마파크", "act", 35.3996, 127.3863), ("남원공설시장", "shop", 35.4098, 127.3837)],
        "muju": [("반디랜드", "act", 35.9983, 127.7899), ("머루와인동굴", "act", 35.9556, 127.6868), ("덕유산국립공원", "see", 35.8921, 127.7739)],
    }
    near = {"jeonju": "iksan", "gunsan": "iksan", "iksan": "gunsan", "namwon": "jeonju", "muju": "jeonju"}
    for n in range(120):
        region = pick.choices(list(place), [46, 26, 18, 16, 14])[0]
        stay, at = pick.choices([1, 2, 3], [4, 4, 2])[0], (now - timedelta(days=pick.randint(0, 27), hours=pick.randint(0, 20))).isoformat(timespec="seconds")
        days = [near[region] if d == 2 else region for d in range(stay)]
        plan = [{"region": r, "stops": [dict(zip(("name", "cat", "lat", "lng"), p)) for p in pick.sample(place[r], 3)]} for r in days]
        trip = f"ex{n:04d}"
        rows.append({"type": "trip", "trip": trip, "region": region, "near": near[region] if stay == 3 else None, "stay": stay, "easy": pick.random() < 0.12, "days": plan, "date": at[:10], "budget": pick.choice([30000, 50000, 50000, 100000, 150000]), "like": pick.sample(list(CATS), 2), "at": at})
        for a, b in zip(plan[0]["stops"], plan[0]["stops"][1:]):
            rows.append({"type": "move", "trip": trip, "region": region, "from": a["name"], "to": b["name"], "mode": pick.choices(list(MODES), [5, 2, 4, 1, 1])[0], "at": at})
            rows.append({"type": "bus", "region": region, "from": a["name"], "to": b["name"], "found": pick.random() < (0.8 if region == "jeonju" else 0.45), "at": at})
        rows.append({"type": "pay", "trip": trip, "region": region, "at": at, "stops": [{"name": n, "ok": ok, "won": w} for n, ok, w in pick.sample([("예시 국밥집", True, 14000), ("예시 찻집", False, 9000), ("예시 빵집", True, 8000), ("예시 한정식", False, 25000), ("예시 공예점", False, 18000)], 3)]})
        if n % 4 == 0:
            rows.append({"type": "stamp", "region": region, "at": at})
        rows.append({"type": "use", "region": region, "what": pick.choice(list(USES)), "at": at})
        if n % 2:
            origin = pick.choices(list(ORIGINS), [40, 14, 8, 12, 12, 7, 7])[0]
            rows.append({"type": "reach", "region": region, "from": origin, "direct": region != "muju" or origin == "daejeon", "at": at})
            if n % 3:
                rows.append({"type": "ride", "region": region, "from": origin, "kind": pick.choices(list(RIDES), [5, 4, 1])[0], "hour": pick.choice([9, 10, 10, 11, 11, 12, 14]), "at": at})
    return rows


def split(rows: list[dict]) -> tuple[list, list, list]:
    """같은 여행은 마지막 코스 하나만 센다."""
    trips = {}
    for r in sorted((r for r in rows if r.get("type") == "trip"), key=lambda r: r["at"]):
        trips[r["trip"]] = r
    moves = list({(r["trip"], r["from"], r["to"], r["mode"]): r for r in rows if r.get("type") == "move"}.values())
    return list(trips.values()), moves, [r for r in rows if r.get("type") == "use"]


def extra(rows: list[dict]) -> dict:
    """오는 길 찾기(reach), 고른 차(ride), 시내버스 찾기(bus)"""
    return {k: [r for r in rows if r.get("type") == k] for k in ("reach", "ride", "bus", "pay", "stamp")}


def pay_of(pays: list[dict]) -> tuple[dict, list[dict]]:
    """지역화폐를 쓸 수 있는 곳의 비중과, 많이 담겼는데 가맹점 목록에 없는 곳. 같은 코스를 고쳤으면 마지막 것만 센다."""
    last = {}
    for p in sorted(pays, key=lambda p: str(p.get("at", ""))):
        last[p["trip"], p["region"]] = p
    stops = [(p["region"], s) for p in last.values() for s in p["stops"]]
    total = {"all": len(stops), "ok": sum(s["ok"] for _, s in stops), "won": sum(s["won"] for _, s in stops), "ok_won": sum(s["won"] for _, s in stops if s["ok"]), "region": {}}
    for r, s in stops:
        x = total["region"].setdefault(r, [0, 0])
        x[0] += 1
        x[1] += s["ok"]
    gap = {}
    for r, s in stops:
        if not s["ok"]:
            x = gap.setdefault((r, s["name"]), [0, 0])
            x[0] += 1
            x[1] += s["won"]
    return total, [{"region": r, "name": n, "count": c, "won": w} for (r, n), (c, w) in sorted(gap.items(), key=lambda x: (-x[1][0], -x[1][1]))]


def refund_plan(people: int, spend: int, rate: int, cap: int) -> dict:
    """여행비를 지역화폐로 돌려줄 때 드는 돈. 한 사람이 쓰는 돈이 모두 같다고 본 어림이다."""
    each = min(spend * rate // 100, cap)
    return {"each": each, "budget": each * people, "spend": spend * people, "ratio": spend / each if each else 0}


def lost_of(bus: list[dict]) -> list[tuple]:
    """한 번에 가는 버스가 없던 구간과 횟수"""
    return Counter((REGIONS[b["region"]], b["from"], b["to"]) for b in bus if not b["found"] and b["from"] not in HIDE and b["to"] not in HIDE).most_common()


def by_day(trips: list[dict], days: int, now: datetime) -> list[tuple]:
    """(날짜, 코스 수). 기록이 없는 날도 0으로 넣는다. 석 달이 넘으면 달마다 센다."""
    if not trips:
        return []
    first = min(t["at"][:10] for t in trips) if not days else f"{now - timedelta(days=days - 1):%Y-%m-%d}"
    start = datetime.strptime(first, "%Y-%m-%d")
    span = (datetime(now.year, now.month, now.day) - start).days + 1
    if span > 92:
        count = Counter(t["at"][:7] for t in trips)
        return sorted(count.items())
    count = Counter(t["at"][:10] for t in trips)
    return [(d, count[d]) for d in (f"{start + timedelta(days=i):%Y-%m-%d}" for i in range(span))]


def steps_of(trips: list[dict], region: str | None) -> list[tuple]:
    """코스에서 이어지는 두 곳을 모두 뽑는다."""
    out = []
    for t in trips:
        for d in t["days"]:
            if region and d["region"] != region:
                continue
            stops = [s for s in d["stops"] if s["name"] not in HIDE]
            out += [(a, b) for a, b in zip(stops, stops[1:]) if a["name"] != b["name"]]
    return out


def bars(counts: list[tuple[str, int]], label: str, unit: str = "건") -> None:
    if not counts:
        st.caption("아직 기록이 없어요")
        return
    df = pd.DataFrame(counts, columns=[label, unit])
    base = alt.Chart(df).encode(y=alt.Y(f"{label}:N", sort=None, title=None, axis=alt.Axis(labelLimit=230, labelColor=INK, labelFontSize=13, ticks=False, domain=False)), x=alt.X(f"{unit}:Q", title=None, axis=None, scale=alt.Scale(domainMax=max(v for _, v in counts) * 1.12)), tooltip=[label, unit])
    chart = base.mark_bar(color=BAR, cornerRadiusEnd=4, size=16) + base.mark_text(align="left", dx=5, color=INK, fontSize=13).encode(text=f"{unit}:Q")
    st.altair_chart(chart.properties(height=28 * len(df) + 8).configure_view(stroke=None), width="stretch")


def columns(counts: list[tuple[str, int]], label: str, unit: str) -> None:
    if not counts:
        st.caption("아직 기록이 없어요")
        return
    df = pd.DataFrame(counts, columns=[label, unit])
    long = len(df) > 14
    ticks = alt.Axis(labelAngle=0, labelColor=INK, labelFontSize=12, ticks=False, labelExpr="slice(datum.label, 5)" if long or "-" in counts[0][0][5:] else "datum.label", **({"values": [d for d, _ in counts[::-1][::max(1, len(df) // 7)]]} if long else {}))
    base = alt.Chart(df).encode(x=alt.X(f"{label}:O", sort=None, title=None, axis=ticks), y=alt.Y(f"{unit}:Q", title=None, axis=alt.Axis(tickMinStep=1, tickCount=4, labelColor=INK, gridColor="#E3EAE7", domain=False, ticks=False)), tooltip=[label, unit])
    chart = base.mark_bar(color=BAR, cornerRadiusEnd=4) + (alt.Chart(df).mark_text(opacity=0) if long else base.mark_text(dy=-8, color=INK, fontSize=13).encode(text=f"{unit}:Q"))
    st.altair_chart(chart.properties(height=220).configure_view(stroke=None), width="stretch")


def flow_map(pairs: list[tuple]) -> None:
    good = [(a, b) for a, b in pairs if a["lat"] and a["lng"] and b["lat"] and b["lng"]]
    if not good:
        st.caption("지도에 그릴 동선이 아직 없어요")
        return
    count, spot, where = Counter((a["name"], b["name"]) for a, b in good), Counter(), {}
    for a, b in good:
        where.setdefault(a["name"], [a["lng"], a["lat"]]); where.setdefault(b["name"], [b["lng"], b["lat"]])
        spot[a["name"]] += 1; spot[b["name"]] += 1
    top = max(count.values())
    lines = pd.DataFrame([{"a": where[a], "b": where[b], "w": 2 + 8 * n / top, "tip": f"{a} → {b}: {n}번"} for (a, b), n in count.most_common(150)])
    dots = pd.DataFrame([{"p": where[k], "r": 5 + 9 * (n / max(spot.values())) ** 0.5, "tip": f"{k}: 동선에 {n}번 나옴"} for k, n in spot.items()])
    lng, lat = sorted(p[0] for p in where.values()), sorted(p[1] for p in where.values())
    span = max(lng[-1] - lng[0], lat[-1] - lat[0], 0.004)
    zoom = next((z for z, s in ((14, .012), (13, .03), (12, .06), (11, .12), (10, .25), (9, .6)) if span < s), 8)
    st.pydeck_chart(pdk.Deck(map_style="light", initial_view_state=pdk.ViewState(latitude=(lat[0] + lat[-1]) / 2, longitude=(lng[0] + lng[-1]) / 2, zoom=zoom), tooltip={"text": "{tip}"}, layers=[
        pdk.Layer("LineLayer", lines, get_source_position="a", get_target_position="b", get_width="w", get_color=[36, 104, 200, 150], pickable=True),
        pdk.Layer("ScatterplotLayer", dots, get_position="p", get_radius="r", radius_units="'pixels'", get_fill_color=[29, 42, 68], get_line_color=[255, 255, 255], stroked=True, line_width_min_pixels=2, pickable=True)]), height=420)
    st.caption("굵은 선일수록 많이 이어진 동선이에요. 선은 두 곳을 곧게 이은 것이며 실제 도로 모양은 아니에요.")


def table(df: pd.DataFrame, height: int = 400) -> None:
    st.dataframe(df, hide_index=True, width="stretch", height=height)


def show(ask=None) -> None:
    st.markdown("<style>header[data-testid='stHeader'], footer { display: none; } h1 { font-size: 30px !important; } h2, h3 { font-size: 22px !important; } .block-container { max-width: 1120px; padding-top: 28px; }</style>", unsafe_allow_html=True)
    st.title("취향비빔 이용 분석")
    if not login():
        return
    sample = st.toggle("예시 기록으로 화면 보기", help="실제 이용 기록이 쌓이기 전에 화면 모양을 볼 때 켜세요.")
    rows, source = (example(), "example") if sample else visits.load()
    with st.container():  # 알림이 생겨도 아래 탭이 처음으로 돌아가지 않게 자리를 묶는다.
        if sample:
            st.warning("지금 보이는 숫자는 모두 지어낸 예시예요. 실제 이용 기록이 아니니 발표나 보고에 쓰지 마세요.")
        elif source == "file":
            st.info("기록을 앱 안의 파일에만 저장하고 있어요. 앱이 다시 켜지면 지워지니 엑셀 보고서로 받아 두거나 외부 저장소를 연결하세요.")
        elif source == "broken":
            st.error("외부 저장소에서 읽지 못해 앱 안의 파일을 보여 드려요. Secrets 의 SUPABASE_URL, SUPABASE_KEY 와 visits 표를 확인하세요. 무료 저장소는 일주일쯤 쓰지 않으면 멈춥니다.")
        if visits.shared()["failed"] and not sample:
            st.error(f"외부 저장소에 적지 못한 기록이 있어요 ({visits.shared()['failed']}).")

    a, b = st.columns(2)
    term = a.selectbox("기간", ["최근 7일", "최근 30일", "최근 90일", "전체"], index=1)
    days = {"최근 7일": 7, "최근 30일": 30, "최근 90일": 90, "전체": 0}[term]
    region = b.selectbox("지역", [None, *REGIONS], format_func=lambda k: REGIONS[k] if k else "전북 전체")
    since = (datetime.now(KST) - timedelta(days=days)).isoformat() if days else ""
    whole = [r for r in rows if isinstance(r, dict) and r.get("region") in REGIONS]
    now = datetime.now(KST).replace(tzinfo=None)

    def pick(rows):
        trips, moves, uses = split(rows)
        if region:
            trips = [t for t in trips if any(d["region"] == region for d in t["days"])]
            moves, uses = [m for m in moves if m["region"] == region], [u for u in uses if u["region"] == region]
        return trips, moves, uses, {k: [r for r in v if not region or r["region"] == region] for k, v in extra(rows).items()}

    rows = [r for r in whole if str(r.get("at", "")) >= since]
    everyone = split(rows)[0]
    trips, moves, uses, more = pick(rows)
    past = []
    if days:  # 바로 앞 같은 길이의 기간과 견준다. 그때 기록이 있을 때만 보여 준다.
        before = (datetime.now(KST) - timedelta(days=days * 2)).isoformat()
        past = pick([r for r in whole if before <= str(r.get("at", "")) < since])[0]

    n, money = len(trips), [t["budget"] for t in trips if t.get("budget")]
    looked = {m["trip"] for m in moves}
    c = st.columns(5)
    c[0].metric("만든 코스", f"{n:,}개", f"{n - len(past):+,}개 (앞 기간보다)" if past else None)
    c[1].metric("하룻밤 이상", f"{sum(t['stay'] > 1 for t in trips) / n:.0%}" if n else "-")
    c[2].metric("하루 예산 가운데값", f"{median(money):,.0f}원" if money else "-")
    c[3].metric("길 찾기까지 본 코스", f"{sum(t['trip'] in looked for t in trips) / n:.0%}" if n else "-", help="코스를 만든 뒤 지도에서 이동 방법까지 눌러 본 비율이에요.")
    c[4].metric("휠체어·유모차 동행", f"{sum(t['easy'] for t in trips) / n:.0%}" if n else "-")

    pairs, lost = steps_of(trips, region), lost_of(more["bus"])
    places = Counter(s["name"] for t in trips for d in t["days"] if not region or d["region"] == region for s in d["stops"] if s["name"] not in HIDE).most_common()
    area, daily = REGIONS[region] if region else "전북 전체", by_day(trips, days, now)
    span = f"{now - timedelta(days=days):%Y-%m-%d} ~ {now:%Y-%m-%d} ({term})" if days else f"{min((t['at'][:10] for t in trips), default=f'{now:%Y-%m-%d}')} ~ {now:%Y-%m-%d} (전체)"
    st.download_button("엑셀 보고서 받기", report.build(trips, moves, uses, pairs, places, span, area, now, sample, more, daily, lost, pay_of(more["pay"])) if n else b"", f"{'예시_' if sample else ''}취향비빔_이용분석_{area.replace(' ', '')}_{now:%Y%m%d}.xlsx",
                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", type="primary", icon=":material/download:", disabled=not n, on_click="ignore", help="지금 고른 기간과 지역으로 만들어요. 요약, 지역, 날짜와 취향, 동선, 교통, 지역화폐, 코스 목록, 정책 참고가 들어 있어요.")
    with st.container():
        if not n:
            st.caption("이 기간에 만든 코스가 없어 보고서를 만들 수 없어요.")

    look, flow, ride, coin, listing, plan, care = st.tabs(["한눈에 보기", "관광 동선", "교통", "지역화폐", "코스 목록", "정책 참고", "운영"])
    with look:
        st.markdown("**날짜별 만든 코스**" if not daily or len(daily[0][0]) > 7 else "**달마다 만든 코스**")
        columns(daily, "날짜", "코스")
        left, right = st.columns(2)
        with left:
            st.markdown("**가장 먼저 고른 취향**")
            bars([(CATS[k], v) for k, v in Counter(t["like"][0] for t in trips if t["like"]).most_common()], "취향", "개")
        with right:
            st.markdown("**많이 쓴 기능**")
            bars([(USES[k], v) for k, v in Counter(u["what"] for u in uses if u["what"] != "start").most_common()], "기능", "번")
        st.markdown("**여행을 떠나는 요일**")
        week = Counter(datetime.strptime(t["date"], "%Y-%m-%d").weekday() for t in trips if real_day(t.get("date")))
        columns([(WEEK[i], week[i]) for i in range(7)] if week else [], "요일", "코스")
        st.markdown("**지역별 이용**")
        table(pd.DataFrame([{"지역": name, "출발한 코스": len(mine := [t for t in everyone if t["region"] == k]), "옆 동네로 들름": sum(t.get("near") == k for t in everyone), "하룻밤 이상": sum(t["stay"] > 1 for t in mine), "휠체어·유모차": sum(t["easy"] for t in mine),
                             "하루 예산 평균": f"{round(sum(m) / len(m)):,}" if (m := [t["budget"] for t in mine if t.get("budget")]) else "-"} for k, name in REGIONS.items()]).sort_values("출발한 코스", ascending=False), 530)
    with flow:
        flow_map(pairs)
        left, right = st.columns(2)
        with left:
            st.markdown("**많이 이어진 동선**")
            bars(Counter(f"{x['name']} → {y['name']}" for x, y in pairs).most_common(10), "동선", "번")
        with right:
            st.markdown("**코스에 많이 담긴 곳**")
            bars(places[:10], "장소", "번")
    with ride:
        left, right = st.columns(2)
        with left:
            st.markdown("**어디에서 오나**")
            bars([(ORIGINS[k], v) for k, v in Counter(r["from"] for r in more["reach"]).most_common()], "출발지", "번")
        with right:
            st.markdown("**타고 오려고 고른 차**")
            bars([(RIDES[k], v) for k, v in Counter(r["kind"] for r in more["ride"]).most_common()], "차", "번")
        left, right = st.columns(2)
        with left:
            st.markdown("**전북에 도착하는 시각**")
            hours = Counter(r["hour"] for r in more["ride"])
            columns([(f"{h}시", hours[h]) for h in range(min(hours), max(hours) + 1)] if hours else [], "시각", "번")
        with right:
            st.markdown("**길 찾기에서 본 이동 방법**")
            bars([(MODES[k], v) for k, v in Counter(m["mode"] for m in moves).most_common()], "방법", "번")
        st.markdown("**시내버스가 한 번에 가지 않는 구간**")
        if more["bus"]:
            miss = sum(not b["found"] for b in more["bus"])
            st.write(f"시내버스를 {len(more['bus']):,}번 찾았고, 그중 {miss:,}번({miss / len(more['bus']):.0%})은 한 번에 가는 버스가 없었어요.")
        if lost:
            table(pd.DataFrame([(*k, v) for k, v in lost[:100]], columns=["지역", "출발", "도착", "못 찾은 횟수"]), min(400, 40 + 35 * len(lost)))
        else:
            st.caption("아직 기록이 없어요")
        blocked = Counter((REGIONS[r["region"]], ORIGINS[r["from"]]) for r in more["reach"] if not r["direct"]).most_common()
        if blocked:
            st.markdown("**바로 오는 기차나 버스가 없던 곳**")
            table(pd.DataFrame([(*k, v) for k, v in blocked], columns=["가려던 지역", "출발지", "횟수"]), min(400, 40 + 35 * len(blocked)))
        st.caption("공공 시간표와 노선 자료에서 찾지 못한 횟수예요. 자료에 빠진 노선도 있으니, 실제로 버스가 없는지는 따로 확인하세요.")
    with coin:
        currency(more, n, money)
    with listing:
        table(pd.DataFrame([{"만든 때": t["at"][:16].replace("T", " "), "지역": REGIONS[t["region"]], "여행 날짜": t.get("date") or "", "기간": STAY[t["stay"]], "하루 예산(원)": t.get("budget"), "취향 순서": ", ".join(CATS[k] for k in t["like"]), "휠체어·유모차": "예" if t["easy"] else "",
                             "코스": " / ".join(f"{i + 1}일 {REGIONS[d['region']]}: " + " → ".join(s["name"] for s in d["stops"]) for i, d in enumerate(t["days"]))} for t in sorted(trips, key=lambda t: t["at"], reverse=True)[:500]], columns=["만든 때", "지역", "여행 날짜", "기간", "하루 예산(원)", "취향 순서", "휠체어·유모차", "코스"]))
        with st.expander("이동 구간 전체 보기"):
            table(pd.DataFrame([{"출발": x, "도착": y, "횟수": v} for (x, y), v in Counter((x["name"], y["name"]) for x, y in pairs).most_common()], columns=["출발", "도착", "횟수"]))
    with plan:
        tips = policy.ideas(trips, moves, uses, pairs, more)
        for name, why, todo in tips:
            st.markdown(f"**{name}**  \n{why}  \n{todo}")
        st.caption(policy.NOTE if tips else f"코스 기록이 {policy.ENOUGH}개가 되면 나와요. 지금은 {n}개예요.")
    with care:
        upkeep(ask, whole, sample, source)
    st.caption("이용자가 앱에서 만든 코스와 길 찾기 기록이에요. 실제로 다녀간 위치를 추적한 자료가 아니며, 이름, 연락처, 현재 위치는 모으지 않아요. 통계에 보태지 않기로 한 이용자는 빠져 있어요.")
    if st.button("나가기"):
        st.session_state.pop("admin", None)
        st.rerun()


def currency(more: dict, n: int, money: list[int]) -> None:
    """지역화폐: 쓸 수 있는 곳의 비중, 가맹을 권할 곳, 도장, 여행비 환급 예산 어림"""
    total, gap = pay_of(more["pay"])
    c = st.columns(3)
    c[0].metric("지역화폐 되는 가게", f"{total['ok'] / total['all']:.0%}" if total["all"] else "-", help="코스에 담긴 음식점과 상점 가운데 가맹점 목록에서 찾은 비율이에요.")
    c[1].metric("쓸 수 있는 예산", f"{total['ok_won']:,}원" if total["all"] else "-", help="이용자가 나눠 둔 예산이에요. 실제로 쓴 돈이 아니에요.")
    c[2].metric("고명 도장", f"{len(more['stamp']):,}개", help="이용자가 지역화폐를 썼다고 직접 누른 횟수예요. 결제를 확인한 값이 아니에요.")
    st.markdown("**가맹을 권할 만한 곳**")
    if gap:
        table(pd.DataFrame([{"지역": REGIONS[g["region"]], "가게": g["name"], "담긴 코스": g["count"], "나눠 둔 예산(원)": g["won"]} for g in gap[:200]]), min(400, 40 + 35 * len(gap)))
    else:
        st.caption("아직 기록이 없어요")
    st.caption("코스에 담겼지만 가맹점 목록에서 찾지 못한 음식점과 상점이에요. 이름이나 주소가 다르게 적혀 못 찾았거나, 매출이 커서 가맹할 수 없는 곳도 있으니 시군에서 먼저 확인하세요. 시장은 가게마다 달라 뺐어요.")
    left, right = st.columns(2)
    with left:
        st.markdown("**시군별 지역화폐 되는 가게 비율**")
        rows = sorted(((REGIONS[k], ok / a, a) for k, (a, ok) in total["region"].items()), key=lambda x: x[1])
        if rows:
            table(pd.DataFrame([{"지역": r, "비율": f"{v:.0%}", "살펴본 가게": a} for r, v, a in rows]), min(400, 40 + 35 * len(rows)))
        else:
            st.caption("아직 기록이 없어요")
    with right:
        st.markdown("**고명 도장을 찍은 시군**")
        bars([(REGIONS[k], v) for k, v in Counter(s["region"] for s in more["stamp"]).most_common()], "지역", "개")
    st.markdown("**여행비 환급을 한다면**")
    st.write("쓴 돈의 일부를 지역화폐로 돌려줄 때 필요한 예산을 어림해요. 숫자를 바꿔 보세요.")
    a, b, c, d = st.columns(4)
    people = a.number_input("참여 인원(명)", 10, 1_000_000, 1000, 100)
    spend = b.number_input("한 사람이 쓰는 돈(원)", 10_000, 2_000_000, max(10_000, int(median(money))) if money else 100_000, 10_000)
    rate = c.number_input("돌려주는 비율(%)", 5, 100, 50, 5)
    cap = d.number_input("한 사람 한도(원)", 10_000, 500_000, 100_000, 10_000)
    x = refund_plan(int(people), int(spend), int(rate), int(cap))
    st.write(f"한 사람에게 **{x['each']:,}원**, 모두 **{x['budget']:,}원**이 필요해요. 이 인원이 쓰는 돈은 **{x['spend']:,}원**으로, 돌려주는 돈의 {x['ratio']:.1f}배예요.")
    st.caption("운영비는 뺐고, 환급이 없어도 왔을 사람의 소비까지 들어 있어 늘어난 소비로 보면 안 돼요. 참고: 고창군은 2026년 8월 26일까지 정산을 마친 6,400여 명에게 약 5억 3천만 원을 지급했다고 밝혔어요.")


def real_day(v) -> bool:
    try:
        return bool(datetime.strptime(v, "%Y-%m-%d"))
    except (TypeError, ValueError):
        return False


def upkeep(ask, rows: list[dict], sample: bool, source: str) -> None:
    """오늘 자료 사용량, 연결 점검, 기록 백업"""
    st.markdown("**오늘 쓴 자료 횟수**")
    got = ask("/api/usage") if ask else {"ok": False}
    if got["ok"]:
        items = sorted(got["body"]["items"], key=lambda x: -x["used"] / max(1, x["limit"]))
        near = [x["name"] for x in items if x["used"] >= x["limit"] * 0.8]
        if near:
            st.warning(f"오늘 한도의 80%를 넘었어요: {', '.join(near)}. 한도를 다 쓰면 내일까지 그 기능이 쉬어요.")
        st.dataframe(pd.DataFrame([{"자료": x["name"], "오늘 쓴 횟수": x["used"], "하루 한도": x["limit"], "쓴 비율": min(1.0, x["used"] / max(1, x["limit"]))} for x in items]), hide_index=True, width="stretch", height=430, column_config={"쓴 비율": st.column_config.ProgressColumn(format="percent", min_value=0, max_value=1)})
        st.caption("한도는 무료로 쓸 수 있는 양보다 조금 낮게 정해 두었어요. 서버가 새로 켜지면 0부터 다시 셀 수 있어요.")
    else:
        st.caption("앱 서버가 답하지 않아 사용량을 볼 수 없어요.")
    if ask and st.button("연결 점검하기", help="공공데이터에 하나씩 물어봐요. 결과는 10분 동안 같아요."):
        with st.spinner("하나씩 물어보고 있어요"):
            st.session_state["checked"] = ask("/api/check")
    if checked := st.session_state.get("checked"):
        if checked["ok"]:
            body = checked["body"]
            st.caption(f"{datetime.fromtimestamp(body['at'] / 1000, KST):%H:%M}에 확인했어요.")
            table(pd.DataFrame([{"상태": "연결됨" if x["ok"] else "연결 안 됨", "자료": x["name"], "내용": x["detail"], "저장해 둔 자료": x["saved"] or ""} for x in sorted(body["items"], key=lambda x: x["ok"])]), 430)
        else:
            st.error("점검하지 못했어요. 잠시 뒤 다시 눌러 주세요.")
    st.markdown("**기록 백업과 되살리기**")
    st.write("기록을 외부 저장소에 보관하고 있어요. 무료 저장소는 자동 백업이 없으니 중요한 날에는 백업 파일도 받아 두세요." if source == "store" else "앱이 다시 켜지면 기록이 지워질 수 있어요. 가끔 백업 파일을 받아 두면, 지워진 뒤에 그 파일로 되살릴 수 있어요.")
    if sample:
        st.caption("예시 기록을 보는 동안에는 쓸 수 없어요.")
        return
    if source == "store" and (old := visits.left_behind(rows)):
        st.info(f"앱 안에만 남아 있는 기록이 {len(old):,}건 있어요. 외부 저장소로 옮겨 두세요.")
        if st.button("외부 저장소로 옮기기"):
            try:
                st.session_state["restored"] = f"{visits.restore(visits.dump(old), False)[0]:,}건을 외부 저장소로 옮겼어요."
            except (OSError, ValueError):
                st.session_state["restored"] = "외부 저장소에 적지 못했어요. 잠시 뒤 다시 해 주세요."
            st.rerun()
    st.download_button(f"백업 파일 받기 ({len(rows):,}건)", visits.dump(rows), f"취향비빔_기록백업_{datetime.now(KST):%Y%m%d_%H%M}.jsonl", "application/x-ndjson", disabled=not rows, on_click="ignore")
    file = st.file_uploader("백업 파일로 되살리기", type=["jsonl"], max_upload_size=20)
    if file and st.button("되살리기"):
        try:
            added, bad = visits.restore(file.getvalue())
            st.session_state["restored"] = f"{added:,}건을 되살렸어요. 이미 있는 기록은 건너뛰었어요." + (f" 읽을 수 없는 {bad:,}줄은 뺐어요." if bad else "")
        except (OSError, ValueError):
            st.session_state["restored"] = "되살리는 중에 저장하지 못한 기록이 있어요. 외부 저장소 연결을 확인하고 다시 해 주세요."
        st.rerun()
    if said := st.session_state.pop("restored", None):
        st.success(said)
