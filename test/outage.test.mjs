// 공공데이터가 멈췄을 때, 이상한 요청이 왔을 때, AI 를 너무 많이 부를 때를 시험한다.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bibim-down-')), cache = path.join(dir, 'c');
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
let base, server, data = 0, ai = 0;
const down = http.createServer((req, res) => {
  req.resume();
  if (req.url.startsWith('/ai/')) { ai++; res.writeHead(200); return res.end(JSON.stringify({ choices: [{ message: { content: '{"region":"jeonju"}' } }] })); }
  data++; res.writeHead(500); res.end('down');
});
const json = async (p, body) => { const r = await fetch(base + p, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }); return { code: r.status, body: await r.json() }; };
// fetch 는 주소를 미리 고쳐 보내므로 이상한 주소는 직접 적어 보낸다.
const raw = (target) => new Promise((ok, no) => {
  const c = net.connect(server.address().port, '127.0.0.1', () => c.write(`GET ${target} HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n`));
  let text = ''; c.on('data', (d) => { text += d; }); c.on('error', no); c.on('close', () => ok({ code: Number(text.split(' ')[1]), text }));
});
before(async () => {
  const m = await listen(down);
  Object.assign(process.env, { DATA_GO_APIS: m, DATA_GO_STD: m, DATA_GO_OD: m, DATA_GO_DOCS: m, DATA_GO_KR_KEY: 'test-key', GEMINI_API_KEY: '', AI_KEY: 'ai-secret', AI_URL: `${m}/ai`, AI_DAILY_LIMIT: '10', KAKAO_JS_KEY: '', KAKAO_REST_KEY: '', CACHE_DIR: cache, LIVE_DIR: path.join(dir, 'l') });
  ({ server } = await import('../server.mjs')); base = await listen(server);
});
after(() => { server.close(); down.close(); server.closeAllConnections(); down.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

test('공공데이터가 멈추면 예시 장소와 이유를 준다', async () => {
  const { code, body } = await json('/api/spots?region=jeonju');
  assert.equal(code, 200); assert.equal(body.source, 'sample'); assert.ok(body.note); assert.ok(body.spots.length >= 6);
});
test('공공데이터가 멈춰도 전에 받은 자료가 있으면 그것을 쓴다', async () => {
  const at = Date.now() - 3 * 86400000, spot = { id: '1', type: '12', cat: 'see', name: '저장한 곳', addr: '전북특별자치도 군산시 시험로 1', lat: 35.98, lng: 126.71, tel: '', image: '' };
  fs.mkdirSync(cache, { recursive: true }); fs.writeFileSync(path.join(cache, 'spots-gunsan.json'), JSON.stringify({ at, spots: [spot] }));
  const { body } = await json('/api/spots?region=gunsan');
  assert.equal(body.source, 'live'); assert.equal(body.at, at); assert.ok(body.spots.some((s) => s.name === '저장한 곳'));
});
test('방금 실패한 자료는 잠시 다시 묻지 않는다', async () => {
  await json('/api/spots?region=iksan'); const n = data;
  for (let i = 0; i < 3; i++) assert.equal((await json('/api/spots?region=iksan')).body.source, 'sample');
  assert.equal(data, n, `3번 더 열었더니 ${data - n}번 더 물었다`);
});
test('5분이 지나면 다시 묻는다', async (t) => {
  await json('/api/spots?region=gimje'); const n = data;
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 6 * 60000 });
  await json('/api/spots?region=gimje'); assert.ok(data > n);
});
test('앱 폴더 밖의 파일은 어떤 주소로도 주지 않는다', async () => {
  for (const p of ['/../server.mjs', '/..%2fserver.mjs', '/%2e%2e/server.mjs', '/%2e%2e%2f.env', '/..%5cserver.mjs', '/%00', '/api/__proto__', '/api/constructor']) {
    const r = await raw(p); assert.equal(r.code, 404, p); assert.doesNotMatch(r.text, /createServer|DATA_GO_KR_KEY/, p);
  }
  assert.equal((await raw('/%zz')).code, 400);
});
test('주소가 // 여도 서버 오류로 답하지 않는다', async () => {
  const { code } = await raw('//'); assert.ok(code < 500, `${code}`);
});
test('빈 값이나 엉뚱한 값을 보내도 서버 오류가 나지 않는다', async () => {
  for (const p of ['benefits', 'taste', 'hours', 'english', 'reviews', 'ai-pick', 'ai-read']) for (const body of [null, [], 1, 'x', { places: null, ids: null }, { places: [null, 1], ids: [null, {}] }]) {
    const { code } = await json(`/api/${p}?region=jeonju`, body); assert.notEqual(code, 500, `${p} ${JSON.stringify(body)}`);
  }
});
test('AI 는 1분에 8번, 하루 한도까지만 부른다', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-05T03:00:00Z') });
  const ask = async () => json('/api/ai-read', { text: '전주 당일 여행' });
  for (let i = 0; i < 8; i++) assert.equal((await ask()).code, 200);
  assert.match((await ask()).body.error, /1분 뒤/); assert.equal(ai, 8);
  t.mock.timers.tick(61000);
  assert.equal((await ask()).code, 200); assert.equal((await ask()).code, 200);
  assert.match((await ask()).body.error, /횟수를 다 썼어요/); assert.equal(ai, 10);
});
