"""이용 기록에서 정책으로 이어질 만한 내용을 정해진 기준으로 뽑는다. AI 가 지어낸 글이 아니라 숫자를 세어 만든다."""
from collections import Counter

from visits import MODES, ORIGINS, REGIONS

ENOUGH, SOME = 30, 10  # 전체 30개, 지역마다 10개가 되어야 말한다.
HIDE = {"지금 있는 곳", "직접 넣은 곳"}
RIVAL = 0.15  # 전체 평균과 이만큼 차이가 나야 다르다고 본다.


def ideas(trips: list[dict], moves: list[dict], uses: list[dict], pairs: list[tuple], more: dict | None = None) -> list[tuple[str, str, str]]:
    """(주제, 근거 숫자, 검토할 일)의 목록. 기록이 적으면 빈 목록."""
    n = len(trips)
    if n < ENOUGH:
        return []
    out, by = [], {k: [t for t in trips if t["region"] == k] for k in REGIONS}
    night = sum(t["stay"] > 1 for t in trips) / n
    low = sorted((sum(t["stay"] > 1 for t in v) / len(v), k) for k, v in by.items() if len(v) >= SOME)
    for rate, k in low[:2]:
        if rate <= night - RIVAL:
            out.append((f"{REGIONS[k]} 숙박 전환", f"하룻밤 이상 머무는 코스가 {rate:.0%}로 전체 {night:.0%}보다 낮습니다(코스 {len(by[k])}개).", "당일 여행객을 붙잡을 숙박 할인이나 저녁 프로그램을 검토할 수 있습니다."))
    few = [REGIONS[k] for k, v in by.items() if len(v) / n < 0.02]
    if few:
        top = max(by, key=lambda k: len(by[k]))
        out.append(("이용이 적은 시군", f"{REGIONS[top]}에 {len(by[top]) / n:.0%}가 몰렸고, {', '.join(few)}은 각각 2%가 안 됩니다.", f"{REGIONS[top]}에서 출발해 이어 가는 연계 코스와 홍보를 검토할 수 있습니다."))
    near = Counter((t["region"], t["near"]) for t in trips if t.get("near"))
    if near and near.most_common(1)[0][1] >= 5:
        (a, b), v = near.most_common(1)[0]
        out.append(("시군 연계 관광", f"{REGIONS[a]}에서 {REGIONS[b]}로 이어지는 코스가 {v}개로 가장 많습니다.", f"두 시군이 함께 쓰는 할인권이나 {REGIONS[a]}~{REGIONS[b]} 교통편을 검토할 수 있습니다."))
    easy = sum(t["easy"] for t in trips) / n
    if easy >= 0.1:
        out.append(("무장애 관광", f"휠체어나 유모차와 함께하는 코스가 {easy:.0%}입니다.", "많이 담긴 관광지부터 휠체어 대여와 출입구 경사로를 늘리는 방안을 검토할 수 있습니다."))
    if len(moves) >= ENOUGH:
        way = Counter(m["mode"] for m in moves)
        car, bus = (way["car"] + way["rental"]) / len(moves), way["bus"] / len(moves)
        if car > bus * 1.5:
            out.append(("대중교통", f"길 찾기에서 자가용과 렌터카를 본 비율이 {car:.0%}, {MODES['bus']}는 {bus:.0%}입니다.", "많이 이어진 동선에 순환버스나 버스 시간 안내를 늘리는 방안을 검토할 수 있습니다."))
    more = more or {}
    reach, bus = more.get("reach", []), more.get("bus", [])
    hard = sorted(((sum(not r["direct"] for r in v) / len(v), len(v), k) for k in REGIONS if len(v := [r for r in reach if r["region"] == k]) >= SOME), reverse=True)
    if hard and hard[0][0] >= 0.5:
        rate, m, k = hard[0]
        out.append((f"{REGIONS[k]} 진입 교통", f"{REGIONS[k]}로 오는 길을 {m}번 찾았고, {rate:.0%}는 바로 가는 기차나 버스가 공공 시간표에 없었습니다.", "실제로 편이 없는지 먼저 확인한 뒤, 거점역에서 이어 주는 관광버스나 시간표 자료 등록을 검토할 수 있습니다."))
    lost = [b for b in bus if not b["found"]]
    if len(bus) >= ENOUGH and len(lost) / len(bus) >= 0.3:
        top = [x for x in Counter((REGIONS[b["region"]], b["from"], b["to"]) for b in lost if b["from"] not in HIDE and b["to"] not in HIDE).most_common(1)]
        out.append(("시내버스가 닿지 않는 구간", f"시내버스를 {len(bus)}번 찾았고, {len(lost) / len(bus):.0%}는 한 번에 가는 버스가 없었습니다." + (f" 가장 많은 구간은 {top[0][0][0]} {top[0][0][1]} → {top[0][0][2]}({top[0][1]}번)입니다." if top else ""), "관광지를 잇는 순환버스나 수요응답형 버스의 노선을 정할 때 참고할 수 있습니다."))
    last = {(p["trip"], p["region"]): p for p in sorted(more.get("pay", []), key=lambda p: str(p.get("at", "")))}
    shops = [(p["region"], s) for p in last.values() for s in p["stops"]]
    out_of = Counter((REGIONS[r], s["name"]) for r, s in shops if not s["ok"]).most_common(1)
    if len(shops) >= ENOUGH and out_of and sum(not s["ok"] for _, s in shops) / len(shops) >= 0.3:
        (r, name), v = out_of[0]
        out.append(("지역화폐 가맹점 늘리기", f"코스에 담긴 음식점과 상점의 {sum(not s['ok'] for _, s in shops) / len(shops):.0%}는 가맹점 목록에서 찾지 못했습니다. 가장 많이 담긴 곳은 {r} {name}({v}번)입니다.", "가맹 대상인지 확인한 뒤, 관광객이 많이 고르는 가게부터 가맹을 권하는 방안을 검토할 수 있습니다."))
    came = Counter(r["from"] for r in reach)
    if len(reach) >= ENOUGH:
        k, v = came.most_common(1)[0]
        out.append(("관광객이 오는 곳", f"오는 길을 찾은 {len(reach)}번 가운데 {ORIGINS[k]}에서 오는 경우가 {v / len(reach):.0%}로 가장 많습니다.", f"{ORIGINS[k]}의 역과 터미널에 전북 관광 홍보와 교통 할인을 먼저 해 보는 방안을 검토할 수 있습니다."))
    market = sum(any(s["cat"] == "shop" for d in t["days"] for s in d["stops"]) for t in trips) / n
    out.append(("시장과 지역 가게", f"장보기 장소가 들어간 코스가 {market:.0%}입니다.", "시장에서 온누리상품권과 지역화폐를 쓰는 관광객 할인 행사를 검토할 수 있습니다." if market >= 0.5 else "코스에 시장을 넣도록 시장 체험이나 먹거리 행사를 검토할 수 있습니다."))
    return out


NOTE = "앱에서 만든 코스와 길 찾기 기록으로 뽑은 참고 내용입니다. 실제 방문이나 소비를 잰 값이 아니므로, 결정하기 전에 방문자 통계와 카드 매출 같은 자료로 확인하세요."
