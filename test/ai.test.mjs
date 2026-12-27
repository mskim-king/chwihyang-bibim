import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mock, KEY, talks } from './mock.mjs';
import { closedOn } from '../public/hours.js';
import { pack, unpack } from '../public/share.js';
import { buildDay, retime, groupSlots, blend, matches, candidates, distanceKm } from '../public/plan.js';
import { REGIONS } from '../public/regions.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-'));
let base, server;
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
const post = async (p, b) => { const r = await fetch(base + p, { method: 'POST', body: JSON.stringify(b) }); return { code: r.status, body: await r.json() }; };
before(async () => {
  const m = await listen(mock);
  Object.assign(process.env, { DATA_GO_APIS: m, DATA_GO_STD: m, DATA_GO_OD: m, DATA_GO_DOCS: m, DATA_GO_KR_KEY: KEY, GEMINI_API_KEY: 'ai-secret', AI_URL: `${m}/ai`, CACHE_DIR: path.join(dir, 'c'), LIVE_DIR: path.join(dir, 'l') });
  ({ server } = await import('../server.mjs')); base = await listen(server);
});
after(() => { server.close(); mock.close(); server.closeAllConnections(); mock.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

test('쉬는 날 글을 읽는다', () => {
  for (const [t, d, want] of [['매주 월요일', '2026-12-28', 'closed'], ['매주 화요일', '2026-12-28', 'open'], ['매월 첫째 / 셋째 일요일', '2026-12-20', 'closed'], ['매월 첫째 / 셋째 일요일', '2026-12-27', 'open'], ['매주 월~수요일', '2026-12-29', 'closed'], ['월·화요일', '2026-12-29', 'closed'], ['매주 월요일 (공휴일인 경우 다음 날)', '2027-03-01', 'check'],
    ['1월 1일, 설날·추석 당일', '2027-01-01', 'closed'], ['설·추석 당일', '2027-02-07', 'closed'], ['매월 마지막 월요일', '2026-12-28', 'closed'], ['매주 일요일, 매월 첫째 월요일', '2026-12-28', 'open'], ['연중무휴', '2027-02-07', 'open'], ['전화 문의', '2026-12-28', 'check'], ['', '2026-12-28', 'unknown'], ['매월 10일', '2026-12-28', 'open']]) assert.equal(closedOn(t, d).state, want, `${t} ${d}`);
});
test('말로 쓴 부탁에서 아는 값만 읽는다', async () => {
  const { body } = await post('/api/ai-read', { text: '부모님과 천천히, 매운 건 빼고' });
  assert.deepEqual(body, { region: 'jeonju', stay: 2, budget: 47000, like: ['eat', 'rest'], easy: true, avoid: '매운 것', wish: '', understood: '부모님과 천천히 걷는 여행이군요.' });
  assert.equal((await post('/api/ai-read', { text: ' ' })).code, 400);
});
test('AI 가 지역을 놓쳐도 글에 있는 시군 이름을 읽는다', async () => {
  const { cleanRead } = await import('../lib/ai.mjs');
  assert.equal(cleanRead({ region: null }, '아이와 군산 1박 2일').region, 'gunsan'); assert.equal(cleanRead({ region: '남원' }).region, 'namwon'); assert.equal(cleanRead({}, '전주와 익산').region, null); assert.equal(cleanRead({}, '전주비빔밥 먹고 싶어').region, null); assert.equal(cleanRead({ region: '__proto__' }).region, null);
});
test('AI 는 목록에 있는 곳만 고르고, 그날 쉬는 식당은 후보에 없다', async () => {
  const { body } = await post('/api/ai-pick?region=jeonju', { dates: ['2026-12-28', '2026-12-29'], like: ['eat'], budget: 50000, note: '조용하게', people: [{ name: '나', like: ['eat'], note: '' }, { name: '친구<b>', like: ['shop'], note: '걷기 싫어요' }] });
  assert.equal(body.days.length, 2); const ids = body.days.flat().map((x) => x.id); assert.ok(!ids.includes('ghost')); assert.equal(new Set(ids).size, ids.length); assert.ok(!body.days[0][0].why.includes('<'));
  assert.equal(body.deal.length, 2); assert.match(body.deal[1].text, /양보한 점/); assert.ok(body.days.flat().every((x) => !x.why.includes('맵지'))); // 확인할 수 없는 말은 지운다.
  const sent = talks.at(-1).data.places; assert.ok(sent.length > 10 && sent.filter((x) => x.kind === 'eat' && x.menu).every((x) => x.closedDay?.includes(1)));
  assert.ok(!body.days[0].some((x) => sent.find((y) => y.id === x.id).closedDay?.includes(1))); // 월요일에 쉬는 곳은 첫날에 넣지 않는다.
  const act = (await post('/api/ai-pick?region=jeonju', { dates: ['2026-12-29'], like: [], people: [{ name: '가', like: ['see'] }, { name: '나', like: ['act'] }] })).body;
  assert.ok(act.days[0].some((x) => x.why.includes('나의 취향'))); assert.equal(act.days[0].length, 4);
  assert.equal((await post('/api/ai-pick?region=jeonju', { dates: ['x'] })).code, 400);
});
test('AI 키는 답이나 오류에 나오지 않는다', async () => {
  process.env.GEMINI_API_KEY = 'wrong-key'; const r = await post('/api/ai-read', { text: '전주 여행 가고 싶어요' }); process.env.GEMINI_API_KEY = 'ai-secret';
  assert.equal(r.code, 502); assert.match(r.body.error, /키가 맞는지/); assert.ok(!JSON.stringify(r.body).includes('wrong-key'));
  const c = await (await fetch(`${base}/api/config`)).json(); assert.equal(c.hasAi, true); assert.ok(!JSON.stringify(c).includes('ai-secret'));
});
test('영문 정보는 한글 이름이 같을 때만 짝짓는다', async () => {
  const { body } = await post('/api/english?region=jeonju', { places: [{ id: '1', name: '볼거리 2호', lat: 35.819, lng: 127.154 }, { id: '2', name: '볼거리 3호', lat: 35.819, lng: 127.154 }] });
  assert.equal(body.ready, true); assert.equal(body.items[0].title, 'Sight No. 2'); assert.equal(body.items[1].title, 'Place 1'); assert.equal(body.items[1].ai, true); assert.equal(body.items[0].ai, undefined);
});
test('코스를 주소로 바꿨다가 그대로 되돌리고, 이상한 주소는 막는다', () => {
  const st = { region: 'jeonju', stay: 2, near: 'iksan', date: '2026-12-28', budget: 50000, like: ['eat', 'shop'], easy: true, plan: [[{ cat: 'see', spot: { id: '126', name: '경기전' } }, { cat: 'eat', spot: { id: 'k1', name: '우리집 <밥상>', lat: 35.81, lng: 127.15, addr: '전주시', tel: '063-1' } }], [{ cat: 'rest', spot: { id: '127' } }]] };
  const code = pack(st), got = unpack(code); assert.match(code, /^[A-Za-z0-9_-]{10,6000}$/);
  assert.equal(got.days[0][0].id, '126'); assert.equal(got.days[0][1].spot.name, '우리집 밥상'); assert.equal(got.days[1][0].cat, 'rest'); assert.deepEqual([got.region, got.stay, got.budget, got.easy], ['jeonju', 2, 50000, true]);
  for (const bad of ['', 'abc', code.slice(0, 40), btoa(JSON.stringify([1, '__proto__', 1, 'iksan', '2026-12-28', 1, [], 0, [[]]]))]) assert.equal(unpack(bad), null);
});
const spot = (id, cat, lat, lng, more = {}) => ({ id, name: id, cat, lat, lng, ...more });
test('멀리 돌아가는 코스 대신 가까이 묶이는 코스를 고른다', () => {
  const near = ['eat', 'shop', 'eat'].map((c, i) => spot(`b${i}`, c, 35.8 + i * 0.002, 127.1)), list = [spot('먼산', 'see', 36.05, 127.4, { rank: 1 }), spot('절', 'see', 35.801, 127.101, { rank: 2 }), spot('산밥집', 'eat', 36.05, 127.401), ...near];
  const day = buildDay(list, { featured: [] }, 0, ['eat', 'shop']); assert.equal(day[0].spot.id, '절');
  assert.ok(day.slice(1).every((x, i) => distanceKm(day[i].spot, x.spot) < 2));
});
test('고른 곳이 있는 날은 빈자리를 그 근처에서 채운다', () => {
  const pick = [spot('시장', 'shop', 35.98, 126.71), spot('호떡', 'eat', 35.981, 126.711)], list = [...pick, spot('섬', 'see', 35.81, 126.41, { rank: 1, image: 'x' }), spot('철길', 'see', 35.982, 126.712), spot('섬카페', 'rest', 35.811, 126.41)];
  const ids = buildDay(list, { featured: ['섬'] }, 0, ['act'], new Set(['시장', '호떡']), pick.slice(), 0).map((x) => x.spot.id); assert.equal(ids[0], '철길'); assert.ok(ids.includes('시장') && ids.includes('호떡'));
});
test('큰 체인점은 뒤로, 시장은 앞으로', () => {
  const list = [spot('카카오프렌즈 전주한옥마을점', 'shop', 35.8, 127.1, { rank: 1, image: 'x' }), spot('한지 가게', 'shop', 35.803, 127.1), spot('남부시장', 'shop', 35.805, 127.1)];
  assert.deepEqual(candidates(list, 'shop', { near: { lat: 35.8, lng: 127.1 } }).map((x) => x.id), ['남부시장', '한지 가게', '카카오프렌즈 전주한옥마을점']);
});
test('시간표에 이동 시간이 들어가고 저녁은 저녁때 먹는다', () => {
  const day = retime([['a', 'see', 35.8], ['b', 'eat', 35.8], ['c', 'shop', 36.0], ['d', 'eat', 36.0]].map(([id, cat, lat]) => ({ cat, spot: spot(id, cat, lat, 127.1) })));
  const m = day.map((x) => Number(x.time.slice(0, 2)) * 60 + Number(x.time.slice(3))); assert.equal(m[0], 600); assert.ok(m[2] - m[1] >= 60 + 60); assert.ok(m[3] >= 1050); assert.ok(m.every((v, i) => !i || v > m[i - 1]));
});
test('일행 저마다 하루에 한 곳은 좋아하는 곳이 들어간다', () => {
  const all = Object.keys({ eat: 1, see: 1, act: 1, shop: 1, rest: 1 });
  for (const a of all) for (const b of all) for (const c of all) for (const d of [0, 1]) {
    const people = [a, b, c].map((k) => ({ like: [k] })), slots = groupSlots(people, d); assert.equal(slots.length, 4); assert.ok(slots.some((x) => x.cat === 'eat'));
    assert.ok(people.every((p) => matches(p, slots) > 0), `${a}${b}${c}${d}`);
  }
  const four = ['see', 'act', 'shop', 'rest'].map((k) => ({ like: [k] })); assert.ok(four.every((p) => matches(p, groupSlots(four, 0)) > 0));
  assert.equal(blend([{ like: ['eat', 'rest'] }, { like: ['rest'] }])[0], 'rest'); assert.ok(REGIONS.jeonju);
});
