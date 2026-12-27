import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeFestivals, pickFestivals, sameFestival } from '../lib/festival.mjs';
const f = (id, name, start, end = start, more = {}) => ({ id, name, region: 'buan', start, end, addr: '', place: '', tel: '', image: '', about: '', lat: null, lng: null, ...more });
const names = (list) => list.map((x) => x.name);
test('표기만 다른 같은 축제는 하나로 합치고 빈칸을 채운다', () => {
  const out = mergeFestivals([f('1', '변산 해넘이축제', '2026-12-31')], [f('a', '2026년 변산해넘이축제', '2026-12-31', '2026-12-31', { place: '변산해수욕장 일원', tel: '063' }), f('b', '제5회 부안 변산 해넘이 페스티벌', '2026-12-31')]);
  assert.deepEqual(out.map((x) => [x.id, x.place, x.tel]), [['1', '변산해수욕장 일원', '063']]);
});
test('한 자료 안에서 겹친 것과, 이름이 다르게 적힌 같은 날 같은 장소의 축제도 합친다', () => {
  assert.equal(mergeFestivals([f('1', '설숭어축제', '2026-12-04', '2026-12-06'), f('2', '부안 설숭어축제', '2026-12-05', '2026-12-06')], []).length, 1);
  const at = { addr: '부안군 진서면 곰소로 9' };
  assert.ok(sameFestival(f('1', '부안 곰소젓갈&왕새우축제', '2026-10-02', '2026-10-04', at), f('2', '곰소 왕새우 젓갈축제', '2026-10-02', '2026-10-04', at)));
});
test('서로 다른 축제와 다른 해의 축제, 다른 시군의 축제는 남긴다', () => {
  const at = { addr: '군산시 중앙로 1' };
  assert.equal(mergeFestivals([f('1', '군산짬뽕페스티벌', '2026-10-08', '2026-10-11', { ...at, region: 'gunsan' }), f('2', '군산시간여행축제', '2026-10-08', '2026-10-11', { ...at, region: 'gunsan' })], []).length, 2);
  assert.equal(mergeFestivals([f('1', '변산해넘이축제', '2025-12-31'), f('2', '변산해넘이축제', '2026-12-31')], []).length, 2);
  assert.ok(!sameFestival(f('1', '제야축제', '2026-12-31', '2026-12-31', { region: 'jeonju' }), f('2', '제야축제', '2026-12-31')));
});
test('열리는 축제, 다가오는 축제, 지난 기록 사이에도 같은 이름이 되풀이되지 않는다', () => {
  const all = mergeFestivals([f('1', '변산해넘이축제', '2026-12-31'), f('2', '변산해넘이축제', '2025-12-31'), f('3', '설숭어축제', '2025-12-05', '2025-12-06'), f('4', '설숭어축제', '2024-12-06', '2024-12-07')], []);
  const day = pickFestivals(all, [f('', '해넘이축제', '2017-12-31')], 'buan', '2026-12-31', 1);
  assert.deepEqual(names(day.now), ['변산해넘이축제']); assert.deepEqual(day.used, []);
  const dec = pickFestivals(all, [f('', '부안설숭어축제', '2017-12-08')], 'buan', '2026-12-08', 1);
  assert.deepEqual(names(dec.soon), ['변산해넘이축제']); assert.deepEqual(dec.used.map((x) => [x.name, x.year]), [['설숭어축제', '2025']]);
});
test('해마다 달이 바뀐 축제는 가장 최근 기록의 날짜로만 알린다', () => {
  const all = mergeFestivals([f('1', '2026 부안단오', '2026-06-19', '2026-06-20')], []), old = [f('', '부안단오축제', '2017-05-30', '2017-05-31')];
  assert.equal(pickFestivals(all, old, 'buan', '2027-05-28', 1).used.length, 0);
  assert.deepEqual(pickFestivals(all, old, 'buan', '2027-06-15', 1).used.map((x) => [x.name, x.year]), [['2026 부안단오', '2026']]);
});
test('옛 자료의 오타와 바뀐 이름도 같은 축제로 본다', () => {
  const now = mergeFestivals([f('1', '익산천만송이국화축제', '2026-10-23', '2026-11-01', { region: 'iksan' })], []), old = [f('', '천만송이 축화축제', '2017-10-27', '2017-11-05', { region: 'iksan' })];
  assert.deepEqual(names(pickFestivals(now, old, 'iksan', '2027-10-25', 1).used), ['익산천만송이국화축제']);
});
test('이름에 같은 낱말이 있어도 딸린 행사나 다른 철의 축제는 따로 남긴다', () => {
  const all = mergeFestivals([f('1', '부안반딧불축제', '2026-09-04', '2026-09-12'), f('2', '부안 반딧불 농부장터', '2026-10-23', '2026-10-25'), f('3', '모악산 웰니스 축제', '2026-04-20'), f('4', '모악산 뮤직페스티벌', '2026-06-20')], []);
  assert.equal(all.length, 4);
  assert.deepEqual(pickFestivals(all, [f('', '반딧불축제', '2017-08-26', '2017-09-03')], 'buan', '2027-09-05', 1).used.map((x) => [x.name, x.year]), [['부안반딧불축제', '2026']]);
  assert.deepEqual(names(pickFestivals(all, [], 'buan', '2027-10-24', 1).used), ['부안 반딧불 농부장터']);
});
test('진안 수박축제의 옛 이름도 합친다', () => {
  const now = mergeFestivals([f('1', '제16회 진안고원 수박축제', '2026-08-07', '2026-08-08', { region: 'jinan' })], []);
  assert.equal(pickFestivals(now, [f('', '수박축제', '2017-08-05', '2017-08-06', { region: 'jinan' })], 'jinan', '2027-08-06', 1).used.length, 1);
});
