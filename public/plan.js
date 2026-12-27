import { CATS } from './regions.js';

export function distanceKm(a, b) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const rank = (like, k) => (like.includes(k) ? like.indexOf(k) : 9);
const HOURS = ['10:00', '12:00', '14:00', '16:00'];

// 하루 4곳. 1순위 취향은 하루에 한 번 더 넣는다.
export function slotsFor(day, like) {
  const pool = ['act', 'shop', 'rest'].sort((a, b) => rank(like, a) - rank(like, b));
  const fav = like[0];
  const third = day % 2 ? pool[2] : pool[0];
  const fourth = fav === 'see' || fav === 'eat' ? fav : day % 2 ? pool[0] : pool[1];
  return ['see', 'eat', third, fourth].map((cat, i) => ({ cat, time: i === 3 && cat === 'eat' ? '18:00' : HOURS[i] }));
}

export function candidates(spots, cat, { near, used = new Set(), featured = [] } = {}) {
  const star = (s) => { const i = featured.findIndex((f) => s.name.replace(/\s/g, '').includes(f.replace(/\s/g, ''))); return i < 0 ? 99 : i; };
  return spots.filter((s) => s.cat === cat && !used.has(s.id)).map((s) => {
    const far = near && s.lat ? distanceKm(near, s) : 5;
    const hot = s.rank ? (101 - Math.min(100, s.rank)) / 100 : 0; // 많이 찾는 곳일수록 먼저
    const bonus = near ? (star(s) < 99 ? 1.5 : 0) + hot * 1.5 : (99 - star(s)) * 10 + hot * 300;
    return { s, score: far - bonus - (s.image ? 0.4 : 0) };
  }).sort((a, b) => a.score - b.score || a.s.name.localeCompare(b.s.name, 'ko')).map((x) => x.s);
}

// must: 미리 고른 곳. later: 이 지역에서 앞으로 남은 날의 빈자리 수. 남은 자리 안에 고른 곳이 모두 들어가게 한다.
export function buildDay(spots, region, day, like, used = new Set(), must = [], later = 0) {
  const stops = [];
  let near = null, open = slotsFor(day, like).length;
  const wish = (list) => list.slice().sort((a, b) => (near && a.lat && b.lat ? distanceKm(near, a) - distanceKm(near, b) : 0))[0];
  must.forEach((m) => used.add(m.id));
  for (const slot of slotsFor(day, like)) {
    // 작은 시군은 어떤 종류의 장소가 없을 수 있다. 그때는 다른 종류로 빈 시간을 채운다.
    const mine = wish(must.filter((m) => m.cat === slot.cat)) || (must.length >= open + later ? wish(must) : null);
    open--;
    if (mine) must.splice(must.indexOf(mine), 1);
    const pick = mine || [slot.cat, ...['see', 'act', 'rest', 'eat', 'shop'].filter((c) => c !== slot.cat)].map((cat) => candidates(spots, cat, { near, used, featured: region.featured })[0]).find(Boolean);
    if (!pick) continue;
    used.add(pick.id);
    if (pick.lat) near = pick;
    stops.push({ ...slot, cat: pick.cat, spot: pick });
  }
  // 자리보다 많이 골랐으면 마지막 날 뒤에 이어 붙인다.
  if (!later) for (const m of must.splice(0)) stops.push({ cat: m.cat, time: `${String(Math.min(22, Number((stops.at(-1)?.time || '08:00').slice(0, 2)) + 2)).padStart(2, '0')}:00`, spot: m });
  return stops;
}

// 예산을 취향 순서에 따라 나눈다. 실제 가격이 아니라 쓸 수 있는 돈의 배분이다.
export function splitBudget(total, like, present = Object.keys(CATS)) {
  // 그날 일정에 있는 종류에만 나눈다. 일정이 비어 있으면 모든 종류로 나눈다.
  const keys = Object.keys(CATS).filter((k) => !present.length || present.includes(k));
  const w = keys.map((k) => CATS[k].weight * (like[0] === k ? 1.7 : like.includes(k) ? 1.4 : 0.6));
  const sum = w.reduce((a, b) => a + b, 0);
  const won = w.map((v) => Math.floor((total * v) / sum / 1000) * 1000);
  won[won.indexOf(Math.max(...won))] += total - won.reduce((a, b) => a + b, 0);
  return Object.fromEntries(keys.map((k, i) => [k, won[i]]));
}

// 직선거리에 1.3을 곱해 실제 길이를 어림한다. 화면에는 반드시 "예상"으로 표시한다.
const SPEED = { walk: 4, bike: 12, car: 25 };
export function estimate(a, b, mode) {
  if (!a?.lat || !b?.lat) return null;
  const km = distanceKm(a, b) * 1.3;
  return { km, min: Math.max(1, Math.round((km / SPEED[mode]) * 60) + (mode === 'car' ? 4 : 0)) };
}
