import { getJson, itemsOf, totalOf, HOSTS } from './datago.mjs';
import { latestPath, onnuriSpec, LOCAL_URL, LOCAL_CODES } from './bulk.mjs';
import { readLive } from './benefit.mjs';
import { usageOf } from './usage.mjs';
import { REGIONS, SIDO } from '../public/regions.js';

const near = { gpsLati: String(REGIONS.jeonju.center[0]), gpsLong: String(REGIONS.jeonju.center[1]) };
const bus = (op, p) => getJson(`${HOSTS.apis()}/1613000/${op}`, { _type: 'json', pageNo: '1', numOfRows: '10', ...p }, { timeout: 10000 });

const TESTS = [
  ['국문 관광정보', 'npm start', async () => {
    const out = [];
    for (const r of Object.values(REGIONS)) {
      let n = 0;
      for (const code of r.codes) n += totalOf(await getJson(`${HOSTS.apis()}/B551011/KorService2/areaBasedList2`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', numOfRows: '1', pageNo: '1', lDongRegnCd: SIDO, lDongSignguCd: code }));
      out.push(`${r.name} ${n}곳`);
    }
    return out.join(', ');
  }],
  ['버스정류소정보', '', async () => `한옥마을 근처 정류소 ${itemsOf(await bus('BusSttnInfoInqireService/getCrdntPrxmtSttnList', near)).length}곳`],
  ['버스노선정보', '', async () => {
    const list = itemsOf(await bus('BusRouteInfoInqireService/getCtyCodeList', { numOfRows: '300' }));
    const ours = Object.values(REGIONS).map((r) => `${r.name} ${list.some((c) => String(c.cityname).includes(r.city)) ? '있음' : '없음'}`);
    return `제공 도시: ${ours.join(', ')}`;
  }],
  ['버스도착정보', '선택', async () => { await bus('ArvlInfoInqireService/getCtyCodeList', {}); return '사용할 수 있음'; }],
  ['온누리상품권 가맹점', 'data', async () => {
    const { path, asOf } = latestPath(await onnuriSpec());
    const b = await getJson(`${HOSTS.od()}/api${path}`, { page: '1', perPage: '1', returnType: 'JSON' });
    return `${asOf} 기준 전국 ${Number(b.totalCount).toLocaleString()}곳`;
  }],
  ['지역화폐 가맹점', 'data', async () => {
    const n = Object.fromEntries(Object.keys(REGIONS).map((k) => [k, 0]));
    for (const [k, code] of LOCAL_CODES) { const b = await getJson(LOCAL_URL(), { page: '1', perPage: '1', returnType: 'JSON', 'cond[usage_rgn_cd::EQ]': code }); n[k] += Number(b.matchCount || 0); }
    return Object.entries(n).map(([k, v]) => `${REGIONS[k].name} ${v.toLocaleString()}곳`).join(', ');
  }],
  ['주차장 정보', 'data', async () => `전국 ${totalOf(await getJson(`${HOSTS.std()}/openapi/tn_pubr_prkplce_info_api`, { pageNo: '1', numOfRows: '1', type: 'json' })).toLocaleString()}곳`],
  ['렌터카 업체정보', 'data', async () => `전국 ${totalOf(await getJson(`${HOSTS.std()}/openapi/tn_pubr_public_car_rental_api`, { pageNo: '1', numOfRows: '1', type: 'json' })).toLocaleString()}곳`],
];

const SERVICE = { '국문 관광정보': 'tour', '버스정류소정보': 'busStop', '버스노선정보': 'busRoute', '버스도착정보': 'busArrival', '온누리상품권 가맹점': 'onnuri', '지역화폐 가맹점': 'local', '주차장 정보': 'parking', '렌터카 업체정보': 'rental' };

export async function runChecks() {
  const live = { '온누리상품권 가맹점': 'onnuri', '지역화폐 가맹점': 'local', '주차장 정보': 'parking', '렌터카 업체정보': 'rental' };
  return Promise.all(TESTS.map(async ([name, tag, run]) => {
    const saved = live[name] ? await readLive(live[name]) : null;
    const base = { name, optional: tag === '선택', needsData: Boolean(live[name]), saved: saved?.asOf || null };
    const done = (r) => { const u = usageOf(SERVICE[name]); return { ...base, ...r, used: u.day, limit: u.dayLimit }; };
    try { return done({ ok: true, detail: await run() }); } catch (e) { return done({ ok: false, detail: e?.name === 'ApiError' ? e.message : '확인하지 못했습니다' }); }
  }));
}
