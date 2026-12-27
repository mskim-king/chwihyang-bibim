import test from 'node:test';
import assert from 'node:assert/strict';
import { samePlace, dedupe } from '../public/same.js';
import { matchShop } from '../lib/benefit.mjs';
const p = (id, name, addr, cat = 'eat', more = {}) => ({ id, name, addr, cat, type: cat === 'shop' ? '38' : '39', lat: 35.8, lng: 127.1, tel: '', image: '', ...more });
test('이름과 주소가 맞으면 같은 곳', () => {
  assert.ok(samePlace(p('1', '에루화', '전주시 완산구 고사평5길 25'), p('k', '에루화 본점', '전북특별자치도 전주시 완산구 고사평5길 25 (서신동)')));
  assert.ok(samePlace(p('1', '맛동순두부', '익산시 미륵사지로 397'), p('k', '맛동미륵산순두부', '익산시 금마면 미륵사지로 397')));
  assert.ok(samePlace(p('1', '전주 연화정 도서관', '권삼득로 390', 'act'), p('2', '연화정 도서관', '권삼득로 390', 'act')));
});
test('주소만 같거나, 이름만 같거나, 안에 있는 다른 볼거리는 남긴다', () => {
  assert.ok(!samePlace(p('1', '카페 한올', '창포길 49-10', 'rest'), p('2', '덕진헌', '창포길 49-10')));
  assert.ok(!samePlace(p('1', '한국관', '기린대로 1'), p('2', '한국관', '백제대로 9', 'eat', { lat: 35.9 })));
  assert.ok(!samePlace(p('1', '선운사', '선운사로 250', 'see'), p('2', '선운사 백파율사비', '선운사로 250', 'see')));
  assert.ok(!samePlace(p('1', '무지개', '태조로 1', 'rest'), p('2', '돼지', '태조로 1')));
});
test('중복은 사진이 있는 쪽을 남기고, 쇼핑몰 매장은 하나로 묶는다', () => {
  const out = dedupe([p('1', '성미당', '전라감영5길 19-9', 'eat', { tel: '063-1' }), p('2', '성미당', '전라감영5길 19-9', 'eat', { image: 'x' }), p('3', '롯데몰 군산점', '조촌로 130', 'shop'), p('4', 'NBA 롯데몰 군산점', '조촌로 130', 'shop'), p('5', '옆가게', '조촌로 130', 'shop')], 'gunsan');
  assert.deepEqual(out.map((x) => x.id).sort(), ['2', '3', '5']); assert.equal(out.find((x) => x.id === '2').tel, '063-1');
});
test('가맹점도 같은 주소에서 이름이 이어지면 찾는다', () => {
  const rows = [{ name: '맛동미륵산순두부', addr: '미륵사지로 397' }];
  assert.ok(matchShop({ name: '맛동순두부', addr: '익산시 금마면 미륵사지로 397' }, rows)); assert.equal(matchShop({ name: '원조집', addr: '익산시 미륵사지로 397' }, rows), null);
});
test('이름 끝 글자만 우연히 겹치는 다른 매장은 남긴다', () => {
  const out = dedupe([p('1', '이마트 남원점', '충정로 1', 'shop'), p('2', '롯데하이마트 남원점', '충정로 3', 'shop')], 'namwon');
  assert.equal(out.length, 2);
});
