import test from 'node:test';
import assert from 'node:assert/strict';
import { charges, onTheWay, refundOf, isShop } from '../public/money.js';
import { localOf, REFUND } from '../public/deals.js';
const stop = (name, cat, extra = {}) => ({ cat, spot: { id: name, name, type: cat === 'eat' ? '39' : '38', ...extra } });

test('충전액은 가맹점 예산만 시군별로 더하고 천 원 아래를 버린다', () => {
  const days = [[stop('가', 'eat'), stop('나', 'shop'), stop('역', 'eat', { desk: true })], [stop('다', 'eat')]], ok = new Set(['가', '나', '다', '역']);
  const list = charges(days, { regionOf: (d) => ['iksan', 'jeonju'][d], cash: (d, c) => (c === 'eat' ? 12700 : 8900), usable: (p) => ok.has(p.name), info: (r) => localOf(r, '2027-01-10') });
  assert.deepEqual(list.map((x) => [x.region, x.load, x.saved]), [['iksan', 21000, 2730], ['jeonju', 12000, 1320]]);
  assert.equal(charges(days, { regionOf: () => 'jeonju', cash: () => 90000, usable: () => true, info: (r) => localOf(r, '2027-01-10') })[0].load, 200000); // 한 달 한도까지만
  assert.equal(charges(days, { regionOf: () => 'gunsan', cash: () => 9000, usable: () => true, info: (r) => localOf(r, '2027-01-02') })[0].saved, 0); // 아직 팔지 않는 때
});
test('남은 돈은 돌아가는 길에 가까운 곳부터', () => {
  const km = (a, b) => Math.abs(a.at - b.at), l = [{ name: '반대', at: -5, cat: 'shop' }, { name: '길목', at: 4, cat: 'eat' }, { name: '길목상점', at: 6, cat: 'shop' }];
  assert.deepEqual(onTheWay(l, { at: 0 }, { at: 10 }, km).map((y) => y.x.name), ['길목', '길목상점', '반대']);
  assert.equal(onTheWay(l, null, null, km).length, 3);
});
test('환급은 비율과 한도를 지킨다', () => {
  assert.equal(refundOf(REFUND.gochang, 100000), 50000); assert.equal(refundOf(REFUND.gochang, 900000), 100000); assert.equal(refundOf(REFUND.gochang, 900000, true), 140000);
});
test('시장과 관광지는 가맹점 셈에서 뺀다', () => {
  assert.equal(isShop({ name: '남부시장', type: '38' }, 'shop'), false); assert.equal(isShop({ name: '경기전', type: '12' }, 'eat'), false); assert.equal(isShop({ name: '국밥집', type: '39' }, 'eat'), true); assert.equal(isShop({ name: '카페' }, 'eat'), true);
});
test('건물에 든 가게 하나로 건물 전체를 가맹점으로 보지 않는다', async () => {
  const { matchShop } = await import('../lib/benefit.mjs');
  const rows = [{ name: '롯데마트군산점 빵집', addr: '번영로 1' }, { name: '로컬푸드센터', addr: '번영로 2' }, { name: '맛동미륵산순두부', addr: '번영로 3' }];
  assert.equal(matchShop({ name: '롯데마트 군산점', addr: '군산시 번영로 1' }, rows), null);
  assert.ok(matchShop({ name: '로컬푸드센터', addr: '군산시 번영로 2' }, rows)); assert.ok(matchShop({ name: '맛동순두부', addr: '군산시 번영로 3' }, rows));
});
