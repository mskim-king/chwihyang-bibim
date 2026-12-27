// 카카오맵 Web(JavaScript) SDK. 가이드: https://apis.map.kakao.com/web/guide/
// 카카오는 지도를 새로 만들 때마다 1건으로 센다. 그래서 지도는 한 번만 만들고 계속 다시 쓴다.
import { CATS } from './regions.js';

let sdk = null, live = null, making = null;

function loadSdk(key) {
  return sdk ||= new Promise((ok, no) => {
    const tag = document.createElement('script');
    tag.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=services`;
    tag.onload = () => (window.kakao?.maps ? window.kakao.maps.load(() => ok(window.kakao.maps)) : no(new Error('SDK')));
    tag.onerror = () => { tag.remove(); no(new Error('SDK')); };
    document.head.append(tag);
  }).catch((e) => { sdk = null; throw e; });
}

// 장소 검색. 부를 때마다 1건으로 세므로 같은 검색은 앱을 연 동안 다시 부르지 않는다.
const found = new Map();
export async function searchPlaces({ key, q, group, center, radius, near, page = 1, permit }) {
  const id = JSON.stringify([q, group, center, radius, near, page]);
  if (found.has(id)) return found.get(id);
  const maps = await loadSdk(key), { Places, Status, SortBy } = maps.services;
  if (!(await permit())) throw new Error('LIMIT');
  const out = await new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('SEARCH')), 10000);
    const done = (list, status, pages) => {
      clearTimeout(timer);
      if (status === Status.ERROR) return no(new Error('SEARCH'));
      ok({ items: status === Status.OK ? list : [], more: status === Status.OK && Boolean(pages?.hasNextPage) });
    };
    const options = { location: new maps.LatLng(...center), radius, page, size: 15, sort: near ? SortBy.DISTANCE : SortBy.ACCURACY };
    const places = new Places();
    if (q) places.keywordSearch(q, done, group ? { ...options, category_group_code: group } : options);
    else places.categorySearch(group, done, options);
  });
  found.set(id, out);
  return out;
}

async function create({ box, key, center, permit }) {
  const maps = await loadSdk(key);
  if (!(await permit())) throw new Error('LIMIT');
  const el = document.createElement('div');
  el.className = 'kakao';
  box().replaceChildren(el); // 크기가 정해진 영역에 넣은 뒤에 만들어야 지도가 바르게 그려진다.
  const map = new maps.Map(el, { center: new maps.LatLng(...center), level: 5 });
  map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
  return { maps, el, map, base: [], line: [], leg: [], road: [], pins: [], bubble: null, view: '' };
}

const clear = (list) => { list.forEach((x) => x.setMap(null)); list.length = 0; };
function node(tag, cls, text, attrs = {}) {
  const el = document.createElement(tag);
  el.className = cls; el.textContent = text;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
const at = (p) => new live.maps.LatLng(p.lat, p.lng);
const overlay = (list, position, content, yAnchor = 0.5, zIndex = 1) => { const o = new live.maps.CustomOverlay({ map: live.map, position, content, yAnchor, zIndex, clickable: true }); list.push(o); return o; };

function openBubble(place, sub, open, lift) {
  live.bubble?.setMap(null);
  const wrap = node('div', 'bubble', ''), close = node('button', 'x', '×', { 'aria-label': '닫기' });
  close.onclick = () => { live.bubble?.setMap(null); live.bubble = null; };
  wrap.append(node('b', '', place.name), node('span', '', sub), ...(open ? [Object.assign(node('button', 'more', '자세히 보기'), { onclick: () => open(place) })] : []), close);
  live.bubble = new live.maps.CustomOverlay({ map: live.map, position: at(place), content: wrap, yAnchor: lift, zIndex: 9, clickable: true });
  live.map.panTo(at(place)); // 말풍선이 지도 가장자리에서 잘리지 않게 가운데로 옮긴다.
}

function fit(points) {
  if (points.length < 2) { if (points[0]) { live.map.setCenter(at(points[0])); live.map.setLevel(4); } return; }
  const bounds = new live.maps.LatLngBounds();
  points.forEach((p) => bounds.extend(at(p)));
  live.map.setBounds(bounds, 56, 48, 32, 32); // 위, 오른쪽(확대 단추), 아래, 왼쪽 여백
}

// box: 지도를 넣을 요소를 돌려주는 함수. 만드는 동안 화면이 다시 그려져도 새 영역에 들어간다.
export async function showMap({ box, key, center, permit, stops, here, leg, focusLeg, open, show }) {
  live ||= await (making ||= create({ box, key, center, permit }).finally(() => { making = null; }));
  const target = box();
  if (!target) return;
  if (live.el.parentNode !== target) target.replaceChildren(live.el);
  live.map.relayout();
  const { maps, map } = live;
  clear(live.base); clear(live.line); clear(live.leg); clear(live.road); clear(live.pins); live.bubble?.setMap(null); live.bubble = null;
  const placed = stops.map((x, i) => ({ ...x, n: i + 1 })).filter((x) => x.spot.lat);
  if (placed.length > 1) live.line.push(new maps.Polyline({ map, path: placed.map((x) => at(x.spot)), strokeWeight: 4, strokeColor: '#D9381E', strokeOpacity: 0.55, strokeStyle: 'shortdash' }));
  const legOk = leg?.from.lat && leg?.to.lat;
  if (legOk) live.leg.push(new maps.Polyline({ map, path: [at(leg.from), at(leg.to)], strokeWeight: 6, strokeColor: '#1D2A44', strokeOpacity: 0.9, strokeStyle: 'solid', endArrow: true, zIndex: 2 }));
  for (const x of placed) {
    const mark = node('button', 'mark', String(x.n), { 'aria-label': `${x.n}번 ${x.spot.name}` });
    mark.style.background = CATS[x.cat].ink;
    mark.onclick = () => openBubble(x.spot, `${x.time} ${CATS[x.cat].name}`, () => open(x.n - 1), 1.35);
    overlay(live.base, at(x.spot), mark, 0.5, 5);
  }
  if (here) overlay(live.base, at(here), node('span', 'me', '', { role: 'img', 'aria-label': '내 위치' }), 0.5, 4);
  // 같은 화면에서 이동수단만 바꿀 때는 사용자가 움직여 둔 지도를 그대로 둔다.
  const points = focusLeg && legOk ? [leg.from, leg.to] : [...placed.map((x) => x.spot), ...(here ? [here] : [])];
  const view = JSON.stringify(points.map((p) => [p.lat, p.lng]));
  if (view !== live.view) { live.view = view; fit(points); }
  const one = placed.find((x) => x.n - 1 === show);
  if (one) openBubble(one.spot, `${one.time} ${CATS[one.cat].name}`, () => open(show), 1.35);
}

// 찾은 가게를 목록과 같은 번호로 표시한다.
export async function showPlaces({ box, key, center, permit, places, base, open, focus }) {
  live ||= await (making ||= create({ box, key, center, permit }).finally(() => { making = null; }));
  const target = box();
  if (!target) return;
  if (live.el.parentNode !== target) target.replaceChildren(live.el);
  live.map.relayout();
  clear(live.base); clear(live.line); clear(live.leg); clear(live.road); clear(live.pins); live.bubble?.setMap(null); live.bubble = null;
  if (base) overlay(live.base, at(base), node('span', 'from', base.name), 0.5, 4);
  for (const [i, p] of places.entries()) {
    if (!p.lat) continue;
    const mark = node('button', 'mark small-mark', String(i + 1), { 'aria-label': `${i + 1}번 ${p.name}` });
    mark.style.background = CATS[p.cat].ink;
    mark.onclick = () => openBubble(p, p.kind || CATS[p.cat].name, open, 1.4);
    overlay(live.base, at(p), mark, 0.5, 5);
  }
  live.view = '';
  if (focus?.lat) { live.map.setLevel(3); openBubble(focus, focus.kind || CATS[focus.cat].name, open, 1.4); } else fit([...(base ? [base] : []), ...places.filter((p) => p.lat)]);
}

// 고른 이동수단에 맞춰 정류소, 주차장, 렌터카 업체를 표시한다. road 가 있으면 곧은 선 대신 실제 길을 그린다.
export function setPins(pins, leg, road) {
  if (!live) return;
  clear(live.pins); clear(live.road);
  if (road?.path.length > 1) {
    clear(live.leg);
    const path = road.path.map(([lat, lng]) => at({ lat, lng }));
    live.road.push(new live.maps.Polyline({ map: live.map, path, strokeWeight: 10, strokeColor: '#FFFFFF', strokeOpacity: 0.9, strokeStyle: 'solid', zIndex: 2 }), new live.maps.Polyline({ map: live.map, path, strokeWeight: 6, strokeColor: road.color, strokeOpacity: 1, strokeStyle: 'solid', endArrow: true, zIndex: 3 }));
  }
  for (const p of pins) {
    if (!p.lat) continue;
    const el = node('button', 'pin', p.label, { 'aria-label': `${p.label} ${p.name}` });
    el.onclick = () => openBubble(p, p.sub || p.label, p.open || null, 1.4);
    overlay(live.pins, at(p), el, 0.5, 3);
  }
  // 표시가 지도 밖에 생기면 보이지 않으므로 구간과 함께 모두 보이게 맞춘다.
  const shown = pins.filter((p) => p.lat);
  if ((shown.length || road) && leg?.from.lat && leg?.to.lat) { live.view = ''; fit([leg.from, leg.to, ...shown, ...(road?.path || []).map(([lat, lng]) => ({ lat, lng }))]); }
}
