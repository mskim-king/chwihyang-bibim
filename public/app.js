import { REGIONS, CATS } from './regions.js';
import { AREAS, ICON, MOON, SCENE } from './art.js';
import { call, sharedCode } from './bridge.js';
import { closedOn } from './hours.js';
import { pack, unpack, poster } from './share.js';
import { voice, stopVoice } from './voice.js';
import { bowl, busy, filled } from './loader.js';
import { charges, onTheWay, refundOf, stamps, stamp, isShop, FULL } from './money.js';
import { ORIGINS, GATES, VIA } from './access.js';
import { showMap, setPins, showPlaces, searchPlaces } from './kakaomap.js';
import { samePlace } from './same.js';
import { CHECKED, RATE_CHECKED, LINKS, PASS_SPOTS, PASS_MORE, STAY_DEALS, TOUR_CARD, REFUND, localOf, onnuriOf, passOf, passAdvice, cardPaused } from './deals.js';
import { buildDay, candidates, splitBudget, estimate, distanceKm, sightsOnWay, hop, retime, blend, groupSlots, matches } from './plan.js';
import { EASE_CHECKED, RENTS, desksOf, CALL_CENTER, CALL_TAXI } from './ease.js';
import { track, tracking, setTracking } from './track.js';
import { known, landing, sameChoice, isPast, keep, putBack, trail } from './flow.js';

const $app = document.getElementById('app'), $sheet = document.getElementById('sheet'), $live = document.getElementById('live');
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
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- 상태 ----------
// 타고 온 차가 있으면 첫날은 도착한 뒤부터 시간표를 짠다.
// 여행 날짜나 지역을 바꾸면 예전에 고른 차는 쓰지 않는다.
const started = () => (st.start && st.start.region === st.region && st.start.date === st.date ? st.start : null);
const clock = (day) => { const s = started(); return retime(day, s?.at && day === st.plan?.[0] ? { place: s, at: Number(s.at.slice(0, 2)) * 60 + Number(s.at.slice(3)) + 15 } : undefined); };
const today = () => localDate(new Date());
const fresh = () => ({ step: 'region', region: 'jeonju', stay: 2, near: 'iksan', date: localDate(new Date(Date.now() + 86400000)), budget: 50000, like: ['eat', 'shop'], day: 0, plan: null, want: [], easy: false });
let st = fresh();
try {
  const old = JSON.parse(localStorage.getItem(KEY));
  if (old && REGIONS[old.region] && REGIONS[old.near] && known(old.step)) st = { ...st, ...old };
  if (!REGIONS[st.region].near.includes(st.near) && !st.plan) st.near = REGIONS[st.region].near[0];
  st.step = landing(st.step, Boolean(st.plan));
  if (!st.plan && isPast(st.date, today())) st.date = fresh().date; // 지난번에 고른 날짜가 지났으면 내일로 바꾼다.
} catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
let config = { kakaoKey: '', hasDataKey: false };
const spotsBy = {}, benefitBy = {};
let ui = { leg: 0, mode: null, real: null, focus: false, here: null, ticket: 0, food: null, all: null };

const regionOfDay = (d) => (d === 2 ? st.near : st.region);
const set = (patch, focus) => { Object.assign(st, patch); save(); draw(focus); };
let arrow = false; // 화면 위 화살표를 눌러 옮기는 중인지
function goStep(step) {
  const from = st.step; stopVoice(); busy(''); st.step = step; save();
  try {
    const how = trail(history.state, from, step, arrow);
    if (how === 'back') history.back(); else if (how === 'push') history.pushState({ step, from }, ''); else history.replaceState({ step, from: how === 'stay' ? history.state?.from : null }, '');
  } catch {} // 기록을 바꾸지 못해도 화면은 옮긴다.
  draw(true); toTop();
}
// 휴대폰의 뒤로 가기. 열린 창이 있으면 창만 닫고, 없으면 앞 화면으로 간다.
window.addEventListener('popstate', (e) => {
  if (!e.state?.step || e.state.step === st.step) return;
  if ($sheet.open) { $sheet.close(); try { history.pushState({ step: st.step, from: e.state.step }, ''); } catch {} return; }
  stopVoice(); busy(''); st.step = landing(e.state.step, Boolean(st.plan));
  if (st.step === 'browse' && ui.all?.mode === 'add' && !st.plan) ui.all = null;
  if (st.step !== e.state.step) history.replaceState({ step: st.step, from: null }, '');
  save(); draw(true); toTop();
});

// ---------- 만든 코스 지키기 ----------
// 코스가 지워지거나 바뀌기 전에 묻는다. 코스가 없으면 바로 한다.
function guard(text, label, run) {
  if (!st.plan) return run();
  openSheet('만든 코스가 있어요', h('p', {}, text),
    h('button', { class: 'go', onclick: () => { sheetBack = null; $sheet.close(); if (st.step !== 'plan') goStep('plan'); } }, '만든 코스 보기'),
    h('button', { class: 'go line', onclick: () => { sheetBack = null; $sheet.close(); run(); } }, label));
}
// 지역, 기간, 취향처럼 코스를 다시 짜야 하는 것을 바꾼다. 같은 것을 다시 누르면 그대로 둔다.
function choose(patch, focus) {
  if (sameChoice(st, patch)) return;
  guard('이것을 바꾸면 지금 코스가 지워지고, 새로 비벼야 해요.', '지우고 바꾸기', () => { dropUndo(); set({ ...patch, plan: null, day: 0 }, focus); });
}
const planLink = () => st.plan && h('button', { class: 'small', onclick: () => goStep('plan') }, '만든 코스로 돌아가기');
// 출발하는 날이 지났으면 코스를 짜지 않고 날짜부터 고르게 한다.
function late() {
  if (!isPast(st.date, today())) return false;
  goStep('days'); alertBox('출발하는 날이 지났어요. 날짜를 다시 골라 주세요.');
  return true;
}
// 코스를 고친 뒤 잠시 보여 주는 되돌리기
let $undo = null, undoTimer;
function dropUndo() { clearTimeout(undoTimer); $undo?.remove(); $undo = null; }
function edited(text, old) {
  dropUndo(); say(`${text}. 되돌리기 단추로 되돌릴 수 있어요`);
  $undo = h('div', { class: 'undo' }, h('span', {}, text), h('button', { type: 'button', onclick: () => {
    dropUndo(); if (!putBack(st, old)) return;
    ui.leg = 0; ui.mode = null; ui.walk = null; save(); draw(); say('되돌렸어요'); loadBenefits();
  } }, '되돌리기'));
  document.body.append($undo); undoTimer = setTimeout(dropUndo, 10000);
}

async function loadSpots(region) {
  if (!spotsBy[region]) spotsBy[region] = await call(`/api/spots?region=${region}`);
  return spotsBy[region];
}
// 찾은 가게들이 상품권 목록에 있는지 한 번에 확인한다.
async function askBenefits(region, places) {
  const r = await call(`/api/benefits?region=${region}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ places: places.map(({ id, name, addr }) => ({ id, name, addr })) }) });
  r.items.forEach((i) => { benefitBy[i.id] = { ...i, asOf: r.asOf, ready: r.ready }; });
}
async function loadBenefits() {
  await Promise.all([...new Set(st.plan.map((_, d) => regionOfDay(d)))].map(loadSpots)).catch(() => {});
  const groups = {};
  st.plan.forEach((day, d) => day.forEach(({ spot }) => { if (!benefitBy[spot.id] && !spot.custom) (groups[regionOfDay(d)] ||= []).push({ id: spot.id, name: spot.name, addr: spot.addr }); }));
  for (const [region, places] of Object.entries(groups)) {
    try {
      await askBenefits(region, places);
    } catch {}
  }
  logPay();
  if (['plan', 'spend', 'thrift', 'money'].includes(st.step) && !$sheet.open) draw();
  for (const [d, day] of st.plan.entries()) { if (d === st.day && await askTaste(regionOfDay(d), day.map((x) => ({ ...x.spot, cat: x.cat })).filter((x) => !x.custom)) && st.step === 'plan' && !$sheet.open) draw(); }
}
// 대표 메뉴와 블로그 관심도. 한 번 물은 곳은 앱을 연 동안 다시 묻지 않는다.
const tasteBy = {};
async function askTaste(region, places) {
  const ask = places.filter((x) => !tasteBy[x.id]).slice(0, 12);
  if (!ask.length) return false;
  ask.forEach((x) => { tasteBy[x.id] = { wait: true }; });
  try {
    const { items } = await call(`/api/taste?region=${region}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ places: ask.map(({ id, name, cat }) => ({ id, name, cat })) }) });
    items.forEach((x) => { tasteBy[x.id] = x; });
    return items.some((x) => x.menu || x.total);
  } catch { ask.forEach((x) => { delete tasteBy[x.id]; }); return false; }
}
const menuLine = (id) => { const t = tasteBy[id]; return t?.menu ? h('span', { class: 'menu' }, h('b', {}, t.from === 'tour' ? '대표 메뉴 ' : '블로그에 자주 나온 메뉴 '), t.menu) : null; };
// 별점이 아니라 블로그 글 수를 다섯 단계로 나눈 값이다.
const buzz = (n) => [1, 50, 300, 1000, 5000].filter((x) => n >= x).length;
const buzzTag = (id) => { const n = tasteBy[id]?.total; return n ? h('span', { class: 'tag buzz', 'aria-label': `블로그 관심도 5단계 중 ${buzz(n)}, 글 약 ${n.toLocaleString()}건` }, '관심도 ', h('span', { class: 'dots', 'aria-hidden': 'true' }, '●'.repeat(buzz(n)), h('i', {}, '●'.repeat(5 - buzz(n)))), ` 후기 ${n.toLocaleString()}건`) : null; };
// 내가 매긴 별점. 이 기기에만 저장한다.
let stars = {}; try { stars = JSON.parse(localStorage.getItem('chwihyang-bibim-stars')) || {}; } catch {}
const starTag = (p) => (stars[p.name] ? h('span', { class: 'tag star' }, `내 별점 ${'★'.repeat(stars[p.name])}`) : null);
function starBox(p) {
  const box = h('div', { class: 'stars' });
  const paint = () => box.replaceChildren(h('span', {}, '다녀왔다면 내 별점'), ...[1, 2, 3, 4, 5].map((n) => h('button', { 'aria-label': `별 ${n}개`, 'aria-pressed': String((stars[p.name] || 0) >= n), onclick: () => { if (stars[p.name] === n) delete stars[p.name]; else stars[p.name] = n; try { localStorage.setItem('chwihyang-bibim-stars', JSON.stringify(stars)); } catch {} paint(); } }, (stars[p.name] || 0) >= n ? '★' : '☆')));
  paint(); return box;
}

