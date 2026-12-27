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

// 어디에나 있는 큰 가게. 지역 가게를 먼저 보여 주려고 뒤로 보낸다. 직접 찾거나 고르는 것은 막지 않는다.
const CHAIN = /카카오프렌즈|롯데|하이마트|이마트|홈플러스|세이브존|모다아울렛|코스트코|다이소|올리브영|에잇세컨즈|유니클로|뉴코아|백화점|스타벅스|투썸|이디야|메가커피|컴포즈|빽다방|할리스|파리바게뜨|뚜레쥬르|맥도날드|버거킹|롯데리아|맘스터치|본죽/;
export const isChain = (s) => ['shop', 'rest', 'eat'].includes(s.cat) && CHAIN.test(s.name);
export function candidates(spots, cat, { near, used = new Set(), featured = [], easy = false } = {}) {
  const star = (s) => { const i = featured.findIndex((f) => s.name.replace(/\s/g, '').includes(f.replace(/\s/g, ''))); return i < 0 ? 99 : i; };
  return spots.filter((s) => s.cat === cat && !used.has(s.id)).map((s) => {
    const far = near && s.lat ? distanceKm(near, s) : 5;
    const hot = s.rank ? (101 - Math.min(100, s.rank)) / 100 : 0; // 많이 찾는 곳일수록 먼저
    const bonus = near ? (star(s) < 99 ? 1.5 : 0) + hot * 1.5 : (99 - star(s)) * 10 + hot * 300;
    const soft = easy && s.easy ? (near ? 4 : 600) : 0; // 휠체어로 다니면 편의시설 정보가 있는 곳을 먼저
    const local = isChain(s) ? 1000 : s.cat === 'shop' && /시장|장터/.test(s.name) ? (near ? -1.5 : -100) : 0;
    return { s, score: far - bonus - soft + local - (s.image ? 0.4 : 0) };
  }).sort((a, b) => a.score - b.score || a.s.name.localeCompare(b.s.name, 'ko')).map((x) => x.s);
}

// must: 미리 고른 곳. later: 이 지역에서 앞으로 남은 날의 빈자리 수. 남은 자리 안에 고른 곳이 모두 들어가게 한다.
// opt.slots: 일행의 취향을 맞출 때처럼 하루에 넣을 종류를 직접 정할 때 쓴다.
export function buildDay(spots, region, day, like, used = new Set(), must = [], later = 0, opt = {}) {
  const o = typeof opt === 'object' && opt ? opt : { easy: opt };
  // 유명한 첫 장소부터 차례로 시작해 보고, 많이 돌아가지 않는 코스를 고른다.
  let best = null;
  for (let start = 0; start < 6; start++) {
    const u = new Set(used), m = must.slice(), stops = lay(spots, region, day, like, u, m, later, o, start);
    const far = stops.slice(1).reduce((sum, x, i) => sum + (x.spot.lat && stops[i].spot.lat ? Math.max(0, distanceKm(stops[i].spot, x.spot) - 2) : 0), 0);
    if (!best || far + start * 1.5 < best.cost) best = { cost: far + start * 1.5, stops, u, m };
    if (best.cost <= (start + 1) * 1.5) break;
  }
  best.u.forEach((id) => used.add(id)); must.splice(0, must.length, ...best.m);
  return retime(best.stops);
}
function lay(spots, region, day, like, used, must, later, { easy = false, slots = slotsFor(day, like) }, start) {
  const stops = [];
  // 이미 고른 곳이 있는 날은 빈자리도 그 근처에서 채운다.
  let near = null, open = slots.length;
  const home = !later && must.find((m) => m.lat) || null;
  const wish = (list) => list.slice().sort((a, b) => (near && a.lat && b.lat ? distanceKm(near, a) - distanceKm(near, b) : 0))[0];
  must.forEach((m) => used.add(m.id));
  for (const slot of slots) {
    // 작은 시군은 어떤 종류의 장소가 없을 수 있다. 그때는 다른 종류로 빈 시간을 채운다.
    const mine = wish(must.filter((m) => m.cat === slot.cat)) || (must.length >= open + later ? wish(must) : null);
    open--;
    if (mine) must.splice(must.indexOf(mine), 1);
    const pick = mine || [slot.cat, ...['see', 'act', 'rest', 'eat', 'shop'].filter((c) => c !== slot.cat)].map((cat) => { const l = candidates(spots, cat, { near: near || home, used, featured: region.featured, easy }); return (!near && !home && l[start]) || l[0]; }).find(Boolean);
    if (!pick) continue;
    used.add(pick.id);
    if (pick.lat) near = pick;
    stops.push({ ...slot, cat: pick.cat, spot: pick });
  }
  // 자리보다 많이 골랐으면 마지막 날 뒤에 이어 붙인다.
  if (!later) for (const m of must.splice(0)) stops.push({ cat: m.cat, time: '', spot: m });
  return stops;
}

