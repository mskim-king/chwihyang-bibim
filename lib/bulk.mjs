import { getJson, itemsOf, totalOf, HOSTS, ApiError } from './datago.mjs';
import { REGIONS, inRegion } from '../public/regions.js';

const today = () => new Date().toISOString().slice(0, 10);
const regionOfAddr = (addr) => {
  const a = String(addr || '');
  if (!/^(전북특별자치도|전라북도|전북)\s/.test(a.trim())) return null;
  return Object.keys(REGIONS).find((k) => a.includes(REGIONS[k].city)) || null;
};
const field = (row, start) => { const k = Object.keys(row).find((x) => x.replace(/\s/g, '').startsWith(start)); return k ? String(row[k] ?? '').trim() : ''; };
const empty = () => Object.fromEntries(Object.keys(REGIONS).map((k) => [k, []]));

// 온누리상품권 자료는 새로 올라올 때마다 주소가 바뀌므로 명세에서 가장 최근 것을 찾는다.
export function latestPath(spec) {
  const found = Object.entries(spec?.paths || {}).map(([p, m]) => [String(m?.get?.summary || '').match(/(20\d{6})\s*$/)?.[1], p]).filter((x) => x[0]).sort();
  if (!found.length) throw new ApiError('자료 목록에서 최신 자료를 찾지 못했습니다');
  const [day, p] = found.at(-1);
  return { path: p, asOf: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}` };
}
export const onnuriSpec = () => getJson(`${HOSTS.docs()}/oas/docs`, { namespace: '3060079/v1' }, { key: false });

async function pages(load, log, max = 400) {
  let got = 0, total = 0;
  for (let page = 1; page <= max; page++) {
    const { rows, count, use } = await load(page);
    total = count; got += rows.length;
    rows.forEach(use);
    if (page % 10 === 0) log(`  ${got.toLocaleString()} / ${total.toLocaleString()}`);
    if (got >= total) return got;
    if (!rows.length) break;
  }
  throw new ApiError(`자료를 끝까지 받지 못했습니다 (${got}/${total})`);
}

export async function fetchOnnuri(log = () => {}) {
  const { path, asOf } = latestPath(await onnuriSpec());
  const rows = empty();
  const read = await pages(async (page) => {
    const body = await getJson(`${HOSTS.od()}/api${path}`, { page: String(page), perPage: '1000', returnType: 'JSON' }, { timeout: 40000 });
    return { rows: body.data || [], count: Number(body.totalCount), use: (r) => {
      const addr = field(r, '소재지') || field(r, '주소'), k = regionOfAddr(addr);
      if (k) rows[k].push({ name: field(r, '가맹점명'), addr, market: field(r, '소속시장명'), paper: /^y/i.test(field(r, '지류')), digital: /^y/i.test(field(r, '디지털')) });
    } };
  }, log);
  return { asOf, rows, read };
}

export const LOCAL_URL = () => `${HOSTS.apis()}/B190001/localFranchisesV3/franchiseV3`;
// 전북은 특별자치도 전환(2024년) 전 코드 45와 새 코드 52가 함께 쓰일 수 있어 둘 다 찾는다.
export const LOCAL_CODES = Object.entries(REGIONS).flatMap(([k, r]) => r.codes.flatMap((c) => [[k, `52${c}`], [k, `45${c}`]]));
export async function fetchLocal(log = () => {}) {
  const rows = empty(); let read = 0, asOf = '';
  for (const [k, code] of LOCAL_CODES) {
    log(`  지역코드 ${code}`);
    const seen = [];
    read += await pages(async (page) => {
      const body = await getJson(LOCAL_URL(), { page: String(page), perPage: '1000', returnType: 'JSON', 'cond[usage_rgn_cd::EQ]': code }, { timeout: 60000 });
      return { rows: body.data || [], count: Number(body.matchCount ?? body.totalCount ?? 0), use: (r) => {
        if (r.bzmn_stts && r.bzmn_stts !== '01') return; // 01: 계속사업자
        if (String(r.crtr_ymd || '') > asOf) asOf = String(r.crtr_ymd);
        seen.push({ name: String(r.frcs_nm || '').trim(), addr: String(r.frcs_addr || '').trim() });
      } };
    }, log);
    rows[k].push(...seen);
  }
  return { asOf: asOf ? asOf.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') : today(), rows, read };
}

async function fetchStd(op, map, log) {
  const rows = [];
  const read = await pages(async (page) => {
    const body = await getJson(`${HOSTS.std()}/openapi/${op}`, { pageNo: String(page), numOfRows: '1000', type: 'json' }, { timeout: 40000 });
    return { rows: itemsOf(body), count: totalOf(body), use: (r) => {
      const lat = Number(r.latitude), lng = Number(r.longitude), addr = String(r.rdnmadr || r.lnmadr || '').trim();
      const k = regionOfAddr(addr);
      if (k && inRegion(REGIONS[k], lat, lng)) rows.push({ region: k, addr, lat, lng, date: String(r.referenceDate || ''), tel: String(r.phoneNumber || ''), ...map(r) });
    } };
  }, log);
  return { asOf: rows.map((r) => r.date).sort().at(-1) || today(), rows, read };
}
export const fetchParking = (log = () => {}) => fetchStd('tn_pubr_prkplce_info_api', (r) => ({ name: String(r.prkplceNm || ''), kind: String(r.prkplceSe || ''), slots: Number(r.prkcmprt) || null, fee: String(r.parkingchrgeInfo || '') }), log);
export const fetchRental = (log = () => {}) => fetchStd('tn_pubr_public_car_rental_api', (r) => ({
  name: String(r.entrpsNm || ''), small: Number(String(r.cmhvhclChrge || '').replace(/,/g, '')) || null,
  open: String(r.weekdayOperOpenHhmm || ''), close: String(r.weekdayOperColseHhmm || r.weekdayOperCloseHhmm || ''),
  home: /^https?:\/\//.test(r.homepageUrl || '') ? r.homepageUrl : '',
}), log);
