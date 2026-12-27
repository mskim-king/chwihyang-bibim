import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mock, KEY, seen } from './mock.mjs';
import { readTrip } from '../lib/arrive.mjs';
import { ORIGINS, GATES, VIA } from '../public/access.js';
import { REGIONS, inRegion } from '../public/regions.js';
import { retime } from '../public/plan.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arr-'));
let base, server;
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
const get = async (p) => { const r = await fetch(base + p); return { code: r.status, body: await r.json() }; };
before(async () => {
  const m = await listen(mock);
  Object.assign(process.env, { DATA_GO_APIS: m, DATA_GO_STD: m, DATA_GO_OD: m, DATA_GO_DOCS: m, DATA_GO_KR_KEY: KEY, CACHE_DIR: path.join(dir, 'c'), LIVE_DIR: path.join(dir, 'l') });
  ({ server } = await import('../server.mjs')); base = await listen(server);
});
after(() => { server.close(); mock.close(); server.closeAllConnections(); mock.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

test('역과 터미널이 그 지역 안에 있고 갈아타는 도시에 기차역이 있다', () => {
  assert.deepEqual(Object.keys(GATES).sort(), Object.keys(REGIONS).sort());
  for (const [k, l] of Object.entries(GATES)) for (const g of l) { assert.ok(inRegion(REGIONS[k], g.lat, g.lng), g.name); assert.ok(g.ids.every((x) => /^NA[A-Z0-9]{4,9}$/.test(x))); }
  for (const l of Object.values(VIA)) for (const c of l) assert.ok(GATES[c].some((g) => g.kind === 'train'));
  assert.ok(Object.values(ORIGINS).every((o) => [...o.train, ...o.exp, ...o.sub].every((x) => /^NA[A-Z0-9]{4,9}$/.test(x))));
});
test('기차 시간표를 읽고, 승인되지 않은 버스는 이유만 알린다', async () => {
  const { body } = await get('/api/arrive?region=jeonju&from=seoul&date=2027-01-05'), train = body.direct.find((g) => g.kind === 'train'), exp = body.direct.find((g) => g.kind === 'exp');
  assert.equal(train.trips.length, 3); assert.deepEqual(train.trips[0], { from: '용산', to: '전주', dep: '07:04', arr: '08:46', min: 102, name: 'KTX', no: '501', fare: 34600 });
  assert.equal(exp.ready, false); assert.match(exp.note, /활용신청/);
  const n = seen.filter((x) => x.includes('ExpBusInfo')).length; await get('/api/arrive?region=iksan&from=seoul&date=2027-01-05'); assert.equal(seen.filter((x) => x.includes('ExpBusInfo')).length, n); // 막힌 자료를 되풀이해 묻지 않는다.
});
test('기차역이 없는 곳은 갈아타는 길을 알려 주고, 시외버스가 오늘 것만 있으면 밝힌다', async () => {
  const { body } = await get('/api/arrive?region=jangsu&from=seoul&date=2027-01-05');
  assert.equal(body.via[0].name, '전주'); assert.ok(body.via[0].main.find((g) => g.kind === 'train').trips.length); const link = body.via[0].link[0];
  assert.equal(link.gate, '전주시외버스터미널'); assert.equal(link.trips[0].dep, '09:10'); assert.notEqual(link.day, '2027-01-05');
});
test('자료에 반대 방향만 있으면 버스는 다닌다고 알린다', async () => {
  const { body } = await get('/api/arrive?region=muju&from=seoul&date=2027-01-05'), l = body.via[0].link.find((g) => g.kind === 'sub'); assert.equal(l.trips.length, 0); assert.equal(l.other, 1);
  const back = (await get('/api/arrive?region=muju&from=seoul&date=2027-01-05&back=1')).body.via[0].link.find((g) => g.kind === 'sub'); assert.equal(back.trips[0].from, '무주터미널'); // 이름이 비어 오면 채운다.
});
test('잘못된 요청은 막는다', async () => { for (const q of ['region=jeonju&from=x&date=2027-01-05', 'region=jeonju&from=seoul&date=1', 'region=x&from=seoul&date=2027-01-05']) assert.equal((await get(`/api/arrive?${q}`)).code, 400); });
test('자정을 넘는 차와 요금 0원을 바르게 읽는다', () => {
  const x = readTrip({ depPlandTime: '202701052350', arrPlandTime: '202701060130', gradeNm: '심야', charge: 0 }, 'exp'); assert.equal(x.min, 100); assert.equal(x.fare, 0); assert.equal(readTrip({}, 'exp'), null);
});
test('타고 온 차에 맞춰 첫날 시간표를 시작한다', () => {
  const day = retime([{ cat: 'see', spot: { lat: 35.8153, lng: 127.1498 } }, { cat: 'eat', spot: { lat: 35.816, lng: 127.15 } }], { place: { lat: 35.849772, lng: 127.161845 }, at: 11 * 60 + 44 });
  assert.ok(day[0].time > '11:50' && day[0].time < '12:30'); assert.ok(day[1].time > day[0].time);
});
