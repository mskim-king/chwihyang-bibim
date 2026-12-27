// 한국관광공사 영문 관광정보(EngService2). 활용신청 전이면 비워 두고, 승인되면 저절로 켜진다.
// 영문 제목 괄호 안의 한글 이름이 같을 때만 같은 곳으로 본다. 가깝다는 이유만으로 짝짓지 않는다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, totalOf, serviceKey, HOSTS } from './datago.mjs';
import { nameKey } from '../public/same.js';
import { distanceKm } from '../public/plan.js';
import { REGIONS, SIDO } from '../public/regions.js';

const DAY = 86400000, CACHE = () => process.env.CACHE_DIR || path.join(ROOT, '.cache');
const ask = (op, more) => getJson(`${HOSTS.apis()}/B551011/EngService2/${op}`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', pageNo: '1', ...more });
const read = async (n, ms) => { try { const x = JSON.parse(await fs.readFile(path.join(CACHE(), n), 'utf8')); return Date.now() - x.at < ms ? x : null; } catch { return null; } };
const write = async (n, x) => { await fs.mkdir(CACHE(), { recursive: true }); await fs.writeFile(path.join(CACHE(), n), JSON.stringify({ at: Date.now(), ...x })); };
const plain = (v, n) => String(v || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, n);
let bad = null; const running = new Map();
async function listOf(region) {
  if (!serviceKey()) return { ready: false, rows: [], note: '공공데이터 인증키가 없습니다' };
  const old = await read(`english-${region}.json`, 7 * DAY);
  if (old) return { ready: true, rows: old.rows };
  if (bad && Date.now() - bad.at < 600000) return { ready: false, rows: [], note: bad.note };
  if (!running.has(region)) running.set(region, (async () => {
    try {
      const rows = [];
      for (const code of REGIONS[region].codes) for (let page = 1; page <= 4; page++) {
        const body = await ask('areaBasedList2', { numOfRows: '200', pageNo: String(page), arrange: 'C', lDongRegnCd: SIDO, lDongSignguCd: code });
        for (const x of itemsOf(body)) { const title = plain(x.title, 120), ko = title.match(/[(\[]([^()\[\]]*[가-힣][^()\[\]]*)[)\]]/)?.[1]; if (ko) rows.push({ id: String(x.contentid), title: title.replace(/\s*[(\[][^()\[\]]*[가-힣][^()\[\]]*[)\]]\s*/g, ' ').trim(), ko: nameKey(ko), addr: plain(x.addr1, 160), lat: Number(x.mapy), lng: Number(x.mapx) }); }
        if (page * 200 >= totalOf(body)) break;
      }
      await write(`english-${region}.json`, { rows });
      return { ready: true, rows };
    } catch (e) { bad = { at: Date.now(), note: e?.name === 'ApiError' ? e.message : '영문 관광정보를 받지 못했습니다' }; return { ready: false, rows: [], note: bad.note }; }
  })().finally(() => running.delete(region)));
  return running.get(region);
}
export async function englishOf(region, places) {
  const { ready, rows, note } = await listOf(region);
  return { ready, note, total: rows.length, items: places.map((p) => { const x = rows.find((r) => r.ko === nameKey(p.name) && (!p.lat || distanceKm(p, r) < 1)); return x ? { id: p.id, eng: x.id, title: x.title, addr: x.addr } : { id: p.id }; }) };
}
export async function englishPlace(region, id) {
  const { ready, rows } = await listOf(region);
  if (!ready || !rows.some((r) => r.id === id)) return { found: false };
  const old = await read(`english-place-${id}.json`, 30 * DAY); if (old) return { found: true, about: old.about };
  const [x] = itemsOf(await ask('detailCommon2', { contentId: id, numOfRows: '1' })), about = plain(x?.overview, 900);
  await write(`english-place-${id}.json`, { about });
  return { found: true, about };
}
