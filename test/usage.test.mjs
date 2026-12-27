import test, { beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { take, usageOf, limitsOf, today } from '../lib/usage.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-'));
const at = (s) => Date.parse(s);
beforeEach(() => { process.env.CACHE_DIR = fs.mkdtempSync(path.join(dir, 't')); process.env.KAKAO_DAILY_LIMIT = '3'; process.env.KAKAO_MONTHLY_LIMIT = '5'; });
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('하루 한도까지만 허용하고 한국 시간 0시에 새로 센다', () => {
  const night = at('2026-12-26T23:59:00+09:00'), next = at('2026-12-27T00:01:00+09:00');
  assert.deepEqual([1, 2, 3, 4].map(() => take('kakaoMap', night)), [true, true, true, false]);
  assert.equal(today(next), '2026-12-27'); assert.equal(take('kakaoMap', next), true);
});
test('한 달 한도도 지키고 다음 달에 새로 센다', () => {
  const d = (n) => at(`2026-12-${n}T12:00:00+09:00`);
  assert.equal([10, 10, 10, 11, 11, 11].filter((n) => take('kakaoMap', d(n))).length, 5);
  assert.equal(take('kakaoMap', d(12)), false); assert.equal(take('kakaoMap', at('2027-01-01T00:00:00+09:00')), true);
});
test('횟수가 파일에 남아 서버를 다시 켜도 이어진다', () => {
  take('kakaoMap'); take('kakaoMap');
  assert.equal(JSON.parse(fs.readFileSync(path.join(process.env.CACHE_DIR, 'usage.json'))).days.kakaoMap, 2);
  assert.equal(usageOf('kakaoMap').day, 2);
});
test('설정을 잘못 적어도 무료 최대치를 넘지 않는다', () => {
  process.env.KAKAO_DAILY_LIMIT = '99999999'; process.env.KAKAO_MONTHLY_LIMIT = 'abc';
  assert.deepEqual(limitsOf('kakaoMap'), { day: 300000, month: 2463000 });
  process.env.KAKAO_MONTHLY_LIMIT = '99999999'; assert.equal(limitsOf('kakaoMap').month + limitsOf('kakaoSearch').month + limitsOf('kakaoBlog').month + limitsOf('kakaoCar').month + limitsOf('kakaoWalk').month, 3000000);
  process.env.KAKAO_DAILY_LIMIT = '0'; assert.equal(take('kakaoMap'), false);
});
test('서비스마다 따로 세고 관광정보는 900번에서 멈춘다', () => {
  let n = 0; while (take('tour')) n++;
  assert.equal(n, 900); assert.equal(take('busStop'), true);
});
