import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mock, KEY, REST, asked, seen } from './mock.mjs';
import { readCar, readWalk, thin, routeOf } from '../lib/route.mjs';
import { sightsOnWay, candidates, distanceKm } from '../public/plan.js';
import { DESKS, RENTS, CALL_TAXI } from '../public/ease.js';
import { REGIONS } from '../public/regions.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'route-'));
let base, server;
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
const get = async (p) => { const r = await fetch(base + p); return { code: r.status, body: await r.json() }; };
before(async () => {
  const m = await listen(mock);
  Object.assign(process.env, { DATA_GO_APIS: m, DATA_GO_STD: m, DATA_GO_OD: m, DATA_GO_DOCS: m, DATA_GO_KR_KEY: KEY, KAKAO_API: m, KAKAO_NAVI: m, KAKAO_REST_KEY: REST, CACHE_DIR: path.join(dir, 'c'), LIVE_DIR: path.join(dir, 'l') });
  ({ server } = await import('../server.mjs')); base = await listen(server);
});
after(() => { server.close(); mock.close(); server.closeAllConnections(); mock.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

const A = '35.815000,127.150000', B = '35.825000,127.160000';
test('자동차 길: 거리, 시간, 통행료, 길 모양, 안내를 준다', async () => {
  const { code, body } = await get(`/api/route?from=${A}&to=${B}&mode=car`);
  assert.equal(code, 200); assert.equal(body.m, 5400); assert.equal(body.toll, 1200); assert.equal(body.taxi, 7900);
  assert.deepEqual(body.path, [[35.815, 127.15], [35.825, 127.15], [35.825, 127.16]]);
  assert.equal(body.steps[1].text, '시험사거리, 우회전');
  const n = asked.length; await get(`/api/route?from=${A}&to=${B}&mode=car`); assert.equal(asked.length, n); // 잠깐은 다시 묻지 않는다.
});
test('앞길이 통제된 곳은 통제를 알리며 길을 찾는다', async () => {
  const { body } = await get(`/api/route?from=35.815000,127.111000&to=${B}&mode=car`); assert.equal(body.closed, true); assert.equal(body.m, 5400);
});
test('걷는 길: 들를 곳을 지나고, 편한 길은 따로 묻는다', async () => {
  const via = '35.818000,127.152000_35.820000,127.155000', { body } = await get(`/api/route?from=${A}&to=${B}&mode=walk&via=${via}`);
  assert.equal(asked.at(-1).via_x, '127.152,127.155'); assert.equal(asked.at(-1).route_mode, 'BROAD_FIRST');
  assert.ok(body.path.some(([a, b]) => a === 35.818 && b === 127.152)); assert.equal(body.steps[0].text, '직진'); assert.equal(body.sec, 780);
  await get(`/api/route?from=${A}&to=${B}&mode=easy`); assert.equal(asked.at(-1).route_mode, 'ACCESSIBLE');
  assert.match(`/api/route?from=${A}&to=${B}&mode=walk&via=${via}_${A}`, /^\/api\/[a-z-]{1,30}(\?[\w=&.,%-]{0,200})?$/); // streamlit_app.py 의 PATH 와 같다.
});
test('잘못된 길 요청은 막고, 길이 없으면 이유를 알린다', async () => {
  for (const q of [`from=${A}&to=${B}&mode=fly`, `from=1,2&to=${B}&mode=car`, `from=${A}&to=${B}&mode=walk&via=${Array(6).fill(A).join('_')}`]) assert.equal((await get(`/api/route?${q}`)).code, 400);
  const same = await get(`/api/route?from=${A}&to=${A}&mode=car`); assert.equal(same.code, 502); assert.match(same.body.error, /5 m/);
  assert.throws(() => readCar({}), /찾지 못했/); assert.throws(() => readWalk({ status: 'TOO_FAR' }), /찾지 못했/);
  const key = process.env.KAKAO_REST_KEY; process.env.KAKAO_REST_KEY = 'x';
  const bad = await get(`/api/route?from=${A}&to=35.830000,127.160000&mode=car`); process.env.KAKAO_REST_KEY = key;
  assert.equal(bad.code, 502); assert.ok(!JSON.stringify(bad.body).includes(REST));
});
test('길 점은 모양을 지키며 줄인다', () => {
  const line = Array.from({ length: 500 }, (_, i) => [35.8 + i * 0.0001, 127.1]);
  assert.equal(thin(line).length, 2); assert.equal(thin([...line, [35.85, 127.12]]).length, 3);
});
test('무장애 정보: 등록된 곳만 표시하고 편의시설을 보여 준다', async () => {
  const { body } = await get('/api/spots?region=jeonju'); assert.equal(body.easyReady, true);
  assert.deepEqual(body.spots.filter((x) => x.easy).map((x) => x.id).sort(), ['111121', '111123']);
  const d = (await get('/api/easy?region=jeonju&id=111121')).body;
  assert.deepEqual(d.facts, [['휠체어 대여', '대여가능(2대), 안내소'], ['장애인 화장실', '장애인 화장실 있음'], ['점자 안내물', '안내판 있음']]);
  assert.equal((await get('/api/easy?region=jeonju&id=111122')).body.found, false); assert.equal((await get('/api/easy?region=jeonju&id=x')).code, 400);
  process.env.MOCK_NO_EASY = '1'; // 활용신청 전에도 나머지는 그대로 나오고, 되풀이해 묻지 않는다.
  const g = (await get('/api/spots?region=gunsan')).body; assert.equal(g.source, 'live'); assert.equal(g.easyReady, false); assert.ok(g.spots.length);
  const n = seen.filter((x) => x.includes('KorWith')).length; await get('/api/spots?region=muju'); assert.equal(seen.filter((x) => x.includes('KorWith')).length, n);
  delete process.env.MOCK_NO_EASY;
});
const spot = (id, lat, lng, more = {}) => ({ id, name: id, cat: 'see', lat, lng, ...more });
test('구경하며 걷기: 가까운 곳만, 가는 순서대로, 겹치지 않게 고른다', () => {
  const from = { lat: 35.81, lng: 127.15 }, to = { lat: 35.82, lng: 127.15 };
  const list = [spot('c', 35.817, 127.1505), spot('a', 35.812, 127.1495), spot('b', 35.815, 127.151, { rank: 3 }), spot('b2', 35.81501, 127.15101), spot('먼곳', 35.815, 127.17), spot('뒤', 35.80, 127.15), spot('밥집', 35.814, 127.15, { cat: 'eat' }), spot('이미', 35.813, 127.15)];
  assert.deepEqual(sightsOnWay(from, to, list, { skip: new Set(['이미']) }).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(sightsOnWay(from, from, list), []); assert.deepEqual(sightsOnWay(from, { lat: 35.9, lng: 127.15 }, list), []);
  assert.equal(sightsOnWay(from, to, list, { max: 1 }).length, 1); assert.deepEqual(sightsOnWay(from, to, list, { easy: true }), []);
  assert.deepEqual(sightsOnWay(from, to, [spot('옷가게', 35.815, 127.1501, { cat: 'shop' }), spot('남부시장', 35.816, 127.1501, { cat: 'shop' })]).map((x) => x.id), ['남부시장']);
});
test('휠체어로 다니면 편의시설 정보가 있는 곳을 먼저 고른다', () => {
  const list = [spot('x', 35.81, 127.15, { rank: 1 }), spot('y', 35.811, 127.151, { easy: true })];
  assert.equal(candidates(list, 'see')[0].id, 'x'); assert.equal(candidates(list, 'see', { easy: true })[0].id, 'y');
});
test('대여소와 콜택시 자료가 지역과 맞는다', () => {
  assert.deepEqual(Object.keys(CALL_TAXI).sort(), Object.keys(REGIONS).sort());
  const all = Object.entries(DESKS).flatMap(([r, l]) => l.map((x) => { assert.ok(REGIONS[r] && x.text && x.near && x.q); return x.id; })); assert.equal(new Set(all).size, all.length);
  assert.deepEqual(Object.keys(RENTS).sort(), Object.keys(REGIONS).sort());
  const ids = Object.values(RENTS).flat().map(([id, chair, baby]) => { assert.ok(/^\d+$/.test(id) && (chair || baby)); return id; }); assert.equal(new Set(ids).size, ids.length);
  assert.ok(distanceKm({ lat: 35.8, lng: 127.1 }, { lat: 35.8, lng: 127.1 }) === 0); assert.equal(typeof routeOf, 'function');
});
