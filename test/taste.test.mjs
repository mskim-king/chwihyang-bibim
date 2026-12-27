import test from 'node:test';
import assert from 'node:assert/strict';
import { dishesOf } from '../lib/dish.mjs';
import { roomPrice } from '../lib/stay.mjs';
import { splitBudget } from '../public/plan.js';
test('블로그에 자주 나온 메뉴만 고르고, 긴 이름을 짧은 이름으로 또 세지 않는다', () => {
  assert.deepEqual(dishesOf(['바지락칼국수 맛집', '바지락칼국수와 만두', '만두가 맛있는 집', '바지락칼국수 최고']), ['바지락칼국수', '만두']);
  assert.deepEqual(dishesOf(['전주비빔밥 맛집', '비빔밥 먹었어요', '전주비빔밥과 비빔밥', '비빔밥']), ['전주비빔밥']);
  assert.deepEqual(dishesOf(['친절해요', '피자 먹었어요', '분위기 좋아요']), []);
});
test('숙소 요금은 말이 되는 값의 최저가만 쓴다', () => {
  assert.deepEqual(roomPrice([{ roomoffseasonminfee1: '70,000', roomoffseasonminfee2: '0' }, { roomoffseasonminfee1: '50000' }]), { weekday: 50000, weekend: 0 });
});
test('10만 원이 넘는 예산도 남김없이 나눈다', () => {
  for (const total of [150000, 300000, 250000, 2000000, 10000]) assert.equal(Object.values(splitBudget(total, ['eat', 'shop'], ['eat', 'see', 'shop'])).reduce((a, b) => a + b, 0), total);
});
