// 실제 길 찾기. 자동차는 카카오모빌리티, 도보는 카카오맵 REST API 를 쓴다. 키는 서버 밖으로 나가지 않는다.
import { take } from './usage.mjs';
import { restKey } from './review.mjs';
import { ApiError } from './datago.mjs';

const MIN = 60000, saved = new Map(); // 카카오 자료는 오래 저장하지 않는다. 같은 길을 연달아 물을 때만 잠깐 다시 쓴다.
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const words = (v) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
const good = ([lat, lng]) => lat > 33 && lat < 39 && lng > 124 && lng < 132;

// 모양이 거의 같은 점을 지워 휴대폰으로 보내는 양을 줄인다(더글러스-포이커).
export function thin(points, meters = 6) {
  if (points.length < 3) return points;
  const k = Math.cos((points[0][0] * Math.PI) / 180), xy = points.map(([a, b]) => [b * k * 111320, a * 110540]);
  const keep = new Set([0, points.length - 1]), todo = [[0, points.length - 1]];
  while (todo.length) {
    const [i, j] = todo.pop(), [x, y] = xy[i], dx = xy[j][0] - x, dy = xy[j][1] - y, len = dx * dx + dy * dy;
    let far = 0, at = -1;
    for (let n = i + 1; n < j; n++) {
      const t = len ? Math.max(0, Math.min(1, ((xy[n][0] - x) * dx + (xy[n][1] - y) * dy) / len)) : 0;
      const d = Math.hypot(xy[n][0] - x - t * dx, xy[n][1] - y - t * dy);
      if (d > far) { far = d; at = n; }
    }
    if (far > meters) { keep.add(at); todo.push([i, at], [at, j]); }
  }
  return points.filter((_, i) => keep.has(i));
}
const tidy = (points) => {
  const list = points.filter(good).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]).map(([a, b]) => [Number(a.toFixed(5)), Number(b.toFixed(5))]);
  let out = thin(list);
  for (let m = 12; out.length > 600; m *= 2) out = thin(list, m);
  return out;
};

export function readCar(body) {
  const r = body?.routes?.[0];
  if (!r || r.result_code !== 0 || !r.summary) throw new ApiError(words(r?.result_msg) || '자동차 길을 찾지 못했습니다', 'NO_ROUTE');
  const path = [], steps = [];
  for (const s of r.sections || []) {
    for (const road of s.roads || []) for (let i = 0; i + 1 < (road.vertexes || []).length; i += 2) path.push([num(road.vertexes[i + 1]), num(road.vertexes[i])]);
    for (const g of s.guides || []) if (words(g.guidance)) steps.push({ text: [words(g.name), words(g.guidance)].filter(Boolean).join(', '), m: num(g.distance) });
  }
  return { m: num(r.summary.distance), sec: num(r.summary.duration), toll: num(r.summary.fare?.toll), taxi: num(r.summary.fare?.taxi), path: tidy(path), steps: steps.slice(0, 60) };
}
export function readWalk(body) {
  const r = body?.route;
  if (body?.status !== 'OK' || !r) throw new ApiError('걷는 길을 찾지 못했습니다', 'NO_ROUTE');
  const legs = r.legs || [], all = legs.flatMap((l) => l.steps || []), prop = (x, k) => num(x?.properties?.[k] ?? x?.[k]);
  const sum = (k) => prop(r, k) || legs.reduce((a, l) => a + prop(l, k), 0);
  const text = (s) => words(s.properties?.guidance ?? s.guidance ?? s.properties?.instruction ?? s.instruction ?? s.properties?.description ?? s.description);
  return { m: sum('distance') || sum('totalDistance'), sec: sum('duration') || sum('time') || sum('totalTime'), path: tidy(all.flatMap((s) => (s.path?.points || []).map(([x, y]) => [num(y), num(x)]))), steps: all.map((s) => ({ text: text(s), m: prop(s, 'distance') })).filter((s) => s.text).slice(0, 60) };
}

// mode: car(자동차), walk(걷기), easy(휠체어나 유모차로 편한 길)
export async function routeOf(from, to, mode, via = [], skipClosed = false) {
  if (!restKey()) throw new ApiError('카카오 REST API 키를 넣으면 실제 길을 볼 수 있습니다', 'NO_KEY');
  const car = mode === 'car', xy = (p) => `${p.lng},${p.lat}`;
  const query = car ? { origin: xy(from), destination: xy(to), priority: 'RECOMMEND', summary: 'false', ...(skipClosed ? { roadevent: '1' } : {}), ...(via.length ? { waypoints: via.map(xy).join('|') } : {}) }
    : { start_x: String(from.lng), start_y: String(from.lat), end_x: String(to.lng), end_y: String(to.lat), route_mode: mode === 'easy' ? 'ACCESSIBLE' : 'BROAD_FIRST', ...(via.length ? { via_x: via.map((p) => p.lng).join(','), via_y: via.map((p) => p.lat).join(',') } : {}) };
  const url = car ? `${process.env.KAKAO_NAVI || 'https://apis-navi.kakaomobility.com'}/v1/directions` : `${process.env.KAKAO_API || 'https://dapi.kakao.com'}/v2/routing/walk`;
  const id = `${url}?${new URLSearchParams(query)}`, old = saved.get(id);
  if (old && Date.now() - old.at < 5 * MIN) return old.out;
  if (!take(car ? 'kakaoCar' : 'kakaoWalk')) throw new ApiError('오늘 길을 찾을 수 있는 횟수를 다 썼습니다', 'LIMIT');
  let res, body;
  try {
    res = await fetch(id, { headers: { Authorization: `KakaoAK ${restKey()}` }, signal: AbortSignal.timeout(9000) });
    body = await res.json();
  } catch { throw new ApiError('길 찾기 서버에 연결하지 못했습니다', 'NETWORK'); }
  if (res.status !== 200) {
    console.log(`[길 찾기] ${car ? '자동차' : '도보'} ${res.status} ${words(body?.msg || body?.message)} ${words(body?.code)}`);
    throw new ApiError(res.status === 429 ? '오늘 길을 찾을 수 있는 횟수를 다 썼습니다' : res.status === 401 || res.status === 403 ? '카카오 개발자사이트에서 길 찾기를 쓸 수 있는지 확인해 주세요' : `길을 찾지 못했습니다 (${res.status})`, String(res.status));
  }
  let out;
  try { out = (car ? readCar : readWalk)(body); } catch (e) {
    // 차 없는 거리나 공사로 앞길이 막힌 곳(예: 전주한옥마을)은 출발지와 도착지 앞의 통제만 빼고 다시 찾고, 화면에 알린다.
    if (car && !skipClosed && /유고/.test(e.message)) return { ...await routeOf(from, to, mode, via, true), closed: true }; console.log(`[길 찾기] ${car ? '자동차' : '도보'} ${words(body?.status || body?.routes?.[0]?.result_code)}`); throw e; }
  if (out.path.length < 2 || !out.m) throw new ApiError('길 모양을 받지 못했습니다', 'NO_ROUTE');
  if (saved.size > 200) saved.clear();
  saved.set(id, { at: Date.now(), out });
  return out;
}