// 쉬는 날. 관광공사에 등록된 글을 읽어 여행하는 날과 맞춰 본다.
const hoursBy = {};
async function askHours(region, spots) {
  const ask = [...new Set(spots.map((x) => x.id))].filter((id) => /^\d+$/.test(id) && !hoursBy[id]);
  for (let i = 0; i < ask.length; i += 16) {
    try { (await call(`/api/hours?region=${region}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ask.slice(i, i + 16) }) })).items.forEach((x) => { hoursBy[x.id] = x; }); } catch {}
  }
}
const restOn = (spot, d) => closedOn(hoursBy[spot.id]?.rest, dateOfDay(d));
function restLine(spot, d) {
  const r = restOn(spot, d);
  return r.state === 'closed' ? h('span', { class: 'ease hard' }, `이날 쉬는 곳이에요 (${r.why})`) : r.state === 'check' && ['eat', 'act', 'rest'].includes(spot.cat) ? h('span', { class: 'when' }, `쉬는 날 확인: ${r.why}`) : null;
}
// picks: AI 가 날마다 고른 장소. slots: 일행의 취향에 맞춘 하루의 종류.
async function makePlan({ picks = [], slots } = {}) {
  const daysOf = Array.from({ length: st.stay }, (_, d) => regionOfDay(d)), need = [...new Set(daysOf)];
  busy('장소를 고르고 있어요');
  await Promise.all(need.map(loadSpots));
  const avoid = daysOf.map(() => new Set()), mine = new Set(st.want.map((w) => w.spot.id));
  let plan;
  // 쉬는 곳이 나오면 빼고 다시 짠다. 이용자가 직접 고른 곳은 빼지 않고 화면에서 알린다.
  for (let n = 0; n < 4; n++) {
    const used = new Set(), wish = {}, first = picks.map((l, d) => l.map((p) => spotsBy[daysOf[d]].spots.find((x) => x.id === p.id)).filter((x) => x && !avoid[d].has(x.id) && !mine.has(x.id)));
    for (const k of need) wish[k] = st.want.filter((w) => w.region === k).map((w) => w.spot);
    first.flat().forEach((x) => used.add(x.id));
    plan = daysOf.map((k, d) => {
      const later = daysOf.slice(d + 1).filter((x) => x === k).length * 4, here = spotsBy[k].spots.filter((x) => !avoid[d].has(x.id)), opt = { easy: st.easy, slots: slots?.(d) };
      if (!first[d]?.length) return buildDay(here, REGIONS[k], d, st.like, used, wish[k], later, opt);
      const own = wish[k].splice(0, Math.max(0, 4 - first[d].length) + (later ? 0 : 99)); // 직접 고른 곳을 AI 가 고른 곳과 함께 넣는다.
      return buildDay(here, REGIONS[k], d, st.like, used, [...own, ...first[d]], 0, opt);
    });
    busy(n ? '쉬는 곳을 빼고 다시 비벼요' : '쉬는 날을 확인하고 있어요');
    await Promise.all(need.map((k) => askHours(k, plan.flatMap((day, d) => (daysOf[d] === k ? day.map((x) => x.spot) : [])))));
    let bad = 0;
    plan.forEach((day, d) => day.forEach((x) => { if (!mine.has(x.spot.id) && restOn(x.spot, d).state === 'closed') { avoid[d].add(x.spot.id); bad++; } }));
    if (!bad) break;
  }
  picks.forEach((l, d) => l.forEach((p) => { const x = plan[d]?.find((y) => y.spot.id === p.id); if (x && p.why) x.why = p.why; }));
  return plan;
}
function startPlan(plan, extra = {}) {
  dropUndo();
  busy(''); st.plan = plan; st.ai = extra.ai || null; st.hotels = {}; if (st.plan[0]) clock(st.plan[0]);
  st.trip = Math.random().toString(36).slice(2, 12); logTrip();
  st.day = 0; ui.leg = 0; ui.mode = null; ui.focus = false;
  goStep('plan'); loadBenefits();
}
async function mix(button) {
  button.disabled = true; busy('맛있게 비비는 중');
  try { const plan = await makePlan(); if (st.step !== 'taste') return; startPlan(plan); } catch (e) { busy(''); button.disabled = false; button.textContent = '다시 비비기'; say(e.message); alertBox(e.message); }
}

// ---------- AI 에게 부탁하기 ----------
const EXAMPLES = ['부모님과 가는데 많이 못 걸으세요. 매운 건 빼고 하루 5만 원', '아이와 체험 위주로 1박 2일, 시장도 들르고 싶어요', '혼자 조용히 카페와 책방, 당일치기'];
const post = (url, data) => call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
const aiNote = () => h('p', { class: 'src' }, '적은 글은 AI 서비스로 보내고 이 앱의 서버에는 저장하지 않아요. 이름, 연락처, 건강 정보는 적지 마세요. AI 기능은 만 18세 이상만 써 주세요. AI는 관광공사에 등록된 곳에서만 고르며, 틀릴 수 있어요. 말로 입력하면 브라우저의 음성 인식 서비스가 글로 바꾸고, 이 앱은 소리를 저장하지 않아요.');
function askView() {
  const box = h('textarea', { rows: 4, maxlength: 400, 'aria-label': '원하는 여행', placeholder: EXAMPLES[0] }, st.wishText || '');
  const status = h('p', { class: 'soft', role: 'status' });
  const mic = voice(box, h('button', { class: 'go line mic', type: 'button' }, '말로 입력하기'), (m) => { status.textContent = m; });
  const go = (e) => {
    const b = e.currentTarget;
    stopVoice();
    if (box.value.trim().length < 4 || !late()) guard('AI와 비비면 지금 코스가 새 코스로 바뀌어요.', 'AI와 새로 비비기', () => run(b));
  };
  const run = async (b) => {
    const t = box.value.trim(), { region: r0, near, stay, budget, like, easy, plan, day } = st, old = { region: r0, near, stay, budget, like, easy, plan, day };
    let done = false;
    if (t.length < 4) { status.textContent = '어떤 여행을 원하는지 조금 더 적어 주세요.'; return box.focus(); }
    b.disabled = true; busy('AI가 부탁을 읽고 있어요', '10초쯤 걸려요'); st.wishText = t;
    try {
      const x = await post('/api/ai-read', { text: t });
      if (st.step !== 'ask') return;
      const region = x.region || st.region;
      Object.assign(st, { region, near: region === st.region ? st.near : REGIONS[region].near[0], stay: x.stay || st.stay, budget: x.budget || st.budget, like: x.like.length ? x.like : st.like, easy: x.easy || st.easy, plan: null, day: 0 }); save();
      busy('AI가 장소를 고르고 있어요', `${x.understood || ''} ${x.region ? '' : `지역을 말하지 않아 지금 고른 ${REGIONS[region].name}에서 찾아요.`}`.trim());
      done = await aiPlan({ note: [t, x.wish].filter(Boolean).join(' / '), avoid: x.avoid });
    } catch (err) { busy(''); b.disabled = false; status.textContent = err.message; }
    finally { if (!done) { Object.assign(st, old); save(); if (st.step !== 'ask') draw(); } } // 만들지 못했으면 전에 만든 코스와 고른 것을 그대로 둔다.
  };
  return [top('말로 부탁하기', () => goStep('region')), h('main', { class: 'body' },
    h('p', {}, '누구와 어떤 여행을 하고 싶은지 편하게 적어 주세요. AI가 조건을 읽고 공공데이터에 있는 장소로 코스를 짜요.'), box, mic, status,
    h('div', { class: 'facts' }, EXAMPLES.map((x) => h('button', { class: 'found', onclick: () => { box.value = x; box.focus(); } }, x))),
    aiNote(),
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: go }, 'AI와 코스 비비기')))];
}
async function aiPlan({ note = '', avoid = '', people = [] }) {
  const dates = Array.from({ length: Math.min(st.stay, 2) }, (_, d) => dateOfDay(d));
  const x = await post(`/api/ai-pick?region=${st.region}`, { dates, like: st.like, easy: Boolean(st.easy), budget: st.budget, note, avoid, people });
  const plan = await makePlan({ picks: x.days, slots: people.length ? (d) => groupSlots(people, d) : undefined });
  if (!['ask', 'group'].includes(st.step)) { busy(''); return false; }
  track('use', { region: st.region, what: people.length ? 'group' : 'ai' });
  startPlan(plan, { ai: { by: 'ai', summary: x.summary, deal: x.deal, people } });
  return true;
}
// ---------- 일행과 취향 맞추기 ----------
// 일행의 바라는 점. 글로 쓰거나 말로 입력한다.
function wishRow(p) {
  const field = h('input', { type: 'text', maxlength: 60, 'aria-label': `${p.name}의 바람`, placeholder: '바라는 점 (예: 매운 건 못 먹어요)', value: p.note, onchange: (e) => { p.note = e.target.value.trim(); save(); } }), told = h('p', { class: 'soft', role: 'status' });
  return [h('div', { class: 'find' }, field, voice(field, h('button', { class: 'small mic', type: 'button', 'aria-label': `${p.name}의 바람 말로 입력하기` }, '말로 입력'), (m) => { told.textContent = m; })), told];
}
function groupView() {
  const people = st.people ||= [{ name: '나', like: st.like.slice(0, 3), note: '' }, { name: '일행 1', like: [], note: '' }], ready = people.filter((p) => p.like.length).length >= 2;
  const toggle = (p, k) => { p.like = p.like.includes(k) ? p.like.filter((x) => x !== k) : p.like.length < 3 ? [...p.like, k] : p.like; };
  const go = (e, ai) => { const b = e.currentTarget; if (!late()) guard('취향을 맞춰 비비면 지금 코스가 새 코스로 바뀌어요.', '새로 비비기', () => run(b, ai)); };
  const run = async (b, ai) => {
    const like = st.like; b.disabled = true; busy(ai ? 'AI가 취향을 조율하고 있어요' : '모두의 취향을 비비는 중', ai ? '10초쯤 걸려요' : '');
    const list = people.filter((p) => p.like.length); st.like = blend(list); save();
    try {
      if (ai) return await aiPlan({ people: list });
      const plan = await makePlan({ slots: (d) => groupSlots(list, d) }); if (st.step !== 'group') return; track('use', { region: st.region, what: 'group' });
      startPlan(plan, { ai: { by: 'rule', summary: '', deal: [], people: list } });
    } catch (err) { busy(''); st.like = like; save(); draw(); alertBox(err.message); }
  };
  return [top('일행과 취향 맞추기', () => goStep('taste')), h('main', { class: 'body' },
    h('p', {}, '저마다 좋아하는 것을 순서대로 3개까지 골라요. 모두가 하루에 한 곳은 만족하는 코스를 짜요.'),
    people.map((p, i) => h('section', { class: 'person' }, h('div', { class: 'sum' }, h('input', { type: 'text', maxlength: 10, 'aria-label': `${i + 1}번째 사람 별명`, value: p.name, onchange: (e) => { p.name = e.target.value.trim() || `일행 ${i}`; save(); } }), people.length > 2 && h('button', { class: 'small', onclick: () => { people.splice(i, 1); save(); draw(); } }, '빼기')),
      h('div', { class: 'g5' }, Object.entries(CATS).map(([k, c]) => { const n = p.like.indexOf(k) + 1; return h('button', { class: 'pick low', 'data-p': `${i}${k}`, 'aria-pressed': String(n > 0), onclick: () => { toggle(p, k); save(); draw(`[data-p="${i}${k}"]`); } }, n ? `${n} ${c.name}` : c.name); })),
      config.hasAi && wishRow(p))),
    people.length < 4 && h('button', { class: 'small', onclick: () => { people.push({ name: `일행 ${people.length}`, like: [], note: '' }); save(); draw(); } }, '한 사람 더'),
    !ready && h('p', { class: 'soft' }, '두 사람 이상 취향을 골라 주세요.'), config.hasAi && aiNote(),
    h('div', { class: 'end' }, h('button', { class: config.hasAi ? 'go line' : 'go', disabled: !ready, onclick: (e) => go(e, false) }, config.hasAi ? '바로 맞추기' : '취향 맞춰 비비기'), config.hasAi && h('button', { class: 'go', disabled: !ready, onclick: (e) => go(e, true) }, 'AI에게 조율 부탁')))];
}
// 조율 결과. 맞는 곳의 수는 AI 말이 아니라 실제 코스를 센 값이다.
function aiBox() {
  const a = st.ai; if (!a) return null;
  const stops = st.plan.flat().filter((x) => !x.spot.desk), day = st.plan[st.day].filter((x) => !x.spot.desk);
  return h('div', { class: 'note ai' }, h('strong', {}, a.people?.length ? '일행 취향 조율 결과' : 'AI가 짠 코스'), a.summary && h('span', {}, a.summary),
    (a.people || []).map((p, i) => h('span', {}, h('b', {}, `${p.name}: `), `좋아하는 종류 ${stops.length}곳 중 ${matches(p, stops)}곳, 이날은 ${matches(p, day)}곳`, h('br'), `맞춘 곳: ${stops.filter((x) => p.like.includes(x.cat)).slice(0, 4).map((x) => x.spot.name.replace(/\s*[[(].*$/, '')).join(', ') || '없음'}`, a.deal?.[i]?.text && [h('br'), a.deal[i].text])),
    h('span', { class: 'when' }, a.by === 'ai' ? 'AI가 쓴 설명이라 틀릴 수 있어요. 장소는 관광공사 자료예요.' : '저마다 고른 순서에 점수를 매겨 맞췄어요.'));
}

// 이용 통계. 이름과 위치는 보내지 않고, 직접 적은 장소 이름도 지운다.
const publicName = (p) => (p.custom && !p.desk ? '직접 넣은 곳' : p === ui.here ? '지금 있는 곳' : p.name);
function logTrip() {
  if (!st.plan || !st.trip) return;
  track('trip', { trip: st.trip, region: st.region, near: st.stay === 3 ? st.near : null, stay: st.stay, date: st.date, budget: st.budget, like: st.like, easy: Boolean(st.easy),
    days: st.plan.map((day, d) => ({ region: regionOfDay(d), stops: day.map((x) => ({ name: publicName(x.spot), cat: x.cat, lat: x.spot.custom && !x.spot.desk ? null : x.spot.lat, lng: x.spot.custom && !x.spot.desk ? null : x.spot.lng })) })) });
}
// 버스가 없는 구간은 교통 정책에 쓰인다. 자료를 다 받지 못한 때는 없다고 세지 않는다.
const logBus = (region, from, to, r) => (r.buses.length || r.sure) && track('bus', { region, from: publicName(from), to: publicName(to), found: r.buses.length > 0 });
// 코스에 담긴 가게가 지역화폐 가맹점 목록에 있었는지. 시군이 가맹을 권할 곳을 찾는 데 쓴다. 목록을 받은 때만 센다.
function logPay() {
  if (!st.trip || !st.plan) return;
  const by = {};
  st.plan.forEach((day, d) => day.forEach((x) => { const b = benefitBy[x.spot.id]; if (!x.spot.custom && !x.spot.desk && b?.ready.local && isShop(x.spot, x.cat)) (by[regionOfDay(d)] ||= []).push({ name: x.spot.name, ok: b.local.state === 'yes', won: cashOn(d, x.cat) }); }));
  Object.entries(by).forEach(([region, stops]) => track('pay', { trip: st.trip, region, stops }));
}
const logMove = (from, to, mode) => st.trip && track('move', { trip: st.trip, region: regionOfDay(st.day), from: publicName(from), to: publicName(to), mode });
function alertBox(text) { openSheet('잠깐만요', h('p', {}, text)); }

// ---------- 공통 화면 ----------
const top = (title, back) => h('header', { class: 'top' },
  back && h('button', { class: 'back', 'aria-label': '이전 화면으로', onclick: () => { arrow = true; try { back(); } finally { arrow = false; } } }, s('svg', { width: 22, height: 22, viewBox: '0 0 22 22', 'aria-hidden': 'true' }, s('path', { d: 'M14 3 L6 11 L14 19', fill: 'none', stroke: '#1D2A44', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))),
  h('h1', { tabindex: '-1' }, title));
const press = (on, label, onclick, cls = 'pick') => h('button', { class: cls, 'aria-pressed': String(on), onclick }, label);

function sourceLine() {
  const now = spotsBy[regionOfDay(st.day)];
  if (!now) return null;
  if (now.source === 'sample') return h('div', { class: 'note warn' }, h('strong', {}, '지금은 예시 장소예요'), h('span', {}, config.hasDataKey ? `관광정보를 받지 못했어요. ${now.note || ''}` : '공공데이터 인증키를 넣으면 실제 관광정보로 바뀌어요.'));
  return h('p', { class: 'src' }, `장소 자료: 한국관광공사 국문 관광정보 (${localDate(new Date(now.at))} 받음)`);
}

// ---------- 축제 ----------
const festBy = {}, md = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const term = (x) => (x.start === x.end ? md(x.start) : `${md(x.start)}~${md(x.end)}`);
const festSpot = (x) => ({ id: x.id, cat: 'act', name: x.name, addr: x.addr || x.place || '', lat: x.lat, lng: x.lng, tel: x.tel, image: x.image, kind: `축제, ${term(x)}` });
// 그날 열리는 축제를 보여 주고, 다가오는 축제와 예전에 이맘때 열리던 축제는 눌러서 보게 한다.
function festBox(region, date, add) {
  const key = `${region} ${date}`, f = festBy[key];
  if (!f) { festBy[key] = { wait: true }; call(`/api/festivals?region=${region}&from=${date}&days=1`).then((r) => { festBy[key] = r; if (['plan', 'region'].includes(st.step) && !$sheet.open && (r.now.length || r.soon.length || r.used.length)) draw(); }).catch(() => { delete festBy[key]; festBy[key] = { now: [], soon: [], used: [] }; }); return null; }
  if (f.wait || !(f.now.length || f.soon.length || f.used.length)) return null;
  const name = REGIONS[region].name, show = (x) => openSheet(x.name, placeInfo(festSpot(x), region), h('p', { class: 'soft' }, '날짜가 바뀔 수 있으니 가기 전에 주최 측에 확인해 주세요.'), add && x.start <= date && x.end >= date && !inPlan(festSpot(x)) && h('button', { class: 'go', onclick: () => addToDay(festSpot(x)) }, '이날 일정에 추가'));
  const row = (x) => h('button', { class: 'found', onclick: () => show(x) }, h('b', {}, x.name), h('br'), h('span', { class: 'soft' }, [term(x), x.place || x.addr.replace(/^(전북특별자치도|전라북도|전북)\s*/, '')].filter(Boolean).join(', ')));
  const more = () => openSheet(`${name} 축제`,
    f.now.length > 0 && [h('h3', {}, `${md(date)}에 열려요`), f.now.map(row)],
    f.soon.length > 0 && [h('h3', {}, '두 달 안에 열려요'), f.soon.map(row)],
    f.used.length > 0 && [h('h3', {}, '예전에 이맘때 열리던 축제'), h('p', { class: 'soft' }, '괄호 안은 지난 기록이에요. 올해도 열리는지, 날짜가 언제인지는 시군에 확인하세요.'), h('ul', { class: 'list' }, f.used.map((x) => h('li', {}, `${x.name} (${x.year}년 ${x.month}월, ${x.place})`)))],
    h('p', { class: 'src' }, '축제 자료: 한국관광공사 행사정보, 전국문화축제표준데이터, 전북특별자치도 문화축제정보'));
  return h('div', { class: 'note yolk' }, h('strong', {}, f.now.length ? `${md(date)}, ${name}에서 축제가 열려요` : `${md(date)}에 확인된 ${name} 축제는 없어요`),
    f.now.slice(0, 2).map(row), (f.now.length > 2 || f.soon.length > 0 || f.used.length > 0) && h('button', { class: 'small', onclick: more }, f.now.length > 2 ? `축제 ${f.now.length}개 모두 보기` : f.soon.length ? `다가오는 축제 ${f.soon.length}개 보기` : '이맘때 열리던 축제 보기'));
}

// ---------- 1. 지역 ----------
function regionView() {
  const r = REGIONS[st.region], mine = st.want.filter((w) => w.region === st.region).length;
  const idOf = (name) => Object.keys(REGIONS).find((k) => REGIONS[k].name === name);
  const go = (id) => choose({ region: id, near: REGIONS[id].near[0] }, `[data-r=${id}]`);
  const map = s('svg', { viewBox: '-20 -8 390 268', role: 'img', 'aria-label': '전북 지도. 14개 시군에서 여행할 곳을 고르세요', style: 'display:block;width:100%' },
    AREAS.map((a) => { const id = idOf(a.name); return s('path', { d: a.d, class: 'area', fill: id === st.region ? '#D9381E' : '#FFC531', stroke: '#FFF8E8', 'stroke-width': 2, 'stroke-linejoin': 'round', onclick: () => go(id) }); }),
    AREAS.map((a) => s('text', { x: a.x, y: a.y, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: idOf(a.name) === st.region ? '#fff' : '#1D2A44', style: 'pointer-events:none' }, a.name)));
  return [top('전북 어디로 갈까?'), map, h('main', { class: 'body' },
    h('div', { class: 'g5' }, Object.entries(REGIONS).map(([id, x]) => h('button', { class: 'pick low', 'data-r': id, 'aria-pressed': String(id === st.region), onclick: () => go(id) }, x.name))),
    h('div', { class: 'note yolk' }, h('strong', {}, `${r.name}, ${r.line}`), h('span', {}, `먹거리 ${r.eatText}`), h('span', {}, `볼거리 ${r.seeText}`)),
    festBox(st.region, st.date, false),
    planLink(),
    config.hasAi && h('button', { class: 'go dark', onclick: () => goStep('ask') }, '말로 부탁하기 (AI)'),
    h('div', { class: 'end' }, h('button', { class: 'go line', onclick: () => openAll('want') }, mine ? `고른 곳 ${mine}곳` : '가고 싶은 곳 고르기'), h('button', { class: 'go', onclick: () => { track('use', { region: st.region, what: 'start' }); goStep('days'); } }, '여행하기')),
    h('button', { class: 'small', onclick: () => openThrift() }, `${r.name} 할인 정보 미리 보기`),
    h('p', { class: 'src' }, tracking() ? '더 나은 관광 정책을 위해 고른 지역, 코스, 출발 도시, 이동 방법을 이름과 위치 없이 모아요. ' : '이용 통계에 보태지 않고 있어요. ', h('button', { onclick: () => { setTracking(!tracking()); draw(); } }, tracking() ? '보태지 않기' : '다시 보태기')),
    h('p', { class: 'src' }, h('button', { onclick: () => { location.hash = 'check'; } }, '공공데이터 연결 점검')))];
}

// ---------- 2. 기간과 예산 ----------
const BUDGETS = [30000, 50000, 100000, 150000, 200000, 300000];
function daysView() {
  const r = REGIONS[st.region], PAST = '지난 날짜예요. 오늘이나 그 뒤의 날짜를 골라 주세요.', told = h('p', { class: 'ease hard', role: 'status' }, isPast(st.date, today()) ? PAST : '');
  return [top(`${r.name}에서 며칠 놀까?`, () => goStep('region')), h('main', { class: 'body' },
    planLink(),
    h('h2', {}, '머무는 기간'),
    h('div', { class: 'g3' }, STAY.map((name, i) => h('button', { class: 'pick tall', 'data-s': i, 'aria-pressed': String(st.stay === i + 1), onclick: () => choose({ stay: i + 1 }, `[data-s="${i}"]`) },
      s('svg', { width: 44, height: 44, viewBox: '0 0 44 44', 'aria-hidden': 'true' }, s('circle', { cx: 22, cy: 22, r: 19, fill: '#FFC531' }), MOON[i] && s('path', { d: MOON[i], fill: '#1D2A44' })), name))),
    h('label', { class: 'field' }, '출발하는 날', h('input', { type: 'date', value: st.date, min: today(), onblur: (e) => { if (e.target.value !== st.date) e.target.value = st.date; }, onchange: (e) => { if (!e.target.value) return; if (isPast(e.target.value, today())) { told.textContent = PAST; return; } told.textContent = ''; const had = started(); st.date = e.target.value; if (st.plan?.[0]) clock(st.plan[0]); save(); if (had && !started()) say('날짜가 바뀌어 골라 둔 기차나 버스를 뺐어요. 다시 골라 주세요'); } })), told,
    h('h2', {}, '한 사람이 하루에 쓸 돈'),
    h('div', { class: 'g3' }, BUDGETS.map((v) => h('button', { class: 'pick', 'data-b': v, 'aria-pressed': String(v === st.budget), onclick: () => set({ budget: v }, `[data-b="${v}"]`) }, `${v / 10000}만 원`))),
    h('label', { class: 'field' }, '직접 입력', h('span', { class: 'money' }, h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, 'aria-label': '하루 예산, 만 원 단위', placeholder: '예: 25', value: BUDGETS.includes(st.budget) ? '' : st.budget / 10000, onchange: (e) => { const n = Math.min(200, Math.floor(Number(e.target.value.replace(/\D/g, '')))); if (n >= 1) set({ budget: n * 10000 }); else draw(); } }), '만 원')),
    h('p', { class: 'soft' }, '숙박비와 교통비는 빼고 계산해요'),
    st.stay === 3 && h('div', { class: 'note' }, h('strong', {}, '셋째 날은 옆 동네로 가요'),
      h('div', { class: 'row' }, r.near.map((id) => [id, REGIONS[id]]).map(([id, x]) => h('button', { class: 'small', 'data-n': id, 'aria-pressed': String(id === st.near), onclick: () => choose({ near: id }, `[data-n=${id}]`) }, x.name)))),
    h('button', { class: 'small', onclick: openAccess }, `기차·버스로 ${r.name} 가는 방법`),
    h('h2', {}, '함께 가는 사람'),
    h('button', { class: 'pick', 'data-e': 1, 'aria-pressed': String(Boolean(st.easy)), onclick: () => choose({ easy: !st.easy }, '[data-e]') }, '휠체어나 유모차와 함께 가요'),
    st.easy && h('p', { class: 'soft' }, '편의시설 정보가 있는 곳을 먼저 고르고, 걷는 길은 편한 길로 안내해요.'),
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => goStep('taste') }, '하고 싶은 것 고르기')))];
}

// ---------- 3. 취향 ----------
function tasteView() {
  const scene = s('svg', { viewBox: '0 172 390 206', 'aria-hidden': 'true', style: 'display:block;width:100%;margin-bottom:-14px' });
  scene.innerHTML = SCENE; // 앱에 들어 있는 고정 그림만 넣는다.
  const all = Object.keys(CATS).every((k) => st.like.includes(k));
  const toggle = (k) => choose({ like: st.like.includes(k) ? st.like.filter((x) => x !== k) : [...st.like, k] }, `[data-k=${k}]`);
  return [top('뭐 하고 싶어?', () => goStep('days')), scene, h('main', { class: 'body' },
    h('div', {}, h('h2', {}, '좋아하는 순서대로 눌러요'), h('p', { class: 'soft' }, '1번에 시간과 돈을 가장 많이 써요')),
    h('div', { class: 'g3' }, Object.entries(CATS).map(([k, c]) => {
      const n = st.like.indexOf(k) + 1;
      return h('button', { class: 'pick tall', 'data-k': k, 'aria-pressed': String(n > 0), style: n ? `border-color:${c.ink};background:${c.tint}` : '', onclick: () => toggle(k) }, n > 0 && h('span', { class: 'num' }, n), icon(k, 42), c.name);
    }), h('button', { class: 'pick tall', 'data-k': 'all', onclick: () => choose({ like: all ? [] : [...st.like, ...Object.keys(CATS).filter((k) => !st.like.includes(k))] }, '[data-k=all]') }, icon('all', 42), all ? '모두 빼기' : '모두 비비기')),
    planLink(),
    h('button', { class: 'small', onclick: () => { st.people = null; goStep('group'); } }, '일행과 취향이 달라요'),
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: (e) => { const b = e.currentTarget; if (!late()) guard('새로 비비면 지금 코스가 새 코스로 바뀌어요.', '새로 비비기', () => mix(b)); } }, `${STAY[st.stay - 1]} 코스 비비기`)))];
}

// ---------- 4. 일자별 코스 ----------
function dayTabs() {
  const base = new Date(st.date + 'T00:00:00');
  return h('div', { class: 'tabs' }, st.plan.map((_, d) => {
    const x = new Date(base); x.setDate(x.getDate() + d);
    return h('button', { class: 'tab', 'data-d': d, 'aria-pressed': String(d === st.day), onclick: () => { ui.leg = 0; ui.mode = null; ui.focus = false; set({ day: d }, `[data-d="${d}"]`); } }, DAY[d], h('small', {}, `${x.getMonth() + 1}월 ${x.getDate()}일 ${REGIONS[regionOfDay(d)].name}`));
  }));
}
const splitDay = () => splitBudget(st.budget, st.like, [...new Set(st.plan[st.day].filter((x) => !x.spot.desk).map((x) => x.cat))]);
// 휠체어나 유모차로 다닐 때 코스의 각 장소에 편의시설을 짧게 보여 준다. 한 번 물은 곳은 다시 묻지 않는다.
const easyBy = {};
async function askEasy() {
  if (!st.easy || !st.plan) return;
  const region = regionOfDay(st.day), ask = st.plan[st.day].filter((x) => !x.spot.desk).map((x) => twin(x.spot, region)).filter((x) => x && live(x).easy && !easyBy[x.id]);
  if (!ask.length) return;
  ask.forEach((x) => { easyBy[x.id] = { facts: [] }; });
  await Promise.all(ask.map((x) => call(`/api/easy?region=${region}&id=${x.id}`).then((r) => { easyBy[x.id] = r; }).catch(() => { delete easyBy[x.id]; })));
  if (st.step === 'plan' && !$sheet.open) draw();
}
function easyLine(p) {
  const f = st.easy && !p.desk && easyBy[twin(p, regionOfDay(st.day))?.id]?.facts;
  if (!f?.length) return null;
  const hard = f.some(([k, v]) => ['출입구', '접근로'].includes(k) && /불가|어려|힘들|계단|턱이 있|턱 있/.test(v));
  return h('span', { class: hard ? 'ease hard' : 'ease' }, hard ? '들어가기 어려울 수 있어요. 눌러서 확인하세요' : `편의시설: ${f.filter(([k]) => !/안내|유아 의자/.test(k)).slice(0, 4).map(([k]) => k).join(', ') || f[0][0]}`);
}
const easyTag = (p) => (live(p).easy ? h('span', { class: 'tag easy' }, '무장애 정보') : null);
function cashOn(d, cat) {
  const stops = st.plan[d].filter((x) => !x.spot.desk), same = stops.filter((x) => x.cat === cat).length || 1;
  return Math.floor(splitBudget(st.budget, st.like, [...new Set(stops.map((x) => x.cat))])[cat] / same / 100) * 100;
}
const cashFor = (cat) => cashOn(st.day, cat);
const benefitTag = (id) => {
  const b = benefitBy[id], on = b?.onnuri.state, lo = b?.local.state === 'yes';
  return [on === 'yes' && '온누리', on === 'market' && '온누리 가맹점 많은 시장', lo && '지역화폐'].filter(Boolean).map((t) => h('span', { class: 'tag' }, t));
};
// 티맵 이동 자료로 매긴 순위. 저장해 둔 일정에는 없을 수 있어 지금 목록에서 다시 찾는다.
const live = (p) => (p.rank ? p : Object.values(spotsBy).flatMap((x) => x.spots).find((x) => x.id === p.id) || p);
const hotTag = (p) => { const x = live(p); return x.rank ? h('span', { class: 'tag hot' }, `티맵 인기 ${x.rank}위${x.gu ? ` (${x.gu})` : ''}`) : null; };
const passTag = (p, region) => (passOf(region, p) ? h('span', { class: 'tag pass' }, '투어패스') : null);
const bare = (name, region) => name.replace(/\(.*?\)|\[.*?\]|[^0-9a-zA-Z가-힣]/g, '').replace(new RegExp(`^${REGIONS[region].name}(시|군)?(?=.{2})`), '');
// 카카오에서 찾았거나 직접 적은 곳이 관광공사 자료에도 있으면 그 소개글과 사진을 쓴다.
const twin = (p, region) => (/^\d+$/.test(p.id) ? p : spotsBy[region]?.spots.find((x) => /^\d+$/.test(x.id) && (samePlace(p, x) || (bare(x.name, region) === bare(p.name, region) && (!p.lat || distanceKm(p, x) < 1)))));
// 관광공사 자료에도 있는 곳이면 정보가 많은 그쪽으로 바꿔 같은 곳이 두 번 나오지 않게 한다.
const merge = (list, spots, shown) => { const seen = new Set(shown.map((x) => x.id)); return list.map((x) => spots.find((y) => samePlace(x, y)) || x).filter((x) => !seen.has(x.id) && seen.add(x.id)); };
const inPlan = (p) => Boolean(st.plan) && st.plan.flat().some((x) => samePlace(x.spot, p));
const BED = 'M3 7 v22 h4 v-4 h24 v4 h4 v-9 a5 5 0 0 0 -5 -5 h-13 v6 h-10 v-14 z M8 13 a3.2 3.2 0 1 0 6.4 0 a3.2 3.2 0 1 0 -6.4 0';
function picture(stop, size) {
  if (stop.spot.type === '32' && !stop.spot.image) return h('span', { class: 'pic', style: 'background:#E3E9F5' }, s('svg', { viewBox: '0 0 38 36', width: size, height: size, 'aria-hidden': 'true' }, s('path', { d: BED, fill: '#2B4A8B' })));
  const c = CATS[stop.cat], box = h('span', { class: 'pic', style: `background:${c.tint}` });
  if (stop.spot.image) box.append(h('img', { src: stop.spot.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: () => box.replaceChildren(icon(stop.cat, size)) }));
  else box.append(icon(stop.cat, size));
  return box;
}
function planView() {
  setTimeout(askEasy);
  setTimeout(async () => { const d = st.day, l = st.plan?.[d]?.map((x) => x.spot).filter((x) => /^\d+$/.test(x.id) && !hoursBy[x.id]); if (l?.length) { await askHours(regionOfDay(d), l); l.forEach((x) => { hoursBy[x.id] ||= { rest: '' }; }); if (st.step === 'plan' && !$sheet.open) draw(); } });
  const stops = st.plan[st.day], r = REGIONS[st.region];
  return [top(`${r.name} ${STAY[st.stay - 1]} 코스`, () => goStep('taste')), dayTabs(), h('main', { class: 'body' }, aiBox(), cameRow(),
    stops.length ? h('ol', { class: 'stops' }, stops.map((x, i) => {
      const n = st.like.indexOf(x.cat) + 1, way = i && hop(stops[i - 1].spot, x.spot);
      return h('li', { class: 'stop' }, picture(x, 38),
        h('button', { class: 'what', 'data-i': i, onclick: () => stopSheet(i) }, h('span', { class: 'when' }, `${x.time} ${x.spot.desk || CATS[x.cat].name}${way ? `, 앞에서 ${way.how === 'walk' ? '걸어서' : '차로'} 약 ${minText(way.min)}` : ''}`), h('strong', {}, x.spot.name), x.why && h('span', { class: 'why' }, `AI: ${x.why}`), restLine(x.spot, st.day), menuLine(x.spot.id), easyLine(x.spot),
          !x.spot.desk && h('span', { class: `cash${n ? ' like' : ''}` }, `예산 ${won(cashFor(x.cat))}${n ? `, 내 취향 ${n}번` : ''}`), h('span', { class: 'row' }, hotTag(x.spot), passTag(x.spot, regionOfDay(st.day)), benefitTag(x.spot.id), buzzTag(x.spot.id), easyTag(x.spot), starTag(x.spot))),
        !x.spot.desk && h('button', { class: 'small', 'data-w': i, 'aria-label': `${x.spot.name} 바꾸기`, onclick: () => swap(i) }, '바꾸기'));
    })) : h('p', {}, '이날 일정이 비어 있어요. 장소를 추가해 보세요.'),
    hotelRow(),
    festBox(regionOfDay(st.day), dateOfDay(st.day), true),
    h('div', { class: 'two' }, h('button', { class: 'small', onclick: () => openFood() }, '맛집 찾기'), h('button', { class: 'small', onclick: () => openAll('add') }, '장소 더 보기')),
    h('button', { class: 'small', onclick: openAccess }, '기차·버스로 오가기'),
    h('div', { class: 'two' }, h('button', { class: 'small', onclick: openEase }, '휠체어·유모차로 다니기'), h('button', { class: 'small', disabled: !st.plan.some((d) => d.length), onclick: openShare }, '코스 보내기')),
    h('div', { class: 'sum' }, h('span', {}, '이날 한 사람 예산'), h('strong', {}, won(st.budget))),
    h('div', { class: 'two' }, h('button', { class: 'small', onclick: openMoney }, '지역화폐로 여행하기'), h('button', { class: 'small', onclick: () => openThrift() }, `${REGIONS[regionOfDay(st.day)].name} 할인 모두 보기`)),
    sourceLine(),
    h('div', { class: 'end' }, h('button', { class: 'go line', disabled: !stops.length, onclick: () => { ui.leg = 0; ui.mode = null; ui.focus = false; logTrip(); goStep('map'); } }, '지도와 이동'), h('button', { class: 'go', onclick: () => { logTrip(); goStep('spend'); } }, '어디에 쓸지 보기')))];
}
const usedIds = () => new Set(st.plan.flat().map((x) => x.spot.id));
async function swap(i) {
  const day = st.plan[st.day], stop = day[i], region = regionOfDay(st.day);
  try {
    const { spots } = await loadSpots(region);
    stop.seen = [...(stop.seen || []), stop.spot.id];
    const near = day[i - 1]?.spot.lat ? day[i - 1].spot : day.find((x, k) => k !== i && x.spot.lat)?.spot || null;
    const pick = (skip) => candidates(spots, stop.cat, { near, used: new Set([...usedIds(), ...skip]), featured: REGIONS[region].featured, easy: st.easy })[0];
    let next = pick(stop.seen);
    if (!next) { stop.seen = [stop.spot.id]; next = pick(stop.seen); } // 끝까지 봤으면 처음부터 다시
    for (let n = 0; next && n < 5; n++) { // 이날 쉬는 곳은 건너뛴다.
      await askHours(region, [next]);
      if (restOn(next, st.day).state !== 'closed') break;
      stop.seen.push(next.id); next = pick(stop.seen);
    }
    if (!next) return say('바꿀 만한 다른 장소가 없어요');
    const old = keep(st); delete stop.why; stop.spot = next; clock(day); save(); draw(`[data-w="${i}"]`); edited(`바꿨어요: ${next.name}`, old); loadBenefits();
  } catch (e) { alertBox(e.message); }
}
function move(i, by) {
  const old = keep(st), day = st.plan[st.day], j = i + by;
  [day[i], day[j]] = [day[j], day[i]]; clock(day);
  $sheet.close(); save(); draw(`[data-i="${j}"]`); edited('순서를 바꿨어요', old);
}

// ---------- 기차와 버스로 오가기 ----------
const KIND = { train: '기차', exp: '고속버스', sub: '시외버스' };
const span = (m) => (m ? minText(m) : '');
const plusMin = (t, n) => { const m = Math.min(1439, Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + n); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
function openAccess() { track('use', { region: st.region, what: 'access' }); ui.accessBack = st.step === 'access' ? 'days' : st.step; ui.back = false; goStep('access'); }
const rideBy = {};
function askRides(region, from, date, back) {
  const id = [region, from, date, back].join();
  if (!rideBy[id]) { rideBy[id] = { wait: true }; call(`/api/arrive?region=${region}&from=${from}&date=${date}${back ? '&back=1' : ''}`).then((x) => { rideBy[id] = x; if (x.ready && !back && x.direct.every((g) => g.ready)) track('reach', { region, from, direct: x.direct.some((g) => g.trips.length || g.other) }); }, (e) => { rideBy[id] = { error: e.message }; setTimeout(() => { delete rideBy[id]; }, 5000); }).then(() => { if (st.step === 'access') draw(); }); }
  return rideBy[id];
}
function accessView() {
  const back = Boolean(ui.back), d = back ? st.stay - 1 : 0, region = regionOfDay(d), r = REGIONS[region], date = dateOfDay(d), from = ORIGINS[st.from] ? st.from : null;
  const quit = () => goStep(ui.accessBack && ui.accessBack !== 'access' ? ui.accessBack : 'days');
  // 출발지를 미리 정해 두지 않는다. 서울로 넘겨짚으면 안내도 통계도 틀어진다.
  if (!from) return [top(`${r.name} 가는 방법`, quit), h('main', { class: 'body' }, h('h2', {}, '어디에서 오세요?'), h('div', { class: 'two' }, Object.entries(ORIGINS).map(([k, o]) => press(false, o.name, () => { st.from = k; save(); draw(); }))), h('p', { class: 'soft' }, '고른 곳에서 오는 기차와 버스 시간표를 찾아 드려요.'))];
  const x = askRides(region, from, date, back), home = ORIGINS[from].name;
  const last = back ? st.plan?.[d]?.at(-1) : null, over = last?.time ? plusMin(last.time, 90) : '', nowAt = date === localDate(new Date()) ? new Date().toTimeString().slice(0, 5) : '';
  // 가는 날은 오전에 도착하는 차, 오는 날은 오후에 떠나는 차를 먼저 보여 준다.
  const good = (t) => (back ? t.dep >= (over || '15:00') : t.dep >= '06:00' && (t.arr || t.dep) <= '12:30');
  const ahead = (l) => (nowAt ? l.filter((t) => t.dep > nowAt) : l); // 오늘 떠나면 이미 떠난 차는 뺀다.
  const ride = (g, t, link) => h('div', { class: 'trip' }, h('b', {}, `${t.dep} → ${t.arr || '도착 시각 없음'}`), !link && !back && t.arr ? h('button', { class: 'small', 'aria-pressed': String(started()?.at === t.arr && started()?.name === g.name), onclick: () => pick(g, t) }, '이 차로 가기') : h('span', {}),
    h('span', {}, [`${t.from || ''}${t.to ? ` → ${t.to}` : ''}`, [t.name, t.no].filter(Boolean).join(' '), span(t.min), t.fare ? won(t.fare) : ''].filter(Boolean).join(', ')));
  const block = (g, link) => {
    const key = `${g.kind}${g.name}${link ? 'l' : ''}${back}`, trips = ahead(g.trips), first = trips.filter(good), shown = first.length ? first.slice(0, 4) : back ? trips.slice(-4) : trips.slice(0, 4), rest = trips.length - shown.length, open = ui.rides?.[key];
    const list = open ? trips : shown;
    return h('section', { class: 'facts' }, h('h3', {}, `${KIND[g.kind]} ${link && g.gate ? (back ? `${g.name} → ${g.gate}` : `${g.gate} → ${g.name}`) : g.name}`),
      !g.ready ? h('p', { class: 'soft' }, `시간표를 받지 못했어요. ${g.note}`) : !g.trips.length ? h('p', { class: 'soft' }, g.other ? `버스는 다니지만 공공자료에 반대 방향(하루 ${g.other}편) 시간만 있어요. 이 방향 시간은 버스타고나 터미널에서 확인하세요.` : '바로 가는 편을 찾지 못했어요.') : !trips.length ? h('p', { class: 'soft' }, `오늘은 남은 편이 없어요(하루 ${g.trips.length}편).`) : [g.day !== date && h('p', { class: 'note warn' }, `${date} 시간표는 아직 나오지 않아 오늘(${g.day}) 시간표를 보여 드려요. 떠나기 전에 다시 확인하세요.`), list.map((t) => ride(g, t, link)), rest > 0 && !open && h('button', { class: 'small', onclick: () => { ui.rides = { ...ui.rides, [key]: true }; draw(); } }, nowAt ? `남은 ${trips.length}편 모두 보기` : `하루 ${g.trips.length}편 모두 보기`)]);
  };
  const some = (l) => l.filter((g) => g.trips.length || g.other || !g.ready), direct = x.direct ? some(x.direct) : [];
  return [top(back ? '집으로 돌아가기' : `${r.name} 가는 방법`, quit), h('main', { class: 'body' },
    h('div', { class: 'mode' }, press(!back, '가는 길', () => { ui.back = false; draw(); }, 'small'), press(back, '오는 길', () => { ui.back = true; draw(); }, 'small')),
    h('label', { class: 'field' }, back ? '도착하는 곳' : '출발하는 곳', h('select', { onchange: (e) => { st.from = e.target.value; save(); draw(); } }, Object.entries(ORIGINS).map(([k, o]) => h('option', { value: k, selected: k === from }, o.name)))),
    h('p', { class: 'soft' }, `${date}, ${back ? `${r.name}에서 ${home}까지` : `${home}에서 ${r.name}까지`}`),
    back && over && !x.wait && x.ready && h('p', { class: `note${[...x.direct, ...x.via.flatMap((v) => [...v.link, ...v.main])].some((g) => ahead(g.trips).some(good)) ? '' : ' warn'}` }, [...x.direct, ...x.via.flatMap((v) => [...v.link, ...v.main])].some((g) => ahead(g.trips).some(good)) ? `마지막 일정이 ${last.time}에 시작해요. ${over} 뒤에 떠나는 차를 먼저 보여 드려요.` : `마지막 일정(${last.time}) 뒤에 떠나는 차를 찾지 못했어요. 마지막 날 일정을 줄이거나 하루 더 묵어 보세요.`),
    x.wait ? bowl('기차와 버스 시간표를 찾는 중', true) : x.error ? h('p', { class: 'note warn', role: 'status' }, x.error) : [
      !x.ready && [h('p', { class: 'note warn' }, '시간표를 아직 받지 못해 내리는 곳만 알려 드려요. 시간은 코레일톡(기차), 고속버스 티머니, 버스타고(시외버스)에서 확인해 주세요.'), h('h3', {}, back ? '타는 곳' : '내리는 곳'), h('div', { class: 'facts' }, GATES[region].map((g) => h('div', { class: 'trip' }, h('b', {}, g.name), h('span', {}, KIND[g.kind])))),
        (VIA[region] || []).length > 0 && h('p', {}, `바로 가는 편이 없으면 ${VIA[region].map((c) => REGIONS[c].name).join('이나 ')}에서 갈아타세요.`)],
      x.ready && direct.length > 0 ? direct.map((g) => block(g)) : x.ready && h('p', {}, `${home}에서 ${r.name}까지 바로 가는 편을 찾지 못했어요.`),
      x.ready && (x.via || []).map((v) => h('section', { class: 'note yolk' }, h('strong', {}, `${v.name}에서 갈아타기`), h('span', {}, back ? `먼저 ${r.name}에서 ${v.name}까지 나온 다음, ${v.name}에서 ${home}행을 타요.` : `먼저 ${v.name}까지 가서 ${r.name}행으로 갈아타요.${v.link.some((g) => g.kind === 'sub') && v.main.some((g) => g.kind === 'train') ? ' 기차역과 시외버스터미널은 떨어져 있어 옮길 시간을 넉넉히 두세요.' : ''}`),
        h('div', { class: 'facts' }, (back ? [...v.link.map((g) => block(g, true)), ...some(v.main).map((g) => block(g, 'main'))] : [...some(v.main).map((g) => block(g, 'main')), ...v.link.map((g) => block(g, true))]), !v.link.length && h('p', { class: 'soft' }, `${v.name}에서 이어지는 편을 자료에서 찾지 못했어요. 터미널이나 관광안내 1330에 물어보세요.`)))),
      h('p', { class: 'src' }, '시간표: 국토교통부 TAGO. 매진과 지연은 나오지 않아요. 표는 코레일톡(기차), 고속버스 티머니, 버스타고(시외버스)에서 미리 사 두세요.')],
    started() && !back && arrivedBox(),
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => goStep(st.plan ? 'plan' : 'days') }, st.plan ? '코스로 돌아가기' : '날짜와 예산 고르기')))];
}
function pick(g, t) {
  track('ride', { region: st.region, from: st.from, kind: g.kind, hour: Number(t.arr.slice(0, 2)) });
  st.start = { region: st.region, date: st.date, name: g.name, lat: g.lat, lng: g.lng, at: t.arr, ride: [t.from, KIND[g.kind], t.name, t.no].filter(Boolean).join(' '), hub: true, spot: undefined };
  if (st.plan?.[0]) clock(st.plan[0]);
  ui.leg = 0; ui.mode = null; ui.lastMile = null; save(); draw(); say(`${g.name}에 ${t.arr}에 도착하는 차로 정했어요`);
}
// 역이나 터미널에 내려 첫 장소까지 가는 방법
function arrivedBox() {
  const s = started(), first = st.plan?.[0]?.find((x) => x.spot.lat)?.spot;
  const box = h('div', { class: 'note' }, h('strong', {}, `${s.at} ${s.name} 도착`), h('span', {}, s.ride));
  if (!first) { box.append(h('span', {}, '코스를 만들면 여기서 첫 장소까지 가는 버스와 택시도 알려 드려요.')); return box; }
  const at = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`, id = at(s) + at(first), got = ui.lastMile?.id === id ? ui.lastMile : null;
  if (!got) {
    const now = ui.lastMile = { id }, done = () => { if (st.step === 'access' && ui.lastMile === now) draw(); };
    call(`/api/route?from=${at(s)}&to=${at(first)}&mode=car`).then((x) => { now.car = x; }, () => { now.car = false; }).then(done);
    call(`/api/bus?from=${at(s)}&to=${at(first)}`).then((x) => { now.bus = x.buses; logBus(st.region, s, first, x); }, () => { now.bus = false; }).then(done);
  }
  const g = got || {}, km = distanceKm(s, first);
  box.append(h('b', {}, `${s.name}에서 ${first.name}까지`), ...[km < 1.2 && h('span', {}, `걸어서 약 ${minText(estimate(s, first, 'walk').min)}`),
    g.car === undefined ? bowl('택시로 가는 길을 찾는 중') : g.car && h('span', {}, `택시 약 ${minText(Math.max(1, Math.round(g.car.sec / 60)))}, ${kmText(g.car.m / 1000)}${g.car.taxi ? `, 약 ${won(g.car.taxi)}` : ''}`),
    g.bus === undefined ? bowl('시내버스를 찾는 중') : g.bus && g.bus.length ? h('span', {}, `시내버스 ${g.bus.map((b) => `${b.no}번`).join(', ')}. ${g.bus[0].on}에서 타고 ${g.bus[0].count}정거장 뒤 ${g.bus[0].off}에서 내려요`) : g.bus && h('span', {}, '한 번에 가는 시내버스를 찾지 못했어요.')].filter(Boolean),
    h('button', { class: 'small', onclick: () => { st.day = 0; ui.here = null; ui.leg = 0; ui.mode = g.bus?.length ? 'bus' : 'car'; ui.focus = true; goStep('map'); } }, '지도에서 이 길 보기'));
  return box;
}
function cameRow() {
  const s = st.day === 0 && started(); if (!s) return null;
  const day = st.plan[0], night = day.filter((x) => !x.spot.desk && x.time >= '21:00');
  const cut = night.length > 0 && h('div', { class: 'note warn' }, h('span', {}, `도착이 늦어 ${night.length}곳은 밤 9시가 넘어요.`), h('button', { class: 'small', onclick: () => { const old = keep(st); st.plan[0] = day.filter((x) => !night.includes(x)); clock(st.plan[0]); ui.leg = 0; save(); draw(); loadBenefits(); edited(`늦은 ${night.length}곳을 뺐어요`, old); } }, '늦은 곳 빼기'));
  return [h('div', { class: 'came' }, h('span', {}, h('b', {}, `${s.at} ${s.name} 도착`), h('br'), s.ride), h('div', { class: 'row' }, h('button', { class: 'small', onclick: openAccess }, '바꾸기'), h('button', { class: 'small', onclick: () => { st.start = null; ui.leg = 0; ui.mode = null; if (st.plan[0]) clock(st.plan[0]); save(); draw(); } }, '빼기'))), cut];
}

// ---------- 코스 보내기 ----------
const shareUrl = () => `${location.origin}/?plan=${pack(st)}`;
async function copy(text, box) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  box.focus(); box.select(); try { return document.execCommand('copy'); } catch { return false; }
}
function openShare() {
  track('use', { region: st.region, what: 'share' });
  const url = shareUrl(), title = `${REGIONS[st.region].name} ${STAY[st.stay - 1]} 코스`, box = h('input', { type: 'text', readonly: true, 'aria-label': '코스 주소', value: url, onclick: (e) => e.target.select() }), told = h('p', { class: 'soft', role: 'status' }), pic = h('div', { class: 'facts' }), eng = h('div', { class: 'facts' });
  const makePoster = async () => {
      const src = await poster({ title, sub: `${st.date.replaceAll('-', '.')} 출발, 하루 ${won(st.budget)}`, days: st.plan.map((d, i) => ({ name: `${DAY[i]} ${REGIONS[regionOfDay(i)].name}`, stops: d.map((x) => ({ time: x.time, name: x.spot.name, cat: x.cat, desk: x.spot.desk })) })), foot: `취향비빔  ${location.host}` });
      pic.replaceChildren(h('img', { src, alt: `${title} 그림`, class: 'poster' }), h('p', { class: 'soft' }, '그림을 길게 누르면 저장할 수 있어요.'), h('a', { class: 'small', href: src, download: 'chwihyang-bibim.png' }, '그림 내려받기'));
  };
  openSheet('코스 보내기', h('p', {}, '주소를 받은 사람은 같은 코스를 열어 고칠 수 있어요. 내 코스는 바뀌지 않아요.'), box,
    h('div', { class: 'two' }, h('button', { class: 'go', onclick: async () => { told.textContent = await copy(url, box) ? '주소를 복사했어요. 카카오톡이나 문자에 붙여 넣으세요.' : '위 주소를 길게 눌러 복사해 주세요.'; } }, '주소 복사'),
      navigator.share && !document.documentElement.classList.contains('in-streamlit') ? h('button', { class: 'go line', onclick: async () => { try { await navigator.share({ title, url }); } catch (e) { if (e.name !== 'AbortError') told.textContent = '이 화면에서는 바로 보낼 수 없어요. 주소를 복사해 주세요.'; } } }, '앱으로 보내기') : null, h('button', { class: 'go line', onclick: (e) => { e.currentTarget.disabled = true; makePoster(); } }, '그림으로 만들기')), told,
    pic,
    h('button', { class: 'small', onclick: (e) => { e.currentTarget.disabled = true; english(eng); } }, 'English version'), eng);
}
async function english(box) {
  box.replaceChildren(bowl('Loading'));
  track('use', { region: st.region, what: 'english' });
  const TYPE = { eat: 'Food', see: 'Sightseeing', act: 'Activity', shop: 'Market and shopping', rest: 'Cafe and rest' };
  try {
    const got = {}; let ready = false, note = '';
    for (const k of new Set(st.plan.map((_, d) => regionOfDay(d)))) {
      const r = await post(`/api/english?region=${k}`, { places: st.plan.flatMap((d, i) => (regionOfDay(i) === k ? d.map((x) => ({ id: x.spot.id, name: x.spot.name, lat: x.spot.lat, lng: x.spot.lng })) : [])) });
      ready ||= r.ready; note = r.note || note; r.items.forEach((x) => { got[x.id] = { ...x, region: k }; });
    }
    if (!ready) return box.replaceChildren(h('p', { class: 'soft' }, `영문 관광정보를 아직 연결하지 않았어요. ${note || ''}`));
    box.replaceChildren(...st.plan.map((d, i) => h('div', { class: 'note', lang: 'en' }, h('strong', {}, `Day ${i + 1}, ${dateOfDay(i)}`), d.map((x) => { const e = got[x.spot.id], more = h('span', {}); return h('div', {}, h('b', {}, `${x.time} ${e?.title || x.spot.name}`), h('br'), h('span', {}, `${TYPE[x.cat]}${e?.addr ? `, ${e.addr}` : ''}`), e?.eng ? [h('br'), h('span', { lang: 'ko' }, x.spot.name), ' ', h('button', { class: 'small', onclick: async (ev) => { ev.currentTarget.remove(); more.textContent = 'Loading'; more.textContent = await call(`/api/english-place?region=${e.region}&id=${e.eng}`).then((r) => r.about || 'No description yet.').catch(() => 'Could not load.'); } }, 'About'), more] : [h('br'), e?.title && [h('span', { lang: 'ko' }, x.spot.name), h('br')], h('span', { class: 'when' }, `${e?.title ? 'Unofficial name translated by AI. ' : ''}Show the Korean name to a driver.`)]); }))), h('p', { class: 'src' }, 'Source: Korea Tourism Organization'));
  } catch (e) { box.replaceChildren(h('p', { class: 'soft' }, e.message)); }
}
// 친구가 보낸 코스. 열지 말지 묻고, 열기 전에는 내 코스를 건드리지 않는다.
async function openShared(code) {
  const got = unpack(code), SEEN = 'chwihyang-bibim-seen';
  try { if (localStorage.getItem(SEEN) === code) return; } catch {}
  const seen = () => { try { localStorage.setItem(SEEN, code); } catch {} };
  if (!got) { seen(); return alertBox('받은 코스 주소가 올바르지 않아요. 보낸 분께 다시 받아 주세요.'); }
  const have = Boolean(st.plan);
  openSheet('코스를 받았어요', h('p', {}, h('b', {}, `${REGIONS[got.region].name} ${STAY[got.stay - 1]}`), `, ${got.date} 출발, 장소 ${got.days.flat().length}곳`), have && h('p', { class: 'note warn' }, '열면 지금 내 코스가 이 코스로 바뀌어요.'), isPast(got.date, today()) && h('p', { class: 'note' }, '출발하는 날이 지난 코스예요. 가려면 연 뒤에 날짜를 바꿔 주세요.'),
    h('button', { class: 'go', onclick: async (e) => {
      e.currentTarget.disabled = true;
      try {
        const old = st; st = { ...fresh(), region: got.region, stay: got.stay, near: got.near, date: got.date, budget: got.budget, like: got.like, easy: got.easy };
        try { await Promise.all([...new Set(got.days.map((_, d) => regionOfDay(d)))].map(loadSpots)); } catch (x) { st = old; throw x; }
        let lost = 0;
        const plan = got.days.map((d, i) => d.map((x) => { const spot = x.spot || spotsBy[regionOfDay(i)].spots.find((y) => y.id === x.id); if (!spot) lost++; return spot && { cat: x.cat, time: '', spot }; }).filter(Boolean));
        plan.forEach((d) => retime(d)); seen(); sheetBack = null; $sheet.close(); startPlan(plan);
        if (lost) alertBox(`장소 ${lost}곳은 지금 자료에 없어 빠졌어요.`);
      } catch (x) { alertBox(x.message); }
    } }, '이 코스 열기'), h('button', { class: 'go line', onclick: () => { seen(); $sheet.close(); } }, have ? '내 코스 그대로 두기' : '새로 만들기'));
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

function benefitText(b) {
  if (!b) return ['확인이 필요해요', '확인이 필요해요'];
  const o = b.onnuri, kinds = [o.paper && '지류', o.digital && '디지털'].filter(Boolean).join('·');
  return [o.state === 'yes' ? `가맹점 목록에 있어요${kinds ? ` (${kinds})` : ''}` : o.state === 'market' ? `이 시장 가맹점 ${o.count.toLocaleString()}곳` : '확인이 필요해요', b.local.state === 'yes' ? '가맹점 목록에 있어요' : '확인이 필요해요'];
}
// 장소 정보. 일정에 있는 곳과 새로 찾은 곳이 함께 쓴다.
function placeInfo(p, region = regionOfDay(st.day)) {
  const same = twin(p, region), hot = live(p), month = spotsBy[region]?.popular;
  p = { ...p, image: p.image || same?.image || '', addr: p.addr || same?.addr || '', tel: p.tel || same?.tel || '' };
  const [on, lo] = benefitText(benefitBy[p.id]);
  const img = (src, alt, cls) => h('img', { class: cls, src, alt, loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() });
  const food = ['eat', 'rest'].includes(p.cat) && p.type !== '32', first = h('div', {}), firstDraw = () => { const t = tasteBy[p.id]; first.replaceChildren(...[food && t?.menu && h('div', { class: 'note yolk' }, h('span', {}, t.from === 'tour' ? '대표 메뉴' : '블로그에 자주 나온 메뉴'), h('strong', {}, t.menu), t.more && h('span', {}, `다른 메뉴: ${t.more}`)), buzzTag(p.id)].filter(Boolean)); };
  firstDraw(); if (!tasteBy[p.id] && !p.custom && p.type !== '32') askTaste(region, [p]).then(firstDraw);
  const photos = h('div', { class: 'photos' }, p.image && img(p.image, `${p.name} 사진`, 'hero')), more = h('div', { class: 'facts' }), reviews = h('div', { class: 'facts' }), ease = h('div', { class: 'facts' });
  if (p.desk) return [h('p', { class: 'soft' }, p.desk), p.about && h('p', {}, p.about), p.addr && h('p', {}, p.addr), p.tel && h('p', {}, h('a', { href: `tel:${p.tel}` }, p.tel)), h('p', { class: 'src' }, `${EASE_CHECKED}에 확인했어요. 남은 대수와 운영 시간은 가기 전에 전화로 확인해 주세요.`)];
  if (same && live(same).easy) easyFacts(ease, region, same.id);
  if (same) {
    more.append(bowl('장소 정보를 찾는 중'));
    call(`/api/place?region=${region}&id=${same.id}`).then((d) => {
      const room = d.room && [d.room.weekday && `평일 ${won(d.room.weekday)}부터`, d.room.weekend && `주말 ${won(d.room.weekend)}부터`].filter(Boolean).join(', ');
      const shown = food && tasteBy[p.id]?.from === 'tour';
      const rows = [[p.cat === 'shop' ? '파는 것' : '대표 메뉴', !shown && d.menu], ['다른 메뉴', !shown && d.more], ['비수기 요금', room && `${room} (등록된 값이라 실제와 다를 수 있어요)`], ['입실', d.checkin], ['퇴실', d.checkout], ['예약', d.book], ['이용 시간', d.open], ['쉬는 날', d.rest], ['요금', d.fee], ['주차', d.parking]].filter(([, v]) => v);
      if (d.photos?.length) photos.replaceChildren(...d.photos.map((src, i) => img(src, `${p.name} 사진 ${i + 1}`, 'hero')));
      const about = d.about && h('p', { class: d.about.length > 110 ? 'about cut' : 'about' }, d.about);
      more.replaceChildren(...[about, about?.classList.contains('cut') && h('button', { class: 'small', onclick: (e) => { about.classList.remove('cut'); e.currentTarget.remove(); } }, '소개 더 읽기'),
        rows.map(([k, v]) => h('p', { class: 'fact' }, h('b', {}, k), h('span', {}, v))), (about || rows.length > 0) && h('p', { class: 'src' }, '장소 정보: 한국관광공사. 가기 전에 전화로 확인해 주세요.')].flat().filter(Boolean));
    }).catch(() => more.replaceChildren(h('p', { class: 'soft' }, '장소 정보를 받지 못했어요')));
  }
  if (config.hasReviewKey) {
    reviews.append(h('h3', {}, '블로그 후기'), bowl('후기를 찾는 중'));
    call(`/api/reviews?region=${region}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: p.name }) }).then((r) => {
      reviews.replaceChildren(h('h3', {}, '블로그 후기', r.total > 0 && h('small', {}, ` 글 약 ${r.total.toLocaleString()}건`)), ...(r.items.length ? [...r.items.map((x) => h('article', { class: 'review' }, x.image && img(x.image, '', ''), h('div', {}, h('b', {}, x.title), h('p', {}, x.text), h('p', { class: 'src' }, `${x.blog}, ${x.date} `, h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, '원문'))))),
        h('p', { class: 'src' }, '다음 블로그 검색 결과예요. 광고 글이 섞일 수 있어요.')] : [h('p', { class: 'soft' }, '이 장소의 후기를 찾지 못했어요')]));
    }).catch((e) => reviews.replaceChildren(h('h3', {}, '블로그 후기'), h('p', { class: 'soft' }, e.message)));
  }
  return [photos, first,
    hot.rank && h('div', { class: 'note yolk' }, h('strong', {}, `${hot.gu || REGIONS[region].city} 중심 관광지 ${hot.rank}위`), h('span', {}, `티맵 이동 자료에서 다른 관광지와 함께 많이 찾은 순위예요${month ? ` (${month.replace('-', '년 ')}월)` : ''}, 한국관광공사`)),
    p.kind && h('p', { class: 'soft' }, p.kind), p.addr && h('p', {}, p.addr), p.tel && h('p', {}, /^[\d-]{7,}$/.test(p.tel) ? h('a', { href: `tel:${p.tel}` }, p.tel) : p.tel), more, ease,
    h('div', { class: 'two' }, h('div', { class: 'note' }, h('span', {}, '온누리상품권'), h('strong', {}, on)), h('div', { class: 'note' }, h('span', {}, '지역화폐'), h('strong', {}, lo))),
    h('p', { class: 'soft' }, '가맹점은 바뀔 수 있으니 결제 전에 가게에 확인해 주세요.'), starBox(p), reviews];
}
async function easyFacts(box, region, id) {
  box.replaceChildren(h('h3', {}, '무장애 편의시설'), bowl('편의시설을 찾는 중'));
  try {
    const { facts } = await call(`/api/easy?region=${region}&id=${id}`);
    box.replaceChildren(h('h3', {}, '무장애 편의시설'), ...(facts.length ? [...facts.map(([k, v]) => h('p', { class: 'fact' }, h('b', {}, k), h('span', {}, v))), h('p', { class: 'src' }, '한국관광공사 무장애 여행 정보')] : [h('p', { class: 'soft' }, '자세한 편의시설은 아직 등록되지 않았어요')]));
  } catch (e) { box.replaceChildren(h('h3', {}, '무장애 편의시설'), h('p', { class: 'soft' }, e.message)); }
}
// 휠체어·유모차 안내. 대여소를 코스에 넣어 빌리고 돌려주는 동선까지 이어지게 한다.
function openEase() {
  const region = regionOfDay(st.day), r = REGIONS[region], desks = desksOf(region), day = st.plan[st.day], tel = (n) => h('a', { href: `tel:${n}` }, n);
  track('use', { region, what: 'ease' });
  const put = async (e, desk, first) => {
    e.currentTarget.disabled = true;
    const p = await findDesk(region, desk), spot = { id: `${desk.id}-${first ? 'in' : 'out'}`, name: desk.name, addr: p.addr, lat: p.lat, lng: p.lng, tel: desk.tel || '', about: desk.text, image: '', cat: 'act', custom: true, desk: first ? '휠체어·유모차 빌리기' : '휠체어·유모차 돌려주기' };
    const old = keep(st); day.splice(first ? 0 : day.length, 0, { cat: 'act', time: '', spot }); clock(day);
    st.easy = true; ui.leg = 0; ui.mode = null; sheetBack = null; $sheet.close(); save(); draw(); edited(`${desk.name}을 코스에 넣었어요`, old);
  };
  const list = h('div', { class: 'facts' }), known = day.filter((x) => live(x.spot).easy);
  openSheet('휠체어·유모차로 다니기',
    h('button', { class: 'pick', 'aria-pressed': String(Boolean(st.easy)), onclick: () => { st.easy = !st.easy; save(); draw(); openEase(); } }, st.easy ? '편한 길로 안내하는 중' : '걷는 길을 편한 길로 안내받기'),
    h('h3', {}, `${r.name} 대여소`),
    desks.length ? desks.map((x) => h('div', { class: 'note' }, h('strong', {}, x.name), h('span', {}, x.text), x.road && h('span', {}, `전주시 완산구 ${x.road}`), x.tel && h('span', {}, tel(x.tel)),
      h('div', { class: 'row' }, ['in', 'out'].map((k) => { const has = day.some((y) => y.spot.id === `${x.id}-${k}`); return h('button', { class: 'small', disabled: has, onclick: (e) => put(e, x, k === 'in') }, has ? (k === 'in' ? '첫 코스에 넣음' : '마지막에 넣음') : k === 'in' ? '빌리고 출발하기' : '마지막에 돌려주기'); }))))
      : h('p', {}, `${r.name}에는 여행지 밖에서 쓸 수 있다고 확인된 대여소가 없어요. 아래 관광지나 관광안내 전화 `, tel('1330'), '에 물어보세요.'),
    desks.length > 0 && h('p', { class: 'soft' }, '남은 대수와 돌려주는 시간은 가기 전에 확인해 주세요.'),
    rentBox(region, day),
    h('h3', {}, '이날 코스의 편의시설'),
    known.length ? h('div', { class: 'row' }, known.map((x) => h('button', { class: 'small', onclick: () => { list.scrollIntoView({ block: 'nearest' }); easyFacts(list, region, twin(x.spot, region)?.id || x.spot.id); } }, x.spot.name))) : h('p', { class: 'soft' }, spotsBy[region]?.easyReady ? '이날 코스에는 편의시설 정보가 등록된 곳이 없어요. 장소마다 전화로 확인해 주세요.' : '장소별 편의시설 자료를 아직 연결하지 않았어요. 장소마다 전화로 확인해 주세요.'), list,
    h('h3', {}, '교통약자 콜택시'),
    h('div', { class: 'note' }, h('span', {}, `${r.name} `, tel(CALL_TAXI[region])), h('span', {}, '전북에 살지 않는 분: 광역이동지원센터 ', tel(CALL_CENTER)), h('span', {}, '휠체어를 탄 채로 탈 수 있는 차예요. 여행으로 잠시 온 분도 탈 수 있지만 서류 심사가 있어 며칠 전에 미리 등록해야 해요.')),
    h('p', { class: 'src' }, `전주시, 투어전북, 한국관광공사, 전북광역이동지원센터 자료를 ${EASE_CHECKED}에 확인했어요.`));
}
// 휠체어나 유모차를 갖춘 관광지. 이날 코스에 있는 곳, 가까운 곳 순서로 보여 준다.
function rentBox(region, day) {
  const spots = spotsBy[region]?.spots || [], stops = day.map((x) => x.spot).filter((x) => x.lat), box = h('div', { class: 'facts' });
  const all = RENTS[region].map(([id, chair, baby]) => ({ p: spots.find((x) => x.id === id), chair, baby })).filter((x) => x.p)
    .map((x) => ({ ...x, mine: day.some((y) => samePlace(y.spot, x.p)), far: Math.min(99, ...stops.map((y) => distanceKm(y, x.p))) })).sort((a, b) => b.mine - a.mine || a.far - b.far);
  const paint = (n) => box.replaceChildren(...all.slice(0, n).map(({ p, chair, baby, mine, far }) => h('div', { class: 'note' }, h('strong', {}, p.name), h('span', {}, [chair && `휠체어 ${chair}`, baby && `유모차 ${baby}`].filter(Boolean).join(' / ')), !mine && far < 99 && h('span', {}, far < 0.05 ? '이날 코스 바로 옆' : `이날 코스에서 약 ${kmText(far)}`),
    mine ? h('span', {}, h('b', {}, '이날 코스에 있어요')) : h('div', { class: 'row' }, inPlan(p) ? h('span', {}, '다른 날 코스에 있어요') : h('button', { class: 'small', onclick: () => addToDay(p) }, '코스에 넣기')))), ...(all.length > n ? [h('button', { class: 'small', onclick: () => paint(99) }, `${all.length - n}곳 더 보기`)] : []));
  paint(4);
  return all.length > 0 && [h('h3', {}, '빌려주는 관광지'), h('p', { class: 'soft' }, '그 관광지 안에서만 쓸 수 있는 곳도 있어요. 밖으로 가지고 나갈 수 있는지 물어보세요.'), box];
}
async function findDesk(region, desk) {
  const near = spotsBy[region]?.spots.find((x) => x.name.replace(/\s/g, '').includes(desk.near)), center = near || { lat: REGIONS[region].center[0], lng: REGIONS[region].center[1] };
  const back = { addr: desk.road || near?.addr || '', lat: near?.lat || null, lng: near?.lng || null };
  if (!config.kakaoKey) return back;
  try {
    const ask = async (q) => (await searchPlaces({ key: config.kakaoKey, q, group: '', center: [center.lat, center.lng], radius: 20000, permit: async () => (await call('/api/search-permit', { method: 'POST' })).ok })).items;
    const flat = (v) => String(v || '').replace(/\s/g, ''), fits = (x) => (desk.road ? `${flat(x.road_address_name)} `.includes(`${flat(desk.road)} `) : flat(x.place_name).includes(flat(desk.near)) || flat(x.place_name) === flat(desk.name)) && distanceKm(center, { lat: Number(x.y), lng: Number(x.x) }) < 8;
    const hit = (await ask(desk.q)).find(fits) || (desk.road && (await ask(`전주시 완산구 ${desk.road}`)).find(fits));
    return hit ? { addr: hit.road_address_name || hit.address_name, lat: Number(hit.y), lng: Number(hit.x) } : back;
  } catch { return back; }
}
function stopSheet(i) {
  const day = st.plan[st.day], x = day[i], p = x.spot, food = ['eat', 'rest'].includes(x.cat) && !p.desk, kind = x.cat === 'rest' ? 'CE7' : 'FD6';
  const around = String(p.lat ? i : Math.max(-1, day.findIndex((y) => y.spot.lat)));
  openSheet(p.name, placeInfo(p),
    food && h('button', { class: 'go line', onclick: () => openFood({ kind, base: around, fix: i }) }, x.cat === 'rest' ? '근처 카페에서 고르기' : '근처 맛집에서 고르기'),
    h('div', { class: 'row' }, p.lat ? h('button', { class: 'small', onclick: () => { ui.show = i; ui.real = null; $sheet.close(); goStep('map'); } }, '지도에서 보기') : config.kakaoKey && h('button', { class: 'small', onclick: () => openFood({ q: p.name, kind: '', base: 'area', fix: i }) }, '지도에서 찾기'),
      !food && p.lat && h('button', { class: 'small', onclick: () => openFood({ base: String(i) }) }, '근처 맛집'), i > 0 && h('button', { class: 'small', onclick: () => move(i, -1) }, '앞으로'), i < day.length - 1 && h('button', { class: 'small', onclick: () => move(i, 1) }, '뒤로'),
      h('button', { class: 'small', onclick: () => { const old = keep(st); day.splice(i, 1); clock(day); sheetBack = null; $sheet.close(); save(); draw(); edited(`뺐어요: ${p.name}`, old); } }, '일정에서 빼기')));
}
// ---------- 장소 모두 보기 ----------
// want: 여행을 짜기 전에 가고 싶은 곳을 고른다. add: 만든 일정에 넣는다.
function openAll(mode) {
  ui.all = { mode, back: st.step, region: mode === 'want' ? st.region : regionOfDay(st.day), cat: 'all', q: '', sort: 'pop', n: 30, kakao: [], note: '' };
  goStep('browse');
}
function addToDay(spot) {
  const old = keep(st), day = st.plan[st.day];
  day.push({ cat: spot.cat, time: '', spot }); clock(day);
  sheetBack = null; if ($sheet.open) $sheet.close();
  goStep('plan'); $app.querySelector(`[data-i="${day.length - 1}"]`)?.focus(); edited(`추가했어요: ${spot.name}`, old); loadBenefits();
}
function toggleWant(region, spot) {
  const has = st.want.some((w) => w.spot.id === spot.id);
  st.want = has ? st.want.filter((w) => w.spot.id !== spot.id) : [...st.want, { region, spot }];
  save(); say(has ? `뺐어요: ${spot.name}` : `골랐어요: ${spot.name}`);
}
async function findMore(a) {
  const r = REGIONS[a.region];
  a.kakao = []; a.note = '';
  if (!a.q || !config.kakaoKey) return;
  try {
    const got = await searchPlaces({ key: config.kakaoKey, q: a.q.includes(r.name) ? a.q : `${r.name} ${a.q}`, group: '', center: r.center, radius: 20000, near: false, page: 1, permit: async () => (await call('/api/search-permit', { method: 'POST' })).ok });
    const spots = spotsBy[a.region]?.spots || [], word = a.q.replace(/\s/g, '');
    a.kakao = merge(got.items.map((x) => fromKakao(x, 'see')).filter((x) => x.lat && x.addr.includes(r.name)), spots, spots.filter((x) => x.name.replace(/\s/g, '').includes(word)));
  } catch { a.note = '카카오맵에서는 찾지 못했어요. 잠시 뒤 다시 해 주세요.'; }
  if (ui.all === a && st.step === 'browse') draw();
}
function browseView() {
  const a = ui.all ||= { mode: st.plan ? 'add' : 'want', back: st.plan ? 'plan' : 'region', region: st.plan ? regionOfDay(st.day) : st.region, cat: 'all', q: '', sort: 'pop', n: 30, kakao: [], note: '' };
  const r = REGIONS[a.region], got = spotsBy[a.region], title = `${r.name} 장소 모두 보기`, back = () => goStep(a.back);
  if (!got) {
    if (!a.error) loadSpots(a.region).catch((e) => { a.error = e.message; }).then(() => { if (st.step === 'browse') draw(); });
    return [top(title, back), h('main', { class: 'body' }, a.error ? h('p', { role: 'status' }, a.error) : bowl('장소를 불러오는 중', true))];
  }
  const word = a.q.replace(/\s/g, ''), wanted = new Set(st.want.map((w) => w.spot.id));
  const hit = got.spots.filter((x) => !word || x.name.replace(/\s/g, '').includes(word)), of = (k) => (k === 'all' ? hit : hit.filter((x) => x.cat === k));
  const star = (x) => { const i = r.featured.findIndex((f) => x.name.replace(/\s/g, '').includes(f.replace(/\s/g, ''))); return i < 0 ? 99 : i; };
  const score = (x) => (x.rank ? x.rank : 200 + star(x) * 2 + (x.image ? 0 : 1));
  const list = of(a.cat).slice().sort((x, y) => (a.sort === 'pop' ? score(x) - score(y) : 0) || x.name.localeCompare(y.name, 'ko'));
  const change = (patch, focus) => { Object.assign(a, { n: 30 }, patch); draw(focus); };
  const act = (x, cls) => (a.mode === 'want'
    ? h('button', { class: cls, 'data-p': x.id, 'aria-pressed': String(wanted.has(x.id)), 'aria-label': `${x.name} ${wanted.has(x.id) ? '빼기' : '고르기'}`, onclick: () => { toggleWant(a.region, x); if ($sheet.open) { sheetBack = null; $sheet.close(); } draw(`[data-p="${CSS.escape(x.id)}"]`); } }, wanted.has(x.id) ? '골랐어요' : '고르기')
    : inPlan(x) ? h('span', { class: 'soft' }, '일정에 있음') : h('button', { class: cls, 'aria-label': `${x.name} 일정에 추가`, onclick: () => addToDay(x) }, '추가'));
  const info = (x) => openSheet(x.name, placeInfo(x, a.region), act(x, 'go'));
  const row = (x) => h('li', { class: 'stop' }, picture({ cat: x.cat, spot: x }, 36), h('button', { class: 'what', onclick: () => info(x) }, h('strong', {}, x.name), h('span', { class: 'when' }, `${CATS[x.cat].name}${x.addr ? `, ${x.addr.replace(/^(전북특별자치도|전라북도|전북)\s*/, '')}` : ''}`), h('span', { class: 'row' }, hotTag(x), passTag(x, a.region), benefitTag(x.id))), act(x, 'small'));
  const input = h('input', { type: 'search', 'aria-label': '장소 이름', placeholder: '장소 이름으로 찾기', maxlength: 40, value: a.q });
  const mine = st.want.filter((w) => w.region === a.region);
  const page = list.slice(0, a.n), ask = [...page, ...a.kakao].filter((x) => !benefitBy[x.id]).slice(0, 40);
  if (ask.length && !a.asking) { a.asking = true; askBenefits(a.region, ask).then(() => { if (ui.all === a && st.step === 'browse' && !$sheet.open && document.activeElement?.type !== 'search' && ask.some((x) => benefitTag(x.id).length)) draw(); }).catch(() => {}).finally(() => { a.asking = false; }); }
  return [top(title, back), h('main', { class: 'body' },
    a.mode === 'want' && h('p', { class: 'soft' }, '고른 곳은 코스를 비빌 때 먼저 넣어요'),
    h('form', { class: 'find', onsubmit: (e) => { e.preventDefault(); input.blur(); change({ q: input.value.trim(), cat: 'all' }); findMore(a); } }, input, h('button', { class: 'small dark' }, '찾기')),
    h('div', { class: 'row' }, [['all', '모두'], ...Object.entries(CATS).map(([k, c]) => [k, c.name])].map(([k, name]) => h('button', { class: 'small', 'data-c': k, 'aria-pressed': String(k === a.cat), onclick: () => change({ cat: k }, `[data-c=${k}]`) }, `${name} ${of(k).length}`))),
    h('label', { class: 'field' }, h('span', { class: 'soft' }, got.popular ? '티맵 인기 순위가 있는 곳부터' : '대표 장소부터'), h('select', { 'aria-label': '정렬', onchange: (e) => change({ sort: e.target.value }) }, h('option', { value: 'pop', selected: a.sort === 'pop' }, got.popular ? '인기순' : '추천순'), h('option', { value: 'name', selected: a.sort === 'name' }, '이름순'))),
    list.length ? h('ol', { class: 'stops' }, page.map(row)) : h('p', {}, word ? `관광공사 자료에는 "${a.q}"이(가) 없어요.` : '이 종류의 장소가 없어요.'),
    list.length > a.n && h('button', { class: 'small', 'data-more': 1, onclick: () => { a.n += 30; draw('[data-more]'); } }, `더 보기 (${(list.length - a.n).toLocaleString()}곳 남음)`),
    a.kakao.length > 0 && [h('h2', {}, '카카오맵에서 찾은 곳'), h('ol', { class: 'stops' }, a.kakao.map(row))],
    a.note && h('p', { class: 'note warn' }, a.note),
    word && a.mode === 'add' && h('button', { class: 'found', onclick: () => addToDay({ id: `my-${Date.now()}`, cat: a.cat === 'all' ? 'see' : a.cat, name: a.q, addr: '', lat: null, lng: null, tel: '', image: '', custom: true }) }, `"${a.q}" 그대로 추가`, h('small', {}, '찾는 곳이 없을 때만 쓰세요. 위치는 나중에 지도에서 찾을 수 있어요')),
    h('p', { class: 'src' }, `장소: 한국관광공사 국문 관광정보${got.popular ? `. 인기 순위: 티맵 이동 자료에서 다른 관광지와 함께 많이 찾은 순위, 한국관광공사 (${got.popular.replace('-', '년 ')}월)` : ''}`),
    a.mode === 'want' && mine.length > 0 && h('div', { class: 'dock' }, h('button', { class: 'go', onclick: () => goStep('days') }, `${mine.length}곳 골랐어요. 여행 기간 정하기`)))];
}

// ---------- 맛집 찾기 ----------
// 관광공사 자료(사진, 메뉴)와 카카오 장소 검색(위치, 전화)을 한 화면에서 보여 준다.
const KINDS = { FD6: '맛집', CE7: '카페', street: '노점', '': '모두' };
// 노점은 카카오맵에 정해진 종류가 없어 이름과 업종에 이런 말이 있는 곳을 모은다.
const STREET = ['포장마차', '야시장', '닭꼬치', '호떡', '붕어빵', '분식'], STREET_OK = /포장마차|야시장|길거리|노점|호떡|붕어빵|꽈배기|분식|떡볶이|핫도그|닭꼬치|토스트|간식|도넛|푸드트럭|튀김|순대|어묵/;
const CAT_OF = { FD6: 'eat', CE7: 'rest', AT4: 'see', CT1: 'act', MT1: 'shop' };
function openFood({ q = '', kind = 'FD6', base, fix = null } = {}) {
  track('use', { region: regionOfDay(st.day), what: 'food' });
  const at = st.plan[st.day].findIndex((x) => x.spot.lat), from = st.step === 'food' ? ui.food?.back || 'plan' : st.step;
  ui.food = { q, kind, base: base ?? (ui.here ? 'here' : String(at)), fix, back: from, list: [], more: false, page: 1, state: 'new', focus: null };
  sheetBack = null; if ($sheet.open) $sheet.close();
  goStep('food');
}
function foodBase(f) {
  const r = REGIONS[regionOfDay(st.day)], spot = f.base === 'here' ? ui.here : st.plan[st.day][Number(f.base)]?.spot;
  return spot?.lat ? { ...spot, near: true } : { name: `${r.name} 전체`, lat: r.center[0], lng: r.center[1], near: false };
}
const fromKakao = (x, cat) => ({ id: `k-${x.id}`, cat: CAT_OF[x.category_group_code] || cat, name: x.place_name, addr: x.road_address_name || x.address_name || '', lat: Number(x.y), lng: Number(x.x), tel: x.phone || '', image: '', kind: String(x.category_name || '').split(' > ').slice(1).join(', ') });
async function runFood(page = 1) {
  const f = ui.food, region = regionOfDay(st.day), base = foodBase(f), r = REGIONS[region], here = () => ui.food === f && st.step === 'food';
  f.state = 'busy'; f.note = ''; f.focus = null; f.page = page;
  if (page === 1) { f.list = []; f.more = false; }
  const { spots } = await loadSpots(region).catch(() => ({ spots: [] }));
  if (page === 1) {
    const cats = f.kind === 'FD6' ? ['eat'] : f.kind === 'CE7' ? ['rest'] : f.kind === 'street' ? ['shop'] : Object.keys(CATS), word = f.q.replace(/\s/g, '');
    f.tour = spots.filter((x) => cats.includes(x.cat) && (f.kind !== 'street' || /시장|장터/.test(x.name)) && x.name.replace(/\s/g, '').includes(word)).map((x) => ({ x, d: x.lat ? distanceKm(base, x) : 99 })).filter(({ d }) => !base.near || d < (f.kind === 'street' ? 10 : 3) || d === 99).sort((a, b) => a.d - b.d).slice(0, 5).map(({ x }) => x);
  }
  if (config.kakaoKey) {
    if (!f.q && !f.kind) f.note = '찾을 이름을 적어 주세요.';
    else if (f.kind === 'street') try {
      const permit = async () => (await call('/api/search-permit', { method: 'POST' })).ok, radius = base.near ? 5000 : 20000;
      const got = await Promise.all((f.q ? [f.q] : STREET).map((q) => searchPlaces({ key: config.kakaoKey, q, group: '', center: [base.lat, base.lng], radius, near: true, permit }).catch((e) => { if (e.message === 'LIMIT') throw e; return { items: [] }; })));
      const list = got.flatMap((x) => x.items).filter((x) => STREET_OK.test(`${x.place_name} ${x.category_name}`) && !/학원|주유|마트|편의점|관리운영|커피전문점/.test(x.category_name)).map((x) => ({ ...fromKakao(x, 'eat'), cat: 'eat' })).filter((x) => x.lat && x.addr.includes(r.name));
      f.list = list.filter((x, i) => list.findIndex((y) => y.id === x.id) === i).sort((a, b) => distanceKm(base, a) - distanceKm(base, b)).slice(0, 25);
    } catch (e) { f.note = e.message === 'LIMIT' ? '오늘 카카오 장소 검색 횟수를 다 썼어요. 내일 다시 열려요.' : '카카오 장소 검색을 열지 못했어요. 잠시 뒤 다시 해 주세요.'; }
    else try {
      const got = await searchPlaces({ key: config.kakaoKey, q: f.q && !base.near && !f.q.includes(r.name) ? `${r.name} ${f.q}` : f.q, group: f.kind, center: [base.lat, base.lng], radius: base.near ? (f.q ? 5000 : 1500) : 20000, near: base.near, page, permit: async () => (await call('/api/search-permit', { method: 'POST' })).ok });
      const cat = f.fix !== null ? st.plan[st.day][f.fix]?.cat || 'see' : 'see';
      f.list.push(...got.items.map((x) => fromKakao(x, cat)).filter((x) => x.lat && !f.list.some((y) => y.id === x.id)));
      f.more = got.more && page < 3;
    } catch (e) {
      f.note = e.message === 'LIMIT' ? '오늘 카카오 장소 검색 횟수를 다 썼어요. 내일 다시 열려요.' : `카카오 장소 검색을 열지 못했어요. 카카오 개발자사이트에서 카카오맵 사용 설정이 ON인지, JavaScript SDK 도메인에 ${location.origin} 이 있는지 확인해 주세요.`;
    }
  } else f.note = '카카오맵 키를 넣으면 이 화면에서 주변 가게를 모두 찾고 지도로 볼 수 있어요.';
  // 같은 가게가 두 번 나오지 않게 관광공사 쪽만 남긴다.
  f.list = merge(f.list, spots, f.tour);
  f.state = 'done';
  if (!here()) return;
  draw(); say(`${f.tour.length + f.list.length}곳을 찾았어요`);
  askTaste(region, [...f.tour, ...f.list]).then((ok) => { if (ok && here() && !$sheet.open && document.activeElement?.type !== 'search') draw(); });
  const ask = [...f.tour, ...f.list].filter((x) => !benefitBy[x.id]).slice(0, 40);
  if (ask.length) try { await askBenefits(region, ask); if (here() && ask.some((x) => benefitTag(x.id).length)) draw(); } catch {}
}
function foodSheet(p) {
  const f = ui.food, before = keep(st), day = st.plan[st.day], old = f.fix !== null && day[f.fix], has = inPlan(p);
  const done = (text, i) => { sheetBack = null; $sheet.close(); goStep('plan'); $app.querySelector(`[data-i="${i}"]`)?.focus(); edited(text, before); loadBenefits(); };
  const { near, ...base } = foodBase(f);
  openSheet(p.name, near && p.lat && h('p', {}, h('b', {}, `${base.name}에서 약 ${kmText(distanceKm(base, p))}`)), placeInfo(p),
    has ? h('p', { class: 'note' }, '이미 일정에 있어요') : [
      old && h('button', { class: 'go', onclick: () => { old.spot = p; delete old.why; clock(day); done(`바꿨어요: ${p.name}`, f.fix); } }, `${old.spot.name} 대신 여기로`),
      h('button', { class: old ? 'go line' : 'go', onclick: () => {
        day.push({ cat: p.cat, time: '', spot: p }); clock(day); done(`추가했어요: ${p.name}`, day.length - 1);
      } }, '일정에 추가')],
    config.kakaoKey && p.lat && h('button', { class: 'small', onclick: () => { f.focus = p; $sheet.close(); draw(); toTop(); } }, '지도에서 보기'));
}
async function foodMap(f, places) {
  try {
    const b = foodBase(f);
    await showPlaces({ box: () => (st.step === 'food' ? document.getElementById('realmap') : null), key: config.kakaoKey, center: [b.lat, b.lng], permit: async () => (await call('/api/map-permit', { method: 'POST' })).ok, places, base: b.near ? b : null, open: foodSheet, focus: f.focus });
  } catch { document.getElementById('realmap')?.replaceChildren(h('p', { style: 'padding:20px' }, '지도를 열지 못했어요. 목록은 그대로 볼 수 있어요.')); }
}
function foodView() {
  const f = ui.food ||= { q: '', kind: 'FD6', base: String(st.plan[st.day].findIndex((x) => x.spot.lat)), fix: null, back: 'plan', list: [], page: 1, state: 'new' };
  if (f.state === 'new') { f.tour = []; f.state = 'busy'; setTimeout(runFood); }
  const base = foodBase(f), all = [...f.tour, ...f.list], sample = spotsBy[regionOfDay(st.day)]?.source === 'sample';
  const again = (patch, focus) => { Object.assign(f, patch, { state: 'new' }); draw(focus); };
  const input = h('input', { type: 'search', 'aria-label': '가게나 음식 이름', placeholder: '예: 콩나물국밥', maxlength: 40, value: f.q });
  const card = (x, i) => h('li', {}, h('button', { class: 'shop', onclick: () => foodSheet(x) }, picture({ cat: x.cat, spot: x }, 34),
    h('span', { class: 'what' }, h('strong', {}, `${i + 1}. ${x.name}`), menuLine(x.id), h('span', { class: 'when' }, [base.near && x.lat && kmText(distanceKm(base, x)), x.kind || CATS[x.cat].name].filter(Boolean).join(', ')), x.addr && h('span', { class: 'when' }, x.addr), h('span', { class: 'row' }, hotTag(x), benefitTag(x.id), buzzTag(x.id), starTag(x)))));
  const showMapBox = config.kakaoKey && all.some((x) => x.lat);
  if (showMapBox) setTimeout(() => foodMap(f, all));
  return [top(f.kind === 'street' ? '노점과 간식 찾기' : f.kind === 'CE7' ? '카페 찾기' : f.kind ? '맛집 찾기' : '장소 찾기', () => goStep(f.back)), h('main', { class: 'body' },
    h('form', { class: 'find', onsubmit: (e) => { e.preventDefault(); input.blur(); again({ q: input.value.trim() }); } }, input, h('button', { class: 'small dark' }, '찾기')),
    h('div', { class: 'mode' }, Object.entries(KINDS).map(([k, name]) => h('button', { class: 'small', 'data-f': k || 'all', 'aria-pressed': String(k === f.kind), onclick: () => again({ kind: k, q: input.value.trim() }, `[data-f=${k || 'all'}]`) }, name))),
    h('label', { class: 'field' }, '어디 근처', h('select', { onchange: (e) => {
      if (e.target.value !== 'here' || ui.here) return again({ base: e.target.value, q: input.value.trim() });
      locate(e, () => again({ base: 'here' }));
    } }, st.plan[st.day].map((x, i) => x.spot.lat && h('option', { value: i, selected: f.base === String(i) }, x.spot.name)), h('option', { value: 'here', selected: f.base === 'here' }, '지금 내 위치'), h('option', { value: 'area', selected: !base.near }, base.near ? `${REGIONS[regionOfDay(st.day)].name} 전체` : base.name))),
    showMapBox && h('div', { class: 'map', id: 'realmap' }, bowl('지도를 여는 중')),
    f.state !== 'done' && bowl('맛집을 찾는 중'),
    f.note && h('p', { class: 'note warn', role: 'status' }, f.note),
    f.kind === 'street' && f.state === 'done' && h('p', { class: 'soft' }, '노점은 등록된 자료가 적어요. 카카오맵에 있는 포장마차, 야시장, 간식 가게와 가까운 시장을 보여 드려요. 여는 날이 바뀔 수 있으니 출발 전에 확인하세요.'),
    f.tour.length > 0 && [h('h2', {}, sample ? '예시 장소' : f.kind === 'street' ? '노점을 만나기 좋은 시장' : '관광공사가 소개한 곳'), h('ol', { class: 'shops' }, f.tour.map(card))],
    f.list.length > 0 && [h('h2', {}, '카카오맵에서 찾은 곳'), h('ol', { class: 'shops' }, f.list.map((x, i) => card(x, i + f.tour.length)))],
    f.state === 'done' && all.some((x) => tasteBy[x.id]?.total) && h('p', { class: 'src' }, '관심도는 별점이 아니라 다음 블로그 글 수를 다섯 단계로 나눈 값이에요. 대표 메뉴: 한국관광공사, 없으면 블로그에 자주 나온 메뉴.'),
    f.state === 'done' && !all.length && !f.note && h('p', {}, '찾은 곳이 없어요. 다른 이름이나 넓은 곳으로 찾아보세요.'),
    f.more && h('button', { class: 'small', onclick: (e) => { e.currentTarget.disabled = true; runFood(f.page + 1); } }, '더 보기'))];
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
// 실제 지도. 열지 못하거나 하루 한도를 넘으면 그림 지도로 바꾼다.
let pins = [], road = null;
async function realMap(stops, leg) {
  try {
    await showMap({
      box: () => (st.step === 'map' ? document.getElementById('realmap') : null), key: config.kakaoKey, center: REGIONS[regionOfDay(st.day)].center,
      permit: async () => (await call('/api/map-permit', { method: 'POST' })).ok, stops, here: ui.here || (st.day === 0 && started()) || null, leg, focusLeg: ui.focus, open: stopSheet, show: ui.show,
    });
    ui.show = null;
    setPins(pins, leg, road);
  } catch (e) {
    if (st.step !== 'map' || !ui.real) return;
    ui.real = false;
    ui.mapNote = e.message === 'LIMIT' ? '오늘 실제 지도를 볼 수 있는 횟수를 다 써서 그림 지도로 보여 드려요. 내일 다시 열려요.' : `카카오맵을 열지 못했어요. 카카오 개발자사이트에서 카카오맵 사용 설정이 ON인지, JavaScript SDK 도메인에 ${location.origin} 이 있는지 확인해 주세요.`;
    draw();
  }
}
const showPins = (list, line = null) => { pins = list; road = line; if (ui.real) setPins(pins, legs()[ui.leg] || legs()[0], road); };
const kmText = (km) => (km < 1 ? `${Math.round(km * 100) * 10}m` : `${km.toFixed(1)}km`);

const minText = (m) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);

function legs() {
  const day = st.plan[st.day], list = day.slice(1).map((b, i) => ({ from: day[i].spot, to: b.spot }));
  const s = st.day === 0 && started();
  if (ui.here) list.unshift({ from: ui.here, to: day[0].spot }); else if (s && day[0]) list.unshift({ from: s, to: day[0].spot });
  return list;
}
function mapView() {
  const stops = st.plan[st.day], list = legs(), leg = list[ui.leg] || list[0];
  ui.real ??= Boolean(config.kakaoKey); // 키가 있으면 실제 지도를 먼저 보여 준다.
  const box = h('div', { class: 'map', id: ui.real ? 'realmap' : null });
  pins = []; road = null;
  if (ui.real) { box.append(bowl('지도를 여는 중')); setTimeout(() => realMap(stops, leg)); } else box.append(drawnMap(stops));
  const panel = h('div', { class: 'list', 'aria-live': 'polite' });
  if (leg) { const near = leg.from.lat && leg.to.lat && distanceKm(leg.from, leg.to) < 1.2; ui.mode ||= near ? 'walk' : st.easy ? 'car' : 'bus'; legPanel(panel, leg, ui.mode); }
  return [top('지도와 이동', () => goStep('plan')), dayTabs(), h('main', { class: 'body' },
    config.kakaoKey && h('div', { class: 'mode' }, press(!ui.real, '그림 지도', () => { ui.real = false; draw(); }, 'small'), press(ui.real, '실제 지도', () => { ui.real = true; ui.mapNote = ''; draw(); }, 'small')),
    ui.mapNote && h('p', { class: 'note warn', role: 'status' }, ui.mapNote),
    box, h('p', { class: 'soft' }, ui.real ? '굵은 선은 고른 구간의 길, 점선은 하루 순서예요. 번호를 누르면 장소가 보여요.' : '그림 지도는 순서를 보는 용도예요. 길 모양은 실제 지도에서 볼 수 있어요.'),
    ui.real && ui.focus && h('button', { class: 'small', onclick: () => { ui.focus = false; draw(); } }, '하루 전체 보기'), h('div', { class: 'two' }, h('button', { class: 'small', onclick: () => openFood() }, '근처 맛집 찾기'),
      h('button', { class: 'small', onclick: (e) => locate(e) }, ui.here ? '내 위치 다시 찾기' : '내 위치에서 출발')),
    leg && [h('h2', {}, '구간별 이동 방법'),
      h('div', { class: 'row' }, list.map((l, i) => h('button', { class: 'small', 'data-l': i, 'aria-pressed': String(l === leg), style: 'white-space:normal;text-align:left', onclick: () => { ui.leg = i; ui.mode = null; ui.walk = null; ui.shop = null; ui.focus = true; draw(`[data-l="${i}"]`); } }, `${l.from.name} → ${l.to.name}`))),
      h('div', { class: 'mode' }, Object.entries(MODES).map(([k, name]) => h('button', { class: 'small', 'data-m': k, 'aria-pressed': String(k === ui.mode), onclick: () => { ui.mode = k; ui.shop = null; draw(`[data-m=${k}]`); } }, name))), panel],
    h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => goStep('spend') }, '어디에 쓸지 보기')))];
}
function locate(e, then) {
  const b = e.currentTarget, again = () => { if (['map', 'food'].includes(st.step)) draw(); };
  if (!navigator.geolocation) return alertBox('이 브라우저에서는 위치를 찾을 수 없어요');
  b.disabled = true; if (!then) b.textContent = '위치를 찾는 중';
  navigator.geolocation.getCurrentPosition((p) => { ui.here = { name: '내 위치', lat: p.coords.latitude, lng: p.coords.longitude }; ui.leg = 0; ui.mode = null; ui.focus = false; if (then) then(); else again(); say('내 위치를 찾았어요'); },
    (err) => { again(); alertBox(err.code === 1 ? '위치 사용을 허용해 주세요. 휴대폰에서는 https 주소로 열어야 해요.' : '위치를 찾지 못했어요. 잠시 뒤 다시 해 주세요.'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}
async function legPanel(panel, { from, to }, mode) {
  const ticket = ++ui.ticket, stale = () => ticket !== ui.ticket || !panel.isConnected;
  const put = (...k) => panel.replaceChildren(...k.flat().filter(Boolean));
  if (!from.lat || !to.lat) {
    const lost = from.lat ? to : from, i = st.plan[st.day].findIndex((x) => x.spot === lost);
    return put(h('p', {}, `${lost.name}의 위치를 아직 몰라요.`), config.kakaoKey ? h('button', { class: 'small', onclick: () => openFood({ q: lost.name, kind: '', base: 'area', fix: i }) }, '지도에서 찾기') : h('p', { class: 'soft' }, '카카오맵 키를 넣으면 앱 안에서 위치를 찾을 수 있어요.'));
  }
  const e = estimate(from, to, mode === 'walk' || mode === 'bike' ? mode : 'car');
  const guess = h('p', {}, h('b', {}, `예상 ${minText(e.min)}`), `, 약 ${kmText(e.km)}`);
  logMove(from, to, mode);
  if (mode === 'walk') return walkPanel(put, stale, { from, to }, e, guess);
  if (mode === 'bike') return put(guess, st.plan && regionOfDay(st.day) === 'jeonju' && h('p', {}, '전주에는 공영자전거 꽃싱이가 있어요. 대여소와 운영 여부를 확인하고, 안전모를 꼭 써 주세요.'));
  let head = guess;
  if (mode === 'car' || mode === 'rental') {
    put(bowl('길을 찾는 중'));
    // 렌터카 업체를 고르면 그 업체에서 출발지까지 가는 길을 먼저 보여 준다.
    const [a, b] = ui.shop ? [ui.shop, from] : [from, to];
    try {
      const r = await askRoute(a, b, 'car');
      if (stale()) return;
      road = { path: r.path, color: '#2468C8' };
      head = [ui.shop && h('p', {}, h('b', {}, `${a.name} → ${b.name}`)), h('p', {}, h('b', {}, minText(Math.max(1, Math.round(r.sec / 60)))), `, ${kmText(r.m / 1000)}`, r.toll ? `, 통행료 ${won(r.toll)}` : ''), h('p', { class: 'soft' }, `지금 교통 상황 기준이에요.${r.taxi && !ui.shop ? ` 택시를 타면 약 ${won(r.taxi)}이에요.` : ''}`), r.closed && h('p', { class: 'note warn' }, '출발지나 도착지 앞길이 차 없는 거리이거나 통제 중이에요. 가까운 주차장에 세우고 걸어가세요.'), steps(r.steps, '운전 길 안내', '운전 중에는 화면을 보지 말고, 출발하기 전에 살펴보세요.'), h('p', { class: 'src' }, '길 자료: 카카오모빌리티'),
        ui.shop && h('button', { class: 'small', onclick: () => { ui.shop = null; draw(); } }, `${from.name} → ${to.name} 길 보기`)];
      showPins([], road);
    } catch (err) { if (stale()) return; head = [guess, h('p', { class: 'soft' }, `${err.message}. 직선거리로 어림한 값이에요.`)]; }
  }
  put(mode === 'bus' ? null : head, bowl(mode === 'bus' ? '버스를 찾는 중. 처음 찾는 길은 10초쯤 걸려요' : '찾는 중'));
  try {
    if (mode === 'bus') {
      const r = await call(`/api/bus?from=${from.lat.toFixed(6)},${from.lng.toFixed(6)}&to=${to.lat.toFixed(6)},${to.lng.toFixed(6)}`);
      logBus(regionOfDay(st.day), from, to, r);
      if (stale()) return;
      showPins(r.buses.slice(0, 1).flatMap((b) => [{ ...b.onAt, label: '타는 곳', name: b.on, sub: `${b.no}번 타는 곳` }, { ...b.offAt, label: '내리는 곳', name: b.off, sub: `${b.no}번 내리는 곳` }]));
      return put(r.buses.length ? r.buses.map((b) => h('div', {}, h('b', {}, `${b.no}번`), b.wait ? `, ${b.wait}분 뒤 도착 예정` : '', h('br'), `${b.on}(걸어서 ${b.onM}m)에서 타고 ${b.count}정거장 뒤 ${b.off}에서 내려요`)) : h('p', {}, r.sure ? '한 번에 가는 버스를 찾지 못했어요. 택시나 자가용도 살펴보세요.' : '버스 자료를 다 받지 못했어요. 잠시 뒤 다시 찾아 주세요.'), h('p', { class: 'src' }, '버스 자료: 국토교통부 TAGO'));
    }
    if (mode === 'car') {
      const r = await call(`/api/parking?at=${to.lat.toFixed(6)},${to.lng.toFixed(6)}`);
      if (stale()) return;
      showPins(r.items.map((x) => ({ ...x, label: 'P', sub: '주차장' })), road);
      return put(head, h('h3', {}, '도착지 주차장'), st.easy && h('p', { class: 'soft' }, '장애인 주차 자리가 있는지는 주차장에 확인해 주세요.'), !r.ready ? h('p', {}, '주차장 자료를 아직 받지 않았어요') : r.items.length ? r.items.map((p) => h('div', {}, h('b', {}, p.name), h('br'), [`${to.name}에서 ${kmText(p.m / 1000)}`, p.kind, p.fee, p.slots && `${p.slots}면`].filter(Boolean).join(', '))) : h('p', {}, '근처 주차장을 찾지 못했어요'));
    }
    const r = await call(`/api/rental?at=${from.lat.toFixed(6)},${from.lng.toFixed(6)}`);
    if (stale()) return;
    showPins(r.items.map((x) => ({ ...x, label: '렌터카', sub: '렌터카 업체' })), road);
    return put(head, h('h3', {}, '출발지 근처 렌터카'), !r.ready ? h('p', {}, '렌터카 자료를 아직 받지 않았어요') : r.items.length ? r.items.map((p) => h('div', {}, h('b', {}, p.name), h('br'), [`출발지에서 ${kmText(p.m / 1000)}`, p.small && `소형차 ${won(p.small)}`, p.open && p.close && `${p.open}~${p.close}`].filter(Boolean).join(', '), h('br'), /^[\d-]{7,}$/.test(p.tel) && h('a', { href: `tel:${p.tel}` }, p.tel), p.lat && ui.shop?.name !== p.name && [h('br'), h('button', { class: 'small', onclick: () => { ui.shop = p; draw('[data-m=rental]'); } }, `여기서 ${from.name}까지 길 보기`)])) : h('p', {}, '근처 업체를 찾지 못했어요'), h('p', { class: 'soft' }, '남은 차와 요금은 업체에 확인해 주세요.'));
  } catch (err) { if (!stale()) put(mode === 'bus' ? null : head, h('p', {}, err.message)); }
}

const xy = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
const askRoute = (a, b, mode, via = []) => call(`/api/route?from=${xy(a)}&to=${xy(b)}&mode=${mode}${via.length ? `&via=${via.map(xy).join('_')}` : ''}`);
const steps = (list, title, warn) => list.length > 0 && h('details', { class: 'steps' }, h('summary', {}, `${title} ${list.length}단계`), warn && h('p', { class: 'note warn' }, warn), h('ol', {}, list.map((x) => h('li', {}, x.text, x.m > 0 && h('small', {}, ` ${kmText(x.m / 1000)}`)))));
// 걷는 길. see: 가는 길의 구경거리를 들러서, walk: 바로, easy: 휠체어나 유모차로 편한 길
async function walkPanel(put, stale, { from, to }, e, guess) {
  const region = regionOfDay(st.day), sights = sightsOnWay(from, to, spotsBy[region]?.spots || [], { skip: usedIds(), easy: st.easy || ui.walk === 'easy' });
  const kind = ui.walk || (st.easy ? 'easy' : sights.length ? 'see' : 'walk'), via = kind === 'see' || (kind === 'easy' && ui.withSights) ? sights : [];
  const pick = (k, name) => h('button', { class: 'small', 'data-walk': k, 'aria-pressed': String(k === kind), onclick: () => { ui.walk = k; draw(`[data-walk=${k}]`); } }, name);
  const tabs = h('div', { class: 'mode' }, (sights.length > 0 || kind === 'easy') && pick('see', '구경하며 걷기'), pick('walk', '바로 가기'), pick('easy', '편한 길'));
  const more = [kind === 'easy' && [h('p', { class: 'soft' }, '카카오맵이 편한 길로 고른 길이에요. 턱이나 공사 구간이 있을 수 있으니 살피며 가세요.'), sights.length > 0 && h('button', { class: 'small', 'data-ws': 1, 'aria-pressed': String(Boolean(ui.withSights)), onclick: () => { ui.withSights = !ui.withSights; draw('[data-ws]'); } }, '가는 길에 구경도 하기')],
    kind === 'see' && !sights.length && h('p', { class: 'soft' }, '이 구간에는 가까이 들를 구경거리가 없어요.'),
    via.length > 0 && [h('h3', {}, '가는 길에 볼 곳'), h('ol', { class: 'shops' }, via.map((x, i) => h('li', {}, h('button', { class: 'shop', onclick: () => sightSheet(x) }, picture({ cat: x.cat, spot: x }, 34), h('span', { class: 'what' }, h('strong', {}, `${i + 1}. ${x.name}`), h('span', { class: 'when' }, CATS[x.cat].name), h('span', { class: 'row' }, hotTag(x), passTag(x, region), easyTag(x)))))))]].flat();
  const pinsOf = () => via.map((x, i) => ({ ...x, label: `구경 ${i + 1}`, sub: CATS[x.cat].name, open: sightSheet }));
  put(tabs, bowl('길을 찾는 중'), ...more);
  if (e.km > 12) return put(guess, h('p', {}, '걷기에는 멀어요. 버스나 차를 추천해요.'));
  try {
    const r = await askRoute(from, to, kind === 'easy' ? 'easy' : 'walk', via);
    if (stale()) return;
    showPins(pinsOf(), { path: r.path, color: kind === 'easy' ? '#6B4AA0' : '#1E7A55' });
    put(tabs, h('p', {}, h('b', {}, minText(Math.max(1, Math.round(r.sec / 60)))), `, ${kmText(r.m / 1000)}`, via.length ? ', 구경하는 시간은 빼고 걷는 시간만' : ''), r.m > 3000 && h('p', {}, '오래 걸어야 해요. 버스나 차도 살펴보세요.'), ...more, steps(r.steps, '걷는 길 안내'), h('p', { class: 'src' }, '길 자료: 카카오맵, 볼 곳: 한국관광공사'));
  } catch (err) { if (!stale()) { showPins(pinsOf()); put(tabs, guess, h('p', { class: 'soft' }, `${err.message}. 직선거리로 어림한 값이에요.`), ...more); } }
}
function sightSheet(p) {
  openSheet(p.name, placeInfo(p), inPlan(p) ? h('p', { class: 'note' }, '이미 일정에 있어요') : h('button', { class: 'go', onclick: () => {
    const old = keep(st), day = st.plan[st.day], i = Math.max(0, day.findIndex((x) => x.spot === (legs()[ui.leg] || legs()[0]).to));
    day.splice(i, 0, { cat: p.cat, time: '', spot: p }); clock(day); // 두 장소 사이에 넣고 시간표를 다시 짠다.
    ui.mode = null; ui.walk = null; sheetBack = null; $sheet.close(); save(); draw(); edited(`추가했어요: ${p.name}`, old); loadBenefits();
  } }, '이 사이에 들르기'));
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
    h('ul', { class: 'parts' }, parts.map(([k, v]) => h('li', {}, h('i', { style: `background:${CATS[k].ink}` }), h('b', {}, CATS[k].name), h('span', {}, day.filter((x) => x.cat === k && !x.spot.desk).map((x) => x.spot.name).join(', ')), h('b', {}, won(v))))),
    h('p', { class: 'soft' }, '실제 가격이 아니라 취향 순서에 따라 나눈 예산이에요.'),
    h('button', { class: 'go dark', onclick: openMoney }, '지역화폐로 여행하기'),
    h('button', { class: 'small', onclick: () => openThrift() }, '투어패스와 다른 할인 보기'),
    h('h2', {}, `${r.name}에서 사 가면 좋은 것`),
    h('div', { class: 'g3' }, r.buy.map((name, i) => h('div', { class: 'buy', style: `background:${['#FDE4DC', '#E3E9F5', '#FFF0C6'][i]}` }, name))),
    h('div', { class: 'note' }, h('strong', {}, can.length ? '상품권을 쓰기 좋은 곳' : `${r.market}부터 들러요`),
      can.length ? can.map((x) => h('span', {}, x.spot.name, ' ', benefitTag(x.spot.id))) : h('span', {}, '온누리상품권과 지역화폐를 쓸 수 있는 가게를 확인하고 사면 할인받을 수 있어요.'),
      !ready?.ready.onnuri && !ready?.ready.local && h('span', {}, '가맹점 자료를 아직 받지 않아 가게별 표시는 나오지 않아요.')),
    ready && (ready.asOf.onnuri || ready.asOf.local) && h('p', { class: 'src' }, [ready.asOf.onnuri && `온누리상품권 가맹점 ${ready.asOf.onnuri} 기준`, ready.asOf.local && `지역화폐 가맹점 ${ready.asOf.local} 기준`].filter(Boolean).join(', ')),
    h('div', { class: 'end' }, h('button', { class: 'go line', onclick: () => goStep('map') }, '지도와 이동'), h('button', { class: 'go dark', onclick: () => guard('새로 비비면 지금 코스가 지워져요.', '지우고 새로 비비기', () => { dropUndo(); st = { ...fresh(), region: st.region, step: st.step }; goStep('region'); }) }, '새로 비비기')))];
}

// ---------- 알뜰 여행 안내 ----------
function openThrift() { track('use', { region: st.plan ? regionOfDay(st.day) : st.region, what: 'thrift' }); ui.thriftBack = st.step; goStep('thrift'); }
const dateOfDay = (d) => { const x = new Date(st.date + 'T00:00:00'); x.setDate(x.getDate() + d); return localDate(x); };
const link = (href, text) => h('a', { class: 'small', href, target: '_blank', rel: 'noopener' }, text);
function thriftView() {
  const planned = Boolean(st.plan), region = planned ? regionOfDay(st.day) : st.region, r = REGIONS[region], date = planned ? dateOfDay(st.day) : st.date;
  const day = planned ? st.plan[st.day] : [], lo = localOf(region, date), on = onnuriOf(date);
  const spots = spotsBy[region]?.spots || [], passes = PASS_SPOTS[region].map(([name]) => ({ name, spot: spots.find((x) => passOf(region, x)?.name === name) }));
  if (!spotsBy[region] && ui.thriftAsked !== region) { ui.thriftAsked = region; loadSpots(region).then(() => { if (st.step === 'thrift') draw(); }).catch(() => {}); }
  const show = (x) => openSheet(x.name, placeInfo(x, region), planned && !inPlan(x) && h('button', { class: 'go', onclick: () => addToDay(x) }, `${DAY[st.day]} 일정에 추가`));
  const adv = planned && passAdvice(st.plan, regionOfDay), names = adv && adv.list.map((p) => p.name + (p.fee ? ` ${won(p.fee)}` : '')).join(', ');
  const say2 = adv && { buy: `사는 게 이득이에요. 아는 입장료만 더해도 ${won(adv.known)}이에요.`, check: `이 시설들의 입장료를 더해 ${won(adv.pass.price)}보다 비싸면 사세요.`, skip: `입장료를 더해도 ${won(adv.known)}이라 이 일정에는 안 사도 돼요.`, none: '지금 일정에는 투어패스로 들어가는 곳이 없어요. 아래에서 골라 넣어 보세요.' }[adv.verdict];
  return [top(`${r.name} 알뜰 여행`, () => goStep(ui.thriftBack || (planned ? 'plan' : 'region'))), planned && dayTabs(), h('main', { class: 'body' },
    planned && h('button', { class: 'go dark', onclick: openMoney }, '얼마를 충전할지 보기'),
    h('h2', {}, `1. ${lo.name}`),
    h('div', { class: 'note' }, h('strong', {}, lo.rate ? `${lo.rate}% 혜택` : '할인율은 앱에서 확인하세요'),
      lo.how && h('span', {}, lo.how), lo.limit && h('span', {}, `한 달에 ${lo.limit}만 원까지 살 수 있어요`), !lo.rate && !lo.how && h('span', {}, `${date.slice(0, 4)}년 할인율을 공식 발표로 확인하지 못했어요`),
      lo.closed && h('span', {}, '이날은 아직 새로 살 수 없어요')),
    h('ol', { class: 'how' }, h('li', {}, `휴대폰에 '${lo.app}' 앱을 깔고 본인 확인을 해요.`), h('li', {}, lo.app === '지역상품권 chak' || lo.app === '고향사랑페이' ? `지역에서 ${r.name}을 고르고 은행 계좌를 연결해요.`.replace('을 고르고', /[가-힣]/.test(r.name) && (r.name.charCodeAt(r.name.length - 1) - 44032) % 28 ? '을 고르고' : '를 고르고') : '은행 계좌를 연결해요.'), h('li', {}, '이번 여행에 쓸 만큼만 충전해요. 다른 시군에서는 쓸 수 없어요.'), h('li', {}, "이 앱에서 '지역화폐' 표시가 있는 가게에서 QR이나 카드로 결제해요.")),
    h('p', { class: 'soft' }, '전북에 살지 않아도 살 수 있어요. 카드는 받는 데 시간이 걸리니 출발 전에 앱부터 준비하세요.'),
    h('h2', {}, '2. 디지털 온누리상품권'),
    h('p', {}, `${on.how}. ${r.market.startsWith(r.name) ? '' : `${r.name} `}${r.market}처럼 시장에서 장 볼 때 좋아요.`),
    lo.rate && !lo.closed && h('p', {}, h('b', {}, lo.rate > on.market ? `둘 다 되는 가게라면 ${lo.name}(${lo.rate}%)이 온누리상품권(${on.market}%)보다 유리해요.` : lo.rate === on.market ? `전통시장에서는 두 상품권의 혜택이 ${lo.rate}%로 같아요.` : `전통시장에서는 온누리상품권(${on.market}%)이 더 유리해요.`)),
    h('h2', {}, '3. 전북투어패스'),
    h('p', {}, '한 장으로 전북 14개 시군의 관광시설에 들어가요. 24시간 5,900원, 48시간 12,900원, 72시간 18,500원이고 처음 들어간 시각부터 시간을 세요. 한 사람에 한 장씩 필요해요.'),
    adv && h('div', { class: 'note' }, h('strong', {}, `내 일정에서 ${adv.list.length}곳 (${adv.pass.hours}시간권 기준)`), names && h('span', {}, names), h('span', {}, say2)),
    PASS_MORE[region] && h('p', {}, `이 지역 상품: ${PASS_MORE[region]}`),
    h('h3', {}, `${r.name}에서 들어갈 수 있는 곳 ${passes.length}곳`),
    h('div', { class: 'row' }, passes.map((p) => (p.spot ? h('button', { class: 'small', onclick: () => show(p.spot) }, p.name) : h('span', { class: 'chip' }, p.name)))),
    link(LINKS.pass, '투어패스 누리집에서 사기'),
    h('h2', {}, '4. 무료로 만드는 할인증'),
    h('div', { class: 'note' }, h('strong', {}, '전북사랑도민증'), h('span', {}, '전북 밖에 사는 분이면 무료로 만들 수 있어요. 관광시설, 식당, 카페, 숙소 552곳에서 할인받고, 쓸 때 신분증도 함께 보여 줘요.'), link(LINKS.love, '도민증 만들기')),
    TOUR_CARD.includes(region) && h('div', { class: 'note' }, h('strong', {}, `${r.name} 디지털 관광주민증`), h('span', {}, `${r.name}에 살지 않는 분이 무료로 만들어요. 숙박, 식당, 관람, 체험 할인을 받아요. 할인은 등록된 가게에서만 돼요.`), cardPaused(date) && h('span', {}, h('b', {}, '새 서비스로 바꾸는 중이라 1월 6일 저녁부터 8일쯤까지 멈춰요.')), link(LINKS.card, '관광주민증 만들기')),
    h('h2', {}, '5. 숙박'),
    h('p', {}, '지역화폐를 받는 숙소부터 보여 드려요.'),
    h('button', { class: 'small', onclick: openHotel }, `${r.name} 알뜰 숙소 찾기`),
    h('p', { class: 'src' }, `${CHECKED}에 투어패스 누리집, 한국관광공사, 시군 발표 보도로 확인했어요. 예산이 떨어지면 일찍 끝날 수 있으니 결제 전에 앱에서 할인율을 확인하세요.`))];
}

// ---------- 지역화폐로 여행하기 ----------
// 떠나기 전 충전, 여행 중 남은 돈 쓰기, 고명 도장, 여행비 환급을 한 화면에 모은다.
function openMoney() { track('use', { region: regionOfDay(st.day), what: 'money' }); if (st.step !== 'thrift') ui.moneyBack = st.step; else if (ui.thriftBack !== 'money') ui.moneyBack = ui.thriftBack; ui.left = null; goStep('money'); }
const tripRegions = () => [...new Set(st.plan.map((_, d) => regionOfDay(d)))];
function moneyView() {
  const usable = (p) => benefitBy[p.id]?.local.state === 'yes';
  const known = st.plan.flat().some((x) => benefitBy[x.spot.id]?.ready.local), list = charges(st.plan, { regionOf: regionOfDay, cash: cashOn, usable, info: (k, d) => localOf(k, dateOfDay(d)) });
  const total = list.reduce((a, x) => a + x.saved, 0);
  return [top('지역화폐로 여행하기', () => goStep(ui.moneyBack && ui.moneyBack !== 'money' ? ui.moneyBack : 'plan')), h('main', { class: 'body' },
    h('h2', {}, '1. 떠나기 전, 이만큼만 충전해요'),
    !known ? bowl('가맹점을 확인하는 중') : list.map((x) => { const r = REGIONS[x.region];
      return h('div', { class: 'note' }, h('strong', {}, `${r.name}, ${x.lo.name}`),
        x.load ? h('span', { class: 'won' }, won(x.load)) : h('span', {}, `지금 코스에는 가맹점 목록에서 찾은 가게가 없어요. ${r.market}에서 쓸 만큼만 충전하세요.`),
        x.load > 0 && h('span', {}, x.stops.map((s) => `${s.name} ${won(s.won)}`).join(', ')),
        x.saved > 0 && h('span', {}, h('b', {}, `약 ${won(x.saved)} 아껴요`), ` (${x.lo.rate}% 혜택)`), x.load > 0 && !x.lo.rate && h('span', {}, `${dateOfDay(x.d).slice(0, 4)}년 할인율은 앱에서 확인하세요.`),
        x.over && h('span', {}, `한 달에 살 수 있는 ${x.lo.limit}만 원까지만 넣었어요.`), x.lo.closed && h('span', {}, '여행 날에는 아직 새로 살 수 없어요. 미리 확인하세요.'),
        h('span', { class: 'soft' }, `'${x.lo.app}' 앱에서 충전해요. ${r.name}에서만 쓸 수 있어요.`)); }),
    total > 0 && list.length > 1 && h('p', {}, h('b', {}, `모두 더해 약 ${won(total)} 아껴요.`)),
    h('p', { class: 'soft' }, '한 사람 기준이고, 나눠 둔 예산으로 어림한 금액이에요. 음식점과 상점만 넣고 적게 잡았으니 모자라면 그때 더 충전하세요.'),
    h('button', { class: 'small', onclick: () => openThrift() }, '앱 깔고 충전하는 방법'),
    leftBox(), stampBox(), refundBox(),
    list.some((x) => x.lo.rate) && h('p', { class: 'src' }, `할인율은 ${RATE_CHECKED}에 시군 발표 보도로 확인했어요. 예산이 떨어지면 일찍 끝날 수 있어요.`))];
}
// 남은 돈 쓰기
function leftBox() {
  const regions = tripRegions(), f = ui.left ||= { region: regions.at(-1), won: 0 }, r = REGIONS[f.region], back = started();
  const input = h('input', { type: 'text', inputmode: 'numeric', id: 'left', placeholder: '예: 7000', 'aria-label': '남은 금액(원)', value: f.won || '' });
  const find = () => { const v = Number(input.value.replace(/[^0-9]/g, '')); if (!v || v > 3000000) { say('남은 금액을 숫자로 적어 주세요'); input.focus(); return; } f.won = v; findLeft(f); };
  const d = f.day ?? 0;
  return [h('h2', {}, '2. 남은 돈, 다 쓰고 가요'),
    regions.length > 1 && h('div', { class: 'row' }, regions.map((k) => press(k === f.region, REGIONS[k].name, () => { ui.left = { region: k, won: f.won }; draw(); }, 'small'))),
    h('div', { class: 'put' }, input, h('button', { class: 'small', onclick: find }, '쓸 곳 찾기')),
    f.wait && bowl('돌아가는 길에 있는 가게를 찾는 중'), f.error && h('p', { class: 'soft' }, f.error),
    f.list && [h('p', {}, h('b', {}, `${won(f.won)}, ${f.list.length ? '여기서 쓸 수 있어요' : '쓸 가게를 목록에서 찾지 못했어요'}`)), f.base && f.list.length > 0 && h('p', { class: 'soft' }, back && f.region === st.region ? `${f.base}에서 ${back.name}까지 가는 길에 가까운 순서예요.` : `${f.base}에서 가까운 순서예요.`),
      f.list.map(({ x, near }) => h('button', { class: 'found', onclick: () => openSheet(x.name, placeInfo(x, f.region), h('button', { class: 'go', onclick: () => { st.day = d; addToDay(x); } }, `${DAY[d]} 일정에 추가`)) }, h('b', {}, x.name), h('br'), h('span', { class: 'soft' }, [CATS[x.cat].name, near != null && (near < 0.05 ? '마지막 장소 바로 옆' : `마지막 장소에서 ${kmText(near)}`)].filter(Boolean).join(', ')))),
      h('p', { class: 'soft' }, `${r.market}도 들러 보세요. 시장은 가게마다 달라서 내기 전에 물어보세요. 금액이 모자라면 나머지는 현금이나 카드로 낼 수 있는지도 확인하세요.`)]];
}
async function findLeft(f) {
  track('use', { region: f.region, what: 'left' });
  f.wait = true; f.list = null; f.error = ''; draw();
  try {
    f.day = st.plan.map((_, d) => d).filter((d) => regionOfDay(d) === f.region).at(-1);
    const last = [...st.plan[f.day]].reverse().find((x) => x.spot.lat)?.spot, gate = f.region === st.region ? started() : null;
    const all = (await loadSpots(f.region)).spots.filter((x) => x.lat && isShop(x, x.cat) && !inPlan(x)), order = onTheWay(all, last, gate, distanceKm), found = [];
    for (let i = 0; i < Math.min(order.length, 120) && found.length < 6; i += 40) {
      const part = order.slice(i, i + 40), ask = part.map(({ x }) => x).filter((x) => !benefitBy[x.id]);
      if (ask.length) await askBenefits(f.region, ask);
      found.push(...part.filter(({ x }) => benefitBy[x.id]?.local.state === 'yes'));
    }
    f.list = found.slice(0, 6); f.base = last?.name || '';
  } catch (e) { f.error = `${e.message}. 잠시 뒤 다시 찾아 주세요.`; }
  f.wait = false; if (st.step === 'money' && ui.left === f && !$sheet.open) draw();
}
// 고명 도장
function stampBox() {
  const mine = stamps(), got = Object.keys(mine).filter((k) => REGIONS[k]), n = got.length, today = localDate(new Date()), pot = h('div', { 'aria-hidden': 'true' });
  pot.innerHTML = filled(Math.min(n, FULL)); // 앱에 들어 있는 고정 그림만 넣는다.
  const first = (k) => dateOfDay(st.plan.findIndex((_, d) => regionOfDay(d) === k));
  return [h('h2', {}, '3. 고명 도장 모으기'),
    h('div', { class: 'pot' }, pot, h('div', { class: 'facts' }, h('b', {}, n >= FULL ? '한 그릇을 다 비볐어요!' : `고명 ${n}개, ${FULL - n}개 더 모으면 한 그릇`), h('span', { class: 'soft' }, n ? got.map((k) => REGIONS[k].name).join(', ') : '지역화폐를 쓴 시군마다 고명 하나가 올라가요.'))),
    h('div', { class: 'row' }, tripRegions().map((k) => { const early = first(k) > today && !mine[k], name = REGIONS[k].name;
      return h('button', { class: 'small', 'aria-pressed': String(Boolean(mine[k])), disabled: early, onclick: () => { const x = stamp(k, today); if (x[k]) track('stamp', { region: k }); draw(); say(x[k] ? (Object.keys(x).length >= FULL ? '고명이 다 모였어요. 한 그릇 완성!' : `${name} 고명을 올렸어요`) : `${name} 고명을 뺐어요`); } }, mine[k] ? `${name} 도장 찍음` : early ? `${name}, ${md(first(k))}부터` : `${name}에서 썼어요`); })),
    h('p', { class: 'soft' }, '직접 누르는 기념 도장이에요. 결제를 확인하거나 돈으로 돌려주지는 않아요.')];
}
// 여행비 환급
function refundBox() {
  const mine = tripRegions().filter((k) => REFUND[k]), year = st.date.slice(0, 4);
  return [h('h2', {}, '4. 여행비 돌려받기'), mine.length ? mine.map((k) => {
    const x = REFUND[k], r = REGIONS[k], days = st.plan.filter((_, d) => regionOfDay(d) === k), spend = st.budget * days.length, sights = days.flat().filter((s) => s.cat === 'see').length, now = Number(year) === x.year;
    return h('div', { class: 'note yolk' }, h('strong', {}, `${r.name}, ${x.name}`), h('span', {}, now ? '모집이 회차마다 일찍 마감됐어요. 떠나기 전에 신청을 받는지 꼭 확인하세요.' : `${year}년 모집은 아직 확인하지 못했어요. 아래는 ${x.year}년 조건이에요.`),
      h('span', {}, h('b', {}, `이 예산이면 약 ${won(refundOf(x, spend))}`), ` (청년은 약 ${won(refundOf(x, spend, true))}), ${localOf(k, st.date).name}으로 돌려주는 조건이에요. 하루 예산 ${won(st.budget)}으로 어림했고 숙박비는 빠져 있어요.`),
      h('ol', { class: 'how' }, h('li', {}, `떠나기 전에 ${x.where}에서 신청하고 승인을 받아요.`), h('li', {}, `관광지 ${x.sights}곳 이상 들러요. 지금 코스에는 볼거리가 ${sights}곳 있어요.`), h('li', {}, '영수증과 다녀온 사진을 모아요.'), h('li', {}, `여행 뒤 정산을 신청하고, 받은 상품권은 ${x.use}에서 써요.`)));
  }) : h('p', {}, `지금 코스의 ${tripRegions().map((k) => REGIONS[k].name).join(', ')}에서는 확인한 환급 사업이 없어요. 전북에서는 2026년에 고창군이 여행비의 절반(한 사람 최대 10만 원)을 고창사랑상품권으로 돌려줬어요. 떠나기 전에 시군 누리집을 확인하세요.`)];
}

// ---------- 알뜰 숙소 ----------
const staysBy = {};
const night = (d) => { const x = st.hotels?.[d]; return x && x.region === regionOfDay(d) ? x.spot : null; };
// 관광공사 숙소가 적은 시군은 카카오맵 숙소로 채운다. 같은 숙소는 관광공사 쪽만 남긴다.
async function kakaoStays(region, have) {
  if (!config.kakaoKey || have.length >= 30) return [];
  const r = REGIONS[region], out = [], permit = async () => (await call('/api/search-permit', { method: 'POST' })).ok;
  for (let page = 1; page <= 3; page++) try {
    const got = await searchPlaces({ key: config.kakaoKey, q: `${r.name} 숙박`, group: 'AD5', center: r.center, radius: 20000, near: false, page, permit });
    out.push(...got.items.map((x) => ({ ...fromKakao(x, 'rest'), cat: 'rest', type: '32' })).filter((x) => x.lat && x.addr.includes(r.city) && ![...have, ...out].some((y) => samePlace(y, x))));
    if (!got.more) break;
  } catch { break; }
  return out;
}
function openHotel() { track('use', { region: regionOfDay(st.day), what: 'hotel' }); ui.hotelBack = st.step; ui.hotelN = 20; goStep('hotel'); }
function hotelRow() {
  if (st.day >= st.stay - 1) return null;
  const x = night(st.day);
  return x ? h('button', { class: 'found', onclick: () => hotelSheet(x, regionOfDay(st.day)) }, h('span', { class: 'soft' }, '이날 묵을 곳'), h('br'), h('b', {}, x.name), ' ', benefitTag(x.id)) : h('button', { class: 'small', onclick: openHotel }, '이날 묵을 알뜰 숙소 찾기');
}
function hotelSheet(x, region) {
  const mine = night(st.day)?.id === x.id, can = st.plan && st.day < st.stay - 1;
  openSheet(x.name, placeInfo(x, region), can && h('button', { class: 'go', onclick: () => { st.hotels = { ...st.hotels, [st.day]: mine ? null : { region, spot: x } }; sheetBack = null; $sheet.close(); goStep('plan'); say(mine ? '숙소를 뺐어요' : `묵을 곳으로 정했어요: ${x.name}`); } }, mine ? '숙소에서 빼기' : `${DAY[st.day]} 숙소로 정하기`), mine && h('button', { class: 'go line', onclick: () => { sheetBack = null; $sheet.close(); openHotel(); } }, '다른 숙소 보기'));
}
function hotelView() {
  const planned = Boolean(st.plan), region = planned ? regionOfDay(st.day) : st.region, r = REGIONS[region], date = planned ? dateOfDay(st.day) : st.date, lo = localOf(region, date), got = staysBy[region];
  if (!got) { staysBy[region] = { wait: true, items: [] }; call(`/api/stays?region=${region}`).catch(() => ({ items: [] })).then(async (x) => { x = { ...x, items: [...x.items, ...await kakaoStays(region, x.items)] }; staysBy[region] = x; for (let i = 0; i < Math.min(x.items.length, 200); i += 40) await askBenefits(region, x.items.slice(i, i + 40)).catch(() => {}); }).catch(() => { staysBy[region] = { ready: false, items: [] }; }).finally(() => { if (st.step === 'hotel' && !$sheet.open) draw(); }); }
  const last = planned ? [...st.plan[st.day]].reverse().find((x) => x.spot.lat)?.spot : null, ok = (x) => benefitBy[x.id]?.local.state === 'yes';
  const list = (got?.items || []).map((x) => ({ x, d: last ? distanceKm(last, x) : 0 })).sort((a, b) => ok(b.x) - ok(a.x) || a.d - b.d || a.x.name.localeCompare(b.x.name, 'ko'));
  return [top(`${r.name} 알뜰 숙소`, () => goStep(ui.hotelBack || (planned ? 'plan' : 'region'))), h('main', { class: 'body' },
    list.some(({ x }) => ok(x)) && h('div', { class: 'note yolk' }, h('strong', {}, `지역화폐 되는 숙소 ${list.filter(({ x }) => ok(x)).length}곳`), h('span', {}, lo.rate && !lo.closed ? `${lo.name}으로 내면 ${lo.rate}% 혜택을 받아요. 10만 원이면 약 ${won(lo.rate * 1000)}을 아껴요. 한 달 구매 한도${lo.limit ? `는 ${lo.limit}만 원이에요` : '를 앱에서 확인하세요'}.` : `${lo.name} 할인율을 앱에서 확인하고 충전하세요.`), h('span', {}, '예약 앱이 아니라 숙소에 직접 낼 때 쓸 수 있어요. 예약하기 전에 숙소에 물어보세요.')),
    !got || got.wait ? bowl('숙소를 찾는 중') : list.length ? h('ol', { class: 'stops' }, list.slice(0, ui.hotelN || 20).map(({ x, d }) => h('li', { class: 'stop' }, picture({ cat: 'rest', spot: x }, 36), h('button', { class: 'what', onclick: () => hotelSheet(x, region) }, h('strong', {}, x.name), h('span', { class: 'when' }, [last && `${last.name}에서 약 ${kmText(d)}`, x.addr.replace(/^(전북특별자치도|전라북도|전북)\s*/, '')].filter(Boolean).join(', ')), h('span', { class: 'row' }, benefitTag(x.id), starTag(x))), h('button', { class: 'small', onclick: () => hotelSheet(x, region) }, '보기')))) : h('p', {}, '찾은 숙소가 없어요. 옆 동네에서 찾아보거나 잠시 뒤 다시 열어 주세요.'),
    list.length > (ui.hotelN || 20) && h('button', { class: 'small', onclick: () => { ui.hotelN = (ui.hotelN || 20) + 20; draw(); } }, `더 보기 (${list.length - (ui.hotelN || 20)}곳 남음)`),
    h('h2', {}, '숙박 할인 챙기기'), stayDeals(region),
    h('p', { class: 'src' }, `숙소: 한국관광공사 숙박정보${list.some(({ x }) => /^k-/.test(x.id)) ? ', 카카오맵' : ''}. 할인 정보는 ${CHECKED}에 확인했어요.`))];
}
const stayDeals = (region) => [
  h('div', { class: 'note' }, h('strong', {}, '무료 할인증'), h('span', {}, `전북사랑도민증 가맹점에 숙소도 있어요.${TOUR_CARD.includes(region) ? ` ${REGIONS[region].name}은 디지털 관광주민증으로 할인받는 숙소도 있어요.`.replace('은 디지털', (REGIONS[region].name.charCodeAt(REGIONS[region].name.length - 1) - 44032) % 28 ? '은 디지털' : '는 디지털') : ''} 만드는 방법은 알뜰 여행 안내에 있어요.`)),
  STAY_DEALS.filter((x) => !x.only || x.only === region).map((x) => h('div', { class: 'note' }, h('strong', {}, x.name), h('span', {}, x.text), x.link && link(x.link, x.label)))];

// ---------- 점검 화면 ----------
function checkView() {
  const list = h('ul', { class: 'list' }, h('li', {}, bowl('공공데이터에 하나씩 물어보고 있어요')));
  const run = async () => {
    try {
      const { at, items, kakao, search, blog } = await call('/api/check'), n = (v) => v.toLocaleString('ko-KR');
      list.replaceChildren(h('li', {}, `${new Date(at).toTimeString().slice(0, 5)}에 확인한 결과예요. 하루 사용량을 아끼려고 10분에 한 번만 새로 확인해요.`), ...items.map((x) => h('li', {}, h('b', {}, `${x.ok ? '연결됨' : x.optional ? '연결 안 됨 (없어도 됨)' : '연결 안 됨'}: ${x.name}`), h('br'), x.detail, x.limit && [h('br'), `오늘 ${n(x.used)} / ${n(x.limit)}번 사용`], x.needsData && [h('br'), x.saved ? `받아 둔 자료: ${x.saved} 기준` : x.ok ? '자료를 받는 중이에요. 몇 분 뒤 다시 점검해 주세요' : '받아 둔 자료가 없어요'])),
        h('li', {}, h('b', {}, '카카오 장소 검색'), h('br'), `오늘 ${n(search.day)} / ${n(search.dayLimit)}번, 이번 달 ${n(search.month)} / ${n(search.monthLimit)}번 사용`),
        h('li', {}, h('b', {}, '블로그 후기 검색'), h('br'), `오늘 ${n(blog.day)} / ${n(blog.dayLimit)}번 사용`),
        h('li', {}, h('b', {}, '카카오 실제 지도'), h('br'), `오늘 ${n(kakao.day)} / ${n(kakao.dayLimit)}번, 이번 달 ${n(kakao.month)} / ${n(kakao.monthLimit)}번 사용`));
    } catch (e) { list.replaceChildren(h('li', {}, e.message)); }
  };
  run();
  return [top('공공데이터 연결 점검', () => { if (history.state === null) history.back(); else location.hash = ''; }), h('main', { class: 'body' }, h('p', {}, `인증키: ${config.hasDataKey ? '들어 있음' : '없음 (설정 이름: DATA_GO_KR_KEY)'}`, h('br'), `카카오맵 키: ${config.kakaoKey ? '들어 있음' : '없음 (설정 이름: KAKAO_JS_KEY)'}`, h('br'), `블로그 후기와 길 찾기 키: ${config.hasReviewKey ? '들어 있음' : '없음 (설정 이름: KAKAO_REST_KEY)'}`), list, h('div', { class: 'end' }, h('button', { class: 'go', onclick: () => { list.replaceChildren(h('li', {}, '다시 확인하고 있어요')); run(); } }, '다시 점검')))];
}

// 스크롤은 body 가 맡는다. 새 화면에서 아래에 내용이 더 있으면 한 번 스크롤할 때까지 알려 준다.
const $page = document.body, $down = document.getElementById('down');
let moved = false;
function hint() { $down.hidden = moved || Boolean($app.querySelector('.dock')) || $page.scrollHeight - $page.clientHeight - $page.scrollTop < 60; }
function toTop() { $page.scrollTo(0, 0); moved = false; requestAnimationFrame(hint); }
$page.addEventListener('scroll', () => { if ($page.scrollTop > 40) moved = true; hint(); }, { passive: true });
$down.addEventListener('click', () => $page.scrollBy({ top: $page.clientHeight * .7, behavior: 'smooth' }));
new ResizeObserver(hint).observe($app);
window.addEventListener('resize', hint);

const VIEWS = { region: regionView, days: daysView, taste: tasteView, plan: planView, map: mapView, food: foodView, browse: browseView, spend: spendView, thrift: thriftView, money: moneyView, hotel: hotelView, access: accessView, ask: askView, group: groupView };
function draw(focus) {
  ui.ticket++;
  const view = location.hash === '#check' ? checkView : VIEWS[st.step] || regionView;
  $app.replaceChildren(...view().flat(Infinity).filter(Boolean));
  if (focus) $app.querySelector(typeof focus === 'string' ? focus : 'h1')?.focus({ preventScroll: focus !== true });
}
window.addEventListener('hashchange', () => { if (location.hash !== '#check' && !history.state?.step) history.replaceState({ step: st.step, from: null }, ''); draw(true); toTop(); });

const $boot = $app.querySelector('.boot');
const slow = setTimeout(() => { $boot?.replaceChildren('연결이 늦어지고 있어요', h('br'), h('button', { class: 'small', onclick: () => location.reload() }, '다시 시도')); }, 20000);
try { config = await call('/api/config'); } catch {}
if (st.plan && $boot?.querySelector('span')) $boot.querySelector('span').textContent = '저장한 일정을 불러오고 있어요';
if (st.plan) { await Promise.all([...new Set(st.plan.map((_, d) => regionOfDay(d)))].map(loadSpots)).catch(() => {}); loadBenefits(); }
clearTimeout(slow);
if (history.state?.step !== st.step && location.hash !== '#check') try { history.replaceState({ step: st.step, from: null }, ''); } catch {}
draw();
sharedCode.then((code) => { if (code) openShared(code); });
