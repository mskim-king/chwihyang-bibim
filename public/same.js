// 두 자료가 같은 곳을 가리키는지 판단한다. 한 건물에 여러 가게가 있으므로 주소만 같다고 같은 곳으로 보지 않는다.
import { REGIONS } from './regions.js';
import { distanceKm } from './plan.js';

const CITIES = Object.values(REGIONS).map((r) => r.name).join('|');
const HEAD = new RegExp(`^(${CITIES})(시|군)?(?=.{3})`), TAIL = new RegExp(`(본점|직영점|(${CITIES})(본|직영)?점)$`);
export const nameKey = (s) => {
  const n = String(s || '').normalize('NFKC').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^0-9a-z가-힣]/g, '').replace(/^(주식회사|유한회사)|(주식회사|유한회사)$/g, '');
  const short = n.replace(HEAD, '').replace(TAIL, '');
  return short.length >= 2 ? short : n;
};
// 도로명과 건물번호. 없으면 번지까지 적힌 지번 주소만 쓴다.
export const roadKey = (s) => {
  const t = String(s || '').replace(/\(.*?\)/g, ''), m = t.match(/([가-힣0-9]+(?:대로|로|길))\s*(\d+(?:-\d+)?)/);
  if (m) return m[1] + m[2];
  const lot = t.match(/([가-힣0-9]+(?:읍|면|동|리|가))\s*(?:산\s*)?(\d+(?:-\d+)?)\s*$/);
  return lot ? lot[1] + lot[2] : '';
};
const phone = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d : ''; };
// "맛동순두부"와 "맛동미륵산순두부"처럼 짧은 이름의 글자가 긴 이름에 차례대로 모두 들어 있는지 본다.
export function inside(a, b) {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length < 4) return l.startsWith(s) && s.length >= 2;
  let i = 0; for (const c of l) if (c === s[i]) i++;
  return i === s.length;
}
const FOOD = ['eat', 'rest'];
export function samePlace(a, b) {
  if (a.id === b.id) return true;
  const x = nameKey(a.name), y = nameKey(b.name), at = roadKey(a.addr), here = at && at === roadKey(b.addr);
  const far = a.lat && b.lat ? distanceKm(a, b) : here ? 0 : 99;
  if (x === y) return here || far < 0.3;
  if (!here || far > 0.3) return false;
  if (phone(a.tel) && phone(a.tel) === phone(b.tel) && FOOD.includes(a.cat) && FOOD.includes(b.cat)) return true;
  return FOOD.includes(a.cat) && FOOD.includes(b.cat) && inside(x, y);
}

// 규칙으로는 알 수 없지만 주소와 카카오맵으로 같은 곳임을 확인한 이름. 맨 앞 이름을 남긴다.
const SAME = { iksan: [['맛동순두부', '원조미륵산순두부']], namwon: [['춘향골 공설시장', '남원장 / 남원공설시장 (4, 9일)'], ['광한루원', '광한루']], jeonju: [['에잇세컨즈 전주점', '에잇세컨즈 전주고사점']], gunsan: [['대장봉', '대장봉 전망대']] };
const MALL = /^(롯데|현대|신세계|NC|이마트|홈플러스|세이브존|모다)|백화점|아울렛|몰\s*\S*점$/;
const score = (s) => (s.image ? 4 : 0) + (s.tel ? 1 : 0) + (s.type === '39' ? 0.5 : s.type === '38' ? 0 : 0.3);
// 겹치는 장소는 사진과 정보가 더 많은 쪽 하나만 남긴다. 대형 쇼핑몰 안의 매장은 쇼핑몰 하나로 묶는다.
// log 에는 [지운 이름, 남긴 이름]을 적어 나중에 확인할 수 있게 한다.
export function dedupe(spots, region, log = []) {
  const flat = (s) => s.replace(/\s/g, ''), drop = new Set();
  for (const group of SAME[region] || []) {
    const [keep, ...rest] = group.map((n) => spots.find((s) => flat(s.name) === flat(n)));
    if (keep) rest.filter(Boolean).forEach((s) => { drop.add(s.id); log.push([s.name, keep.name]); });
  }
  const malls = spots.filter((s) => s.cat === 'shop' && MALL.test(s.name));
  for (const s of spots) {
    const host = s.cat === 'shop' && malls.find((m) => m.id !== s.id && flat(s.name).length > flat(m.name).length && flat(s.name).endsWith(flat(m.name)) && distanceKm(m, s) < 0.15);
    if (host) { drop.add(s.id); log.push([s.name, host.name]); }
  }
  const out = [];
  for (const s of spots.filter((x) => !drop.has(x.id)).sort((a, b) => score(b) - score(a))) {
    const old = out.find((o) => samePlace(o, s));
    if (old) { old.tel ||= s.tel; old.image ||= s.image; log.push([s.name, old.name]); } else out.push({ ...s });
  }
  return out;
}
