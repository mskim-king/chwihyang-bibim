// 여행 날짜에 열리는 축제. 세 자료를 함께 쓴다.
//  tour: 한국관광공사 행사정보. 올해와 내년 일정이 있어 가장 먼저 믿는다.
//  std : 전국문화축제표준데이터. 지자체가 올린 일정으로 빠진 곳을 채운다. 활용신청을 하지 않았으면 건너뛴다.
//  old : 전북특별자치도_문화축제정보. 2017년 자료라 날짜로 쓰지 않고 "이맘때 열리던 축제"를 알려 줄 때만 쓴다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, totalOf, HOSTS } from './datago.mjs';
import { latestPath } from './bulk.mjs';
import { REGIONS, SIDO } from '../public/regions.js';

const DAY = 86400000, CACHE = () => process.env.CACHE_DIR || path.join(ROOT, '.cache');
const iso = (v) => { const m = String(v || '').trim().match(/^(20\d\d)[-./]?(\d\d)[-./]?(\d\d)/); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
const plus = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const cityOf = (addr) => Object.keys(REGIONS).find((k) => String(addr || '').includes(REGIONS[k].city)) || null;
const strip = (v, n = 200) => String(v || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// "2026년 제13회 부안설숭어축제"와 "부안 설숭어축제"를 같은 축제로 본다.
export const festKey = (s) => String(s || '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/20\d\d\s*(년도|년)?/g, '').replace(/제?\s*\d+\s*회/g, '').replace(/[^0-9a-zA-Z가-힣]/g, '').replace(new RegExp(`^(전북특별자치도|전북|${Object.values(REGIONS).map((r) => `${r.city}|${r.name}`).join('|')})(?=.{3})`), '');

const SOURCES = {
  async tour() {
    const rows = [], from = plus(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), -400).replaceAll('-', '');
    for (let page = 1; page <= 5; page++) {
      const body = await getJson(`${HOSTS.apis()}/B551011/KorService2/searchFestival2`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', arrange: 'C', numOfRows: '100', pageNo: String(page), eventStartDate: from, lDongRegnCd: SIDO });
      for (const x of itemsOf(body)) {
        const image = String(x.firstimage2 || x.firstimage || '').replace(/^http:/, 'https:');
        rows.push({ id: String(x.contentid), type: '15', region: cityOf(x.addr1), name: strip(x.title), start: iso(x.eventstartdate), end: iso(x.eventenddate), addr: strip(x.addr1), place: '', lat: Number(x.mapy) || null, lng: Number(x.mapx) || null, tel: strip(x.tel, 60), image: /^https:\/\/[\w.-]*visitkorea\.or\.kr\//.test(image) ? image : '' });
      }
      if (page * 100 >= totalOf(body)) break;
    }
    return rows;
  },
  async std() {
    const rows = [];
    for (let page = 1; page <= 5; page++) {
      const body = await getJson(`${HOSTS.std()}/openapi/tn_pubr_public_cltur_fstvl_api`, { pageNo: String(page), numOfRows: '1000', type: 'json' }, { timeout: 40000 });
      for (const x of itemsOf(body)) {
        const addr = strip(x.rdnmadr || x.lnmadr), region = /전북|전라북도/.test(`${addr} ${x.mnnstNm} ${x.insttNm}`) ? cityOf(addr) || cityOf(`${x.mnnstNm} ${x.insttNm}`) : null;
        if (region) rows.push({ id: `f${festKey(x.fstvlNm).slice(0, 30)}${iso(x.fstvlStartDate)}`, type: '15', region, name: strip(x.fstvlNm), start: iso(x.fstvlStartDate), end: iso(x.fstvlEndDate), addr, place: strip(x.opar, 60), lat: Number(x.latitude) || null, lng: Number(x.longitude) || null, tel: strip(x.phoneNumber, 60), image: '', about: strip(x.fstvlCo, 160) });
      }
      if (page * 1000 >= totalOf(body)) break;
    }
    return rows;
  },
  async old() {
    const { path: p } = latestPath(await getJson(`${HOSTS.docs()}/oas/docs`, { namespace: '15175138/v1' }, { key: false }));
    const body = await getJson(`${HOSTS.od()}/api${p}`, { page: '1', perPage: '500', returnType: 'JSON' });
    return (body.data || []).map((x) => ({ region: cityOf(x['소재지']), name: strip(x['축제명']), start: iso(x['축제시작일자']), end: iso(x['축제종료일자']), place: strip(x['개최장소'], 60), addr: strip(x['소재지']) }))
      .filter((x) => x.region && x.start && x.end >= x.start && Date.parse(x.end) - Date.parse(x.start) <= 31 * DAY); // 끝이 시작보다 빠르거나 몇 달짜리인 잘못 적힌 줄은 뺀다.
  },
};
const LIFE = { tour: DAY, std: 3 * DAY, old: 30 * DAY }, bad = new Map(), running = new Map();
async function load(name) {
  if (running.has(name)) return running.get(name);
  const job = (async () => {
    const file = path.join(CACHE(), `festival-${name}-2.json`); let saved = null;
    try { saved = JSON.parse(await fs.readFile(file, 'utf8')); if (Date.now() - saved.at < LIFE[name]) return saved; } catch {}
    const no = bad.get(name);
    if (no && no.at > Date.now() - 600000) return saved || { ready: false, note: no.note, rows: [] };
    try {
      const out = { ready: true, at: Date.now(), rows: await SOURCES[name]() };
      await fs.mkdir(CACHE(), { recursive: true }); await fs.writeFile(file, JSON.stringify(out));
      return out;
    } catch (e) { bad.set(name, { at: Date.now(), note: e.message }); return saved || { ready: false, note: e.message, rows: [] }; }
  })().finally(() => running.delete(name));
  running.set(name, job);
  return job;
}

// 같은 축제가 두 자료에 있으면 관광공사 쪽을 남기고 빈칸만 채운다.
export function mergeFestivals(tour, std) {
  const out = tour.filter((x) => x.region && x.start && x.end).map((x) => ({ ...x }));
  for (const x of std) {
    if (!x.start || !x.end || x.end < x.start) continue;
    const k = festKey(x.name), old = out.find((y) => { const n = festKey(y.name); return y.region === x.region && (n === k || (Math.min(n.length, k.length) >= 4 && (n.includes(k) || k.includes(n)))) && y.start <= plus(x.end, 14) && x.start <= plus(y.end, 14); });
    if (old) { for (const f of ['place', 'tel', 'about', 'addr']) old[f] ||= x[f]; old.lat ??= x.lat; old.lng ??= x.lng; } else out.push({ ...x });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}
// 여행 날짜에 열리는 것, 60일 안에 열릴 것, 예전에 이맘때(앞뒤 10일) 열리던 것
export function pickFestivals(all, old, region, from, days) {
  const to = plus(from, days - 1), mine = all.filter((x) => x.region === region);
  const md = (d) => Date.parse(`2001-${d.slice(5) === '02-29' ? '02-28' : d.slice(5)}T00:00:00Z`) / DAY;
  const near = (x) => [-365, 0, 365].some((s) => md(x.start) + s <= md(to) + 10 && md(x.end) + s >= md(from) - 10);
  const now = mine.filter((x) => x.start <= to && x.end >= from), soon = mine.filter((x) => x.start > to && x.start <= plus(to, 60)).slice(0, 12);
  // 최근 기록부터 보고, 이미 일정이 나왔거나 같은 축제면 한 번만 적는다. 몇 달씩 이어지는 행사는 뺀다.
  const names = [...now, ...soon].map((x) => festKey(x.name)), same = (k) => names.some((n) => n.includes(k) || k.includes(n));
  const past = [...mine.filter((x) => x.end < from && Date.parse(x.end) - Date.parse(x.start) <= 31 * DAY), ...old.filter((x) => x.region === region)].filter(near).sort((a, b) => b.start.localeCompare(a.start));
  return {
    now, soon,
    used: past.filter((x) => { const k = festKey(x.name); return !same(k) && names.push(k); }).slice(0, 10).map(({ name, start, place, addr }) => ({ name, place: place || strip(addr).replace(/^(전북특별자치도|전라북도)\s*/, ''), month: Number(start.slice(5, 7)), year: start.slice(0, 4) })),
  };
}
export async function festivalsOf(region, from, days) {
  const [tour, std, old] = await Promise.all(['tour', 'std', 'old'].map(load));
  return { ready: tour.ready || std.ready, ...pickFestivals(mergeFestivals(tour.rows, std.rows), old.rows, region, from, days), sources: { tour: tour.ready, std: std.ready, old: old.ready } };
}
export const festivalById = async (region, id) => (await load('tour')).rows.find((x) => x.id === id && x.region === region);
// 연결 점검용
export async function festivalCheck(name) { const r = await load(name); if (!r.ready) throw Object.assign(new Error(r.note), { name: 'ApiError' }); return r.rows; }
