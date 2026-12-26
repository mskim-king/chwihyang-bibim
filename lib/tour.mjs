import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, totalOf, HOSTS } from './datago.mjs';
import { REGIONS, SIDO } from '../public/regions.js';

const TYPES = ['12', '14', '28', '38', '39'];
const DAY = 24 * 60 * 60 * 1000;
const CACHE = () => process.env.CACHE_DIR || path.join(ROOT, '.cache');

export function categoryOf(item) {
  const type = String(item.contenttypeid), title = String(item.title || '');
  const cafe = item.cat3 === 'A05020900' || String(item.lclsSystm2 || '').startsWith('FD05') || /카페|커피|찻집|다방/.test(title);
  if (type === '39') return cafe ? 'rest' : 'eat';
  if (type === '38') return 'shop';
  if (type === '28' || type === '14' || /체험/.test(title)) return 'act';
  return 'see';
}

export function toSpot(item, region) {
  const lat = Number(item.mapy), lng = Number(item.mapx), title = String(item.title || '').trim();
  const addr = String(item.addr1 || '').trim();
  if (!title || !(lat > 33 && lat < 39 && lng > 124 && lng < 132)) return null;
  // 지역 코드가 달라져도 다른 시군 장소가 섞이지 않게 주소로 한 번 더 거른다.
  if (!addr.includes(REGIONS[region].city)) return null;
  const image = String(item.firstimage2 || item.firstimage || '').replace(/^http:/, 'https:');
  return {
    id: String(item.contentid), cat: categoryOf(item), name: title, addr, lat, lng,
    tel: String(item.tel || '').replace(/<[^>]*>/g, ' ').trim(),
    image: /^https:\/\/[\w.-]*visitkorea\.or\.kr\//.test(image) ? image : '',
  };
}

async function fetchSpots(region) {
  const found = new Map();
  await Promise.all(TYPES.map(async (type) => {
    for (const code of REGIONS[region].codes) {
      for (let page = 1; page <= 3; page++) {
        const body = await getJson(`${HOSTS.apis()}/B551011/KorService2/areaBasedList2`, {
          MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', arrange: 'C',
          numOfRows: '200', pageNo: String(page), contentTypeId: type, lDongRegnCd: SIDO, lDongSignguCd: code,
        });
        for (const item of itemsOf(body)) {
          const spot = toSpot(item, region);
          if (spot) found.set(spot.id, spot);
        }
        if (page * 200 >= totalOf(body)) break;
      }
    }
  }));
  return [...found.values()];
}

export async function sampleSpots(region) {
  const all = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'sample.json'), 'utf8'));
  return all[region];
}

// 음식점 한 곳의 대표 메뉴, 여는 시간, 쉬는 날. 7일 동안 저장해 호출을 아낀다.
const clean = (v) => String(v || '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/( ?, ?)+/g, ', ').replace(/^[, ]+|[, ]+$/g, '').slice(0, 200);
export async function getDetail(region, id) {
  const { source, spots } = await getSpots(region);
  // 목록에 있는 음식점만 묻는다. 아무 번호나 넣어 호출 횟수를 쓰지 못하게 한다.
  if (source !== 'live' || !spots.some((x) => x.id === id && ['eat', 'rest'].includes(x.cat))) return { found: false };
  const file = path.join(CACHE(), `food-${id}.json`);
  try { const old = JSON.parse(await fs.readFile(file, 'utf8')); if (Date.now() - old.at < 7 * DAY) return old; } catch {}
  const [x] = itemsOf(await getJson(`${HOSTS.apis()}/B551011/KorService2/detailIntro2`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', contentId: id, contentTypeId: '39', numOfRows: '1', pageNo: '1' }));
  const first = clean(x?.firstmenu), more = clean(x?.treatmenu);
  const out = { found: Boolean(x), at: Date.now(), menu: first, more: more === first ? '' : more, open: clean(x?.opentimefood), rest: clean(x?.restdatefood), parking: clean(x?.parkingfood) };
  await fs.mkdir(CACHE(), { recursive: true });
  await fs.writeFile(file, JSON.stringify(out));
  return out;
}

const running = new Map();
// 하루에 한 번만 새로 받는다. 실패하면 지난 자료, 그것도 없으면 예시 자료를 쓰고 이유를 함께 알린다.
export async function getSpots(region) {
  if (running.has(region)) return running.get(region);
  const job = (async () => {
    const file = path.join(CACHE(), `spots-${region}.json`);
    let old = null;
    try { old = JSON.parse(await fs.readFile(file, 'utf8')); } catch {}
    if (old && Date.now() - old.at < DAY) return { source: 'live', at: old.at, spots: old.spots };
    try {
      const spots = await fetchSpots(region);
      if (!spots.length) throw new Error('이 지역의 관광정보가 0건입니다');
      const at = Date.now();
      await fs.mkdir(CACHE(), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ at, spots }));
      return { source: 'live', at, spots };
    } catch (e) {
      if (old) return { source: 'live', at: old.at, spots: old.spots, note: e.message };
      return { source: 'sample', at: null, spots: await sampleSpots(region), note: e.message };
    }
  })().finally(() => running.delete(region));
  running.set(region, job);
  return job;
}
