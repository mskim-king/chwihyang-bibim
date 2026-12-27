import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnv, ROOT } from './lib/env.mjs';
import { getSpots, getDetail } from './lib/tour.mjs';
import { popularOf, withRanks } from './lib/popular.mjs';
import { festivalsOf } from './lib/festival.mjs';
import { tasteOf } from './lib/taste.mjs';
import { staysOf } from './lib/stay.mjs';
import { routeOf } from './lib/route.mjs';
import { easyIds, easyDetail } from './lib/easy.mjs';
import { reviewsOf, restKey } from './lib/review.mjs';
import { benefitsFor } from './lib/benefit.mjs';
import { directBuses, nearby } from './lib/transport.mjs';
import { runChecks } from './lib/check.mjs';
import { serviceKey } from './lib/datago.mjs';
import { take, usageOf } from './lib/usage.mjs';
import { REGIONS } from './public/regions.js';
import { dedupe } from './public/same.js';

loadEnv();
const PUBLIC = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

class BadInput extends Error {}
function region(q) {
  const r = q.get('region');
  if (!Object.hasOwn(REGIONS, r || '')) throw new BadInput('지역을 다시 골라 주세요');
  return r;
}
function point(text) {
  const m = String(text || '').match(/^(\d{2}\.\d{1,9}),(\d{3}\.\d{1,9})$/);
  const p = m && { lat: Number(m[1]), lng: Number(m[2]) };
  if (!p || p.lat < 33 || p.lat > 39 || p.lng < 124 || p.lng > 132) throw new BadInput('위치가 올바르지 않습니다');
  return p;
}
async function readBody(req) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > 100000) throw new BadInput('보낸 내용이 너무 큽니다'); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new BadInput('보낸 내용을 읽지 못했습니다'); }
}
const text = (v, n) => String(v ?? '').slice(0, n);

