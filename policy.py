"""이용 기록에서 정책으로 이어질 만한 내용을 정해진 기준으로 뽑는다. AI 가 지어낸 글이 아니라 숫자를 세어 만든다."""
from collections import Counter

from visits import MODES, REGIONS

ENOUGH, SOME = 30, 10  # 전체 30개, 지역마다 10개가 되어야 말한다.
RIVAL = 0.15  # 전체 평균과 이만큼 차이가 나야 다르다고 본다.


def ideas(trips: list[dict], moves: list[dict], uses: list[dict], pairs: list[tuple]) -> list[tuple[str, str, str]]:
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
    market = sum(any(s["cat"] == "shop" for d in t["days"] for s in d["stops"]) for t in trips) / n
    out.append(("시장과 지역 가게", f"장보기 장소가 들어간 코스가 {market:.0%}입니다.", "시장에서 온누리상품권과 지역화폐를 쓰는 관광객 할인 행사를 검토할 수 있습니다." if market >= 0.5 else "코스에 시장을 넣도록 시장 체험이나 먹거리 행사를 검토할 수 있습니다."))
    return out


NOTE = "앱에서 만든 코스와 길 찾기 기록으로 뽑은 참고 내용입니다. 실제 방문이나 소비를 잰 값이 아니므로, 결정하기 전에 방문자 통계와 카드 매출 같은 자료로 확인하세요."