// 두 장소 사이에 걸리는 시간 어림. 가까우면 걷고, 멀면 차로 간다.
export function hop(a, b) {
  if (!a?.lat || !b?.lat) return null;
  const how = distanceKm(a, b) < 0.9 ? 'walk' : 'car', e = estimate(a, b, how);
  return { how, km: e.km, min: e.min };
}
// 머무는 시간과 이동 시간을 넣어 시간표를 다시 짠다. 점심은 11시 반, 저녁은 17시 반보다 이르지 않게 한다.
const STAYS = { see: 80, act: 80, eat: 60, shop: 50, rest: 50 };
// begin 이 있으면 그 역이나 터미널에 도착한 시각부터 시작한다.
export function retime(stops, begin) {
  const meals = stops.filter((x) => x.cat === 'eat' && !x.spot.desk).length;
  let now = 600, eaten = 0, before = null;
  if (stops[0]?.spot.desk) now = 540;
  if (begin && stops[0]) now = begin.at + (hop(begin.place, stops[0].spot)?.min ?? 20);
  for (const x of stops) {
    if (before) now += hop(before.spot, x.spot)?.min ?? 20;
    if (x.cat === 'eat' && !x.spot.desk) { eaten++; now = Math.max(now, eaten === 1 && (meals > 1 || now < 900) ? 690 : eaten === meals && meals > 1 ? 1050 : 0); }
    now = Math.ceil(now / 10) * 10;
    const at = Math.min(now, 1380);
    x.time = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
    now += x.spot.desk ? 20 : STAYS[x.cat] ?? 60; before = x;
  }
  return stops;
}

// 일행의 취향 맞추기. 순위가 높을수록 큰 점수를 주고, 저마다 한 곳은 꼭 들어가게 하루의 종류를 정한다.
export function blend(people) {
  const score = Object.fromEntries(Object.keys(CATS).map((k) => [k, 0]));
  people.forEach((p) => p.like.forEach((k, i) => { score[k] += 5 - i; }));
  return Object.keys(CATS).filter((k) => score[k]).sort((a, b) => score[b] - score[a]);
}
export function groupSlots(people, day) {
  const order = blend(people), cats = ['see', 'eat'], left = () => people.filter((p) => p.like.length && !p.like.some((k) => cats.includes(k)));
  const lone = new Set(left().map((p) => p.like[0]));
  if (lone.size > 2 && !people.some((p) => p.like.includes('see'))) cats.shift(); // 아무도 원하지 않으면 볼거리 자리를 내준다.
  while (cats.length < 4 || left().length) {
    // 아직 한 곳도 못 받은 사람을 먼저 챙기고, 모두 챙겼으면 여럿이 좋아하는 것을 넣는다.
    const wait = left(), pool = wait.length ? blend(wait) : order.filter((k) => !cats.slice(2).includes(k) && (k !== 'see' && k !== 'eat' || cats.filter((c) => c === k).length < 2));
    cats.push(pool[wait.length ? 0 : (day % Math.max(1, Math.min(2, pool.length)))] || (day % 2 ? 'rest' : 'shop'));
  }
  const last = cats.lastIndexOf('eat');
  if (last > 1) cats.push(...cats.splice(last, 1)); // 두 번째 식사는 저녁으로 보낸다.
  return cats.map((cat) => ({ cat, time: '' }));
}
export const matches = (person, stops) => stops.filter((x) => person.like.includes(x.cat)).length;

// 걸어가는 길에 들를 만한 구경거리. 물건 가게는 빼고, 휠체어나 유모차로 다니면 편의시설 정보가 있는 곳만 권한다. 조금만 돌아가면 되는 곳을 골라 가는 순서대로 준다.
const LOOK = { see: 0, shop: 0.12, act: 0.15, rest: 0.4 };
export function sightsOnWay(from, to, spots, { skip = new Set(), max = 3, easy = false } = {}) {
  const d = distanceKm(from, to);
  if (d < 0.12 || d > 2.5) return [];
  const room = Math.max(0.3, d * 0.4), picked = [], k = Math.cos((from.lat * Math.PI) / 180);
  const along = (p) => ((p.lng - from.lng) * (to.lng - from.lng) * k * k + (p.lat - from.lat) * (to.lat - from.lat)) / (((to.lng - from.lng) * k) ** 2 + (to.lat - from.lat) ** 2);
  const list = spots.filter((p) => p.lat && p.cat in LOOK && !skip.has(p.id) && (p.cat !== 'shop' || /시장|장터|거리|골목/.test(p.name)) && (!easy || p.easy)).map((p) => ({ p, a: distanceKm(from, p), b: distanceKm(p, to), t: along(p) }))
    .map((x) => ({ ...x, more: x.a + x.b - d })).filter((x) => x.more <= room && x.a > 0.05 && x.b > 0.05 && x.t > -0.1 && x.t < 1.1)
    .map((x) => ({ ...x, score: x.more + LOOK[x.p.cat] - (x.p.rank ? 0.3 : 0) - (x.p.image ? 0.08 : 0) })).sort((x, y) => x.score - y.score);
  const total = (l) => [from, ...l.map((x) => x.p), to].reduce((sum, p, i, all) => sum + (i ? distanceKm(all[i - 1], p) : 0), 0);
  for (const x of list) {
    if (picked.length >= max) break;
    if (picked.some((y) => distanceKm(x.p, y.p) < 0.05)) continue;
    const next = [...picked, x].sort((m, n) => m.t - n.t);
    if (total(next) - d <= room * 1.5) picked.splice(0, picked.length, ...next);
  }
  return picked.map((x) => x.p);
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
