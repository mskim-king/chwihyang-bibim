import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIONS } from '../public/regions.js';
import { LOCAL, PASS_SPOTS, localOf, onnuriOf, passOf, passAdvice, saving, cardPaused } from '../public/deals.js';
const day = (...names) => names.map((name) => ({ spot: { name } }));
test('14개 시군 모두 지역화폐와 투어패스 정보가 있다', () => {
  for (const r of Object.keys(REGIONS)) { assert.ok(LOCAL[r].name && LOCAL[r].app); assert.ok(PASS_SPOTS[r].length); }
});
test('여행 날짜에 맞는 할인율을 고르고, 모르는 값은 지어내지 않는다', () => {
  assert.equal(localOf('iksan', '2026-12-28').rate, 10); assert.equal(localOf('iksan', '2027-01-02').rate, 13);
  assert.equal(localOf('gunsan', '2027-01-03').closed, true); assert.equal(localOf('gunsan', '2027-01-04').closed, false);
  assert.equal(localOf('buan', '2027-01-05').rate, null); assert.equal(localOf('iksan', '2028-01-01').rate, null);
  assert.equal(onnuriOf('2027-01-01').street, 8); assert.ok(cardPaused('2027-01-07')); assert.ok(!cardPaused('2027-01-09'));
});
test('2027년: 고창은 발표한 값을 쓰고, 발표를 찾지 못한 곳은 정부 기준을 할인율로 쓰지 않는다', () => {
  const g = localOf('gochang', '2027-01-01'); assert.equal(g.rate, 14); assert.equal(g.limit, 70); assert.equal(localOf('gochang', '2026-12-31').rate, 12);
  for (const [r, base] of Object.entries({ jeongeup: 14, gimje: 14, wanju: 13, jinan: 14, imsil: 14, sunchang: 14, buan: 14 })) {
    const x = localOf(r, '2027-01-05'); if (x.rate !== null) continue; // 발표되어 값을 넣은 곳은 지나간다.
    assert.match(x.how, new RegExp(`정부 기준은 ${base}%.*앱에서 확인`), r); assert.equal(saving(x.rate, [100000]), 0, r);
  }
});
test('투어패스로 들어가는 곳만 알아본다', () => {
  assert.ok(passOf('jeonju', { name: '전주 경기전' })); assert.ok(passOf('namwon', { name: '광한루원' }));
  assert.equal(passOf('jeonju', { name: '전동성당' }), null); assert.equal(passOf('iksan', { name: '경기전' }), null);
});
test('입장료를 아는 만큼만 이득이라고 말한다', () => {
  assert.equal(passAdvice([day('전동성당')], () => 'jeonju').verdict, 'none');
  assert.equal(passAdvice([day('경기전')], () => 'jeonju').verdict, 'skip');
  assert.equal(passAdvice([day('경기전', '전주동물원')], () => 'jeonju').verdict, 'check');
  const two = passAdvice([day('광한루원'), day('광한루원', '옥정호 출렁다리')], (d) => (d ? 'imsil' : 'namwon'));
  assert.equal(two.list.length, 2); assert.equal(two.pass.price, 12900);
  assert.equal(saving(13, [16000, 4000]), 2600); assert.equal(saving(null, [16000]), 0);
});
