// 기차, 고속버스, 시외버스 시간표(국토교통부 TAGO). 셋은 활용신청이 따로라 하나가 막혀도 나머지는 보여 준다.
import { getJson, itemsOf, HOSTS, serviceKey } from './datago.mjs';
import { ORIGINS, GATES, VIA, NAMES } from '../public/access.js';
import { REGIONS } from '../public/regions.js';

const OP = {
  train: ['TrainInfo/GetStrtpntAlocFndTrainInfo', 'depPlaceId', 'arrPlaceId'],
  exp: ['ExpBusInfo/GetStrtpntAlocFndExpbusInfo', 'depTerminalId', 'arrTerminalId'],
  sub: ['SuburbsBusInfo/GetStrtpntAlocFndSuberbsBusInfo', 'depTerminalId', 'arrTerminalId'],
};
const HOUR = 3600000, saved = new Map(), failed = new Map();
export const seoulDay = (n = 0) => new Date(Date.now() + 9 * HOUR + n * 24 * HOUR).toISOString().slice(0, 10);
const clock = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 12 ? `${d.slice(8, 10)}:${d.slice(10, 12)}` : ''; };
const minutes = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 12 ? Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10), +d.slice(10, 12)) / 60000 : NaN; };
const word = (v) => String(v ?? '').replace(/<[^>]*>/g, '').trim().slice(0, 30);

// 응답 이름의 대소문자가 서비스마다 달라 소문자로 맞춘다.
export function readTrip(row, kind) {
  const r = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v])), dep = clock(r.depplandtime), arr = clock(r.arrplandtime), min = minutes(r.arrplandtime) - minutes(r.depplandtime);
  if (!dep) return null;
  const fare = Number(kind === 'train' ? r.adultcharge : r.charge) || 0;
  return { from: word(r.depplacename || r.depplacenm), to: word(r.arrplacename || r.arrplacenm), dep, arr, min: min > 0 && min < 900 ? min : null, name: word(kind === 'train' ? r.traingradename : r.gradenm), no: kind === 'train' ? String(r.trainno || '').replace(/^0+/, '') : '', fare };
}
// 한꺼번에 많이 물으면 제공 기관이 일부를 거절해 편이 빠진다. 한 번에 5건까지만 묻는다.
let busy = 0; const line = [];
async function turn(run) {
  if (busy >= 5) await new Promise((ok) => line.push(ok)); else busy++;
  try { return await run(); } finally { if (line.length) line.shift()(); else busy--; }
}
async function pair(kind, a, b, date) {
  const [op, p, q] = OP[kind], id = `${kind}${a}${b}${date}`, old = saved.get(id);
  if (old && Date.now() - old.at < 6 * HOUR) return old.rows;
  const bad = failed.get(kind); // 활용신청 전에 되풀이해 묻지 않는다.
  if (bad && Date.now() - bad.at < 10 * 60000) throw bad.error;
  try {
    const rows = itemsOf(await turn(() => getJson(`${HOSTS.apis()}/1613000/${op}`, { _type: 'json', pageNo: '1', numOfRows: '200', [p]: a, [q]: b, depPlandTime: date.replaceAll('-', '') }, { timeout: 8000 }))).map((r) => readTrip(r, kind)).filter(Boolean).map((t) => ({ ...t, from: t.from || NAMES[a] || '', to: t.to || NAMES[b] || '' }));
    if (saved.size > 1000) saved.clear();
    saved.set(id, { at: Date.now(), rows });
    return rows;
  } catch (e) { if (['20', '30', '31', '403'].includes(e.code)) failed.set(kind, { at: Date.now(), error: e }); throw e; }
}
// 출발지 여러 곳에서 오는 차를 모아 출발 시각 순으로 준다. 같은 터미널의 다른 번호는 편이 없을 때만 묻는다.
async function trips(kind, from, to, date) {
  const got = await Promise.allSettled((kind === 'train' ? from.flatMap((a) => to.map((b) => [[a, b]])) : from.map((a) => to.map((b) => [a, b]))).map(async (tries) => {
    let rows = [];
    for (const [a, b] of tries) { rows = await pair(kind, a, b, date); if (rows.length) break; }
    return rows;
  }));
  if (got.length && got.every((x) => x.status === 'rejected')) throw got[0].reason;
  const seen = new Set();
  return got.flatMap((x) => x.value || []).filter((t) => { const k = `${t.from}${t.dep}${t.arr}${t.no || t.name}`; return !seen.has(k) && seen.add(k); }).sort((a, b) => a.dep.localeCompare(b.dep));
}
async function group(kind, name, from, to, date, place) {
  const base = { kind, name, lat: place.lat, lng: place.lng, day: date, trips: [], note: '' };
  if (!from.length || !to.length) return null;
  try {
    let list = await trips(kind, from, to, date);
    // 고속버스는 며칠 앞까지만, 시외버스는 오늘 것만 준다. 없으면 오늘 시간표를 참고로 보여 준다.
    if (!list.length && kind !== 'train' && date !== seoulDay()) { list = await trips(kind, from, to, seoulDay()); if (list.length) base.day = seoulDay(); }
    // 시외버스는 한쪽 방향만 등록된 노선이 많다. 반대 방향이 있으면 버스는 다닌다고 알려 준다.
    const other = !list.length && kind === 'sub' ? (await trips(kind, to, from, seoulDay()).catch(() => [])).length : 0;
    return { ...base, ready: true, trips: list, other };
  } catch (e) { return { ...base, ready: false, note: e?.name === 'ApiError' ? e.message : '시간표를 받지 못했습니다' }; }
}
// back 이면 돌아가는 차를 찾는다.
export async function arriveOf(region, origin, date, back = false) {
  if (!serviceKey()) return { ready: false, direct: [], via: [], note: '공공데이터 인증키가 없습니다' };
  const o = ORIGINS[origin], swap = (kind, a, b) => (back ? [b, a] : [a, b]);
  const reach = (city) => Promise.all(GATES[city].map((g) => group(g.kind, g.name, ...swap(g.kind, o[g.kind], g.ids), date, g)));
  const direct = (await reach(region)).filter(Boolean), many = direct.reduce((n, g) => n + g.trips.length, 0), via = [];
  // 바로 가는 차가 적은 곳은 갈아타는 길도 알려 준다.
  if (many < 6) for (const city of (VIA[region] || []).slice(0, 2)) {
    const hub = GATES[city], kinds = ['train', 'sub'];
    const link = (await Promise.all(kinds.map((k) => { const a = hub.find((g) => g.kind === k), b = GATES[region].find((g) => g.kind === k); return a && b ? group(k, b.name, ...swap(k, a.ids, b.ids), date, b).then((x) => x && { ...x, gate: a.name }) : null; }))).filter((x) => x?.trips.length || x?.other);
    if (!link.length && via.length) continue;
    via.push({ city, name: REGIONS[city].name, main: (await reach(city)).filter((g) => g?.kind === 'train' || g?.trips.length), link });
    if (link.some((x) => x.trips.length)) break;
  }
  return { ready: [...direct, ...via.flatMap((v) => v.main)].some((g) => g.ready), direct, via };
}
