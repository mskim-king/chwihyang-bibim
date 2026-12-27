// 가게 목록에 먼저 보여 줄 대표 메뉴와 블로그 관심도.
// 대표 메뉴는 관광공사에 가게가 등록한 것을 먼저 쓰고, 없으면 블로그에 자주 나온 메뉴라고 밝혀 보여 준다.
import { menuOf } from './tour.mjs';
import { reviewsOf } from './review.mjs';

async function one(region, p) {
  const food = ['eat', 'rest'].includes(p.cat);
  const [menu, blog] = await Promise.all([food && /^\d{1,12}$/.test(p.id) ? menuOf(region, p.id).catch(() => null) : null, reviewsOf(region, p.name).catch(() => null)]);
  const seen = food ? blog?.dishes || [] : [];
  return { id: p.id, menu: menu?.menu || seen.join(', '), more: menu?.more || '', from: menu?.menu ? 'tour' : seen.length ? 'blog' : '', total: blog?.total || 0 };
}
export async function tasteOf(region, places) {
  const out = [];
  for (let i = 0; i < places.length; i += 4) out.push(...await Promise.all(places.slice(i, i + 4).map((p) => one(region, p)))); // 한꺼번에 부르면 서버가 거절할 수 있다.
  return { items: out };
}
