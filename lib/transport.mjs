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

async function stopsNear(p) {
  return cached(`s${p.lat.toFixed(4)},${p.lng.toFixed(4)}`, 24 * HOUR, async () => {
    const body = await getJson(`${BUS()}/BusSttnInfoInqireService/getCrdntPrxmtSttnList`, { ...json, numOfRows: '30', gpsLati: p.lat.toFixed(6), gpsLong: p.lng.toFixed(6) });
    return itemsOf(body).map((s) => ({ id: String(s.nodeid), city: String(s.citycode), name: String(s.nodenm), lat: Number(s.gpslati), lng: Number(s.gpslong) }))
      .map((s) => ({ ...s, m: Math.round(distanceKm(p, s) * 1000) })).sort((a, b) => a.m - b.m).slice(0, 4);
  });
}
const routesAt = (stop) => cached(`r${stop.id}`, 24 * HOUR, async () => itemsOf(await getJson(`${BUS()}/BusSttnInfoInqireService/getSttnThrghRouteList`, { ...json, numOfRows: '100', cityCode: stop.city, nodeid: stop.id })).map((r) => ({ id: String(r.routeid), no: String(r.routeno) })));
const orderOf = (stop, route) => cached(`o${route}`, 24 * HOUR, async () => itemsOf(await getJson(`${BUS()}/BusRouteInfoInqireService/getRouteAcctoThrghSttnList`, { ...json, numOfRows: '300', cityCode: stop.city, routeId: route })).map((s) => ({ id: String(s.nodeid), ord: Number(s.nodeord) })));

async function arrivals(stop) {
  try {
    const body = await cached(`a${stop.id}`, 20000, () => getJson(`${BUS()}/ArvlInfoInqireService/getSttnAcctoArvlPrearngeInfoList`, { ...json, numOfRows: '50', cityCode: stop.city, nodeId: stop.id }, { timeout: 6000 }));
    return new Map(itemsOf(body).map((a) => [String(a.routeid), Math.max(1, Math.round(Number(a.arrtime) / 60))]));
  } catch { return new Map(); } // 버스도착정보 활용신청을 하지 않았으면 도착 시간 없이 보여 준다.
}

// 두 장소 근처 정류장을 모두 지나고, 가는 방향도 맞는 버스만 고른다.
export async function directBuses(from, to) {
  const [a, b] = await Promise.all([stopsNear(from), stopsNear(to)]);
  if (!a.length || !b.length) return { stops: a, buses: [] };
  const [ra, rb] = await Promise.all([Promise.all(a.map(routesAt)), Promise.all(b.map(routesAt))]);
  const pairs = new Map();
  a.forEach((sa, i) => ra[i].forEach((r) => b.forEach((sb, j) => {
    if (sa.id !== sb.id && !pairs.has(r.id) && rb[j].some((x) => x.id === r.id)) pairs.set(r.id, { route: r, stop: sa });
  })));
  const checked = await Promise.all([...pairs.values()].slice(0, 8).map(async ({ route, stop }) => {
    const order = await orderOf(stop, route.id);
    let best = null;
    for (const sa of a) for (const sb of b) for (const x of order) for (const y of order) {
      if (x.id !== sa.id || y.id !== sb.id || y.ord <= x.ord) continue;
      const cost = sa.m + sb.m + (y.ord - x.ord) * 60;
      if (!best || cost < best.cost) best = { cost, no: route.no, routeId: route.id, on: sa, off: sb, count: y.ord - x.ord };
    }
    return best;
  }));
  const good = checked.filter(Boolean).sort((x, y) => x.cost - y.cost).slice(0, 4);
  const eta = new Map();
  await Promise.all([...new Set(good.map((g) => g.on.id))].map(async (id) => eta.set(id, await arrivals(good.find((g) => g.on.id === id).on))));
  return { stops: a, buses: good.map((g) => ({ no: g.no, on: g.on.name, onM: g.on.m, onAt: { lat: g.on.lat, lng: g.on.lng }, off: g.off.name, offM: g.off.m, offAt: { lat: g.off.lat, lng: g.off.lng }, count: g.count, wait: eta.get(g.on.id)?.get(g.routeId) ?? null })) };
}

export async function nearby(kind, point, limit = 3) {
  const data = await readLive(kind);
  if (!data) return { ready: false, items: [] };
  const items = data.rows.map((r) => ({ ...r, m: Math.round(distanceKm(point, r) * 1000) })).sort((a, b) => a.m - b.m).slice(0, limit);
  return { ready: true, items };
}