let lastCheck = null;
const api = {
  // 카카오 JavaScript 키는 원래 브라우저에 공개되는 키다. 등록한 도메인에서만 동작한다.
  'GET /api/config': async () => ({ kakaoKey: process.env.KAKAO_JS_KEY || '', hasDataKey: Boolean(serviceKey()), hasReviewKey: Boolean(restKey()) }),
  // 카카오 지도를 새로 만들기 직전에 자리를 잡는다. 정한 횟수를 넘으면 그림 지도를 쓴다.
  'POST /api/map-permit': async () => ({ ok: Boolean(process.env.KAKAO_JS_KEY) && take('kakaoMap') }),
  'POST /api/search-permit': async () => ({ ok: Boolean(process.env.KAKAO_JS_KEY) && take('kakaoSearch') }),
  'GET /api/place': async (q) => {
    const id = q.get('id') || '';
    if (!/^\d{1,12}$/.test(id)) throw new BadInput('장소를 다시 골라 주세요');
    return getDetail(region(q), id);
  },
  'POST /api/reviews': async (q, req) => {
    const r = region(q), name = text((await readBody(req))?.name, 60).trim();
    if (name.length < 2) throw new BadInput('장소 이름이 없습니다');
    return reviewsOf(r, name);
  },
  'GET /api/spots': async (q) => {
    const r = region(q), out = { ...await getSpots(r) };
    if (out.source !== 'live') return out;
    out.merged = [];
    out.spots = dedupe(out.spots, r, out.merged);
    const p = await popularOf(r);
    const easy = await easyIds(r), ids = new Set(easy.ids);
    // 같은 곳으로 합친 장소는 지운 쪽 번호로 등록되어 있을 수도 있다.
    return { ...out, spots: withRanks(out.spots, p, r).map((x) => (ids.has(x.id) ? { ...x, easy: true } : x)), popular: p.ready ? p.month : null, easyReady: easy.ready };
  },
  'POST /api/taste': async (q, req) => {
    const r = region(q), body = await readBody(req);
    if (!Array.isArray(body?.places)) throw new BadInput('장소 목록이 없습니다');
    return tasteOf(r, body.places.slice(0, 12).map((p) => ({ id: text(p?.id, 60), name: text(p?.name, 60).trim(), cat: text(p?.cat, 10) })).filter((p) => p.name.length >= 2));
  },
  // via 는 '위도,경도'를 _ 로 이어 다섯 곳까지 보낸다.
  'GET /api/route': async (q) => {
    const mode = q.get('mode'), via = (q.get('via') || '').split('_').filter(Boolean);
    if (!['car', 'walk', 'easy'].includes(mode) || via.length > 5) throw new BadInput('이동 방법이 올바르지 않습니다');
    return routeOf(point(q.get('from')), point(q.get('to')), mode, via.map(point));
  },
  'GET /api/easy': async (q) => { const r = region(q), id = q.get('id') || ''; if (!/^\d{1,12}$/.test(id)) throw new BadInput('장소 번호가 올바르지 않습니다'); return easyDetail(r, id); },
  // 이용 통계는 Streamlit 에서 파이썬이 받아 저장한다. 이 서버만 켰을 때는 저장하지 않는다.
  'POST /api/log': async () => ({ saved: false }),
  'GET /api/stays': async (q) => { const r = region(q); return serviceKey() ? staysOf(r) : { ready: false, items: [] }; },
  'GET /api/festivals': async (q) => {
    const r = region(q), from = q.get('from') || '', days = Number(q.get('days'));
    if (!/^20\d\d-\d\d-\d\d$/.test(from) || Number.isNaN(Date.parse(from)) || ![1, 2, 3].includes(days)) throw new BadInput('날짜가 올바르지 않습니다');
    return serviceKey() ? festivalsOf(r, from, days) : { ready: false, now: [], soon: [], used: [], sources: {} };
  },
  'POST /api/benefits': async (q, req) => {
    const r = region(q), body = await readBody(req);
    if (!Array.isArray(body?.places)) throw new BadInput('장소 목록이 없습니다');
    return benefitsFor(r, body.places.slice(0, 40).map((p) => ({ id: text(p?.id, 60), name: text(p?.name, 100), addr: text(p?.addr, 200) })));
  },
  'GET /api/bus': async (q) => directBuses(point(q.get('from')), point(q.get('to'))),
  'GET /api/parking': async (q) => nearby('parking', point(q.get('at'))),
  'GET /api/rental': async (q) => nearby('rental', point(q.get('at'))),
  'GET /api/check': async () => {
    // 새로고침을 여러 번 눌러도 호출 한도를 쓰지 않게 30초 동안 같은 결과를 준다.
    if (!lastCheck || Date.now() - lastCheck.at > 30000) lastCheck = { at: Date.now(), run: runChecks() };
    return { at: lastCheck.at, items: await lastCheck.run, kakao: usageOf('kakaoMap'), search: usageOf('kakaoSearch'), blog: usageOf('kakaoBlog'), car: usageOf('kakaoCar'), walk: usageOf('kakaoWalk') };
  },
};

function send(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cache-Control': 'no-cache' });
  res.end(body);
}
const sendJson = (res, code, data) => send(res, code, 'application/json', JSON.stringify(data));

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    if (url.pathname.startsWith('/api/')) {
      const run = api[`${req.method} ${url.pathname}`];
      if (!run) return sendJson(res, 404, { error: '없는 주소입니다' });
      return sendJson(res, 200, await run(url.searchParams, req));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: '지원하지 않는 요청입니다' });
    const file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (!file.startsWith(PUBLIC + path.sep)) return sendJson(res, 404, { error: '없는 주소입니다' });
    let data;
    try { data = await fs.readFile(file); } catch { return sendJson(res, 404, { error: '없는 주소입니다' }); }
    send(res, 200, MIME[path.extname(file)] || 'application/octet-stream', data);
  } catch (e) {
    if (e instanceof BadInput || e instanceof URIError) return sendJson(res, 400, { error: e.message });
    if (e?.name === 'ApiError') return sendJson(res, 502, { error: e.message });
    console.error(e);
    sendJson(res, 500, { error: '서버에서 문제가 생겼습니다' });
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // 파이썬이 갑자기 꺼져도 서버만 남지 않게, 연결이 끊기면 함께 끈다.
  if (process.env.EXIT_WITH_PARENT) process.stdin.on('end', () => process.exit(0)).resume();
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, process.env.HOST || undefined, () => {
    console.log(`취향비빔: http://localhost:${port}`);
    if (!serviceKey()) console.log('DATA_GO_KR_KEY 가 없어 예시 장소로 실행합니다. .env.example 을 참고하세요.');
  });
}
