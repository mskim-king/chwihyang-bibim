import { getJson, itemsOf, totalOf, HOSTS, ApiError } from './datago.mjs';
import { latestPath, onnuriSpec, LOCAL_URL } from './bulk.mjs';
import { readLive } from './benefit.mjs';
import { usageOf } from './usage.mjs';
import { festivalCheck } from './festival.mjs';
import { popularOf } from './popular.mjs';
import { easyIds } from './easy.mjs';
import { arriveOf, seoulDay } from './arrive.mjs';
import { aiCheck } from './ai.mjs';
import { englishOf } from './english.mjs';
import { routeOf } from './route.mjs';
import { REGIONS, SIDO } from '../public/regions.js';

const near = { gpsLati: String(REGIONS.jeonju.center[0]), gpsLong: String(REGIONS.jeonju.center[1]) };
const bus = (op, p) => getJson(`${HOSTS.apis()}/1613000/${op}`, { _type: 'json', pageNo: '1', numOfRows: '10', ...p }, { timeout: 10000 });

const TESTS = [
  ['국문 관광정보', 'npm start', async () => {
    const n = totalOf(await getJson(`${HOSTS.apis()}/B551011/KorService2/areaBasedList2`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', numOfRows: '1', pageNo: '1', lDongRegnCd: SIDO }));
    return `전북 ${n.toLocaleString()}곳`;
  }],
  ['인기 관광지 순위', '', async () => {
    const p = await popularOf('jeonju');
    if (!p.ready) throw new ApiError(p.note);
    return `${p.month} 티맵 이동 자료, 전주 1위 ${p.items[0].name}`;
  }],
  ['무장애 여행 정보', '선택', async () => { const e = await easyIds('jeonju'); if (!e.ready) throw new ApiError(e.note); return `전주 ${e.ids.length}곳`; }],
  ...[['train', '열차 시간표'], ['exp', '고속버스 시간표'], ['sub', '시외버스 시간표']].map(([kind, name]) => [name, '선택', async () => {
    const g = (await arriveOf('jeonju', kind === 'sub' ? 'gwangju' : 'seoul', seoulDay())).direct.find((x) => x.kind === kind);
    if (!g.ready) throw new ApiError(g.note);
    return `${kind === 'sub' ? '광주' : '서울'}에서 ${g.name}까지 오늘 ${g.trips.length}편`;
  }]),
  ['AI 코스 추천', '선택', aiCheck],
  ['영문 관광정보', '선택', async () => { const e = await englishOf('jeonju', []); if (!e.ready) throw new ApiError(e.note); return `전주 ${e.total}곳`; }],
  ['자동차 길 찾기 (카카오모빌리티)', '', async () => `한옥마을에서 전주역까지 ${(await routeOf({ lat: 35.8147, lng: 127.1526 }, { lat: 35.8499, lng: 127.1617 }, 'car')).m.toLocaleString()}m`],
  ['걷는 길 찾기 (카카오맵)', '', async () => `경기전에서 오목대까지 ${(await routeOf({ lat: 35.8153, lng: 127.1498 }, { lat: 35.8137, lng: 127.1552 }, 'walk')).m.toLocaleString()}m`],
  ['축제 일정 (관광공사)', '', async () => `전북 ${(await festivalCheck('tour')).length}건`],
  ['전국문화축제표준데이터', '선택', async () => `전북 ${(await festivalCheck('std')).length}건`],
  ['전북특별자치도 문화축제정보', '선택', async () => `${(await festivalCheck('old')).length}건 (2017년 자료, 참고용)`],
  ['버스정류소정보', '', async () => `한옥마을 근처 정류소 ${itemsOf(await bus('BusSttnInfoInqireService/getCrdntPrxmtSttnList', near)).length}곳`],
  ['버스노선정보', '', async () => {
    const list = itemsOf(await bus('BusRouteInfoInqireService/getCtyCodeList', { numOfRows: '300' }));
    const [yes, no] = [true, false].map((on) => Object.values(REGIONS).filter((r) => list.some((c) => String(c.cityname).includes(r.city)) === on).map((r) => r.name).join(', '));
    return `제공: ${yes || '없음'}${no ? ` / 미제공: ${no}` : ''}`;
  }],
  ['버스도착정보', '선택', async () => { await bus('ArvlInfoInqireService/getCtyCodeList', {}); return '사용할 수 있음'; }],
  ['온누리상품권 가맹점', 'data', async () => {
    const { path, asOf } = latestPath(await onnuriSpec());
    const b = await getJson(`${HOSTS.od()}/api${path}`, { page: '1', perPage: '1', returnType: 'JSON' });
    return `${asOf} 기준 전국 ${Number(b.totalCount).toLocaleString()}곳`;
  }],
  ['지역화폐 가맹점', 'data', async () => {
    const b = await getJson(LOCAL_URL(), { page: '1', perPage: '1', returnType: 'JSON', 'cond[usage_rgn_cd::EQ]': `${SIDO}111` });
    return `전주 완산구 ${Number(b.matchCount || 0).toLocaleString()}곳`;
  }],
  ['주차장 정보', 'data', async () => `전국 ${totalOf(await getJson(`${HOSTS.std()}/openapi/tn_pubr_prkplce_info_api`, { pageNo: '1', numOfRows: '1', type: 'json' })).toLocaleString()}곳`],
  ['렌터카 업체정보', 'data', async () => `전국 ${totalOf(await getJson(`${HOSTS.std()}/openapi/tn_pubr_public_car_rental_api`, { pageNo: '1', numOfRows: '1', type: 'json' })).toLocaleString()}곳`],
];

const SERVICE = { '국문 관광정보': 'tour', '인기 관광지 순위': 'hub', '무장애 여행 정보': 'easy', '열차 시간표': 'train', '고속버스 시간표': 'expBus', '시외버스 시간표': 'suburbBus', 'AI 코스 추천': 'ai', '영문 관광정보': 'english', '자동차 길 찾기 (카카오모빌리티)': 'kakaoCar', '걷는 길 찾기 (카카오맵)': 'kakaoWalk', '축제 일정 (관광공사)': 'tour', '전국문화축제표준데이터': 'festival', '전북특별자치도 문화축제정보': 'festivalOld', '버스정류소정보': 'busStop', '버스노선정보': 'busRoute', '버스도착정보': 'busArrival', '온누리상품권 가맹점': 'onnuri', '지역화폐 가맹점': 'local', '주차장 정보': 'parking', '렌터카 업체정보': 'rental' };

export async function runChecks() {
  const live = { '온누리상품권 가맹점': 'onnuri', '지역화폐 가맹점': 'local', '주차장 정보': 'parking', '렌터카 업체정보': 'rental' };
  return Promise.all(TESTS.map(async ([name, tag, run]) => {
    const saved = live[name] ? await readLive(live[name]) : null;
    const base = { name, optional: tag === '선택', needsData: Boolean(live[name]), saved: saved?.asOf || null };
    const done = (r) => { const u = usageOf(SERVICE[name]); return { ...base, ...r, used: u.day, limit: u.dayLimit }; };
    try { return done({ ok: true, detail: await run() }); } catch (e) { return done({ ok: false, detail: e?.name === 'ApiError' ? e.message : '확인하지 못했습니다' }); }
  }));
}

const LABEL = { tour: '관광정보와 축제', hub: '인기 관광지 순위', easy: '무장애 여행', english: '영문 관광정보', festival: '전국 축제', festivalOld: '전북 축제(예전 자료)', train: '열차 시간표', expBus: '고속버스 시간표', suburbBus: '시외버스 시간표', busStop: '버스 정류소', busRoute: '버스 노선', busArrival: '버스 도착', onnuri: '온누리상품권', local: '지역화폐', parking: '주차장', rental: '렌터카', ai: 'AI 추천', kakaoMap: '카카오 지도', kakaoSearch: '카카오 장소 검색', kakaoBlog: '블로그 후기', kakaoCar: '자동차 길 찾기', kakaoWalk: '걷는 길 찾기' };
export const usageList = () => Object.entries(LABEL).map(([id, name]) => { const u = usageOf(id); return { name, used: u.day, limit: u.dayLimit }; });
