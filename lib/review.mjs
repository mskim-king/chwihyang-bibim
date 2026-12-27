// 다음 블로그 검색으로 가게 후기를 찾는다. REST API 키는 이 파일에서만 쓰고 브라우저로 보내지 않는다.
import { take } from './usage.mjs';
import { dishesOf } from './dish.mjs';
import { ApiError } from './datago.mjs';
import { REGIONS } from '../public/regions.js';

const HOUR = 3600000, saved = new Map();
// 글에 따라 기호가 두 번 바뀌어 온다(&amp;#34;). 먼저 &amp; 를 풀고 나머지를 푼다.
const plain = (v) => String(v || '').replace(/<[^>]*>/g, '').replace(/&amp;(?=#?\w{2,6};)/g, '&').replace(/&#0?34;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const web = (v) => (/^https?:\/\//.test(String(v || '')) ? String(v) : '');
const squeeze = (v) => v.replace(/[^0-9a-zA-Z가-힣]/g, '').toLowerCase();
export const restKey = () => String(process.env.KAKAO_REST_KEY || '').trim();

export async function reviewsOf(region, name) {
  if (!restKey()) return { ready: false, items: [] };
  const city = REGIONS[region].name, query = name.includes(city) ? name : `${city} ${name}`;
  const old = saved.get(query);
  if (old && Date.now() - old.at < 24 * HOUR) return old.out;
  if (!take('kakaoBlog')) throw new ApiError('오늘 후기를 찾을 수 있는 횟수를 다 썼습니다', 'LIMIT');
  let body, code;
  try {
    const res = await fetch(`${process.env.KAKAO_API || 'https://dapi.kakao.com'}/v2/search/blog?${new URLSearchParams({ query, size: '20', sort: 'accuracy' })}`, { headers: { Authorization: `KakaoAK ${restKey()}` }, signal: AbortSignal.timeout(8000) });
    code = res.status; body = await res.json();
  } catch { throw new ApiError('후기를 불러오지 못했습니다', 'NETWORK'); }
  if (code !== 200) throw new ApiError(code === 401 || code === 403 ? '카카오 REST API 키를 확인해 주세요' : `후기를 불러오지 못했습니다 (${code})`, String(code));
  // 가게 이름이 글에 실제로 나오는 것만 남겨 다른 가게 후기가 섞이지 않게 한다.
  const want = squeeze(name);
  const items = (Array.isArray(body.documents) ? body.documents : []).map((d) => ({ title: plain(d.title), text: plain(d.contents).slice(0, 160), blog: plain(d.blogname), url: web(d.url), image: web(d.thumbnail).replace(/^http:/, 'https:'), date: String(d.datetime || '').slice(0, 10) }))
    .filter((d) => d.url && squeeze(d.title + d.text).includes(want)).slice(0, 4);
  // 이름이 흔하면 다른 글까지 세어지므로, 앞쪽 글의 절반 이상이 이 장소일 때만 글 수를 보여 준다.
  const docs = Array.isArray(body.documents) ? body.documents : [], mine = docs.map((d) => `${plain(d.title)} ${plain(d.contents)}`).filter((t) => squeeze(t).includes(want)), same = mine.length;
  const out = { ready: true, items, dishes: dishesOf(mine), total: docs.length >= 5 && same * 2 >= docs.length ? Number(body.meta?.total_count) || 0 : 0 };
  if (saved.size > 500) saved.clear();
  saved.set(query, { at: Date.now(), out });
  return out;
}
