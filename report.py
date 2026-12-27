"""관리자 화면의 기록을 서식이 들어간 엑셀 보고서로 만든다.

숫자는 가능한 한 '코스 목록' 시트를 세는 수식이다. 휴대폰 미리보기에서도 보이도록 계산한 값도 함께 적는다.
"""
import io
from collections import Counter
from datetime import datetime
from statistics import mean, median

import xlsxwriter

import policy
from visits import CATS, MODES, ORIGINS, REGIONS, RIDES, USES

INK, RED, BLUE, YOLK, MINT, LINE, SOFT = "#1D2A44", "#D9381E", "#2468C8", "#FFF0C6", "#EAF4F0", "#C5D2CC", "#4A5670"
STAY = {1: "당일", 2: "1박 2일", 3: "2박 3일"}
FONT = "맑은 고딕"
FEW = 30  # 이보다 적으면 경향으로 보기 어렵다고 알린다.


def build(trips: list[dict], moves: list[dict], uses: list[dict], pairs: list[tuple], places: list[tuple], period: str, area: str, now: datetime, sample: bool = False, more: dict | None = None, daily: list[tuple] = (), lost: list[tuple] = (), pay: tuple | None = None) -> bytes:
    out = io.BytesIO()
    # 이용자가 적은 글이 수식이나 링크로 바뀌지 않게 한다.
    book = xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False, "default_format_properties": {"font_name": FONT, "font_size": 10, "valign": "vcenter", "font_color": INK}})
    book.set_properties({"title": "취향비빔 이용 분석 보고서", "subject": f"{area}, {period}"})
    book.set_calc_mode("auto")
    F = lambda **k: book.add_format({"font_name": FONT, "font_size": 10, "valign": "vcenter", "font_color": INK, **k})
    cell = dict(border=1, border_color=LINE)
    title, sub = F(font_size=20, bold=True, font_color="#FFFFFF", bg_color=INK, indent=1), F(font_color="#FFFFFF", bg_color=INK, indent=1)
    warn, h2, note = F(bold=True, font_color="#FFFFFF", bg_color=RED, indent=1), F(font_size=13, bold=True, bottom=2, bottom_color=RED), F(font_color=SOFT, text_wrap=True, valign="top")
    head = F(bold=True, font_color="#FFFFFF", bg_color=INK, align="center", text_wrap=True, **cell)
    kinds = {"text": {"indent": 1}, "wrap": {"text_wrap": True, "indent": 1}, "center": {"align": "center"}, "int": {"num_format": "#,##0", "align": "right", "indent": 1}, "won": {"num_format": '#,##0"원"', "align": "right", "indent": 1}, "pct": {"num_format": "0.0%", "align": "right", "indent": 1}, "time": {"num_format": "yyyy-mm-dd hh:mm", "align": "center"}, "day": {"num_format": "yyyy-mm-dd", "align": "center"}}
    style = {(k, odd): F(**cell, **v, **({"bg_color": MINT} if odd else {})) for k, v in kinds.items() for odd in (0, 1)}
    total = {k: F(bold=True, bg_color=YOLK, **cell, **v) for k, v in kinds.items()}
    n, more = len(trips), more or {"reach": [], "ride": [], "bus": [], "pay": [], "stamp": []}

    def sheet(name: str, widths: list[float], heading: str, wide: bool = False):
        s, last = book.add_worksheet(name), len(widths) - 1
        s.hide_gridlines(2); s.set_tab_color(RED if name == "요약" else INK)
        for i, w in enumerate(widths):
            s.set_column(i, i, w)
        s.set_row(0, 38); s.set_row(1, 22); s.set_row(2, 22 if sample else 8)
        s.merge_range(0, 0, 0, last, heading, title)
        s.merge_range(1, 0, 1, last, f"{area}  |  {period}  |  {now:%Y-%m-%d %H:%M} 만듦", sub)
        if sample:
            s.merge_range(2, 0, 2, last, "예시 기록으로 만든 파일입니다. 실제 이용 기록이 아닙니다.", warn)
        s.set_paper(9); s.fit_to_pages(1, 0); s.set_margins(0.5, 0.5, 0.6, 0.6)
        if wide:
            s.set_landscape()
        s.set_footer("&L취향비빔 이용 분석 보고서&R&P / &N")
        return s

    def grid(s, row: int, col: int, heads: list[tuple[str, str]], rows: list[list]) -> int:
        """표를 적고 마지막 다음 줄 번호를 돌려준다. 값이 (수식, 결과)이면 수식으로 적는다."""
        s.set_row(row, 30)
        for c, (text, _) in enumerate(heads):
            s.write_string(row, col + c, text, head)
        for r, line in enumerate(rows, row + 1):
            for c, v in enumerate(line):
                f = style[heads[c][1], (r - row - 1) % 2]
                put(s, r, col + c, v, f)
        if not rows:
            s.merge_range(row + 1, col, row + 1, col + len(heads) - 1, "아직 기록이 없습니다", style["center", 0]) if len(heads) > 1 else s.write_string(row + 1, col, "아직 기록이 없습니다", style["center", 0])
        return row + 1 + max(1, len(rows))

    def put(s, r, c, v, f):
        if isinstance(v, tuple):
            s.write_formula(r, c, v[0], f, v[1])
        elif isinstance(v, datetime):
            s.write_datetime(r, c, v, f)
        elif isinstance(v, (int, float)):
            s.write_number(r, c, v, f)
        elif v:
            s.write_string(r, c, str(v), f)
        else:
            s.write_blank(r, c, None, f)

    first = sheet("요약", [15] * 8, "취향비빔 이용 분석 보고서")
    area_sheet = sheet("지역별 이용", [12, 13, 11, 14, 13, 13, 14, 16], "지역별 이용")
    flow = sheet("관광 동선", [7, 26, 26, 10, 10, 3, 7, 30, 10], "관광 동선", wide=True)
    ways = sheet("이동과 기능", [24, 12, 12, 4, 24, 12, 12], "이동 방법과 쓴 기능")
    when_sheet = sheet("날짜와 취향", [16, 12, 4, 20, 12, 12, 4, 12, 12], "날짜별 이용과 취향")
    entry = sheet("교통", [18, 24, 24, 12, 4, 18, 12, 12], "오는 길과 시내버스", wide=True)
    coin = sheet("지역화폐", [12, 30, 12, 18, 4, 14, 14, 14, 12], "지역화폐를 쓸 수 있는 곳", wide=True)
    course = sheet("코스 목록", [7, 17, 10, 10, 13, 10, 13, 20, 12, 36, 36, 36], "관광 코스 목록", wide=True)
    plan = sheet("정책 참고", [22, 48, 48], "정책에 참고할 점", wide=True)
    guide = sheet("읽는 법", [22, 74], "이 보고서를 읽는 법")

    # ---- 코스 목록: 다른 시트의 수식이 세는 원본 ----
    TOP = 4
    lines = []
    for i, t in enumerate(sorted(trips, key=lambda t: t["at"], reverse=True), 1):
        days = [f"{REGIONS[d['region']]}: " + " → ".join(s["name"] for s in d["stops"]) if d["stops"] else "" for d in t["days"]] + [""] * 3
        lines.append([i, when(t["at"][:16], "%Y-%m-%dT%H:%M"), REGIONS[t["region"]], REGIONS.get(t.get("near") or "", ""), when(t.get("date"), "%Y-%m-%d"), STAY[t["stay"]], t.get("budget") or "", ", ".join(CATS[k] for k in t["like"]), "예" if t["easy"] else "", *days[:3]])
    end = grid(course, TOP, 0, [("번호", "center"), ("만든 때", "time"), ("출발 지역", "center"), ("옆 동네", "center"), ("여행 날짜", "day"), ("기간", "center"), ("하루 예산", "won"), ("취향 순서", "wrap"), ("휠체어·유모차", "center"), ("첫째 날", "wrap"), ("둘째 날", "wrap"), ("셋째 날", "wrap")], lines)
    for r, line in enumerate(lines, TOP + 1):
        course.set_row(r, 16 * max(1, *(-(-wide_of(x) // 38) for x in line[9:]), -(-wide_of(line[7]) // 20)) + 4)
    course.freeze_panes(TOP + 1, 3); course.repeat_rows(TOP)
    if lines:
        course.autofilter(TOP, 0, end - 1, 11)
    rng = lambda c: f"'코스 목록'!${c}${TOP + 2}:${c}${max(end, TOP + 2)}"

    # ---- 지역별 이용 ----
    def region_row(name, r):
        mine = [t for t in trips if REGIONS[t["region"]] == name]
        k, night, money = len(mine), sum(t["stay"] > 1 for t in mine), [t["budget"] for t in mine if t.get("budget")]
        a = f"$A{r}"
        return [name, (f"=COUNTIF({rng('C')},{a})", k), (f"=IF($B${tot}=0,0,B{r}/$B${tot})", k / n if n else 0), (f"=COUNTIF({rng('D')},{a})", sum(REGIONS.get(t.get("near") or "") == name for t in trips)),
                (f'=COUNTIFS({rng("C")},{a},{rng("F")},"*박*")', night), (f"=IF(B{r}=0,0,E{r}/B{r})", night / k if k else 0), (f'=COUNTIFS({rng("C")},{a},{rng("I")},"예")', sum(t["easy"] for t in mine)),
                (f'=IFERROR(AVERAGEIFS({rng("G")},{rng("C")},{a}),"-")', mean(money) if money else "-")]
    count = Counter(REGIONS[t["region"]] for t in trips)
    names = sorted(REGIONS.values(), key=lambda x: -count[x])
    a0, tot = TOP + 2, TOP + 2 + len(names)
    grid(area_sheet, TOP, 0, [("지역", "center"), ("출발한 코스", "int"), ("비중", "pct"), ("옆 동네로 들름", "int"), ("하룻밤 이상", "int"), ("하룻밤 비율", "pct"), ("휠체어·유모차", "int"), ("하루 예산 평균", "won")], [region_row(x, a0 + i) for i, x in enumerate(names)])
    money = [t["budget"] for t in trips if t.get("budget")]
    nights, easy = sum(t["stay"] > 1 for t in trips), sum(t["easy"] for t in trips)
    s_ = lambda c, v: (f"=SUM({c}{a0}:{c}{tot - 1})", v)
    for c, (v, k) in enumerate([("전북 전체", "center"), (s_("B", n), "int"), (s_("C", 1 if n else 0), "pct"), (s_("D", sum(bool(t.get("near")) for t in trips)), "int"), (s_("E", nights), "int"), (f"=IF(B{tot}=0,0,E{tot}/B{tot})", "pct"), (s_("G", easy), "int"), ((f'=IFERROR(AVERAGE({rng("G")}),"-")', mean(money) if money else "-"), "won")]):
        put(area_sheet, tot - 1, c, (v, nights / n if n else 0) if c == 5 else v, total[k])
    area_sheet.conditional_format(a0 - 1, 1, tot - 2, 1, {"type": "data_bar", "bar_color": "#9DBFEA", "bar_solid": True, "min_type": "num", "min_value": 0})
    area_sheet.set_row(tot, 8)
    area_sheet.merge_range(tot + 1, 0, tot + 1, 7, "'옆 동네로 들름'은 2박 3일 코스의 셋째 날에 들른 횟수입니다." + ("" if area == "전북 전체" else f" {area}이 들어간 코스만 셌습니다."), note)

    # ---- 관광 동선 ----
    order = Counter((x["name"], y["name"]) for x, y in pairs).most_common()
    f0, fe = TOP + 3, TOP + 2 + len(order)
    flow.merge_range(TOP, 0, TOP, 4, "이어진 동선", h2); flow.merge_range(TOP, 6, TOP, 8, "코스에 담긴 곳", h2)
    grid(flow, TOP + 1, 0, [("순위", "center"), ("출발", "text"), ("도착", "text"), ("횟수", "int"), ("비중", "pct")], [[i + 1, x, y, v, (f"=D{f0 + i}/SUM($D${f0}:$D${fe})", v / len(pairs))] for i, ((x, y), v) in enumerate(order)])
    grid(flow, TOP + 1, 6, [("순위", "center"), ("장소", "text"), ("횟수", "int")], [[i, x, v] for i, (x, v) in enumerate(places, 1)])
    flow.set_column(10, 10, 30, None, {"hidden": True})  # 요약 차트에 쓸 이름. 화면에서는 숨긴다.
    for i, ((x, y), _) in enumerate(order[:8]):
        flow.write_string(f0 - 1 + i, 10, f"{x} → {y}")
    for c, k in ((3, len(order)), (8, len(places))):
        if k:
            flow.conditional_format(f0 - 1, c, f0 + k - 2, c, {"type": "data_bar", "bar_color": "#9DBFEA", "bar_solid": True, "min_type": "num", "min_value": 0})
    flow.freeze_panes(TOP + 2, 0); flow.repeat_rows(TOP + 1)

    # ---- 이동과 기능 ----
    way = [(MODES[k], v) for k, v in Counter(m["mode"] for m in moves).most_common()]
    use = [(USES[k], v) for k, v in Counter(u["what"] for u in uses if u["what"] != "start").most_common()]
    for col, name, data in ((0, "길 찾기에서 본 이동 방법", way), (4, "많이 쓴 기능", use)):
        L = chr(65 + col + 1); whole = sum(v for _, v in data)
        ways.merge_range(TOP, col, TOP, col + 2, name, h2)
        grid(ways, TOP + 1, col, [("이름", "text"), ("횟수", "int"), ("비중", "pct")], [[x, v, (f"={L}{f0 + i}/SUM(${L}${f0}:${L}${f0 + len(data) - 1})", v / whole)] for i, (x, v) in enumerate(data)])

    # ---- 날짜와 취향 ----
    day_like = bool(daily) and len(daily[0][0]) > 7
    when_sheet.merge_range(TOP, 0, TOP, 1, "날짜별 만든 코스" if day_like or not daily else "달마다 만든 코스", h2)
    d_end = grid(when_sheet, TOP + 1, 0, [("날짜" if day_like or not daily else "달", "day" if day_like else "center"), ("코스", "int")], [[when(d, "%Y-%m-%d") if day_like else d, (f'=COUNTIFS({rng("B")},">="&A{f0 + i},{rng("B")},"<"&A{f0 + i}+1)', v) if day_like else v] for i, (d, v) in enumerate(daily)])
    if daily:
        when_sheet.conditional_format(f0 - 1, 1, d_end - 1, 1, {"type": "data_bar", "bar_color": "#9DBFEA", "bar_solid": True, "min_type": "num", "min_value": 0})
    first_like = [(CATS[k], v) for k, v in Counter(t["like"][0] for t in trips if t["like"]).most_common()]
    when_sheet.merge_range(TOP, 3, TOP, 5, "가장 먼저 고른 취향", h2)
    grid(when_sheet, TOP + 1, 3, [("취향", "text"), ("코스", "int"), ("비중", "pct")], [[x, v, (f"=E{f0 + i}/SUM($E${f0}:$E${f0 + len(first_like) - 1})", v / sum(c for _, c in first_like))] for i, (x, v) in enumerate(first_like)])
    week = Counter(d.weekday() for t in trips if (d := when(t.get("date"), "%Y-%m-%d")))
    when_sheet.merge_range(TOP, 7, TOP, 8, "떠나는 요일", h2)
    grid(when_sheet, TOP + 1, 7, [("요일", "center"), ("코스", "int")], [["월화수목금토일"[i], week[i]] for i in range(7)] if week else [])

    # ---- 교통 ----
    entry.merge_range(TOP, 0, TOP, 3, "시내버스가 한 번에 가지 않는 구간", h2)
    b_end = grid(entry, TOP + 1, 0, [("지역", "center"), ("출발", "text"), ("도착", "text"), ("못 찾은 횟수", "int")], [[*k, v] for k, v in lost])
    r0 = TOP
    blocked = Counter(f"{ORIGINS[r['from']]} → {REGIONS[r['region']]}" for r in more["reach"] if not r["direct"]).most_common()
    for name, data in (("어디에서 오나", [(ORIGINS[k], v) for k, v in Counter(r["from"] for r in more["reach"]).most_common()]), ("타고 오려고 고른 차", [(RIDES[k], v) for k, v in Counter(r["kind"] for r in more["ride"]).most_common()]),
                       ("도착 시각", [(f"{k}시", v) for k, v in sorted(Counter(r["hour"] for r in more["ride"]).items())]), ("바로 오는 편이 없던 길", blocked)):
        entry.merge_range(r0, 5, r0, 7, name, h2)
        r0 = grid(entry, r0 + 1, 5, [("이름", "text"), ("횟수", "int"), ("비중", "pct")], [[x, v, (f"=G{r0 + 3 + i}/SUM($G${r0 + 3}:$G${r0 + 2 + len(data)})", v / sum(c for _, c in data))] for i, (x, v) in enumerate(data)]) + 1
    b_end = max(b_end, r0) + 1
    miss = sum(not b["found"] for b in more["bus"])
    entry.set_row(b_end, 34)
    entry.merge_range(b_end, 0, b_end, 7, (f"시내버스를 {len(more['bus'])}번 찾았고 {miss}번은 한 번에 가는 버스가 없었습니다. " if more["bus"] else "") + "공공 시간표와 노선 자료에서 찾지 못한 횟수입니다. 자료에 빠진 노선도 있으니 실제로 버스가 없는지는 따로 확인하세요.", note)

    # ---- 지역화폐 ----
    total, gap = pay or ({"all": 0, "ok": 0, "won": 0, "ok_won": 0, "region": {}}, [])
    coin.merge_range(TOP, 0, TOP, 3, "가맹을 권할 만한 곳", h2)
    g_end = grid(coin, TOP + 1, 0, [("지역", "center"), ("가게", "text"), ("담긴 코스", "int"), ("나눠 둔 예산(원)", "int")], [[REGIONS[g["region"]], g["name"], g["count"], g["won"]] for g in gap[:300]])
    coin.merge_range(TOP, 5, TOP, 8, "시군별 지역화폐 되는 가게", h2)
    areas = sorted(total["region"].items(), key=lambda x: x[1][1] / x[1][0])
    a_end = grid(coin, TOP + 1, 5, [("지역", "center"), ("살펴본 가게", "int"), ("되는 가게", "int"), ("비율", "pct")], [[REGIONS[k], a, ok, (f"=H{f0 + i}/G{f0 + i}", ok / a)] for i, (k, (a, ok)) in enumerate(areas)])
    marks = Counter(s["region"] for s in more.get("stamp", [])).most_common()
    coin.merge_range(a_end + 1, 5, a_end + 1, 6, "고명 도장", h2)
    a_end = grid(coin, a_end + 2, 5, [("지역", "center"), ("도장", "int")], [[REGIONS[k], v] for k, v in marks])
    g_end = max(g_end, a_end) + 1
    coin.set_row(g_end, 50)
    coin.merge_range(g_end, 0, g_end, 8, "코스에 담겼지만 지역화폐 가맹점 목록에서 찾지 못한 음식점과 상점입니다. 이름이나 주소가 다르게 적혀 못 찾았거나, 매출이 커서 가맹할 수 없는 곳도 있으니 시군에서 먼저 확인하세요. 시장은 가게마다 달라 뺐습니다. 예산은 이용자가 나눠 둔 금액이며 실제로 쓴 돈이 아닙니다. 도장은 이용자가 직접 누른 것으로 결제를 확인한 값이 아닙니다.", note)

    # ---- 요약 ----
    first.set_row(4, 20); first.set_row(5, 36); first.set_row(6, 10)
    lab, val = F(font_color=SOFT, align="center", bg_color=MINT, top=2, top_color=RED), dict(font_size=20, bold=True, align="center", bg_color=MINT)
    cards = [("만든 코스", f"=COUNT({rng('A')})", n, '#,##0"개"'), ("하룻밤 이상", f'=IF(COUNT({rng("A")})=0,0,COUNTIF({rng("F")},"*박*")/COUNT({rng("A")}))', nights / n if n else 0, "0%"),
             ("하루 예산 가운데값", f'=IF(COUNT({rng("G")})=0,"-",MEDIAN({rng("G")}))', median(money) if money else "-", '#,##0"원"'), ("휠체어·유모차 동행", f'=IF(COUNT({rng("A")})=0,0,COUNTIF({rng("I")},"예")/COUNT({rng("A")}))', easy / n if n else 0, "0%")]
    for i, (name, formula, v, fmt) in enumerate(cards):
        c = i * 2
        first.merge_range(4, c, 4, c + 1, name, lab)
        f = F(**val, num_format=fmt)
        first.merge_range(5, c, 5, c + 1, "", f); first.write_formula(5, c, formula, f, v)
    first.merge_range(7, 0, 7, 7, "한눈에 보기", h2)
    says = []
    if n:
        lead = names[0]
        says.append(f"가장 많이 고른 출발 지역은 {lead}입니다. 코스 {n}개 가운데 {count[lead]}개({count[lead] / n:.0%})입니다.")
        says.append(f"하룻밤 이상 머무는 코스는 {nights}개({nights / n:.0%})이고, 휠체어나 유모차와 함께하는 코스는 {easy}개({easy / n:.0%})입니다.")
    if order:
        (x, y), v = order[0]
        says.append(f"가장 많이 이어진 동선은 {x} → {y}({v}번)이고, 코스에 가장 많이 담긴 곳은 {places[0][0]}({places[0][1]}번)입니다.")
    if way:
        says.append(f"길 찾기에서는 {way[0][0]}를 가장 많이 봤습니다({way[0][1]}번)." if way[0][0] != "자가용" else f"길 찾기에서는 자가용을 가장 많이 봤습니다({way[0][1]}번).")
    if more["reach"]:
        k, v = Counter(r["from"] for r in more["reach"]).most_common(1)[0]
        says.append(f"오는 길은 {ORIGINS[k]}에서 가장 많이 찾았습니다({len(more['reach'])}번 가운데 {v}번).")
    if more["bus"]:
        says.append(f"시내버스를 {len(more['bus'])}번 찾았고, {miss / len(more['bus']):.0%}는 한 번에 가는 버스가 없었습니다.")
    if total["all"]:
        says.append(f"코스에 담긴 음식점과 상점 {total['all']}곳 가운데 {total['ok'] / total['all']:.0%}에서 지역화폐를 쓸 수 있었습니다.")
    if n < FEW:
        says.append(f"기록이 {n}개뿐이라 전체 경향으로 보기에는 이릅니다.")
    row = 8
    for text in says:
        first.set_row(row, 32 if wide_of(text) > 100 else 20); first.merge_range(row, 0, row, 7, "·  " + text, F(text_wrap=True, indent=1)); row += 1
    first.set_row(row, 10); row += 1

    def chart(s_name, name, r0, r1, cat, value, at, wide=475):
        ch = book.add_chart({"type": "bar"})
        ch.add_series({"name": name, "categories": [s_name, r0, cat, r1, cat], "values": [s_name, r0, value, r1, value], "fill": {"color": BLUE}, "gap": 45, "data_labels": {"value": True, "font": {"name": FONT, "size": 9, "color": INK}}})
        ch.set_title({"name": name, "overlay": False, "name_font": {"name": FONT, "size": 12, "bold": True, "color": INK}})
        ch.show_hidden_data(); ch.set_legend({"none": True}); ch.set_chartarea({"border": {"color": LINE}})
        ch.set_y_axis({"reverse": True, "num_font": {"name": FONT, "size": 9, "color": INK}, "line": {"color": LINE}, "major_tick_mark": "none"})
        ch.set_x_axis({"visible": False, "major_gridlines": {"visible": False}, "min": 0})
        ch.set_size({"width": wide, "height": 300})
        first.insert_chart(at[0], at[1], ch, {"x_offset": 2, "y_offset": 2, "description": name})
    spots = [(row, 0), (row, 4), (row + 16, 0), (row + 16, 4)]
    if n:
        chart("지역별 이용", "지역별 출발한 코스", a0 - 1, a0 - 2 + min(10, sum(v > 0 for v in count.values())), 0, 1, spots.pop(0), 430)
    if order:
        k = min(8, len(order))
        chart("관광 동선", "많이 이어진 동선", f0 - 1, f0 + k - 2, 10, 3, spots.pop(0), 430)
        k = min(8, len(places))
        chart("관광 동선", "코스에 많이 담긴 곳", f0 - 1, f0 + k - 2, 7, 8, spots.pop(0), 430)
    if way:
        chart("이동과 기능", "길 찾기에서 본 이동 방법", f0 - 1, f0 + len(way) - 2, 0, 1, spots.pop(0), 430)
    bottom = row + (32 if len(spots) < 2 else 16 if len(spots) < 4 else 0) + 1
    first.set_row(bottom, 34)
    first.merge_range(bottom, 0, bottom, 7, "이용자가 앱에서 만든 코스와 길 찾기 기록입니다. 실제로 다녀간 위치를 추적한 자료가 아닙니다.", note)
    first.print_area(0, 0, bottom, 7); first.fit_to_pages(1, 1); first.activate()

    # ---- 정책 참고 ----
    tips = policy.ideas(trips, moves, uses, pairs, more)
    end = grid(plan, TOP, 0, [("주제", "wrap"), ("근거", "wrap"), ("검토할 일", "wrap")], [list(x) for x in tips])
    for r, x in enumerate(tips, TOP + 1):
        plan.set_row(r, 16 * max(2, -(-wide_of(x[1]) // 48), -(-wide_of(x[2]) // 48)) + 8)
    if not tips:
        plan.set_row(end, 24); plan.merge_range(end, 0, end, 2, f"코스 기록이 {policy.ENOUGH}개가 되면 나옵니다. 지금은 {n}개입니다.", note); end += 1
    plan.set_row(end, 34); plan.merge_range(end, 0, end, 2, policy.NOTE, note)

    # ---- 읽는 법 ----
    grid(guide, TOP, 0, [("항목", "text"), ("뜻", "wrap")], [[a, b] for a, b in [
        ("만든 코스", "이용자가 앱에서 만든 코스 수입니다. 같은 코스를 고쳤으면 마지막 모습 하나만 셉니다."), ("하루 예산", "이용자가 고른 한 사람의 하루 예산입니다. 실제로 쓴 돈이 아니며 숙박비와 교통비는 빠져 있습니다."),
        ("하루 예산 가운데값", "예산을 작은 것부터 줄 세웠을 때 한가운데 값입니다."), ("이어진 동선", "코스 안에서 바로 이어지는 두 장소입니다. 횟수는 그 순서로 나온 코스의 수입니다."),
        ("길 찾기에서 본 이동 방법", "이용자가 지도에서 눌러 본 이동 방법입니다. 실제로 탄 교통수단이 아닙니다."), ("오는 길", "이용자가 고른 출발 도시와, 그곳에서 바로 오는 기차나 버스가 공공 시간표에 있었는지를 셉니다. 정확한 위치는 모으지 않습니다."), ("시내버스를 찾은 횟수", "이용자가 두 장소 사이의 버스를 찾아본 횟수입니다. 자료를 다 받지 못한 때는 세지 않습니다."), ("빠진 것", "직접 적은 장소와 현재 위치는 동선에서 뺐습니다. 통계에 보태지 않기로 한 이용자는 들어 있지 않습니다."),
        ("모으지 않는 것", "이름, 연락처, 이용자의 위치, 접속 주소, 기기 번호는 모으지 않습니다."), ("숫자 계산", "요약과 지역별 이용은 '코스 목록' 시트를 세는 수식입니다. 코스 목록을 고치면 함께 바뀝니다. '한눈에 보기' 문장은 만든 때의 값이라 바뀌지 않습니다.")]])
    for r in range(TOP + 1, TOP + 12):
        guide.set_row(r, 36)
    book.close()
    return out.getvalue()


def when(v, form):
    try:
        return datetime.strptime(v, form)
    except (TypeError, ValueError):
        return ""


def wide_of(text) -> int:
    """한글은 두 칸으로 센 글 길이. 줄 높이를 어림할 때 쓴다."""
    return sum(2 if ord(c) > 0x2E80 else 1 for c in str(text))
