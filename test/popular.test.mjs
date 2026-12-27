import test from 'node:test';
import assert from 'node:assert/strict';
import { withRanks } from '../lib/popular.mjs';
const spot = (id, name, cat) => ({ id, name, cat, addr: '', lat: 35.95, lng: 126.95 });
const hub = (rank, name, kind = '관광지') => ({ id: `h${rank}`, rank, name, kind, gu: '', addr: '', lat: 35.95, lng: 126.95 });
const run = (spots, items, region = 'iksan') => withRanks(spots, { items }, region);
test('역이나 관광지의 순위를 옆 가게가 가져가지 않는다', () => {
  const out = run([spot('1', '정관장 익산역점', 'shop'), spot('2', '한옥마을전망대카페', 'rest')], [hub(1, '익산역'), hub(2, '한옥마을')]);
  assert.equal(out[0].rank, undefined); assert.equal(out[1].rank, undefined); assert.equal(out.length, 3); assert.equal(out[2].name, '한옥마을');
});
test('마을의 순위가 그 안의 전시관에 붙지 않는다', () => {
  const out = run([spot('1', '전주한옥마을역사관', 'see'), spot('2', '한국도로공사 전주수목원', 'see')], [hub(1, '전주한옥마을'), hub(4, '전주수목원')], 'jeonju');
  assert.equal(out[0].rank, undefined); assert.equal(out[1].rank, 4); assert.equal(out[2].name, '전주한옥마을');
});
test('영화관과 골프장은 새로 넣지 않고, 이름만 다른 같은 곳은 합친다', () => {
  const out = run([spot('1', '김제 메타세쿼이아길', 'see')], [hub(1, 'CGV/익산'), hub(2, '웅포컨트리클럽'), hub(3, '태인CC/퍼블릭'), hub(4, '김제메타세콰이어길')], 'gimje');
  assert.equal(out.length, 1); assert.equal(out[0].rank, 4);
});
test('이름이 여러 개인 곳은 가장 높은 순위 하나만 붙는다', () => {
  const out = run([spot('1', '옥정호 출렁다리 및 붕어섬생태공원', 'see')], [hub(2, '옥정호출렁다리'), hub(6, '붕어섬')], 'imsil');
  assert.equal(out.length, 1); assert.equal(out[0].rank, 2);
});
