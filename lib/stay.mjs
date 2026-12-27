// 시군별 숙소. 한국관광공사 숙박정보를 하루에 한 번 받는다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, totalOf, HOSTS } from './datago.mjs';
import { REGIONS, SIDO } from '../public/regions.js';
import { samePlace } from '../public/same.js';

const DAY = 86400000, CACHE = () => process.env.CACHE_DIR || path.join(ROOT, '.cache'), running = new Map(), bad = new Map();
export async function staysOf(region) {
  if (running.has(region)) return running.get(region);
  const job = (async () => {
    const file = path.join(CACHE(), `stay-${region}.json`); let old = null;
    try { old = JSON.parse(await fs.readFile(file, 'utf8')); if (Date.now() - old.at < DAY) return old; } catch {}
    if (bad.get(region) > Date.now() - 600000) return old || { ready: false, items: [] };
    try {
      const items = [];
      for (const code of REGIONS[region].codes) for (let page = 1; page <= 5; page++) {
        const body = await getJson(`${HOSTS.apis()}/B551011/KorService2/searchStay2`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', arrange: 'C', numOfRows: '100', pageNo: String(page), lDongRegnCd: SIDO, lDongSignguCd: code });
        for (const x of itemsOf(body)) {
          const name = String(x.title || '').trim(), addr = String(x.addr1 || '').trim(), lat = Number(x.mapy), lng = Number(x.mapx), image = String(x.firstimage2 || x.firstimage || '').replace(/^http:/, 'https:');
          if (!name || !addr.includes(REGIONS[region].city) || !(lat > 33 && lng > 124)) continue;
          const spot = { id: String(x.contentid), type: '32', cat: 'rest', name, addr, lat, lng, tel: String(x.tel || '').replace(/<[^>]*>/g, ' ').trim(), image: /^https:\/\/[\w.-]*visitkorea\.or\.kr\//.test(image) ? image : '' };
          if (!items.some((y) => samePlace(y, spot))) items.push(spot);
        }
        if (page * 100 >= totalOf(body)) break;
      }
      const out = { ready: true, at: Date.now(), items };
      await fs.mkdir(CACHE(), { recursive: true }); await fs.writeFile(file, JSON.stringify(out));
      return out;
    } catch { bad.set(region, Date.now()); return old || { ready: false, items: [] }; }
  })().finally(() => running.delete(region));
  running.set(region, job);
  return job;
}
export const stayById = async (region, id) => (await staysOf(region)).items.find((x) => x.id === id);
// 객실 요금 가운데 비수기 평일 최저가. 등록한 값이라 실제와 다를 수 있어 화면에서 그렇게 알린다.
export function roomPrice(rooms) {
  const low = (key) => { const v = rooms.map((x) => Number(String(x[key] || '').replace(/[^\d]/g, ''))).filter((n) => n >= 10000 && n <= 3000000); return v.length ? Math.min(...v) : 0; };
  return { weekday: low('roomoffseasonminfee1'), weekend: low('roomoffseasonminfee2') };
}
