// 화면 옮겨 다니기와 코스 지키기의 규칙. 화면과 떼어 놓아 시험하기 쉽게 한다.
// 코스가 없어도 열 수 있는 화면과, 코스가 있어야 열 수 있는 화면
const FREE = ['region', 'days', 'taste', 'browse', 'thrift', 'hotel', 'ask', 'group', 'access'], NEED = ['plan', 'spend', 'map', 'food', 'money'];
export const known = (step) => FREE.includes(step) || NEED.includes(step);
// 가려는 화면을 지금 열 수 없으면 대신 열 화면을 준다.
export const landing = (step, hasPlan) => (!known(step) ? 'region' : NEED.includes(step) && !hasPlan ? 'taste' : step);
// 이미 고른 것을 다시 눌렀는지 본다. 코스와 날짜 칸, 딸려 바뀌는 값은 보지 않는다.
const SIDE = ['plan', 'day', 'near'];
export function sameChoice(now, patch) {
  const main = Object.keys(patch).filter((k) => !SIDE.includes(k)), keys = main.length ? main : Object.keys(patch).filter((k) => k === 'near');
  return keys.length > 0 && keys.every((k) => JSON.stringify(now[k]) === JSON.stringify(patch[k]));
}
// 날짜는 2026-12-28 모양이라 글자 순서가 곧 날짜 순서다.
export const isPast = (date, today) => String(date) < today;
// 고치기 전의 코스를 담아 두었다가 되돌린다. 그 사이 새 코스를 만들었으면 되돌리지 않는다.
export const keep = (st) => ({ trip: st.trip, easy: st.easy, plan: JSON.parse(JSON.stringify(st.plan)) });
export function putBack(st, old) {
  if (!st.plan || st.trip !== old.trip || st.plan.length !== old.plan.length) return false;
  st.plan = old.plan; st.easy = old.easy;
  return true;
}
// 이용 기록(history)을 어떻게 바꿀지. 앱의 화살표로 바로 앞 화면에 가면 기록도 한 칸 되돌려, 휴대폰의 뒤로 가기와 어긋나지 않게 한다.
export const trail = (state, from, step, arrow) => (from === step ? 'stay' : !arrow ? 'push' : state?.step === from && state.from === step ? 'back' : 'replace');
