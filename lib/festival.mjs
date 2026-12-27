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
import { distanceKm } from '../public/plan.js';

const DAY = 86400000, CACHE = () => process.env.CACHE_DIR || path.join(ROOT, '.cache');
const iso = (v) => { const m = String(v || '').trim().match(/^(20\d\d)[-./]?(\d\d)[-./]?(\d\d)/); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
const plus = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const cityOf = (addr) => Object.keys(REGIONS).find((k) => String(addr || '').includes(REGIONS[k].city)) || null;
const strip = (v, n = 200) => String(v || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// "2026년 제13회 부안설숭어축제"와 "부안 설숭어축제"를 같은 축제로 본다.
export const festKey = (s) => String(s || '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/20\d\d\s*(년도|년)?/g, '').replace(/제?\s*\d+\s*회/g, '').replace(/[^0-9a-zA-Z가-힣]/g, '').replace(new RegExp(`^(전북특별자치도|전북|${Object.values(REGIONS).map((r) => `${r.city}|${r.name}`).join('|')})(?=.{3})`), '');

// 옛 자료의 오타와 바뀐 이름을 지금 이름으로 고친다.
const OLD_NAME = { 수박축제: '진안고원 수박축제', '천만송이 축화축제': '천만송이 국화축제', 완주와일드푸드축제: '와일드&로컬푸드 축제' };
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

// 이름에서 "축제", "페스티벌"처럼 흔한 말을 뺀 알맹이. "장류축제"와 "장류 페스티벌"은 "장류"로 같아진다.
const CITY = new RegExp(`^(${Object.values(REGIONS).map((r) => `${r.city}|${r.name}`).join('|')})(?=.{2})`);
const core = (s) => { const k = festKey(s).toLowerCase(), c = k.replace(/(대축제|축제|페스티[벌발]|페스타|festival|문화제|한마당|큰잔치|잔치|행사)/g, '').replace(CITY, ''); return c.length >= 2 ? c : k; };
// 남는 말에 이런 낱말이 있으면 딸린 다른 행사다. "반딧불축제"와 "반딧불 농부장터"는 다르다.
const APART = /장터|마켓|야시장|콘서트|음악|뮤직|영화|대회|공연|북페어|도서전|야행|체험|학술|포럼|전시|마라톤|걷기|투어|캠핑|펍/;
// 이름만으로 같은 축제인지. 짧은 이름은 우연히 겹치기 쉬워 똑같을 때만 인정한다.
export function sameName(a, b) {
  const x = core(a), y = core(b), [p, q] = x.length <= y.length ? [x, y] : [y, x];
  return x === y || (p.length >= 3 && q.includes(p) && !APART.test(q.replace(p, '')));
}
const gap = (a, b) => Math.max(0, Date.parse(b.start) - Date.parse(a.end), Date.parse(a.start) - Date.parse(b.end)) / DAY;
const spot = (x) => (x.addr || '').match(/([가-힣0-9]+(?:대로|로|길))\s*(\d+(?:-\d+)?)/)?.slice(1).join('') || '';
const pairs = (s) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
// 같은 시군에서 이름이 같고 날짜가 3주 안이면 같은 축제다.
// 이름이 다르게 적혔어도 날짜와 장소가 똑같고 이름의 절반 이상이 겹치면 같은 축제로 본다.
export function sameFestival(a, b) {
  if (a.region !== b.region) return false;
  if (sameName(a.name, b.name)) return gap(a, b) <= 21;
  if (a.start !== b.start || a.end !== b.end) return false;
  const near = (spot(a) && spot(a) === spot(b)) || (a.lat && b.lat && distanceKm(a, b) < 0.5);
  const x = pairs(core(a.name)), y = pairs(core(b.name)), hit = [...x].filter((t) => y.has(t)).length;
  return Boolean(near) && hit > 0 && hit >= Math.min(x.size, y.size) / 2;
}
// 두 자료를 합친다. 같은 축제는 앞선 자료(관광공사)를 남기고 빈칸만 채운다. 한 자료 안에서 겹친 것도 합친다.
export function mergeFestivals(tour, std) {
  const out = [];
  for (const x of [...tour, ...std]) {
    if (!x.region || !x.name || !x.start || !x.end || x.end < x.start) continue;
    const old = out.find((y) => sameFestival(y, x));
    if (old) { for (const f of ['place', 'tel', 'about', 'addr', 'image']) old[f] ||= x[f]; old.lat ??= x.lat; old.lng ??= x.lng; } else out.push({ ...x });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}
// 여행 날짜에 열리는 것, 60일 안에 열릴 것, 예전에 이맘때(앞뒤 10일) 열리던 것
export function pickFestivals(all, old, region, from, days) {
  const to = plus(from, days - 1), mine = all.filter((x) => x.region === region);
  const md = (d) => Date.parse(`2001-${d.slice(5) === '02-29' ? '02-28' : d.slice(5)}T00:00:00Z`) / DAY;
  const near = (x) => [-365, 0, 365].some((s) => md(x.start) + s <= md(to) + 10 && md(x.end) + s >= md(from) - 10);
  const now = mine.filter((x) => x.start <= to && x.end >= from), soon = mine.filter((x) => x.start > to && x.start <= plus(to, 60)).slice(0, 12);
  // 축제마다 가장 최근 기록 하나만 본다. 해마다 달이 바뀌는 축제의 옛 날짜가 따로 나오지 않게 한다.
  const names = [], past = [];
  for (const x of [...mine, ...old.filter((x) => x.region === region).map((x) => ({ ...x, name: OLD_NAME[x.name] || x.name }))].sort((a, b) => b.start.localeCompare(a.start))) {
    // 이름이 똑같으면 날짜가 달라도 같은 축제, 일부만 겹치면 열리는 철도 비슷해야 같은 축제로 본다.
    if (names.some((n) => sameName(n.name, x.name) && (core(n.name) === core(x.name) || [-365, 0, 365].some((d) => Math.abs(md(n.start) - md(x.start) + d) <= 45)))) continue;
    names.push(x);
    // 이미 일정이 나온 축제와 몇 달씩 이어지는 행사는 지난 기록으로 보여 주지 않는다.
    if (x.end < from && Date.parse(x.end) - Date.parse(x.start) <= 31 * DAY && near(x)) past.push(x);
  }
  return {
    now, soon,
    used: past.slice(0, 10).map(({ name, start, place, addr }) => ({ name, place: place || strip(addr).replace(/^(전북특별자치도|전라북도)\s*/, ''), month: Number(start.slice(5, 7)), year: start.slice(0, 4) })),
  };
}
export async function festivalsOf(region, from, days) {
  const [tour, std, old] = await Promise.all(['tour', 'std', 'old'].map(load));
  return { ready: tour.ready || std.ready, ...pickFestivals(mergeFestivals(tour.rows, std.rows), old.rows, region, from, days), sources: { tour: tour.ready, std: std.ready, old: old.ready } };
}
export const festivalById = async (region, id) => (await load('tour')).rows.find((x) => x.id === id && x.region === region);
// 연결 점검용
export async function festivalCheck(name) { const r = await load(name); if (!r.ready) throw Object.assign(new Error(r.note), { name: 'ApiError' }); return r.rows; }
