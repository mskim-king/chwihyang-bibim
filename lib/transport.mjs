import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, HOSTS } from './datago.mjs';
import { readLive } from './benefit.mjs';
import { distanceKm } from '../public/plan.js';

const BUS = () => `${HOSTS.apis()}/1613000`;
const json = { _type: 'json', pageNo: '1' };
const cache = new Map();
async function cached(key, ms, make) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value;
  const value = await make();
  if (cache.size > 500) cache.clear();
  cache.set(key, { at: Date.now(), value });
  return value;
}
const HOUR = 3600000;
// 정류소와 노선은 자주 바뀌지 않으므로 파일에도 남겨, 서버가 다시 켜져도 같은 길을 빨리 찾는다.
const DIR = () => path.join(process.env.CACHE_DIR || path.join(ROOT, '.cache'), 'bus');
const kept = (key, days, make) => cached(key, 24 * HOUR, async () => {
  const file = path.join(DIR(), `${key.replace(/[^\w.,-]/g, '_')}.json`);
  try { const old = JSON.parse(await fs.readFile(file, 'utf8')); if (Date.now() - old.at < days * 24 * HOUR) return old.value; } catch {}
  const value = await make();
  if (value.length) { await fs.mkdir(DIR(), { recursive: true }); await fs.writeFile(file, JSON.stringify({ at: Date.now(), value })); }
  return value;
});
// 한 번에 부르는 수를 줄여 서버가 밀리지 않게 하고, 늦는 것은 기다리지 않는다.
async function each(list, size, run) { const out = new Array(list.length); let n = 0; await Promise.all(Array.from({ length: Math.min(size, list.length) }, async () => { while (n < list.length) { const i = n++; out[i] = await run(list[i]).catch(() => []); } })); return out; }

// 늦는 것 하나 때문에 모두 기다리지 않게, 정한 시간이 지나면 온 것만으로 진행한다. 늦게 온 것은 저장돼 다음에 쓰인다.
// 쓸 만한 것이 아직 하나도 없으면(enough) 끝까지 기다린다.
async function soon(list, size, run, ms, enough = () => true) {
  const got = list.map(() => null), all = each(list, size, async (x) => { const v = await run(x); got[list.indexOf(x)] = v; return v; });
  let timer;
  const late = await Promise.race([all.then(() => false), new Promise((ok) => { timer = setTimeout(() => ok(true), ms); })]);
  clearTimeout(timer);
  return late && enough(got) ? [...got] : all;
}

// 답이 늦으면 같은 것을 한 번 더 물어 먼저 온 답을 쓴다. 이 자료는 가끔 한 건만 유난히 늦다.
async function twice(ask, ms) {
  const first = ask(); let timer;
  const slow = await Promise.race([first.then(() => false, () => false), new Promise((ok) => { timer = setTimeout(() => ok(true), ms); })]);
  clearTimeout(timer);
  return slow ? Promise.any([first, ask()]).catch((e) => { throw e.errors[0]; }) : first;
}

async function stopsNear(p) {
  return kept(`s${p.lat.toFixed(4)},${p.lng.toFixed(4)}`, 30, async () => {
    const body = await twice(() => getJson(`${BUS()}/BusSttnInfoInqireService/getCrdntPrxmtSttnList`, { ...json, numOfRows: '30', gpsLati: p.lat.toFixed(6), gpsLong: p.lng.toFixed(6) }, { timeout: 9000 }), 2500);
    return itemsOf(body).map((s) => ({ id: String(s.nodeid), city: String(s.citycode), name: String(s.nodenm), lat: Number(s.gpslati), lng: Number(s.gpslong) }))
      .map((s) => ({ ...s, m: Math.round(distanceKm(p, s) * 1000) })).sort((a, b) => a.m - b.m).slice(0, 6);
  });
}
const routesAt = (stop) => kept(`r${stop.id}`, 7, async () => itemsOf(await getJson(`${BUS()}/BusSttnInfoInqireService/getSttnThrghRouteList`, { ...json, numOfRows: '100', cityCode: stop.city, nodeid: stop.id }, { timeout: 6000 })).map((r) => ({ id: String(r.routeid), no: String(r.routeno) })));
const orderOf = (stop, route) => kept(`o${route}`, 7, async () => itemsOf(await getJson(`${BUS()}/BusRouteInfoInqireService/getRouteAcctoThrghSttnList`, { ...json, numOfRows: '300', cityCode: stop.city, routeId: route }, { timeout: 6000 })).map((s) => ({ id: String(s.nodeid), ord: Number(s.nodeord) })));

