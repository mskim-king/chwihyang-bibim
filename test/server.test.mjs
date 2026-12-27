import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { REGIONS, inRegion } from '../public/regions.js';
import { AREAS } from '../public/art.js';
import { sampleSpots } from '../lib/tour.mjs';
import { mock, KEY, REST, seen } from './mock.mjs';

let base, server;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bibim-'));
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
const get = async (p, o) => { const r = await fetch(base + p, o); return { code: r.status, text: await r.text() }; };
const json = async (p, o) => { const r = await get(p, o); return { code: r.code, body: JSON.parse(r.text) }; };
before(async () => {
  const m = await listen(mock);
  Object.assign(process.env, { DATA_GO_APIS: m, DATA_GO_STD: m, DATA_GO_OD: m, DATA_GO_DOCS: m, DATA_GO_KR_KEY: encodeURIComponent(KEY), KAKAO_JS_KEY: '', KAKAO_REST_KEY: '', CACHE_DIR: path.join(dir, 'c'), LIVE_DIR: path.join(dir, 'l') });
  ({ server } = await import('../server.mjs'));
  base = await listen(server);
});
after(() => { server.close(); mock.close(); server.closeAllConnections(); mock.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

test('관광정보: 다른 시군은 빼고, 두 번째부터는 저장한 자료를 쓴다', async () => {
  const { body } = await json('/api/spots?region=jeonju');
  assert.equal(body.source, 'live');
  assert.ok(body.spots.length > 40 && body.spots.every((s) => s.addr.includes('전주시')));
  assert.deepEqual([...new Set(body.spots.map((s) => s.cat))].sort(), ['act', 'eat', 'rest', 'see', 'shop']);
  const n = seen.length; await json('/api/spots?region=jeonju'); assert.equal(seen.length, n);
});
test('군 지역도 받고, 지역 정보가 서로 맞는다', async () => {
  const { body } = await json('/api/spots?region=muju'); assert.equal(body.source, 'live'); assert.ok(body.spots.every((s) => s.addr.includes('무주군')));
  assert.equal(Object.keys(REGIONS).length, 14); assert.equal(AREAS.length, 14);
  for (const [k, r] of Object.entries(REGIONS)) {
    assert.ok(AREAS.some((a) => a.name === r.name), k); assert.ok(r.near.length && r.near.every((n) => REGIONS[n].near.includes(k)), `${k} 옆 동네`);
    assert.ok(inRegion(r, ...r.center), k); assert.ok((await sampleSpots(k)).length >= 6, k);
  }
});
test('자료 받기 명령이 전북 자료만 저장한다', async () => {
  await promisify(execFile)(process.execPath, ['scripts/fetch-data.mjs'], { cwd: new URL('..', import.meta.url), env: process.env });
  const read = (n) => JSON.parse(fs.readFileSync(path.join(dir, 'l', `${n}.json`)));
  assert.equal(read('onnuri').asOf, '2026-10-31'); assert.equal(read('onnuri').rows.jeonju.length, 3);
  assert.equal(read('local').rows.jeonju.length, 1); assert.equal(read('parking').rows.length, 1); assert.equal(read('rental').rows[0].close, '18:00');
});
test('상품권: 이름과 주소가 모두 맞을 때만 목록에 있다고 한다', async () => {
  const places = [{ id: '1', name: '밥집 1호', addr: '전북특별자치도 전주시 완산구 시험로 1' }, { id: '2', name: '밥집 1호', addr: '전북특별자치도 전주시 완산구 시험로 77' }, { id: '3', name: '남부시장', addr: '' }];
  const { body } = await json('/api/benefits?region=jeonju', { method: 'POST', body: JSON.stringify({ places }) });
  assert.equal(body.items[0].local.state, 'yes'); assert.equal(body.items[1].local.state, 'unknown');
  assert.deepEqual(body.items[2].onnuri, { state: 'market', count: 3 });
});
test('버스: 가는 방향만 찾고, 도착정보 신청이 없어도 동작한다', async () => {
  const go = await json('/api/bus?from=35.815,127.15&to=35.845,127.12');
  assert.equal(go.body.buses.length, 1); assert.equal(go.body.buses[0].no, '79'); assert.equal(go.body.buses[0].count, 2); assert.equal(go.body.buses[0].wait, null); assert.deepEqual(go.body.buses[0].onAt, { lat: 35.815, lng: 127.15 });
  assert.equal((await json('/api/bus?from=35.845,127.12&to=35.815,127.15')).body.buses.length, 0);
});
test('주차장과 렌터카는 가까운 순서로 나온다', async () => {
  assert.equal((await json('/api/parking?at=35.845,127.12')).body.items[0].name, '한옥 공영주차장');
  assert.equal((await json('/api/rental?at=35.845,127.12')).body.items[0].small, 60000);
});
test('점검 화면: 신청하지 않은 API만 실패로 나온다', async () => {
  const { body } = await json('/api/check');
  assert.deepEqual(body.items.filter((x) => !x.ok).map((x) => x.name), ['고속버스 시간표', 'AI 코스 추천', '자동차 길 찾기 (카카오모빌리티)', '걷는 길 찾기 (카카오맵)', '버스도착정보']);
});
test('잘못된 요청을 막고 인증키를 내보내지 않는다', async () => {
  for (const p of ['/api/spots?region=seoul', '/api/spots?region=__proto__', '/api/bus?from=a&to=b', '/api/parking?at=1,2']) assert.equal((await get(p)).code, 400, p);
  for (const p of ['/%2e%2e/.env.example', '/..%2fserver.mjs', '/.env']) assert.equal((await get(p)).code, 404, p);
  for (const p of ['/', '/app.js', '/api/config', '/api/check', '/api/spots?region=jeonju']) { const { text } = await get(p); assert.ok(!text.includes(KEY) && !text.includes(encodeURIComponent(KEY)), p); }
});
test('인증키가 틀리면 이유와 함께 예시 장소를 준다', async () => {
  const keep = process.env.DATA_GO_KR_KEY; process.env.DATA_GO_KR_KEY = 'wrong';
  const { body } = await json('/api/spots?region=gunsan'); process.env.DATA_GO_KR_KEY = keep;
  assert.equal(body.source, 'sample'); assert.match(body.note, /인증키/);
});
test('실제 지도 허가: 키가 있어야 하고 한도를 넘으면 거절한다', async () => {
  const ask = async () => (await json('/api/map-permit', { method: 'POST' })).body.ok;
  assert.equal(await ask(), false);
  Object.assign(process.env, { KAKAO_JS_KEY: 'js', KAKAO_DAILY_LIMIT: '2' });
  assert.deepEqual([await ask(), await ask(), await ask()], [true, true, false]);
  process.env.KAKAO_JS_KEY = '';
});
test('장소 정보: 목록에 있는 곳만 묻고, 두 번째부터는 저장한 자료를 쓴다', async () => {
  const { body: all } = await json('/api/spots?region=jeonju'), eat = all.spots.find((s) => s.type === '39'), see = all.spots.find((s) => s.type === '12');
  const { body } = await json(`/api/place?region=jeonju&id=${eat.id}`);
  assert.equal(body.menu, '비빔밥'); assert.equal(body.more, '비빔밥, 육회 & 모주'); assert.equal(body.open, '10:00~20:00'); assert.equal(body.rest, '매주 월요일');
  assert.deepEqual(body.photos, ['https://tong.visitkorea.or.kr/1.jpg', 'https://tong.visitkorea.or.kr/2.jpg']); assert.match(body.about, /^오래된 곳이에요\. 천천히/);
  assert.equal((await json(`/api/place?region=jeonju&id=${see.id}`)).body.open, '09:00~18:00');
  await json('/api/place?region=jeonju&id=998'); // 축제와 숙소 목록을 처음 한 번 받는다.
  const n = seen.length; await json(`/api/place?region=jeonju&id=${eat.id}`);
  assert.equal((await json('/api/place?region=jeonju&id=999')).body.found, false);
  assert.equal(seen.length, n); assert.equal((await get('/api/place?region=jeonju&id=../x')).code, 400);
});
test('블로그 후기: 이름이 나온 글만 주고 REST 키는 내보내지 않는다', async () => {
  const ask = (name) => json('/api/reviews?region=jeonju', { method: 'POST', body: JSON.stringify({ name }) });
  assert.deepEqual((await ask('밥집 1호')).body, { ready: false, items: [] });
  Object.assign(process.env, { KAKAO_REST_KEY: 'wrong', KAKAO_API: process.env.DATA_GO_APIS });
  const bad = await ask('밥집 1호'); assert.equal(bad.code, 502); assert.match(bad.body.error, /REST API 키/);
  process.env.KAKAO_REST_KEY = REST;
  const { body } = await ask('밥집 1호'); assert.equal(body.items.length, 1);
  assert.deepEqual(body.items[0], { title: '전주 밥집 1호 다녀왔어요', text: '국물이 "진해요" 추천', blog: '맛집일기', url: 'https://blog.test/1', image: 'https://img.test/a.jpg', date: '2026-11-02' });
  const n = seen.length; await ask('밥집 1호'); assert.equal(seen.length, n);
  assert.equal((await ask('')).code, 400); assert.ok(!(await get('/api/config')).text.includes(REST));
  process.env.KAKAO_REST_KEY = '';
});
test('내 컴퓨터에서 받는 지역화폐 프로그램: 저장하고, 앱이 읽고, 키를 남기지 않는다', async () => {
  const { spawn } = await import('node:child_process'), out = `${process.env.LIVE_DIR}/pc.json`;
  const run = (key) => new Promise((ok) => { const p = spawn('perl', ['scripts/get-local.pl'], { env: { ...process.env, BIBIM_API: process.env.DATA_GO_APIS, BIBIM_OUT: out } }); let t = ''; p.stdout.on('data', (d) => { t += d; }); p.stderr.on('data', (d) => { t += d; }); p.on('close', (code) => ok({ code, t })); p.stdin.end(`${key}\n`); });
  const bad = await run('wrong-key-000'); assert.equal(bad.code, 1); assert.match(bad.t, /인증키가 맞는지/); assert.ok(!fs.existsSync(out));
  const good = await run(encodeURIComponent(KEY)); assert.equal(good.code, 0, good.t);
  const saved = fs.readFileSync(out, 'utf8'); assert.ok(!(saved + good.t).includes(KEY) && !(saved + good.t).includes(encodeURIComponent(KEY)));
  const data = JSON.parse(saved); assert.equal(data.regions, Object.keys(REGIONS).join(',')); assert.equal(data.asOf, '2026-11-01'); assert.deepEqual(data.rows.jeonju, [{ addr: '시험로 1', name: '밥집 1호' }]);
  fs.rmSync(`${process.env.LIVE_DIR}/local.json`); process.env.LOCAL_FILE = out;
  const { body } = await json('/api/benefits?region=jeonju', { method: 'POST', body: JSON.stringify({ places: [{ id: '1', name: '밥집 1호', addr: '전북특별자치도 전주시 완산구 시험로 1' }] }) });
  assert.equal(body.items[0].local.state, 'yes'); assert.equal(body.asOf.local, '2026-11-01');
});
test('인기 순위: 최근 달을 찾아 붙이고, 자료에 없는 곳은 넣고, 숙박은 뺀다', async () => {
  const { body } = await json('/api/spots?region=jeonju'); assert.equal(body.popular, '2026-10');
  const by = (n) => body.spots.find((s) => s.name.includes(n));
  assert.equal(by('새로뜬정원').rank, 1); assert.equal(by('새로뜬정원').gu, '완산구'); assert.equal(by('볼거리 3호').rank, 2); assert.equal(by('한옥호텔'), undefined);
  assert.equal(new Set(body.spots.map((s) => s.id)).size, body.spots.length);
});
test('카카오 장소 검색 허가: 키가 없으면 거절하고 지도와 따로 센다', async () => {
  const ask = async () => (await json('/api/search-permit', { method: 'POST' })).body.ok;
  assert.equal(await ask(), false); process.env.KAKAO_JS_KEY = 'js'; assert.equal(await ask(), true); process.env.KAKAO_JS_KEY = '';
  assert.equal((await json('/api/check')).body.search.day, 1);
});
test('화면 코드에 카카오맵으로 나가는 링크가 없다', () => {
  for (const f of ['app.js', 'kakaomap.js']) assert.ok(!/map\.kakao\.com\/link|place_url/.test(fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')), f);
});
test('인기 순위를 아직 신청하지 않았으면 이유를 알려 주고 장소는 그대로 준다', async () => {
  process.env.MOCK_NO_HUB = '1';
  const { body } = await json('/api/spots?region=gunsan'); assert.equal(body.source, 'live'); assert.equal(body.popular, null); assert.ok(body.spots.length > 0);
  const { popularOf } = await import('../lib/popular.mjs'); assert.match((await popularOf('buan')).note, /승인 직후/);
  delete process.env.MOCK_NO_HUB;
});
test('축제: 날짜에 맞는 것만 보여 주고, 두 자료의 같은 축제는 하나로, 옛 자료는 따로 알린다', async () => {
  const f = async (from, r = 'jeonju', days = 1) => (await json(`/api/festivals?region=${r}&from=${from}&days=${days}`)).body;
  const jan = await f('2027-01-05'); assert.equal(jan.now.length, 1); assert.equal(jan.now[0].id, '900'); assert.equal(jan.now[0].place, '경기전 앞'); assert.equal(jan.now[0].tel, '063-1');
  assert.deepEqual(jan.soon.map((x) => x.name), ['한옥 눈꽃축제']); assert.equal(jan.used.length, 0);
  const may = await f('2027-05-25'); assert.equal(may.now.length, 0); assert.equal(may.used.length, 0);
  assert.deepEqual((await f('2027-06-12')).used.map((x) => [x.name, x.year]), [['2026 전주단오', '2026']]);
  assert.equal((await f('2027-01-05', 'muju')).now.length, 0); assert.equal((await json('/api/festivals?region=jeonju&from=2027-13-99&days=1')).code, 400);
  assert.equal((await json('/api/place?region=jeonju&id=900')).body.found, true);
});
test('대표 메뉴는 관광공사 자료를 먼저 쓰고, 숙소는 요금과 입실 시간을 알려 준다', async () => {
  const eat = (await json('/api/spots?region=jeonju')).body.spots.find((x) => x.cat === 'eat' && x.type === '39');
  const { items } = (await json('/api/taste?region=jeonju', { method: 'POST', body: JSON.stringify({ places: [{ id: eat.id, name: eat.name, cat: 'eat' }, { id: 'k-1', name: '모르는집', cat: 'eat' }] }) })).body;
  assert.equal(items[0].menu, '비빔밥'); assert.equal(items[0].from, 'tour'); assert.equal(items[1].menu, '');
  const stays = (await json('/api/stays?region=jeonju')).body; assert.equal(stays.items.length, 2);
  const one = (await json('/api/place?region=jeonju&id=700')).body; assert.equal(one.room.weekday, 50000); assert.equal(one.checkin, '15:00');
});
