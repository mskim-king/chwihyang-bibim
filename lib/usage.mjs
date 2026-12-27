// 외부 서비스 호출 횟수를 한국 시간 기준으로 세고, 정한 횟수를 넘으면 부르지 않는다.
// 서버를 껐다 켜도 이어서 세도록 파일에 적는다. 서버를 여러 대 띄우면 대수만큼 나눠 정해야 한다.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.mjs';

const FILE = () => path.join(process.env.CACHE_DIR || path.join(ROOT, '.cache'), 'usage.json');
// 카카오가 무료로 주는 최대치. 설정을 잘못 적어도 이 값을 넘지 않는다.
// 월 3,000,000건은 카카오 API가 모두 함께 쓰므로 검색 몫을 먼저 뺀다.
const KAKAO_SEARCH = { day: 9000, month: 270000 }, KAKAO_BLOG = { day: 3000, month: 90000 };
// 길 찾기 무료 몫은 자동차 하루 10,000번, 도보 하루 1,000번으로 알려져 있어 그보다 적게 쓴다.
const KAKAO_CAR = { day: 5000, month: 150000 }, KAKAO_WALK = { day: 900, month: 27000 };
const KAKAO_FREE = { day: 300000, month: 3000000 - KAKAO_SEARCH.month - KAKAO_BLOG.month - KAKAO_CAR.month - KAKAO_WALK.month };
const setting = (name, fallback, max) => {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
};

export function limitsOf(service) {
  if (service === 'kakaoMap') return { day: setting('KAKAO_DAILY_LIMIT', 90000, KAKAO_FREE.day), month: setting('KAKAO_MONTHLY_LIMIT', KAKAO_FREE.month, KAKAO_FREE.month) };
  if (service === 'kakaoSearch') return { ...KAKAO_SEARCH };
  if (service === 'kakaoBlog') return { ...KAKAO_BLOG };
  if (service === 'kakaoCar') return { ...KAKAO_CAR };
  if (service === 'ai') { const day = setting('AI_DAILY_LIMIT', 200, 100000); return { day, month: Infinity }; }
  if (service === 'kakaoWalk') return { ...KAKAO_WALK };
  // 공공데이터 개발계정 한도의 90%. 한도를 확인하지 못한 자료는 작게 잡았다.
  const day = { tour: 900, busStop: 9000, busRoute: 9000, busArrival: 9000, train: 9000, expBus: 9000, suburbBus: 9000, local: 9000, parking: 9000, rental: 900, onnuri: 900 }[service] ?? 900;
  return { day, month: Infinity };
}

export const today = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
let memory = null;
function load(now) {
  let data = memory?.file === FILE() ? memory.data : null;
  try { data = JSON.parse(fs.readFileSync(FILE(), 'utf8')); } catch {}
  const day = today(now), month = day.slice(0, 7);
  if (!data || typeof data !== 'object') data = {};
  return { day, month, days: data.day === day ? data.days || {} : {}, months: data.month === month ? data.months || {} : {} };
}
function store(data) {
  const file = FILE();
  memory = { file, data };
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(data));
    fs.renameSync(`${file}.${process.pid}.tmp`, file);
  } catch {} // 파일에 못 적으면 켜져 있는 동안만 기억한다.
}

// 한 번 쓸 자리를 잡는다. 자리가 없으면 false.
export function take(service, now = Date.now()) {
  const data = load(now), limit = limitsOf(service);
  const d = data.days[service] || 0, m = data.months[service] || 0;
  if (d >= limit.day || m >= limit.month) return false;
  data.days[service] = d + 1; data.months[service] = m + 1;
  store(data);
  return true;
}
export function usageOf(service, now = Date.now()) {
  const data = load(now), limit = limitsOf(service);
  return { day: data.days[service] || 0, dayLimit: limit.day, month: data.months[service] || 0, monthLimit: Number.isFinite(limit.month) ? limit.month : null };
}

export function serviceOf(url) {
  if (url.includes('/KorService2/')) return 'tour';
  if (url.includes('/KorWithService2/')) return 'easy';
  if (url.includes('/EngService2/')) return 'english';
  if (url.includes('/TrainInfo/')) return 'train';
  if (url.includes('/ExpBusInfo/')) return 'expBus';
  if (url.includes('/SuburbsBusInfo/')) return 'suburbBus';
  if (url.includes('/BusSttnInfoInqireService/')) return 'busStop';
  if (url.includes('/BusRouteInfoInqireService/')) return 'busRoute';
  if (url.includes('/ArvlInfoInqireService/')) return 'busArrival';
  if (url.includes('/localFranchisesV3/')) return 'local';
  if (url.includes('prkplce_info_api')) return 'parking';
  if (url.includes('car_rental_api')) return 'rental';
  if (url.includes('/LocgoHubTarService1/')) return 'hub';
  if (url.includes('fstvl_api')) return 'festival';
  if (url.includes('/15175138/')) return 'festivalOld';
  return 'onnuri';
}
