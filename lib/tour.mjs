import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, totalOf, HOSTS, serviceKey } from './datago.mjs';
import { usageOf } from './usage.mjs';
import { stayById, roomPrice } from './stay.mjs';
import { festivalById } from './festival.mjs';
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
    id: String(item.contentid), type: String(item.contenttypeid), cat: categoryOf(item), name: title, addr, lat, lng,
    tel: String(item.tel || '').replace(/<[^>]*>/g, ' ').trim(),
    image: /^https:\/\/[\w.-]*visitkorea\.or\.kr\//.test(image) ? image : '',
  };
}

// 한꺼번에 많이 부르면 서버가 오류(99)를 주므로 한 번에 하나씩 받는다.
async function fetchSpots(region) {
  const found = new Map();
  for (const code of REGIONS[region].codes) {
    for (let page = 1; page <= 10; page++) {
      const body = await getJson(`${HOSTS.apis()}/B551011/KorService2/areaBasedList2`, {
        MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', arrange: 'C',
        numOfRows: '100', pageNo: String(page), lDongRegnCd: SIDO, lDongSignguCd: code,
      });
      for (const item of itemsOf(body)) {
        const spot = TYPES.includes(String(item.contenttypeid)) && toSpot(item, region);
        if (spot) found.set(spot.id, spot);
      }
      if (page * 100 >= totalOf(body)) break;
    }
  }
  return [...found.values()];
}

export async function sampleSpots(region) {
  const all = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'sample.json'), 'utf8'));
  return all[region];
}

