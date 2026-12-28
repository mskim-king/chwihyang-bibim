// 쉬는 날 글 읽기. 쉬는 곳을 여는 곳으로 알려 주면 이용자가 헛걸음하므로 따로 자세히 시험한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedOn, isHoliday } from '../public/hours.js';

const check = (raw, date, ...want) => { const got = closedOn(raw, date).state; assert.ok(want.includes(got), `"${raw}" ${date}: ${want.join(' 또는 ')} 이어야 하는데 ${got}`); };

test('요일과 몇째 주를 여러 가지로 적어도 읽는다', () => {
  for (const [raw, date, want] of [
    ['월요일', '2027-01-04', 'closed'], ['월요일 휴무', '2027-01-04', 'closed'], ['화요일 정기휴무', '2027-01-05', 'closed'],
    ['매주 월요일~화요일', '2027-01-05', 'closed'], ['매주 월요일~화요일', '2027-01-06', 'open'],
    ['매월 둘째, 넷째 월요일', '2027-01-11', 'closed'], ['매월 둘째, 넷째 월요일', '2027-01-18', 'open'], ['매월 둘째, 넷째 월요일', '2027-01-25', 'closed'],
    ['첫째주, 셋째주 화요일', '2027-01-05', 'closed'], ['첫째주, 셋째주 화요일', '2027-01-12', 'open'],
    ['매달 1, 3주 일요일', '2027-01-03', 'closed'], ['매달 1, 3주 일요일', '2027-01-10', 'open'],
    ['매월 마지막 주 수요일', '2027-01-27', 'closed'], ['매월 마지막 주 수요일', '2027-01-20', 'open'],
  ]) check(raw, date, want);
});
test('명절: 당일에만 쉬는 곳과 연휴에 쉬는 곳을 나눈다', () => {
  check('연중무휴 (단, 설날·추석 당일 휴무)', '2027-02-07', 'closed');
  check('연중무휴 (단, 설날·추석 당일 휴무)', '2027-02-10', 'open');
  check('설, 추석 연휴', '2027-02-08', 'check', 'closed');
  check('매주 월요일 휴무, 명절 당일', '2027-01-04', 'closed');
});
test('쉬는 날이 없으면 연다고 하고, 글이 없으면 모른다고 한다', () => {
  check('없음', '2027-01-03', 'open'); check('연중무휴', '2027-01-03', 'open');
  for (const raw of ['', '   ', null, undefined]) check(raw, '2027-01-03', 'unknown');
});
test('공휴일 휴무는 공휴일에만 쉰다', () => {
  for (const raw of ['공휴일 휴무', '매주 일요일, 법정공휴일', '토,일,공휴일']) { check(raw, '2027-03-01', 'closed'); check(raw, '2027-03-02', 'open'); }
});
test('주말, 공휴일이라고 적힌 곳은 토요일과 일요일에 쉰다', () => {
  check('주말, 공휴일', '2027-01-02', 'closed'); check('주말, 공휴일', '2027-01-03', 'closed'); check('주말, 공휴일', '2027-01-04', 'open');
});
test('"요일"을 빼고 적은 글도 읽는다', () => {
  check('매주 월, 화 휴무', '2027-01-04', 'closed'); check('매주 월, 화 휴무', '2027-01-05', 'closed'); check('매주 월, 화 휴무', '2027-01-06', 'open');
  check('월 휴무', '2027-01-04', 'closed');
});
test('쉬는 기간의 가운데 날도 연다고 하지 않는다', () => {
  check('1월 1일~1월 3일', '2027-01-02', 'closed', 'check'); check('1월 1일~1월 3일', '2027-01-05', 'open');
  for (const raw of ['12월~2월 휴무', '동절기(12월~2월) 휴장']) { check(raw, '2027-01-05', 'closed', 'check'); check(raw, '2027-05-04', 'open'); }
});
test('그날 연다거나 시간만 줄인다는 글을 쉰다고 하지 않는다', () => {
  for (const raw of ['연중무휴 (공휴일 단축 운영)', '평일 휴무 (주말, 공휴일만 개방)', '공휴일 정상 영업', '주말 예약제']) for (const d of ['2027-03-01', '2027-01-02']) assert.notEqual(closedOn(raw, d).state, 'closed', `${raw} ${d}`);
});
test('쉬는 이유는 등록된 글 그대로 보여 준다', () => { assert.equal(closedOn('매주 월, 화 휴무', '2027-01-04').why, '매주 월, 화 휴무'); check('1월 1일~3일', '2027-01-02', 'check'); });
test('2027년 대체공휴일을 안다', () => {
  // 설 연휴, 광복절, 개천절, 한글날, 성탄절의 대체공휴일
  for (const d of ['2027-02-09', '2027-08-16', '2027-10-04', '2027-10-11', '2027-12-27']) assert.ok(isHoliday(d), d);
  check('매주 월요일 (공휴일인 경우 정상 운영)', '2027-08-16', 'check', 'open');
});