async function arrivals(stop) {
  try {
    const body = await cached(`a${stop.id}`, 20000, () => getJson(`${BUS()}/ArvlInfoInqireService/getSttnAcctoArvlPrearngeInfoList`, { ...json, numOfRows: '50', cityCode: stop.city, nodeId: stop.id }, { timeout: 2500 }));
    return new Map(itemsOf(body).map((a) => [String(a.routeid), Math.max(1, Math.round(Number(a.arrtime) / 60))]));
  } catch { return new Map(); } // 버스도착정보 활용신청을 하지 않았으면 도착 시간 없이 보여 준다.
}

// 두 장소 근처 정류장을 모두 지나고, 가는 방향도 맞는 버스만 고른다.
export async function directBuses(from, to) {
  const took = [], tick = ((t) => () => { took.push(Date.now() - t); t = Date.now(); })(Date.now()); // 어느 단계가 느린지 본다.
  const [a, b] = await Promise.all([stopsNear(from), stopsNear(to)]); tick();
  if (!a.length || !b.length) return { stops: a, buses: [], sure: true };
  let miss = 0; const count = (run) => (...x) => run(...x).catch(() => { miss++; return []; }); // 받지 못한 자료가 있으면 '버스 없음'으로 단정하지 않는다.
  const both = await soon([...a, ...b], 12, count(routesAt), 3000, (g) => g.slice(0, a.length).flat().some((x) => x && g.slice(a.length).flat().some((y) => y?.id === x.id)));
  const ra = both.slice(0, a.length).map((x) => x || []), rb = both.slice(a.length).map((x) => x || []); tick();
  const pairs = new Map();
  a.forEach((sa, i) => ra[i].forEach((r) => b.forEach((sb, j) => {
    if (sa.id !== sb.id && !pairs.has(r.id) && rb[j].some((x) => x.id === r.id)) pairs.set(r.id, { route: r, stop: sa });
  })));
  // 두 정류장이 가까운 노선부터, 같은 번호는 두 갈래(오가는 방향)까지만 확인한다.
  const twice = {}, todo = [...pairs.values()].filter(({ route }) => (twice[route.no] = (twice[route.no] || 0) + 1) <= 2).slice(0, 14);
  const checked = await soon(todo, 7, async ({ route, stop }) => {
    const order = await count(orderOf)(stop, route.id);
    let best = null;
    for (const sa of a) for (const sb of b) for (const x of order) for (const y of order) {
      if (x.id !== sa.id || y.id !== sb.id || y.ord <= x.ord) continue;
      const cost = sa.m + sb.m + (y.ord - x.ord) * 60;
      if (!best || cost < best.cost) best = { cost, no: route.no, routeId: route.id, on: sa, off: sb, count: y.ord - x.ord };
    }
    return best;
  }, 3000, (g) => g.some((x) => x?.no)); tick();
  const nos = new Set(), good = checked.filter((x) => x?.no).sort((x, y) => x.cost - y.cost).filter((x) => !nos.has(x.no) && nos.add(x.no)).slice(0, 4);
  const eta = new Map();
  await soon([...new Set(good.map((g) => g.on.id))], 4, async (id) => eta.set(id, await arrivals(good.find((g) => g.on.id === id).on)), 1500); tick();
  return { took, sure: !miss, stops: a, buses: good.map((g) => ({ no: g.no, on: g.on.name, onM: g.on.m, onAt: { lat: g.on.lat, lng: g.on.lng }, off: g.off.name, offM: g.off.m, offAt: { lat: g.off.lat, lng: g.off.lng }, count: g.count, wait: eta.get(g.on.id)?.get(g.routeId) ?? null })) };
}

export async function nearby(kind, point, limit = 3) {
  const data = await readLive(kind);
  if (!data) return { ready: false, items: [] };
  const items = data.rows.map((r) => ({ ...r, m: Math.round(distanceKm(point, r) * 1000) })).sort((a, b) => a.m - b.m).slice(0, limit);
  return { ready: true, items };
}