// 장소 한 곳의 소개글, 사진, 메뉴, 이용 시간. 한 곳에 3번을 부르므로 7일 동안 저장해 아낀다.
const clean = (v, max = 200) => String(v || '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/( ?, ?)+/g, ', ').replace(/^[, ]+|[, ]+$/g, '').slice(0, max);
const story = (v) => clean(String(v || '').replace(/<br\s*\/?>/gi, ' '), 1500);
const photo = (v) => { const u = String(v || '').replace(/^http:/, 'https:'); return /^https:\/\/[\w.-]*visitkorea\.or\.kr\//.test(u) ? u : ''; };
// 관광 종류마다 항목 이름이 다르다.
const FACTS = {
  12: { open: 'usetime', rest: 'restdate', parking: 'parking' },
  14: { open: 'usetimeculture', rest: 'restdateculture', parking: 'parkingculture', fee: 'usefee' },
  28: { open: 'usetimeleports', rest: 'restdateleports', parking: 'parkingleports', fee: 'usefeeleports' },
  15: { open: 'playtime', fee: 'usetimefestival' },
  32: { checkin: 'checkintime', checkout: 'checkouttime', parking: 'parkinglodging', book: 'reservationlodging' },
  38: { open: 'opentime', rest: 'restdateshopping', parking: 'parkingshopping', menu: 'saleitem' },
  39: { open: 'opentimefood', rest: 'restdatefood', parking: 'parkingfood', menu: 'firstmenu', more: 'treatmenu' },
};
export async function getDetail(region, id) {
  const { source, spots } = await getSpots(region), spot = spots.find((x) => x.id === id) || (source === 'live' ? await festivalById(region, id) || await stayById(region, id) : null);
  // 목록에 있는 장소만 묻는다. 아무 번호나 넣어 호출 횟수를 쓰지 못하게 한다.
  if (source !== 'live' || !spot) return { found: false };
  const file = path.join(CACHE(), `place-${id}.json`);
  try { const old = JSON.parse(await fs.readFile(file, 'utf8')); if (Date.now() - old.at < 7 * DAY) return old; } catch {}
  const ask = async (op, more = {}) => itemsOf(await getJson(`${HOSTS.apis()}/B551011/KorService2/${op}`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', contentId: id, numOfRows: '10', pageNo: '1', ...more }));
  const got = await Promise.allSettled([ask('detailCommon2'), FACTS[spot.type] ? ask('detailIntro2', { contentTypeId: spot.type }) : [], ask('detailImage2', { imageYN: 'Y' }), spot.type === '32' ? ask('detailInfo2', { contentTypeId: '32', numOfRows: '30' }) : []]);
  if (got.every((x) => x.status === 'rejected')) throw got[0].reason;
  const [common, intro, images, rooms] = got.map((x) => x.value || []);
  const out = { found: true, at: Date.now(), about: story(common[0]?.overview), photos: [...new Set(images.map((x) => photo(x.originimgurl || x.smallimageurl)).filter(Boolean))].slice(0, 6) };
  for (const [k, name] of Object.entries(FACTS[spot.type] || {})) out[k] = clean(intro[0]?.[name]);
  if (spot.type === '32') out.room = roomPrice(rooms);
  if (out.more === out.menu) out.more = '';
  if (got.every((x) => x.status === 'fulfilled')) { // 일부만 받았으면 저장하지 않고 다음에 다시 묻는다.
    await fs.mkdir(CACHE(), { recursive: true });
    await fs.writeFile(file, JSON.stringify(out));
  }
  return out;
}

// 대표 메뉴, 쉬는 날, 이용 시간만 가볍게 묻는다. 한 곳에 1번이고 30일 동안 저장한다.
const asking = new Map();
export async function introOf(region, id, cap = 600) {
  for (const [name, days] of [[`place-${id}`, 7], [`intro-${id}`, 30]]) try { const old = JSON.parse(await fs.readFile(path.join(CACHE(), `${name}.json`), 'utf8')); if (Date.now() - old.at < days * DAY) return old; } catch {}
  if (asking.has(id)) return asking.get(id);
  const { source, spots } = await getSpots(region), spot = spots.find((x) => x.id === id), names = FACTS[spot?.type];
  // 하루 몫 가운데 일부는 장소 목록과 상세 정보를 위해 남겨 둔다.
  if (source !== 'live' || !names || usageOf('tour').day > cap) return null;
  const job = (async () => {
    const [x] = itemsOf(await getJson(`${HOSTS.apis()}/B551011/KorService2/detailIntro2`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', contentId: id, contentTypeId: spot.type, numOfRows: '1', pageNo: '1' }));
    const out = { at: Date.now(), menu: clean(names.menu && x?.[names.menu], 60), more: clean(names.more && x?.[names.more], 120), rest: clean(names.rest && x?.[names.rest], 120), open: clean(names.open && x?.[names.open], 160) };
    if (out.more === out.menu) out.more = '';
    await fs.mkdir(CACHE(), { recursive: true }); await fs.writeFile(path.join(CACHE(), `intro-${id}.json`), JSON.stringify(out));
    return out;
  })().finally(() => asking.delete(id));
  asking.set(id, job);
  return job;
}
export async function menuOf(region, id) {
  const { spots } = await getSpots(region);
  return spots.find((x) => x.id === id)?.type === '39' ? introOf(region, id) : null;
}
export async function hoursOf(region, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 4) out.push(...await Promise.all(ids.slice(i, i + 4).map(async (id) => { const x = await introOf(region, id, 750).catch(() => null); return { id, rest: x?.rest || '', open: x?.open || '' }; })));
  return { items: out };
}

const running = new Map(), failed = new Map(), WAIT = 5 * 60000;
// 하루에 한 번만 새로 받는다. 실패하면 지난 자료, 그것도 없으면 예시 자료를 쓰고 이유를 함께 알린다.
// 실패하면 5분 동안 다시 묻지 않는다. 제공 기관이 멈춘 동안 모두가 오래 기다리고 하루 횟수를 쓰지 않게 한다.
export async function getSpots(region) {
  if (running.has(region)) return running.get(region);
  const job = (async () => {
    const file = path.join(CACHE(), `spots-${region}.json`);
    let old = null;
    try { old = JSON.parse(await fs.readFile(file, 'utf8')); } catch {}
    if (old && Date.now() - old.at < DAY) return { source: 'live', at: old.at, spots: old.spots };
    const id = `${region} ${serviceKey()}`, bad = failed.get(id), resting = bad && Date.now() - bad.at < WAIT; // 키를 바꾸면 바로 다시 묻는다.
    try {
      if (resting) throw bad.error;
      const spots = await fetchSpots(region);
      if (!spots.length) throw new Error('이 지역의 관광정보가 0건입니다');
      const at = Date.now();
      await fs.mkdir(CACHE(), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ at, spots }));
      return { source: 'live', at, spots };
    } catch (e) {
      if (!resting) failed.set(id, { at: Date.now(), error: e });
      if (old) return { source: 'live', at: old.at, spots: old.spots, note: e.message };
      return { source: 'sample', at: null, spots: await sampleSpots(region), note: e.message };
    }
  })().finally(() => running.delete(region));
  running.set(region, job);
  return job;
}
