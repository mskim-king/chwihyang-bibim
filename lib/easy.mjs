// 한국관광공사 무장애 여행 정보(KorWithService2). 활용신청 전이면 조용히 비워 두고, 승인되면 저절로 켜진다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './env.mjs';
import { getJson, itemsOf, totalOf, serviceKey, HOSTS } from './datago.mjs';
import { REGIONS, SIDO } from '../public/regions.js';

const DAY = 86400000, WAIT = 10 * 60000;
const CACHE = () => process.env.CACHE_DIR || path.join(ROOT, '.cache');
const ask = (op, more) => getJson(`${HOSTS.apis()}/B551011/KorWithService2/${op}`, { MobileOS: 'ETC', MobileApp: 'ChwihyangBibim', _type: 'json', pageNo: '1', ...more });
const read = async (name, ms) => { try { const x = JSON.parse(await fs.readFile(path.join(CACHE(), name), 'utf8')); return Date.now() - x.at < ms ? x : null; } catch { return null; } };
const write = async (name, x) => { await fs.mkdir(CACHE(), { recursive: true }); await fs.writeFile(path.join(CACHE(), name), JSON.stringify({ at: Date.now(), ...x })); };
const blank = new Set(); // 등록만 되어 있고 편의시설 내용이 비어 있는 곳. 한 번 확인하면 표시에서 뺀다.
const failed = new Map(), running = new Map(); // 신청 전에 계속 물어 횟수를 쓰지 않게 10분 동안 쉰다.

export async function easyIds(region) {
  if (!serviceKey()) return { ready: false, ids: [], note: '공공데이터 인증키가 없어요' };
  const old = await read(`easy-${region}.json`, 7 * DAY), bad = failed.get('all');
  if (old) return { ready: true, ids: old.ids.filter((id) => !blank.has(id)) };
  if (bad && Date.now() - bad.at < WAIT) return { ready: false, ids: [], note: bad.note };
  if (!running.has(region)) running.set(region, (async () => {
    try {
      const ids = new Set();
      for (const code of REGIONS[region].codes) for (let page = 1; page <= 5; page++) {
        const body = await ask('areaBasedList2', { numOfRows: '200', pageNo: String(page), arrange: 'C', lDongRegnCd: SIDO, lDongSignguCd: code });
        itemsOf(body).forEach((x) => ids.add(String(x.contentid)));
        if (page * 200 >= totalOf(body)) break;
      }
      await write(`easy-${region}.json`, { ids: [...ids] });
      return { ready: true, ids: [...ids] };
    } catch (e) {
      const note = e?.name === 'ApiError' ? e.message : '무장애 여행 정보를 받지 못했습니다';
      failed.set('all', { at: Date.now(), note });
      return { ready: false, ids: [], note };
    }
  })().finally(() => running.delete(region)));
  return running.get(region);
}

const FACTS = [['wheelchair', '휠체어 대여'], ['parking', '장애인 주차'], ['restroom', '장애인 화장실'], ['elevator', '엘리베이터'], ['exit', '출입구'], ['route', '접근로'], ['publictransport', '대중교통'], ['ticketoffice', '매표소'], ['handicapetc', '그 밖의 편의'],
  ['braileblock', '점자블록'], ['guidehuman', '안내 요원'], ['helpdog', '보조견 동반'], ['audioguide', '오디오 안내'], ['brailepromotion', '점자 안내물'], ['signguide', '수어 안내'], ['videoguide', '자막 안내'], ['stroller', '유모차 대여'], ['lactationroom', '수유실'], ['babysparechair', '유아 의자']];
const clean = (v) => String(v || '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/_[^_,]*편의시설(?=,|$)/g, '').trim().slice(0, 220);
export async function easyDetail(region, id) {
  const { ready, ids, note } = await easyIds(region);
  if (!ready || !ids.includes(id)) return { ready, found: false, facts: [], note };
  const old = await read(`easy-place-${id}.json`, 30 * DAY);
  if (old) return { ready, found: true, facts: old.facts };
  const [x] = itemsOf(await ask('detailWithTour2', { numOfRows: '1', contentId: id }));
  const facts = FACTS.map(([k, name]) => [name, clean(x?.[k])]).filter(([, v]) => v && !/^(없음|불가|불가능|-)$/.test(v));
  if (!facts.length) blank.add(id);
  await write(`easy-place-${id}.json`, { facts });
  return { ready, found: true, facts };
}
