import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { known, landing, sameChoice, isPast, keep, putBack, trail } from '../public/flow.js';

test('앱에 있는 모든 화면은 새로고침해도 이어서 열린다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const steps = [...app.match(/const VIEWS = \{(.*?)\};/)[1].matchAll(/(\w+): \w+View/g)].map((m) => m[1]);
  assert.ok(steps.length >= 14);
  for (const s of steps) { assert.ok(known(s), s); assert.equal(landing(s, true), s); }
});
test('코스가 없으면 코스가 있어야 하는 화면 대신 취향 고르기를 연다', () => {
  for (const s of ['plan', 'spend', 'map', 'food', 'money']) assert.equal(landing(s, false), 'taste');
  for (const s of ['region', 'days', 'browse', 'hotel', 'access']) assert.equal(landing(s, false), s);
  assert.equal(landing('hack', true), 'region'); assert.equal(landing(undefined, false), 'region');
});
test('이미 고른 것을 다시 누르면 같은 선택으로 본다', () => {
  const st = { region: 'jeonju', near: 'gunsan', stay: 2, like: ['eat', 'see'], easy: false };
  assert.ok(sameChoice(st, { stay: 2 })); assert.ok(!sameChoice(st, { stay: 3 }));
  assert.ok(sameChoice(st, { region: 'jeonju', near: 'iksan' })); assert.ok(!sameChoice(st, { region: 'iksan', near: 'jeonju' }));
  assert.ok(sameChoice(st, { near: 'gunsan' })); assert.ok(!sameChoice(st, { near: 'iksan' }));
  assert.ok(!sameChoice(st, { like: ['see', 'eat'] })); assert.ok(!sameChoice(st, { easy: true }));
});
test('오늘은 지난 날이 아니다', () => {
  assert.ok(isPast('2026-12-27', '2026-12-28')); assert.ok(!isPast('2026-12-28', '2026-12-28')); assert.ok(!isPast('2027-01-01', '2026-12-31'));
});
test('고친 코스를 되돌리고, 새 코스를 만든 뒤에는 되돌리지 않는다', () => {
  const st = { trip: 'a1b2', easy: false, plan: [[{ spot: { name: '가' } }, { spot: { name: '나' } }]] }, old = keep(st);
  st.plan[0].splice(0, 1); st.plan[0][0].spot.name = '다';
  assert.ok(putBack(st, old)); assert.deepEqual(st.plan[0].map((x) => x.spot.name), ['가', '나']);
  assert.equal(putBack({ ...st, trip: 'z9y8' }, old), false); assert.equal(putBack({ ...st, plan: null }, old), false);
});
test('화살표로 앞 화면에 가면 기록도 되돌리고, 새 화면은 기록에 더한다', () => {
  assert.equal(trail({ step: 'days', from: 'region' }, 'days', 'taste', false), 'push');
  assert.equal(trail({ step: 'taste', from: 'days' }, 'taste', 'days', true), 'back');
  assert.equal(trail({ step: 'plan', from: 'ask' }, 'plan', 'taste', true), 'replace');
  assert.equal(trail(null, 'plan', 'taste', true), 'replace'); assert.equal(trail(null, 'plan', 'plan', false), 'stay');
});
