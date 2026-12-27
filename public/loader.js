// 기다리는 동안 보여 주는 비빔밥. 고명 여섯 가지의 색이 차례로 바뀐다. 색과 움직임은 style.css 에 있다.
export const DISH = ['#D9381E', '#F08A3C', '#FFC531', '#4E9A6A', '#8C5A3C', '#A8D08D'];
const wedge = (i) => { const a = (i * 60 - 90) * Math.PI / 180, b = a + Math.PI / 3 - 0.09, p = (r, t) => `${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`; return `<path class="dish t${i}" d="M${p(14, a + 0.1)} L${p(33, a)} A33 33 0 0 1 ${p(33, b)} L${p(14, b - 0.1)} Z"/>`; };
export const BOWL = `<svg class="bowl" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#1D2A44"/><circle cx="50" cy="50" r="42" fill="#33415E"/><circle cx="50" cy="50" r="38" fill="#FFF8E8"/>${[0, 1, 2, 3, 4, 5].map(wedge).join('')}<circle cx="50" cy="50" r="13" fill="#fff"/><circle class="yolk" cx="50" cy="50" r="8" fill="#FFC531"/></svg>`;
// 도장을 모은 만큼 고명이 찬 그릇. 움직이지 않는다.
export const filled = (n) => BOWL.replace('class="bowl"', 'class="bowl still"').replace(/class="dish t(\d)"/g, (m, i) => `class="dish" fill="${Number(i) < n ? DISH[i] : '#E3EAE7'}"`);
export function bowl(text, big = false) {
  const el = document.createElement('div');
  el.className = `load${big ? ' big' : ''}`; el.setAttribute('role', 'status');
  el.innerHTML = BOWL; // 앱에 들어 있는 고정 그림만 넣는다.
  el.append(Object.assign(document.createElement('span'), { textContent: text }));
  return el;
}
// 화면 전체를 덮는 기다림. 단계가 바뀌면 글만 바꾼다. 다시 부르면 이어서 쓰고, 빈 글이면 닫는다.
let cover = null;
export function busy(text, sub = '') {
  if (!text) { cover?.remove(); cover = null; return; }
  if (!cover) { cover = document.createElement('div'); cover.className = 'cover'; cover.append(bowl(text, true), document.createElement('p')); document.body.append(cover); }
  cover.querySelector('span').textContent = text; if (sub) cover.querySelector('p').textContent = sub;
}
