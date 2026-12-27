// 공공데이터포털 호출 공통 부분. 인증키는 이 파일 밖으로 나가지 않는다.
import { take, serviceOf } from './usage.mjs';

export class ApiError extends Error {
  constructor(message, code = '') { super(message); this.name = 'ApiError'; this.code = code; }
}

const HINT = {
  '403': '이 API의 활용신청이 필요합니다',
  '20': '이 API의 활용신청 상태를 확인하세요',
  '22': '하루 호출 한도를 넘었습니다',
  '30': '인증키가 맞는지 확인하세요. 승인 직후라면 잠시 뒤 다시 해 보세요',
  '31': '인증키 사용 기한이 끝났습니다',
};

export function serviceKey() {
  const raw = String(process.env.DATA_GO_KR_KEY || '').trim();
  if (!raw.includes('%')) return raw;
  try { return decodeURIComponent(raw); } catch { return raw; }
}

const base = (name, fallback) => (process.env[name] || fallback).replace(/\/$/, '');
export const HOSTS = {
  apis: () => base('DATA_GO_APIS', 'https://apis.data.go.kr'),
  std: () => base('DATA_GO_STD', 'https://api.data.go.kr'),
  od: () => base('DATA_GO_OD', 'https://api.odcloud.kr'),
  docs: () => base('DATA_GO_DOCS', 'https://infuser.odcloud.kr'),
};

// 해외 서버에서는 연결이 가끔 끊겨 한 번 더 시도한다. 다시 부르는 것도 사용 횟수에 넣는다.
export async function getJson(url, params, options) {
  try { return await once(url, params, options); } catch (e) {
    // 04, 05, 99 는 공공데이터 서버 쪽 일시 오류다.
    if (!['NETWORK', '01', '04', '05', '99'].includes(e.code)) throw e;
    await new Promise((ok) => setTimeout(ok, 700));
    return once(url, params, options);
  }
}
async function once(url, params = {}, { key = true, timeout = 15000 } = {}) {
  const query = new URLSearchParams(params);
  if (key) {
    const k = serviceKey();
    if (!k) throw new ApiError('인증키가 없습니다. .env 나 배포 사이트의 Secrets 에 DATA_GO_KR_KEY 를 넣으세요', 'NO_KEY');
    query.set('serviceKey', k);
    if (!take(serviceOf(url))) throw new ApiError('오늘 쓸 수 있는 조회 횟수를 다 썼습니다. 내일 다시 이용해 주세요', 'LIMIT');
  }
  // 문제가 생기면 서버 기록에만 받은 내용을 남긴다. 인증키는 지운다.
  const note = () => { const k = serviceKey(); let t = String(text).slice(0, 400).replace(/\s+/g, ' '); for (const x of [k, encodeURIComponent(k)]) if (x) t = t.replaceAll(x, '(키)'); console.log(`[응답 확인] ${url.split('/').slice(-2).join('/')} ${res?.status} ${res?.headers.get('content-type')}: ${t}`); };
  let res, text;
  try {
    res = await fetch(`${url}?${query}`, { signal: AbortSignal.timeout(timeout) });
    text = await res.text();
  } catch (e) {
    // 원래 오류에는 인증키가 든 주소가 들어 있을 수 있어 새 문구로 바꾼다.
    throw new ApiError(e?.name === 'TimeoutError' ? '응답이 늦어 멈췄습니다' : '서버에 연결하지 못했습니다', 'NETWORK');
  }
  let body;
  try { body = JSON.parse(text); } catch {
    note();
    if (/접근이 불가능/.test(text)) throw new ApiError('제공 기관이 이 서버의 접근을 막고 있습니다', 'BLOCKED');
    const code = text.match(/<returnReasonCode>\s*(\d+)/)?.[1] || String(res.status);
    throw new ApiError(HINT[code] || `알 수 없는 응답입니다 (${code})`, code);
  }
  if (!body?.response && body?.header && body?.body) body = { response: body }; // 표준데이터는 겉 포장 없이 온다.
  const header = body?.response?.header;
  const code = header?.resultCode ?? body?.resultCode;
  if (code !== undefined && !['0', '00', '0000', '03'].includes(String(code))) {
    note();
    throw new ApiError(HINT[String(code)] || `API 오류입니다 (${code})`, String(code));
  }
  if (!res.ok) note();
  const why = body?.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode; // 활용신청 전이나 승인 직후에 이렇게 온다.
  if (why) throw new ApiError(HINT[String(why)] || `API 오류입니다 (${why})`, String(why));
  if (!res.ok) throw new ApiError(HINT[String(body?.code)] || `API 오류입니다 (${res.status})`, String(res.status));
  return body;
}

// 결과가 0건(빈 문자열), 1건(객체), 여러 건(배열)인 경우를 모두 배열로 맞춘다.
export function itemsOf(body) {
  const items = body?.response?.body?.items;
  const list = Array.isArray(items) ? items : items?.item;
  return Array.isArray(list) ? list : list ? [list] : [];
}
export const totalOf = (body) => Number(body?.response?.body?.totalCount || 0);
