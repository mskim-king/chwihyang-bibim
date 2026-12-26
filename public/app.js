import { REGIONS, CATS } from './regions.js';
import { AREAS, ICON, MOON, SCENE } from './art.js';
import { buildDay, candidates, splitBudget, estimate, distanceKm } from './plan.js';

const $app = document.getElementById('app'), $sheet = document.getElementById('sheet'), $live = document.getElementById('live');
const STEPS = ['region', 'days', 'taste', 'plan', 'spend'];
const STAY = ['당일', '1박 2일', '2박 3일'], DAY = ['첫째 날', '둘째 날', '셋째 날'];
const MODES = { walk: '도보', bus: '버스', car: '자가용', rental: '렌터카', bike: '자전거' };
const KEY = 'chwihyang-bibim-v1';

// ---------- 작은 도구 ----------
const SVG = 'http://www.w3.org/2000/svg';
function make(el, attrs, kids) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}
const h = (tag, attrs, ...kids) => make(document.createElement(tag), attrs, kids);
const s = (tag, attrs, ...kids) => make(document.createElementNS(SVG, tag), attrs, kids);
const icon = (cat, size = 38, color = CATS[cat]?.ink || '#5B3A8C') => s('svg', { viewBox: '0 0 38 36', width: size, height: size, 'aria-hidden': 'true' }, s('path', { d: ICON[cat], fill: color }));
const won = (v) => v.toLocaleString('ko-KR') + '원';
const say = (t) => { $live.textContent = ''; setTimeout(() => { $live.textContent = t; }, 30); };
async function call(url, options) {
  let res;
  try { res = await fetch(url, options); } catch { throw new Error('인터넷 연결을 확인해 주세요'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || '자료를 가져오지 못했습니다');
  return body;
}
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- 상태 ----------
const fresh = () => ({ step: 'region', region: 'jeonju', stay: 2, near: 'iksan', date: localDate(new Date(Date.now() + 86400000)), budget: 50000, like: ['eat', 'shop'], day: 0, plan: null });
let st = fresh();
try {
  const old = JSON.parse(localStorage.getItem(KEY));
  if (old && REGIONS[old.region] && REGIONS[old.near] && (STEPS.includes(old.step) || old.step === 'map')) st = { ...st, ...old };
  if (!st.plan && !['region', 'days'].includes(st.step)) st.step = 'taste';
} catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
let config = { kakaoKey: '', hasDataKey: false };
const spotsBy = {}, benefitBy = {};
let ui = { leg: 0, mode: null, real: false, here: null, ticket: 0 };

const regionOfDay = (d) => (d === 2 ? st.near : st.region);
const set = (patch, focus) => { Object.assign(st, patch); save(); draw(focus); };
function goStep(step) { st.step = step; save(); draw(true); window.scrollTo(0, 0); }

async function loadSpots(region) {
  if (!spotsBy[region]) spotsBy[region] = await call(`/api/spots?region=${region}`);
  return spotsBy[region];
}
async function loadBenefits() {
  const groups = {};
  st.plan.forEach((day, d) => day.forEach(({ spot }) => { if (!benefitBy[spot.id] && !spot.custom) (groups[regionOfDay(d)] ||= []).push({ id: spot.id, name: spot.name, addr: spot.addr }); }));
  for (const [region, places] of Object.entries(groups)) {
    try {
      const r = await call(`/api/benefits?region=${region}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ places }) });
      r.items.forEach((i) => { benefitBy[i.id] = { ...i, asOf: r.asOf, ready: r.ready }; });
    } catch {}
  }
  if (st.step === 'plan' || st.step === 'spend') draw();
}

async function mix(button) {
  button.disabled = true; button.textContent = '맛있게 비비는 중';
  try {
    const need = [...new Set(Array.from({ length: st.stay }, (_, d) => regionOfDay(d)))];
    await Promise.all(need.map(loadSpots));
    const used = new Set();
    st.plan = Array.from({ length: st.stay }, (_, d) => buildDay(spotsBy[regionOfDay(d)].spots, REGIONS[regionOfDay(d)], d, st.like, used));
    st.day = 0; ui.leg = 0; ui.mode = null;
    goStep('plan');
    loadBenefits();
  } catch (e) { button.disabled = false; button.textContent = '다시 비비기'; say(e.message); alertBox(e.message); }
}
function alertBox(text) { openSheet('잠깐만요', h('p', {}, text)); }

// ---------- 공통 화면 ----------
const top = (title, back) => h('header', { class: 'top' },
  back && h('button', { class: 'back', 'aria-label': '이전 화면으로', onclick: back }, s('svg', { width: 22, height: 22, viewBox: '0 0 22 22', 'aria-hidden': 'true' }, s('path', { d: 'M14 3 L6 11 L14 19', fill: 'none', stroke: '#1D2A44', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))),
  h('h1', { tabindex: '-1' }, title));
const press = (on, label, onclick, cls = 'pick') => h('button', { class: cls, 'aria-pressed': String(on), onclick }, label);

function sourceLine() {
  const now = spotsBy[regionOfDay(st.day)];
  if (!now) return null;
  if (now.source === 'sample') return h('div', { class: 'note warn' }, h('strong', {}, '지금은 예시 장소예요'), h('span', {}, config.hasDataKey ? `관광정보를 받지 못했어요. ${now.note || ''}` : '공공데이터 인증키를 넣으면 실제 관광정보로 바뀌어요.'));
  return h('p', { class: 'src' }, `장소 자료: 한국관광공사 국문 관광정보 (${localDate(new Date(now.at))} 받음)`);
}

// ---------- 1. 지역 ----------
function regionView() {
  const r = REGIONS[st.region];
  const choose = (id) => set({ region: id, near: Object.keys(REGIONS).find((k) => k !== id), plan: null, day: 0 }, `[data-r=${id}]`);
  const map = s('svg', { viewBox: '-20 -8 390 268', role: 'img', 'aria-label': '전북 지도. 지금은 전주, 익산, 군산을 고를 수 있어요', style: 'display:block;width:100%' },
    AREAS.map((a) => s('path', { d: a.d, class: a.id && 'area', fill: a.id === st.region ? '#D9381E' : a.id ? '#FFC531' : '#EAF3EC', stroke: '#5FA28E', 'stroke-width': 2, 'stroke-linejoin': 'round', onclick: a.id && (() => choose(a.id)) })),
    AREAS.map((a) => s('text', { x: a.x, y: a.y, 'text-anchor': 'middle', 'font-size': a.id ? 16 : 13, 'font-weight': a.id ? 700 : 500, fill: a.id === st.region ? '#fff' : a.id ? '#1D2A44' : '#4F6F64', style: 'pointer-events:none' }, a.name)));
  return [top('전북 어디로 갈까?'), map, h('main', { class: 'body' },
    h('div', { class: 'g3' }, Object.entries(REGIONS).map(([id, x]) => h('button', { class: 'pick', 'data-r': id, 'aria-pressed': String(id === st.region), onclick: () => choose(id) }, x.name))),
    h('div', { class: 'note yolk' }, h('strong', {}, `${r.name}, ${r.line}`), h('span', {}, `먹거리 ${r.eatText}`), h('span', {}, `볼거리 ${r.seeText}`)),
    h('p', { class: 'soft' }, '다른 11개 시군은 차례로 열릴 예정이에요'),
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => goStep('days') }, `${r.name}에서 여행하기`)),
    h('p', { class: 'src' }, h('button', { onclick: () => { location.hash = 'check'; } }, '공공데이터 연결 점검')))];
}

// ---------- 2. 기간과 예산 ----------
function daysView() {
  const r = REGIONS[st.region];
  return [top(`${r.name}에서 며칠 놀까?`, () => goStep('region')), h('main', { class: 'body' },
    h('h2', {}, '머무는 기간'),
    h('div', { class: 'g3' }, STAY.map((name, i) => h('button', { class: 'pick tall', 'data-s': i, 'aria-pressed': String(st.stay === i + 1), onclick: () => set({ stay: i + 1, plan: null, day: 0 }, `[data-s="${i}"]`) },
      s('svg', { width: 44, height: 44, viewBox: '0 0 44 44', 'aria-hidden': 'true' }, s('circle', { cx: 22, cy: 22, r: 19, fill: '#FFC531' }), MOON[i] && s('path', { d: MOON[i], fill: '#1D2A44' })), name))),
    h('label', { class: 'field' }, '출발하는 날', h('input', { type: 'date', value: st.date, onchange: (e) => { if (e.target.value) { st.date = e.target.value; save(); } } })),
    h('h2', {}, '한 사람이 하루에 쓸 돈'),
    h('div', { class: 'g3' }, [30000, 50000, 100000].map((v) => h('button', { class: 'pick', 'data-b': v, 'aria-pressed': String(v === st.budget), onclick: () => set({ budget: v }, `[data-b="${v}"]`) }, `${v / 10000}만 원`))),
    h('p', { class: 'soft' }, '숙박비와 교통비는 빼고 계산해요'),
    st.stay === 3 && h('div', { class: 'note' }, h('strong', {}, '셋째 날은 옆 동네로 가요'),
      h('div', { class: 'row' }, Object.entries(REGIONS).filter(([id]) => id !== st.region).map(([id, x]) => h('button', { class: 'small', 'data-n': id, 'aria-pressed': String(id === st.near), onclick: () => set({ near: id, plan: null }, `[data-n=${id}]`) }, x.name)))),
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => goStep('taste') }, '하고 싶은 것 고르기')))];
}

// ---------- 3. 취향 ----------
function tasteView() {
  const scene = s('svg', { viewBox: '0 172 390 206', 'aria-hidden': 'true', style: 'display:block;width:100%;margin-bottom:-14px' });
  scene.innerHTML = SCENE; // 앱에 들어 있는 고정 그림만 넣는다.
  const all = Object.keys(CATS).every((k) => st.like.includes(k));
  const toggle = (k) => set({ like: st.like.includes(k) ? st.like.filter((x) => x !== k) : [...st.like, k], plan: null }, `[data-k=${k}]`);
  return [top('뭐 하고 싶어?', () => goStep('days')), scene, h('main', { class: 'body' },
    h('div', {}, h('h2', {}, '좋아하는 순서대로 눌러요'), h('p', { class: 'soft' }, '1번에 시간과 돈을 가장 많이 써요')),
    h('div', { class: 'g3' }, Object.entries(CATS).map(([k, c]) => {
      const n = st.like.indexOf(k) + 1;
      return h('button', { class: 'pick tall', 'data-k': k, 'aria-pressed': String(n > 0), style: n ? `border-color:${c.ink};background:${c.tint}` : '', onclick: () => toggle(k) }, n > 0 && h('span', { class: 'num' }, n), icon(k, 42), c.name);
    }), h('button', { class: 'pick tall', 'data-k': 'all', onclick: () => set({ like: all ? [] : [...st.like, ...Object.keys(CATS).filter((k) => !st.like.includes(k))], plan: null }, '[data-k=all]') }, icon('all', 42), all ? '모두 빼기' : '모두 비비기')),
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: (e) => mix(e.currentTarget) }, `${STAY[st.stay - 1]} 코스 비비기`)))];
}

// ---------- 4. 일자별 코스 ----------
function dayTabs() {
  const base = new Date(st.date + 'T00:00:00');
  return h('div', { class: 'tabs' }, st.plan.map((_, d) => {
    const x = new Date(base); x.setDate(x.getDate() + d);
    return h('button', { class: 'tab', 'data-d': d, 'aria-pressed': String(d === st.day), onclick: () => { ui.leg = 0; ui.mode = null; set({ day: d }, `[data-d="${d}"]`); } }, DAY[d], h('small', {}, `${x.getMonth() + 1}월 ${x.getDate()}일 ${REGIONS[regionOfDay(d)].name}`));
  }));
}
const splitDay = () => splitBudget(st.budget, st.like, [...new Set(st.plan[st.day].map((x) => x.cat))]);
function cashFor(cat) {
  const same = st.plan[st.day].filter((x) => x.cat === cat).length || 1;
  return Math.floor(splitDay()[cat] / same / 100) * 100;
}
const benefitTag = (id) => {
  const b = benefitBy[id], on = b?.onnuri.state, lo = b?.local.state === 'yes';
  return [on === 'yes' && '온누리', on === 'market' && '온누리 가맹점 많은 시장', lo && '지역화폐'].filter(Boolean).map((t) => h('span', { class: 'tag' }, t));
};
function picture(stop, size) {
  const c = CATS[stop.cat], box = h('span', { class: 'pic', style: `background:${c.tint}` });
  if (stop.spot.image) box.append(h('img', { src: stop.spot.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: () => box.replaceChildren(icon(stop.cat, size)) }));
  else box.append(icon(stop.cat, size));
  return box;
}
function planView() {
  const stops = st.plan[st.day], r = REGIONS[st.region];
  return [top(`${r.name} ${STAY[st.stay - 1]} 코스`, () => goStep('taste')), dayTabs(), h('main', { class: 'body' },
    stops.length ? h('ol', { class: 'stops' }, stops.map((x, i) => {
      const n = st.like.indexOf(x.cat) + 1;
      return h('li', { class: 'stop' }, picture(x, 38),
        h('button', { class: 'what', 'data-i': i, onclick: () => stopSheet(i) }, h('span', { class: 'when' }, `${x.time} ${CATS[x.cat].name}`), h('strong', {}, x.spot.name),
          h('span', { class: `cash${n ? ' like' : ''}` }, `예산 ${won(cashFor(x.cat))}${n ? `, 내 취향 ${n}번` : ''}`), h('span', { class: 'row' }, benefitTag(x.spot.id))),
        h('button', { class: 'small', 'data-w': i, 'aria-label': `${x.spot.name} 바꾸기`, onclick: () => swap(i) }, '바꾸기'));
    })) : h('p', {}, '이날 일정이 비어 있어요. 장소를 추가해 보세요.'),
    h('button', { class: 'small', onclick: addSheet }, '가고 싶은 곳 직접 추가'),
    h('div', { class: 'sum' }, h('span', {}, '이날 한 사람 예산'), h('strong', {}, won(st.budget))),
    sourceLine(),
    h('div', { class: 'end' }, h('button', { class: 'go line', disabled: !stops.length, onclick: () => { ui.leg = 0; ui.mode = null; goStep('map'); } }, '지도와 이동'), h('button', { class: 'go', onclick: () => goStep('spend') }, '어디에 쓸지 보기')))];
}
const usedIds = () => new Set(st.plan.flat().map((x) => x.spot.id));
async function swap(i) {
  const day = st.plan[st.day], stop = day[i], region = regionOfDay(st.day);
  try {
    const { spots } = await loadSpots(region);
    stop.seen = [...(stop.seen || []), stop.spot.id];
    const near = day[i - 1]?.spot.lat ? day[i - 1].spot : day.find((x, k) => k !== i && x.spot.lat)?.spot || null;
    const pick = (skip) => candidates(spots, stop.cat, { near, used: new Set([...usedIds(), ...skip]), featured: REGIONS[region].featured })[0];
    let next = pick(stop.seen);
    if (!next) { stop.seen = [stop.spot.id]; next = pick(stop.seen); } // 끝까지 봤으면 처음부터 다시
    if (!next) return say('바꿀 만한 다른 장소가 없어요');
    stop.spot = next; save(); draw(`[data-w="${i}"]`); say(`바꿨어요: ${next.name}`); loadBenefits();
  } catch (e) { alertBox(e.message); }
}
function move(i, by) {
  const day = st.plan[st.day], j = i + by;
  [day[i], day[j]] = [day[j], day[i]]; [day[i].time, day[j].time] = [day[j].time, day[i].time];
  $sheet.close(); save(); draw(`[data-i="${j}"]`); say('순서를 바꿨어요');
}

// ---------- 아래에서 올라오는 창 ----------
let sheetBack = null;
function openSheet(title, ...kids) {
  if (!$sheet.open) sheetBack = document.activeElement?.dataset?.i ? `[data-i="${document.activeElement.dataset.i}"]` : null;
  $sheet.replaceChildren(h('div', { class: 'sheet' }, h('header', {}, h('h2', { id: 'sheet-title' }, title), h('button', { class: 'small', onclick: () => $sheet.close() }, '닫기')), kids));
  if (!$sheet.open) $sheet.showModal();
}
$sheet.addEventListener('click', (e) => { if (e.target === $sheet) $sheet.close(); });
$sheet.addEventListener('close', () => { if (sheetBack) document.querySelector(sheetBack)?.focus(); sheetBack = null; });

const kakaoPoint = (p) => `${encodeURIComponent(p.name.replace(/[,/]/g, ' '))},${p.lat},${p.lng}`;
const kakaoPlace = (p) => (p.lat ? `https://map.kakao.com/link/map/${kakaoPoint(p)}` : `https://map.kakao.com/link/search/${encodeURIComponent(p.name)}`);
const out = (href, text) => h('a', { class: 'small', href, target: '_blank', rel: 'noopener' }, text);

function benefitText(b) {
  if (!b) return ['확인이 필요해요', '확인이 필요해요'];
  const o = b.onnuri, kinds = [o.paper && '지류', o.digital && '디지털'].filter(Boolean).join('·');
  return [o.state === 'yes' ? `가맹점 목록에 있어요${kinds ? ` (${kinds})` : ''}` : o.state === 'market' ? `이 시장 가맹점 ${o.count.toLocaleString()}곳` : '확인이 필요해요', b.local.state === 'yes' ? '가맹점 목록에 있어요' : '확인이 필요해요'];
}
function stopSheet(i) {
  const day = st.plan[st.day], x = day[i], p = x.spot, b = benefitBy[p.id], [on, lo] = benefitText(b);
  openSheet(p.name,
    p.image && h('img', { class: 'hero', src: p.image, alt: `${p.name} 사진`, referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }),
    p.addr && h('p', {}, p.addr), p.tel && h('p', {}, p.tel),
    h('div', { class: 'two' }, h('div', { class: 'note' }, h('span', {}, '온누리상품권'), h('strong', {}, on)), h('div', { class: 'note' }, h('span', {}, '지역화폐'), h('strong', {}, lo))),
    h('p', { class: 'soft' }, '가맹점은 바뀔 수 있으니 결제 전에 가게에 확인해 주세요.'),
    h('div', { class: 'row' }, out(kakaoPlace(p), '카카오맵에서 보기'), i > 0 && h('button', { class: 'small', onclick: () => move(i, -1) }, '앞으로'), i < day.length - 1 && h('button', { class: 'small', onclick: () => move(i, 1) }, '뒤로'),
      h('button', { class: 'small', onclick: () => { day.splice(i, 1); sheetBack = null; $sheet.close(); save(); draw(); say(`뺐어요: ${p.name}`); } }, '일정에서 빼기')));
}
async function addSheet() {
  const region = regionOfDay(st.day);
  let spots;
  try { ({ spots } = await loadSpots(region)); } catch (e) { return alertBox(e.message); }
  let cat = 'eat';
  const list = h('div', { class: 'list' }), cats = h('div', { class: 'row' });
  const input = h('input', { type: 'search', 'aria-label': '장소 이름', placeholder: '장소 이름', maxlength: 40, oninput: () => fill() });
  const add = (spot) => {
    const day = st.plan[st.day], last = day.at(-1)?.time || '08:00', hour = Math.min(22, Number(last.slice(0, 2)) + 2);
    day.push({ cat: spot.cat, time: `${String(hour).padStart(2, '0')}:00`, spot });
    $sheet.close(); save(); draw(`[data-i="${day.length - 1}"]`); say(`추가했어요: ${spot.name}`); loadBenefits();
  };
  const fill = () => {
    const q = input.value.trim(), used = usedIds();
    cats.replaceChildren(...Object.entries(CATS).map(([k, c]) => h('button', { class: 'small', 'aria-pressed': String(k === cat), onclick: () => { cat = k; fill(); } }, c.name)));
    const found = (q ? spots.filter((x) => x.name.includes(q) && !used.has(x.id)) : candidates(spots, cat, { used, featured: REGIONS[region].featured })).slice(0, 20);
    list.replaceChildren(...found.map((x) => h('button', { class: 'found', onclick: () => add(x) }, x.name, h('small', {}, `${CATS[x.cat].name}${x.addr ? `, ${x.addr}` : ''}`))));
    if (q) list.append(h('button', { class: 'found', onclick: () => add({ id: `my-${Date.now()}`, cat, name: q, addr: '', lat: null, lng: null, tel: '', image: '', custom: true }) }, `"${q}" 그대로 추가`, h('small', {}, `${CATS[cat].name}(으)로 넣어요. 위치는 카카오맵 검색으로 안내해요`)));
  };
  openSheet('가고 싶은 곳 추가', input, cats, list); fill();
}

// ---------- 5. 지도와 이동 ----------
// 실제 좌표를 그림 위에 옮긴다. 순서와 방향을 보는 용도라 축척은 맞지 않는다.
function drawnMap(stops) {
  const pts = stops.map((x, i) => ({ ...x, i })).filter((x) => x.spot.lat);
  if (!pts.length) return h('p', { style: 'padding:20px' }, '위치가 있는 장소가 없어 지도를 그리지 못했어요');
  const W = 400, H = 330, lat = pts.map((p) => p.spot.lat), lng = pts.map((p) => p.spot.lng), k = Math.cos((lat[0] * Math.PI) / 180);
  const mid = [(Math.min(...lat) + Math.max(...lat)) / 2, (Math.min(...lng) + Math.max(...lng)) / 2];
  const span = Math.max((Math.max(...lng) - Math.min(...lng)) * k / (W - 130), (Math.max(...lat) - Math.min(...lat)) / (H - 130), 0.00001);
  const at = pts.map((p) => ({ p, x: W / 2 + ((p.spot.lng - mid[1]) * k) / span, y: H / 2 + 6 - (p.spot.lat - mid[0]) / span }));
  for (let n = 0; n < 60; n++) for (const a of at) for (const b of at) { // 겹치는 그림을 조금씩 떼어 놓는다.
    if (a === b) continue;
    const dx = b.x - a.x || 0.1, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy);
    if (d < 84) { const m = (84 - d) / 4 / d; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m; }
  }
  for (const a of at) { a.x = Math.min(W - 52, Math.max(52, a.x)); a.y = Math.min(H - 58, Math.max(44, a.y)); }
  const line = at.map((a, i) => `${i ? 'L' : 'M'}${a.x.toFixed(1)} ${a.y.toFixed(1)}`).join(' ');
  const tree = (x, y) => s('g', {}, s('path', { d: `M${x} ${y + 10} v14`, stroke: '#7A4A2B', 'stroke-width': 5, 'stroke-linecap': 'round' }), s('circle', { cx: x, cy: y, r: 14, fill: '#4E9A6A' }));
  const free = [[28, 30], [372, 34], [30, 292], [370, 290], [200, 24], [200, 306], [24, 160], [378, 165]].filter(([x, y]) => at.every((a) => Math.hypot(a.x - x, a.y - y) > 72));
  return s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `그림 지도. 순서: ${pts.map((p) => p.spot.name).join(', ')}` },
    s('rect', { width: W, height: H, fill: '#CFE6C4' }), free.map(([x, y]) => tree(x, y)),
    s('path', { d: line, fill: 'none', stroke: '#FFF8E8', 'stroke-width': 24, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
    s('path', { d: line, fill: 'none', stroke: '#D9381E', 'stroke-width': 6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': '1 13' }),
    at.map(({ p, x, y }) => { const c = CATS[p.cat], name = p.spot.name.length > 9 ? p.spot.name.slice(0, 8) + '…' : p.spot.name; return s('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` },
      s('rect', { x: -28, y: -28, width: 56, height: 56, rx: 18, fill: '#fff', stroke: c.ink, 'stroke-width': 3 }), s('path', { d: ICON[p.cat], fill: c.ink, transform: 'translate(-17 -16) scale(.9)' }),
      s('circle', { cx: -26, cy: -26, r: 13, fill: '#1D2A44' }), s('text', { x: -26, y: -21, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#fff' }, p.i + 1),
      s('text', { y: 46, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#1D2A44', stroke: '#FFF8E8', 'stroke-width': 5, 'paint-order': 'stroke' }, name)); }));
}
let kakaoReady = null;
function loadKakao() {
  return kakaoReady ||= new Promise((ok, no) => {
    const tag = h('script', { src: `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(config.kakaoKey)}&autoload=false`, onload: () => (window.kakao?.maps ? window.kakao.maps.load(ok) : no(new Error())), onerror: () => no(new Error()) });
    document.head.append(tag);
  }).catch((e) => { kakaoReady = null; throw e; });
}
// 카카오는 지도를 새로 만들 때마다 1건으로 센다. 한 번 만든 지도를 계속 다시 써서 호출을 아낀다.
let live = null, liveJob = null;
async function openLive() {
  await loadKakao();
  const { ok } = await call('/api/map-permit', { method: 'POST' });
  if (!ok) throw new Error('LIMIT');
  const { maps } = window.kakao, el = h('div', { style: 'width:100%;height:100%' });
  document.querySelector('.map')?.replaceChildren(el);
  return { el, map: new maps.Map(el, { center: new maps.LatLng(...REGIONS[regionOfDay(st.day)].center), level: 5 }), marks: [], key: '' };
}
async function realMap(box, stops) {
  try {
    live ||= await (liveJob ||= openLive().finally(() => { liveJob = null; }));
    if (!box.isConnected) return;
    box.replaceChildren(live.el);
    const { maps } = window.kakao, { map } = live, key = JSON.stringify(stops.map((x) => [x.spot.id, x.cat]));
    map.relayout();
    if (live.key === key) return;
    live.marks.forEach((m) => m.setMap(null)); live.marks = []; live.key = key;
    const bounds = new maps.LatLngBounds(), path = [];
    stops.forEach((x, i) => {
      if (!x.spot.lat) return;
      const pos = new maps.LatLng(x.spot.lat, x.spot.lng); path.push(pos); bounds.extend(pos);
      live.marks.push(new maps.CustomOverlay({ map, position: pos, yAnchor: 1.1, content: h('div', { style: `background:${CATS[x.cat].ink};color:#fff;font-weight:700;border-radius:12px;padding:4px 10px;border:2px solid #fff` }, `${i + 1}. ${x.spot.name}`) }));
    });
    live.marks.push(new maps.Polyline({ map, path, strokeWeight: 5, strokeColor: '#D9381E', strokeStyle: 'shortdash' }));
    if (path.length > 1) map.setBounds(bounds); else if (path[0]) map.setCenter(path[0]);
  } catch (e) {
    if (st.step !== 'map' || !ui.real) return;
    ui.real = false;
    ui.mapNote = e.message === 'LIMIT' ? '오늘 실제 지도를 볼 수 있는 횟수를 다 써서 그림 지도로 보여 드려요. 길 안내는 카카오맵 버튼으로 계속 쓸 수 있어요.' : `카카오맵을 열지 못했어요. 카카오 개발자사이트에서 카카오맵 사용 설정이 ON인지, JavaScript SDK 도메인에 ${location.origin} 이 있는지 확인해 주세요.`;
    draw();
  }
}
const kmText = (km) => (km < 1 ? `${Math.round(km * 100) * 10}m` : `${km.toFixed(1)}km`);

const minText = (m) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);

function legs() {
  const day = st.plan[st.day], list = day.slice(1).map((b, i) => ({ from: day[i].spot, to: b.spot }));
  if (ui.here) list.unshift({ from: ui.here, to: day[0].spot });
  return list;
}
function mapView() {
  const stops = st.plan[st.day], list = legs(), leg = list[ui.leg] || list[0];
  const box = h('div', { class: 'map' });
  if (ui.real && config.kakaoKey) setTimeout(() => realMap(box, stops)); else box.append(drawnMap(stops));
  const panel = h('div', { class: 'list', 'aria-live': 'polite' });
  if (leg) { const near = leg.from.lat && leg.to.lat && distanceKm(leg.from, leg.to) < 1.2; ui.mode ||= near ? 'walk' : 'bus'; legPanel(panel, leg, ui.mode); }
  return [top('지도와 이동', () => goStep('plan')), dayTabs(), h('main', { class: 'body' },
    config.kakaoKey && h('div', { class: 'mode' }, press(!ui.real, '그림 지도', () => { ui.real = false; draw(); }, 'small'), press(ui.real, '실제 지도', () => { ui.real = true; ui.mapNote = ''; draw(); }, 'small')),
    ui.mapNote && h('p', { class: 'note warn', role: 'status' }, ui.mapNote),
    box, !ui.real && h('p', { class: 'soft' }, '그림 지도는 순서를 보는 용도예요. 거리와 길은 카카오맵에서 확인해 주세요.'),
    h('button', { class: 'small', onclick: locate }, ui.here ? '내 위치 다시 찾기' : '지금 내 위치에서 출발하기'),
    leg && [h('h2', {}, '구간별 이동 방법'),
      h('div', { class: 'row' }, list.map((l, i) => h('button', { class: 'small', 'data-l': i, 'aria-pressed': String(l === leg), style: 'white-space:normal;text-align:left', onclick: () => { ui.leg = i; ui.mode = null; draw(`[data-l="${i}"]`); } }, `${l.from.name} → ${l.to.name}`))),
      h('div', { class: 'mode' }, Object.entries(MODES).map(([k, name]) => h('button', { class: 'small', 'data-m': k, 'aria-pressed': String(k === ui.mode), onclick: () => { ui.mode = k; draw(`[data-m=${k}]`); } }, name))), panel],
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => goStep('spend') }, '어디에 쓸지 보기')))];
}
function locate(e) {
  const b = e.currentTarget;
  if (!navigator.geolocation) return alertBox('이 브라우저에서는 위치를 찾을 수 없어요');
  b.disabled = true; b.textContent = '위치를 찾는 중';
  navigator.geolocation.getCurrentPosition((p) => { ui.here = { name: '내 위치', lat: p.coords.latitude, lng: p.coords.longitude }; ui.leg = 0; ui.mode = null; if (st.step === 'map') draw(); say('내 위치를 찾았어요'); },
    (err) => { if (st.step === 'map') draw(); alertBox(err.code === 1 ? '위치 사용을 허용해 주세요. 휴대폰에서는 https 주소로 열어야 해요.' : '위치를 찾지 못했어요. 잠시 뒤 다시 해 주세요.'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}
async function legPanel(panel, { from, to }, mode) {
  const ticket = ++ui.ticket, stale = () => ticket !== ui.ticket || !panel.isConnected;
  const put = (...k) => panel.replaceChildren(...k.flat().filter(Boolean));
  if (!from.lat || !to.lat) return put(h('p', {}, '위치 정보가 없는 장소예요. 카카오맵에서 찾아 길 안내를 받아 주세요.'), out(kakaoPlace(to), `${to.name} 찾기`));
  const by = { walk: 'walk', bus: 'traffic', car: 'car', rental: 'car', bike: 'bicycle' }[mode];
  const link = out(`https://map.kakao.com/link/by/${by}/${kakaoPoint(from)}/${kakaoPoint(to)}`, '카카오맵으로 길 안내');
  const e = estimate(from, to, mode === 'walk' || mode === 'bike' ? mode : 'car');
  const head = h('p', {}, h('b', {}, `예상 ${minText(e.min)}`), `, 약 ${kmText(e.km)}`);
  if (mode === 'walk') return put(head, e.km > 3 && h('p', {}, '걷기에는 멀어요. 버스나 차를 추천해요.'), link);
  if (mode === 'bike') return put(head, st.plan && regionOfDay(st.day) === 'jeonju' && h('p', {}, '전주에는 공영자전거 꽃싱이가 있어요. 대여소와 운영 여부를 확인하고, 안전모를 꼭 써 주세요.'), link);
  put(mode === 'bus' ? null : head, h('p', {}, '찾는 중'));
  try {
    if (mode === 'bus') {
      const r = await call(`/api/bus?from=${from.lat.toFixed(6)},${from.lng.toFixed(6)}&to=${to.lat.toFixed(6)},${to.lng.toFixed(6)}`);
      if (stale()) return;
      return put(r.buses.length ? r.buses.map((b) => h('div', {}, h('b', {}, `${b.no}번`), b.wait ? `, ${b.wait}분 뒤 도착 예정` : '', h('br'), `${b.on}(걸어서 ${b.onM}m)에서 타고 ${b.count}정거장 뒤 ${b.off}에서 내려요`)) : h('p', {}, '한 번에 가는 버스를 찾지 못했어요. 갈아타는 길은 카카오맵에서 확인해 주세요.'), link, h('p', { class: 'src' }, '버스 자료: 국토교통부 TAGO'));
    }
    if (mode === 'car') {
      const r = await call(`/api/parking?at=${to.lat.toFixed(6)},${to.lng.toFixed(6)}`);
      if (stale()) return;
      return put(head, !r.ready ? h('p', {}, '주차장 자료를 아직 받지 않았어요') : r.items.length ? r.items.map((p) => h('div', {}, h('b', {}, p.name), h('br'), [`${to.name}에서 ${kmText(p.m / 1000)}`, p.kind, p.fee, p.slots && `${p.slots}면`].filter(Boolean).join(', '))) : h('p', {}, '근처 주차장을 찾지 못했어요'), link);
    }
    const r = await call(`/api/rental?at=${from.lat.toFixed(6)},${from.lng.toFixed(6)}`);
    if (stale()) return;
    return put(head, !r.ready ? h('p', {}, '렌터카 자료를 아직 받지 않았어요') : r.items.length ? r.items.map((p) => h('div', {}, h('b', {}, p.name), h('br'), [`출발지에서 ${kmText(p.m / 1000)}`, p.small && `소형차 ${won(p.small)}`, p.open && p.close && `${p.open}~${p.close}`].filter(Boolean).join(', '), h('br'), /^[\d-]{7,}$/.test(p.tel) && h('a', { href: `tel:${p.tel}` }, p.tel))) : h('p', {}, '근처 업체를 찾지 못했어요'), h('p', { class: 'soft' }, '남은 차와 요금은 업체에 확인해 주세요.'), link);
  } catch (err) { if (!stale()) put(mode === 'bus' ? null : head, h('p', {}, err.message), link); }
}

// ---------- 6. 소비 안내 ----------
function spendView() {
  const region = regionOfDay(st.day), r = REGIONS[region], split = splitDay(), day = st.plan[st.day];
  const parts = Object.entries(split).sort((a, b) => b[1] - a[1]);
  const ready = day.map((x) => benefitBy[x.spot.id]).find((b) => b?.ready);
  const can = day.filter((x) => { const b = benefitBy[x.spot.id]; return b && (b.onnuri.state !== 'unknown' || b.local.state === 'yes'); });
  return [top('이렇게 써 봐요', () => goStep('plan')), dayTabs(), h('main', { class: 'body' },
    h('div', { class: 'sum' }, h('h2', {}, `하루 ${won(st.budget)} 나누기`), h('span', { class: 'soft' }, `총 ${won(st.budget * st.stay)}`)),
    h('div', { class: 'bar', 'aria-hidden': 'true' }, parts.map(([k, v]) => h('div', { style: `width:${(v / st.budget) * 100}%;background:${CATS[k].ink}` }))),
    h('ul', { class: 'parts' }, parts.map(([k, v]) => h('li', {}, h('i', { style: `background:${CATS[k].ink}` }), h('b', {}, CATS[k].name), h('span', {}, day.filter((x) => x.cat === k).map((x) => x.spot.name).join(', ')), h('b', {}, won(v))))),
    h('p', { class: 'soft' }, '실제 가격이 아니라 취향 순서에 따라 나눈 예산이에요.'),
    h('h2', {}, `${r.name}에서 사 가면 좋은 것`),
    h('div', { class: 'g3' }, r.buy.map((name, i) => h('div', { class: 'buy', style: `background:${['#FDE4DC', '#E3E9F5', '#FFF0C6'][i]}` }, name))),
    h('div', { class: 'note' }, h('strong', {}, can.length ? '상품권을 쓰기 좋은 곳' : `${r.market}부터 들러요`),
      can.length ? can.map((x) => h('span', {}, x.spot.name, ' ', benefitTag(x.spot.id))) : h('span', {}, '온누리상품권과 지역화폐를 쓸 수 있는 가게를 확인하고 사면 할인받을 수 있어요.'),
      !ready?.ready.onnuri && !ready?.ready.local && h('span', {}, '가맹점 자료를 아직 받지 않아 가게별 표시는 나오지 않아요.')),
    ready && (ready.asOf.onnuri || ready.asOf.local) && h('p', { class: 'src' }, [ready.asOf.onnuri && `온누리상품권 가맹점 ${ready.asOf.onnuri} 기준`, ready.asOf.local && `지역화폐 가맹점 ${ready.asOf.local} 기준`].filter(Boolean).join(', ')),
    h('div', { class: 'end' }, h('button', { class: 'go line', onclick: () => goStep('map') }, '지도와 이동'), h('button', { class: 'go dark', onclick: () => { st = { ...fresh(), region: st.region }; goStep('region'); } }, '새로 비비기')))];
}

// ---------- 점검 화면 ----------
function checkView() {
  const list = h('ul', { class: 'list' }, h('li', {}, '공공데이터에 하나씩 물어보고 있어요'));
  const run = async () => {
    try {
      const { items, kakao } = await call('/api/check'), n = (v) => v.toLocaleString('ko-KR');
      list.replaceChildren(...items.map((x) => h('li', {}, h('b', {}, `${x.ok ? '연결됨' : x.optional ? '연결 안 됨 (없어도 됨)' : '연결 안 됨'}: ${x.name}`), h('br'), x.detail, h('br'), `오늘 ${n(x.used)} / ${n(x.limit)}번 사용`, x.needsData && [h('br'), x.saved ? `받아 둔 자료: ${x.saved} 기준` : '아직 자료를 받지 않았어요. npm run data 를 실행하세요'])),
        h('li', {}, h('b', {}, '카카오 실제 지도'), h('br'), `오늘 ${n(kakao.day)} / ${n(kakao.dayLimit)}번, 이번 달 ${n(kakao.month)} / ${n(kakao.monthLimit)}번 사용`));
    } catch (e) { list.replaceChildren(h('li', {}, e.message)); }
  };
  run();
  return [top('공공데이터 연결 점검', () => { location.hash = ''; }), h('main', { class: 'body' }, h('p', {}, `인증키: ${config.hasDataKey ? '들어 있음' : '없음 (.env 의 DATA_GO_KR_KEY)'}`, h('br'), `카카오맵 키: ${config.kakaoKey ? '들어 있음' : '없음 (.env 의 KAKAO_JS_KEY)'}`), list, h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => { list.replaceChildren(h('li', {}, '다시 확인하고 있어요')); run(); } }, '다시 점검')))];
}

const VIEWS = { region: regionView, days: daysView, taste: tasteView, plan: planView, map: mapView, spend: spendView };
function draw(focus) {
  ui.ticket++;
  const view = location.hash === '#check' ? checkView : VIEWS[st.step] || regionView;
  $app.replaceChildren(...view().flat(Infinity).filter(Boolean));
  if (focus) $app.querySelector(typeof focus === 'string' ? focus : 'h1')?.focus({ preventScroll: focus !== true });
}
window.addEventListener('hashchange', () => { draw(true); window.scrollTo(0, 0); });

try { config = await call('/api/config'); } catch {}
if (st.plan) { await Promise.all([...new Set(st.plan.map((_, d) => regionOfDay(d)))].map(loadSpots)).catch(() => {}); loadBenefits(); }
draw();
