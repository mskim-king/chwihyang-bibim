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
from visits import CATS, KST, MODES, REGIONS, USES

INK, BAR = "#1D2A44", "#2468C8"
STAY = {1: "당일", 2: "1박 2일", 3: "2박 3일"}
HIDE = {"지금 있는 곳", "직접 넣은 곳"}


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
        rows.append({"type": "use", "region": region, "what": pick.choice(list(USES)), "at": at})
    return rows


def split(rows: list[dict]) -> tuple[list, list, list]:
    """같은 여행은 마지막 코스 하나만 센다."""
    trips = {}
    for r in sorted((r for r in rows if r.get("type") == "trip"), key=lambda r: r["at"]):
        trips[r["trip"]] = r
    moves = list({(r["trip"], r["from"], r["to"], r["mode"]): r for r in rows if r.get("type") == "move"}.values())
    return list(trips.values()), moves, [r for r in rows if r.get("type") == "use"]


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


def show() -> None:
    st.markdown("<style>header[data-testid='stHeader'], footer { display: none; } h1 { font-size: 30px !important; } h2, h3 { font-size: 22px !important; } .block-container { max-width: 1120px; padding-top: 28px; }</style>", unsafe_allow_html=True)
    st.title("취향비빔 이용 분석")
    if not login():
        return
    sample = st.toggle("예시 기록으로 화면 보기", help="실제 이용 기록이 쌓이기 전에 화면 모양을 볼 때 켜세요.")
    rows, source = (example(), "example") if sample else visits.load()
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
    rows = [r for r in rows if isinstance(r, dict) and r.get("region") in REGIONS and str(r.get("at", "")) >= since]
    trips, moves, uses = split(rows)
    everyone = trips
    if region:
        trips = [t for t in trips if any(d["region"] == region for d in t["days"])]
        moves = [m for m in moves if m["region"] == region]
        uses = [u for u in uses if u["region"] == region]

    n, money = len(trips), [t["budget"] for t in trips if t.get("budget")]
    c = st.columns(4)
    c[0].metric("만든 코스", f"{n:,}개")
    c[1].metric("하룻밤 이상", f"{sum(t['stay'] > 1 for t in trips) / n:.0%}" if n else "-")
    c[2].metric("하루 예산 가운데값", f"{median(money):,.0f}원" if money else "-")
    c[3].metric("휠체어·유모차 동행", f"{sum(t['easy'] for t in trips) / n:.0%}" if n else "-")

    pairs = steps_of(trips, region)
    places = Counter(s["name"] for t in trips for d in t["days"] if not region or d["region"] == region for s in d["stops"] if s["name"] not in HIDE).most_common()
    now, area = datetime.now(KST).replace(tzinfo=None), REGIONS[region] if region else "전북 전체"
    span = f"{now - timedelta(days=days):%Y-%m-%d} ~ {now:%Y-%m-%d} ({term})" if days else f"{min((t['at'][:10] for t in trips), default=f'{now:%Y-%m-%d}')} ~ {now:%Y-%m-%d} (전체)"
    st.download_button("엑셀 보고서 받기", report.build(trips, moves, uses, pairs, places, span, area, now, sample) if n else b"", f"{'예시_' if sample else ''}취향비빔_이용분석_{area.replace(' ', '')}_{now:%Y%m%d}.xlsx",
                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", type="primary", icon=":material/download:", disabled=not n, on_click="ignore", help="지금 고른 기간과 지역으로 만들어요. 요약, 지역별 이용, 관광 동선, 이동 방법, 코스 목록이 들어 있어요.")
    if not n:
        st.caption("이 기간에 만든 코스가 없어 보고서를 만들 수 없어요.")

    st.subheader("지역별 이용")
    table(pd.DataFrame([{"지역": name, "출발한 코스": len(mine := [t for t in everyone if t["region"] == k]), "옆 동네로 들름": sum(t.get("near") == k for t in everyone), "하룻밤 이상": sum(t["stay"] > 1 for t in mine), "휠체어·유모차": sum(t["easy"] for t in mine),
                         "하루 예산 평균": f"{round(sum(t['budget'] or 0 for t in mine) / len(mine)):,}" if mine else "-"} for k, name in REGIONS.items()]).sort_values("출발한 코스", ascending=False), 530)

    st.subheader("관광 동선")
    flow_map(pairs)
    left, right = st.columns(2)
    with left:
        st.markdown("**많이 이어진 동선**")
        bars(Counter(f"{x['name']} → {y['name']}" for x, y in pairs).most_common(10), "동선", "번")
    with right:
        st.markdown("**코스에 많이 담긴 곳**")
        bars(places[:10], "장소", "번")
    left, right = st.columns(2)
    with left:
        st.markdown("**길 찾기에서 본 이동 방법**")
        bars([(MODES[k], v) for k, v in Counter(m["mode"] for m in moves).most_common()], "방법", "번")
    with right:
        st.markdown("**많이 쓴 기능**")
        bars([(USES[k], v) for k, v in Counter(u["what"] for u in uses if u["what"] != "start").most_common()], "기능", "번")

    st.subheader("정책에 참고할 점")
    tips = policy.ideas(trips, moves, uses, pairs)
    for name, why, todo in tips:
        st.markdown(f"**{name}**  \n{why}  \n{todo}")
    st.caption(policy.NOTE if tips else f"코스 기록이 {policy.ENOUGH}개가 되면 나와요. 지금은 {n}개예요.")

    st.subheader("관광 코스 목록")
    table(pd.DataFrame([{"만든 때": t["at"][:16].replace("T", " "), "지역": REGIONS[t["region"]], "여행 날짜": t.get("date") or "", "기간": STAY[t["stay"]], "하루 예산(원)": t.get("budget"), "취향 순서": ", ".join(CATS[k] for k in t["like"]), "휠체어·유모차": "예" if t["easy"] else "",
                         "코스": " / ".join(f"{i + 1}일 {REGIONS[d['region']]}: " + " → ".join(s["name"] for s in d["stops"]) for i, d in enumerate(t["days"]))} for t in sorted(trips, key=lambda t: t["at"], reverse=True)[:500]], columns=["만든 때", "지역", "여행 날짜", "기간", "하루 예산(원)", "취향 순서", "휠체어·유모차", "코스"]))
    with st.expander("이동 구간 전체 보기"):
        table(pd.DataFrame([{"출발": x, "도착": y, "횟수": v} for (x, y), v in Counter((x["name"], y["name"]) for x, y in pairs).most_common()], columns=["출발", "도착", "횟수"]))
    st.caption("이용자가 앱에서 만든 코스와 길 찾기 기록이에요. 실제로 다녀간 위치를 추적한 자료가 아니며, 이름, 연락처, 현재 위치는 모으지 않아요. 통계에 보태지 않기로 한 이용자는 빠져 있어요.")
    if st.button("나가기"):
        st.session_state.pop("admin", None)
        st.rerun()
