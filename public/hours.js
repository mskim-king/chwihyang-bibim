// 쉬는 날 글을 읽어 그날 쉬는지 판단한다. 글이 애매하면 지어내지 않고 '확인 필요'로 둔다.
const WEEK = '일월화수목금토';
// 해마다 날짜가 바뀌는 쉬는 날. 설과 추석은 당일이다.
const FEAST = { '2026-09-25': '추석', '2027-02-07': '설날', '2027-09-15': '추석', '2028-01-27': '설날', '2028-10-03': '추석' };
const HOLIDAY = ['01-01', '03-01', '05-05', '06-06', '08-15', '10-03', '10-09', '12-25'], MORE = ['2027-05-13', '2028-05-02'];
// 대체공휴일. 해가 바뀌면 다음 해 것을 더한다.
const INSTEAD = ['2027-02-09', '2027-08-16', '2027-10-04', '2027-10-11', '2027-12-27', '2028-10-05'];
const day = (d) => new Date(`${d}T00:00:00Z`), text = (d) => d.toISOString().slice(0, 10), shift = (d, n) => text(new Date(day(d).getTime() + n * 86400000));
const feastOf = (d) => FEAST[d] || null, nearFeast = (d) => [-1, 0, 1].some((n) => FEAST[shift(d, n)]);
export const isHoliday = (d) => HOLIDAY.includes(d.slice(5)) || MORE.includes(d) || INSTEAD.includes(d) || nearFeast(d);

// "매주 월~수요일", "매월 첫째 / 셋째 일요일" 같은 글에서 요일과 몇째 주인지를 뽑는다.
export function weeklyOf(raw) {
  const t = raw.replace(/매월|공휴일|휴일|당일|명절일|평일|\d+월(\s*\d+일)?|\d+일/g, ' '), out = [];
  const re = /(매주)|((?:첫|둘|셋|넷|다섯)(?:째|번째)|마지막|[1-5](?=\s*(?:째|번째|주|[,·/&와과및~]\s*[1-5]\s*(?:째|번째|주|[,·/]))))|([일월화수목금토](?:\s*[~\-]\s*[일월화수목금토])?)(?=\s*요일|\s*[,·/&및와과]\s*[일월화수목금토](?:\s*[,·/&및와과~]\s*[일월화수목금토])*\s*요일|\))/g;
  let nth = [], fresh = false;
  for (const m of t.matchAll(re)) {
    if (m[1]) { nth = []; fresh = false; continue; }
    if (m[2]) { if (fresh) nth = []; fresh = false; nth.push(m[2] === '마지막' ? 9 : /\d/.test(m[2]) ? Number(m[2]) : '첫둘셋넷다'.indexOf(m[2][0]) + 1); continue; }
    const [a, b] = m[3].split(/[~\-]/).map((x) => WEEK.indexOf(x.trim()));
    for (let w = a, n = 0; n < 7; w = (w + 1) % 7, n++) { out.push({ w, nth: [...nth] }); if (b === undefined || w === b) break; }
    fresh = true;
  }
  return out;
}
// "매주 월, 화 휴무"처럼 '요일'을 빼고 적은 글에 '요일'을 붙인다.
const SHORT = /(^|매주 |[,·/] ?)([일월화수목금토](?: ?[,·/] ?[일월화수목금토])*)(?= ?(?:휴무|휴관|휴장|[,·/] ?(?:법정)?공휴일))/g;
// "12월~2월", "1월 1일~1월 3일", "1월 1일~3일" 같은 기간에 그날이 들어가는지 본다. 해를 넘는 기간도 센다.
function inSpan(t, date) {
  const md = date.slice(5), two = (v) => v.padStart(2, '0');
  return [...t.matchAll(/(\d{1,2})월(?:\s*(\d{1,2})일)?\s*[~\-]\s*(?:(\d{1,2})월(?:\s*(\d{1,2})일)?|(\d{1,2})일)/g)].some(([, m, d, n, e, same]) => {
    const a = `${two(m)}-${two(d || '1')}`, b = `${two(n || m)}-${two(e || same || '31')}`;
    return a <= b ? md >= a && md <= b : md >= a || md <= b;
  });
}
export function closedOn(raw, date) {
  const own = String(raw || '').replace(/\s+/g, ' ').trim(), t = own.replace(SHORT, '$1$2요일');
  if (!t) return { state: 'unknown' };
  const w = day(date).getUTCDay(), n = Number(date.slice(8)), week = Math.ceil(n / 7), last = shift(date, 7).slice(5, 7) !== date.slice(5, 7), why = own.slice(0, 60);
  const hit = weeklyOf(t).some((x) => x.w === w && (!x.nth.length || x.nth.includes(week) || (last && x.nth.includes(9))));
  const moves = /공휴일/.test(t) && /다음|익일|정상|제외|영업|개관|운영/.test(t);
  if (hit) return { state: moves && isHoliday(date) ? 'check' : 'closed', why };
  if (moves && /다음|익일/.test(t) && isHoliday(shift(date, -1)) && weeklyOf(t).some((x) => x.w === (w + 6) % 7)) return { state: 'check', why };
  if (feastOf(date) && /설|추석|명절|구정/.test(t) && !/제외/.test(t)) return { state: 'closed', why };
  if (nearFeast(date) && /연휴|명절/.test(t)) return { state: 'check', why };
  if (inSpan(t, date)) return { state: 'check', why }; // 그 기간에 늘 쉬는지, 요일만 바뀌는지는 글마다 달라 확인하게 한다.
  // 공휴일이나 주말에 쉰다는 글. 그날 연다거나 시간만 줄인다는 글은 뺀다.
  const opens = /제외|무휴|영업|운영|개관|개방|오픈|정상|단축|예약|평일/.test(t);
  if (!opens && /공휴일/.test(t) && !/다음|익일/.test(t) && isHoliday(date)) return { state: 'closed', why };
  if (!opens && /주말/.test(t) && (w === 0 || w === 6)) return { state: 'closed', why };
  for (const m of t.matchAll(/(\d{1,2})월\s*(\d{1,2})일/g)) if (date.slice(5) === `${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`) return { state: 'closed', why };
  if (/신정/.test(t) && date.endsWith('-01-01')) return { state: 'closed', why };
  if (/^매주\s*주말|주말\s*휴/.test(t) && (w === 0 || w === 6)) return { state: 'closed', why };
  if (/연중\s*무휴/.test(t)) return { state: 'open' };
  if (/문의|부정기|비정기|상이|유동|확인|변동/.test(t)) return { state: 'check', why };
  return { state: 'open' };
}
