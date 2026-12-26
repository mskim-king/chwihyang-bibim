import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { REGIONS } from '../public/regions.js';

const CITY = new RegExp(`^(${Object.values(REGIONS).map((r) => r.name).join('|')})`);

export const LIVE = () => process.env.LIVE_DIR || path.join(ROOT, 'data', 'live');
const memo = new Map();
export async function readLive(name) {
  const file = path.join(LIVE(), `${name}.json`);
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
export function matchShop(place, rows) {
  const name = norm(place.name), at = road(place.addr);
  if (!name || !at) return null;
  return rows.find((r) => norm(r.name) === name && road(r.addr) === at) || null;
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
