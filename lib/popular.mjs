// 시군마다 사람들이 차로 많이 찾은 관광지 순위. 한국관광공사가 티맵 이동 자료로 만든 상위 100곳이다.
// 별점처럼 의견을 모은 점수가 아니라 실제 이동 기록으로 매긴 순위라서 화면에도 "티맵 인기 순위"라고 적는다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, HOSTS } from './datago.mjs';
import { REGIONS, SIDO } from '../public/regions.js';
import { distanceKm } from '../public/plan.js';

const DAY = 86400000, CACHE = () => process.env.CACHE_DIR || path.join(ROOT, '.cache');
const bad = new Map(); let base = null;
const ask = async (month, area, code) => itemsOf(await getJson(`${HOSTS.apis()}/B551011/LocgoHubTarService1/areaBasedList1`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', numOfRows: '100', pageNo: '1', baseYm: month, areaCd: area, signguCd: `${area}${code}` }));
const months = () => Array.from({ length: 24 }, (_, i) => { const d = new Date(Date.now() + 9 * 3600000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1 - i); return d.toISOString().slice(0, 7).replace('-', ''); });
// 가장 최근 달과 지역코드(새 52, 옛 45)를 한 번만 찾아 기억한다.
async function findBase() {
  if (base && Date.now() - base.at < DAY) return base;
  for (const area of [SIDO, '45']) for (const month of months()) if ((await ask(month, area, '111')).length) return (base = { month, area, at: Date.now() });
  throw new Error('인기 순위 자료를 찾지 못했습니다');
}

export async function popularOf(region) {
  const file = path.join(CACHE(), `popular-${region}.json`);
  let old = null;
  try { old = JSON.parse(await fs.readFile(file, 'utf8')); if (Date.now() - old.at < 7 * DAY) return old; } catch {}
  // 서버가 거절하면 모든 지역을, 한 지역만 비어 있으면 그 지역만 10분 동안 다시 묻지 않는다.
  const no = [bad.get('all'), bad.get(region)].find((x) => x && x.at > Date.now() - 600000);
  if (no) return old || { ready: false, note: no.note, items: [] };
  try {
    const { month, area } = await findBase(), codes = REGIONS[region].codes, items = [];
    for (const code of codes) for (const x of await ask(month, area, code)) {
      const name = String(x.hubTatsNm || '').trim(), rank = Number(x.hubRank);
      if (name && rank > 0) items.push({ id: `h${String(x.hubTatsCd || name).slice(0, 40)}`, name, rank, gu: codes.length > 1 ? String(x.signguNm || '').split(' ').at(-1) : '', kind: [x.hubCtgryLclsNm, x.hubCtgryMclsNm].filter(Boolean).join(' '), addr: String(x.hubBsicAdres || '').trim(), lat: Number(x.mapY) || null, lng: Number(x.mapX) || null });
    }
    if (!items.length) throw new Error('인기 순위 자료가 0건입니다');
    const out = { ready: true, at: Date.now(), month: `${month.slice(0, 4)}-${month.slice(4)}`, items: items.sort((a, b) => a.rank - b.rank) };
    await fs.mkdir(CACHE(), { recursive: true }); await fs.writeFile(file, JSON.stringify(out));
    return out;
  } catch (e) { console.log(`인기 순위를 붙이지 못함: ${e.message}`); bad.set(e.name === 'ApiError' ? 'all' : region, { at: Date.now(), note: e.message }); return old || { ready: false, note: e.message, items: [] }; }
}

// 두 자료가 같은 곳을 다르게 적은 이름
const ALIAS = { 옥정호출렁다리: '옥정호 출렁다리 및 붕어섬생태공원', 붕어섬: '옥정호 출렁다리 및 붕어섬생태공원', 고창고인돌군: '고창 고인돌 유적', 전봉준선생고택지: '정읍 전봉준 유적', 황토현동학유적지: '정읍 황토현 전적', 마이산석탑: '마이산 탑사', 남원유곡리와두락리가야고분홍보관: '남원유곡리와두락리고분군홍보관' };
const plain = (s, city) => (ALIAS[s.replace(/\s/g, '')] || s).replace(/메타세[콰쿼]이[아어]/, '메타세쿼이아').replace(/^전북특별자치도\s*(교육청)?/, '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^0-9a-zA-Z가-힣]/g, '').replace(new RegExp(`^${city}(시|군)?(?=.{2})`), '');
const SKIP = /숙박|호텔|모텔|펜션|리조트|콘도|휴게소|터미널|교통|주차장|골프|역$|CGV|시네마|메가박스|컨트리클럽|CC(\/|$)|수련[원관]|교육원|훈련|학교|공항|정류장|야구|축구|체육|스포츠타운|경기장|사무|안내소|매표소|지원센터|지킴터|산업단지|도매시장|키즈|승강장|건축중|부두|정류소|과학원|풋살|배드민턴|수영장|학습관|행복센터|플러스센터|SW미래|체련공원|데프콘|창고|양식장|공구거리|축제$|페스타|메가월드|점핑|너티차일드|모넬로|월드킹/;
// "한옥마을"과 "한옥마을역사관"처럼 뒤에 시설 이름이 붙으면 다른 곳이다.
const OTHER = /(관|대|점|소|카페|센터|케이블카|시장|공원)$/;
const partOf = (a, b) => { const [x, y] = a.length < b.length ? [a, b] : [b, a]; return y.endsWith(x) || (y.startsWith(x) && !OTHER.test(y.slice(x.length))); };
const catOf = (x) => { const t = `${x.kind} ${x.name}`; return /카페|커피|찻집/.test(t) ? 'rest' : /음식|식당/.test(t) ? 'eat' : /쇼핑|시장|마트/.test(t) ? 'shop' : /체험|레저|스포츠|문화시설|전시|박물관|미술관/.test(t) ? 'act' : 'see'; };
// 관광공사 장소에 순위를 붙이고, 장소 자료에 없는 인기 관광지는 새로 넣는다.
export function withRanks(spots, popular, region) {
  const city = REGIONS[region].name, list = spots.map((s) => ({ ...s })), keys = list.map((s) => plain(s.name, city));
  for (const x of popular.items) {
    const key = plain(x.name, city), km = (s) => (x.lat && s.lat ? distanceKm(x, s) : 99);
    let i = list.findIndex((s, n) => keys[n] === key && (!x.lat || km(s) < 3));
    // 이름이 일부만 같으면 가게가 옆 관광지의 순위를 가져가지 않게 종류까지 보고, 이름이 가장 비슷한 곳을 고른다.
    if (i < 0 && key.length >= 3 && !SKIP.test(x.name)) {
      const near = list.map((s, n) => ({ s, n, k: keys[n] })).filter(({ s, k }) => k.length >= 3 && partOf(k, key) && km(s) < 0.6 && (['see', 'act'].includes(s.cat) ? ['see', 'act'].includes(catOf(x)) : s.cat === catOf(x)));
      if (near.length) i = near.sort((a, b) => Math.abs(a.k.length - key.length) - Math.abs(b.k.length - key.length))[0].n;
    }
    if (i >= 0) { if (!list[i].rank) Object.assign(list[i], { rank: x.rank, gu: x.gu }); continue; }
    if (SKIP.test(`${x.kind} ${x.name}`) || !x.lat) continue;
    list.push({ id: x.id, cat: catOf(x), name: x.name, addr: x.addr, lat: x.lat, lng: x.lng, tel: '', image: '', rank: x.rank, gu: x.gu }); keys.push(key);
  }
  return list;
}
