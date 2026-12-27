import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildDay, slotsFor, splitBudget, candidates, estimate } from '../public/plan.js';
import { REGIONS, CATS } from '../public/regions.js';
const sample = JSON.parse(fs.readFileSync(new URL('../data/sample.json', import.meta.url)));

test('예산은 어떤 취향 순서에서도 합계가 맞고 1순위가 더 많아진다', () => {
  for (const total of [30000, 50000, 100000]) for (const like of [[], ['eat'], ['rest', 'see'], Object.keys(CATS)]) {
    const s = splitBudget(total, like);
    assert.equal(Object.values(s).reduce((a, b) => a + b, 0), total);
    assert.ok(Object.values(s).every((v) => v >= 0));
  }
  const only = splitBudget(50000, ['eat'], ['eat', 'see']);
  assert.deepEqual(Object.keys(only), ['eat', 'see']); assert.equal(only.eat + only.see, 50000);
  assert.ok(splitBudget(50000, ['shop']).shop > splitBudget(50000, []).shop);
});
test('1순위 취향이 하루에 가장 많이 들어간다', () => {
  const count = (like) => [0, 1].flatMap((d) => slotsFor(d, like)).filter((x) => x.cat === like[0]).length;
  assert.equal(count(['see']), 4); assert.equal(count(['eat']), 4); assert.ok(count(['shop']) >= 2);
});
test('14개 시군 모두 2일 코스에 같은 장소가 겹치지 않는다', () => {
  for (const [id, r] of Object.entries(REGIONS)) {
    const used = new Set(), stops = [0, 1].flatMap((d) => buildDay(sample[id], r, d, ['eat', 'shop'], used));
    assert.ok(stops.length >= 6, id); assert.equal(new Set(stops.map((x) => x.spot.id)).size, stops.length);
  }
});
test('미리 고른 곳은 빠짐없이 한 번씩 들어간다', () => {
  for (const n of [1, 3, 8, 11]) {
    const must = Array.from({ length: n }, (_, i) => ({ id: `w${i}`, cat: 'see', name: `고른 곳${i}`, lat: 35.8 + i / 100, lng: 127.1 })), used = new Set(), list = must.slice();
    const ids = [4, 0].flatMap((later, d) => buildDay(sample.iksan, REGIONS.iksan, d, ['eat', 'shop'], used, list, later)).map((x) => x.spot.id);
    assert.ok(must.every((m) => ids.filter((i) => i === m.id).length === 1), String(n)); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.length >= 8);
  }
});
test('대표 볼거리가 먼저, 그다음은 가까운 곳이 나온다', () => {
  assert.equal(candidates(sample.jeonju, 'see', { featured: REGIONS.jeonju.featured })[0].name, '경기전');
  const s = [{ id: 'a', cat: 'eat', name: '먼집', lat: 35.9, lng: 127.1 }, { id: 'b', cat: 'eat', name: '옆집', lat: 35.816, lng: 127.15 }];
  assert.equal(candidates(s, 'eat', { near: { lat: 35.815, lng: 127.15 } })[0].id, 'b');
});
test('위치가 없으면 이동 시간을 지어내지 않는다', () => { assert.equal(estimate({ lat: null }, { lat: 35 }, 'walk'), null); });
test('회사 형태나 본점 표시만 다르면 같은 가게로 보고, 주소나 이름이 다르면 아니다', async () => {
  const { matchShop } = await import('../lib/benefit.mjs'), rows = [{ name: '유한회사한일식당', addr: '황등로 106' }, { name: '풍년제과 전주본점', addr: '팔달로 1' }];
  const has = (name, addr) => Boolean(matchShop({ name, addr }, rows));
  assert.ok(has('한일식당', '전북특별자치도 익산시 황등면 황등로 106') && has('풍년제과', '전주시 팔달로 1'));
  assert.ok(!has('한일식당', '익산시 황등로 107') && !has('두일식당', '익산시 황등로 106'));
});
