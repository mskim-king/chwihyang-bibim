import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { REGIONS } from '../public/regions.js';
import { nameKey, inside } from '../public/same.js';

const CITY = new RegExp(`^(${Object.values(REGIONS).map((r) => r.name).join('|')})`);

export const LIVE = () => process.env.LIVE_DIR || path.join(ROOT, 'data', 'live');
const memo = new Map();
// 서버가 받은 자료가 없으면 저장소에 함께 올린 자료(data/local.json)를 쓴다.
export async function readLive(name) {
  return await readFile(path.join(LIVE(), `${name}.json`)) || (name === 'local' ? readFile(process.env.LOCAL_FILE || path.join(ROOT, 'data', 'local.json')) : null);
}
async function readFile(file) {
  try {
    const { mtimeMs } = await fs.stat(file);
    if (memo.get(file)?.mtimeMs !== mtimeMs) memo.set(file, { mtimeMs, data: JSON.parse(await fs.readFile(file, 'utf8')) });
    return memo.get(file).data;
  } catch { return null; }
}

export const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^0-9a-z가-힣]/g, '');
// "전북특별자치도 전주시 완산구 풍남문2길 63 (전동)" -> "풍남문2길63"
export const road = (s) => {
  const m = String(s || '').match(/([가-힣0-9]+(?:대로|로|길))\s*(\d+(?:-\d+)?)/);
  return m ? m[1] + m[2] : '';
};

// 이름과 도로명주소가 모두 맞을 때만 "목록에 있음"으로 본다. 못 찾았다고 "못 쓴다"고 하지 않는다.
// 한 지역이 수만 곳이라 처음 한 번만 주소별 표를 만들어 두고 찾는다.
const tables = new WeakMap();
const tableOf = (rows) => {
  if (!tables.has(rows)) { const t = new Map(); for (const r of rows) { const k = road(r.addr); if (k) (t.get(k) || t.set(k, []).get(k)).push(r); } tables.set(rows, t); }
  return tables.get(rows);
};
export function matchShop(place, rows) {
  const name = nameKey(place.name), here = tableOf(rows).get(road(place.addr)) || [];
  if (!name) return null;
  // 이름이 같은 가게를 먼저 찾고, 없으면 같은 주소에서 "맛동순두부"와 "맛동미륵산순두부"처럼 한쪽이 다른 쪽을 품은 이름을 찾는다.
  return here.find((r) => nameKey(r.name) === name) || (name.length >= 4 && here.find((r) => nameKey(r.name).length >= 4 && inside(name, nameKey(r.name)))) || null;
}
export function matchMarket(place, rows) {
  const name = norm(place.name);
  if (!/시장|상점가/.test(name)) return 0;
  const key = name.replace(CITY, '');
  return key.length < 4 ? 0 : rows.filter((r) => r.market && norm(r.market).replace(CITY, '').includes(key)).length;
}

export async function benefitsFor(region, places) {
  const [onnuri, local] = await Promise.all([readLive('onnuri'), readLive('local')]);
  const o = onnuri?.rows?.[region] || [], l = local?.rows?.[region] || [];
  return {
    asOf: { onnuri: onnuri?.asOf || null, local: local?.asOf || null },
    ready: { onnuri: o.length > 0, local: l.length > 0 },
    items: places.map((p) => {
      const shop = matchShop(p, o), market = matchMarket(p, o);
      return {
        id: p.id,
        onnuri: shop ? { state: 'yes', paper: shop.paper, digital: shop.digital } : market ? { state: 'market', count: market } : { state: 'unknown' },
        local: matchShop(p, l) ? { state: 'yes' } : { state: 'unknown' },
      };
    }),
  };
}
