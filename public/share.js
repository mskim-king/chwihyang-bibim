// 코스를 주소 하나로 주고받기. 서버에 저장하지 않고 주소 안에 담는다.
import { REGIONS, CATS } from './regions.js';
const K = Object.keys(CATS), DATE = /^20\d\d-\d\d-\d\d$/;
const word = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n) : '');
const num = (v, a, b) => (typeof v === 'number' && v > a && v < b ? Math.round(v * 1e5) / 1e5 : null);
export function pack(st) {
  const days = st.plan.map((day) => day.map(({ cat, spot: s }) => (/^\d+$/.test(s.id) ? [s.id, K.indexOf(cat)] : [word(s.name, 40), K.indexOf(cat), num(s.lat, 34, 37), num(s.lng, 125, 129), word(s.addr, 60), word(s.desk, 20), word(s.tel, 20)])));
  const bytes = new TextEncoder().encode(JSON.stringify([1, st.region, st.stay, st.near, st.date, st.budget, st.like.map((k) => K.indexOf(k)), st.easy ? 1 : 0, days]));
  let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// 받은 주소는 믿지 않고 항목마다 검사한다. 이상하면 null.
export function unpack(code) {
  try {
    const bin = atob(String(code).replace(/-/g, '+').replace(/_/g, '/')), [v, region, stay, near, date, budget, like, easy, days] = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    if (v !== 1 || !Object.hasOwn(REGIONS, region) || !Object.hasOwn(REGIONS, near) || ![1, 2, 3].includes(stay) || !DATE.test(date) || Number.isNaN(Date.parse(date)) || !Array.isArray(days) || days.length !== stay) return null;
    const plan = days.map((d) => (Array.isArray(d) ? d : []).slice(0, 12).map((x) => {
      if (!Array.isArray(x) || !K[x[1]] || typeof x[0] !== 'string') return null;
      if (/^\d{1,12}$/.test(x[0])) return { cat: K[x[1]], id: x[0] };
      const name = word(x[0], 40); return name ? { cat: K[x[1]], spot: { id: `got-${Math.random().toString(36).slice(2, 10)}`, name, cat: K[x[1]], lat: num(x[2], 34, 37), lng: num(x[3], 125, 129), addr: word(x[4], 60), ...(word(x[5], 20) ? { desk: word(x[5], 20) } : {}), tel: /^[\d-]{7,20}$/.test(x[6] || '') ? x[6] : '', image: '', custom: true } } : null;
    }).filter(Boolean));
    return plan.some((d) => d.length) ? { region, stay, near, date, budget: Number.isInteger(budget) && budget >= 10000 && budget <= 2000000 ? budget : 50000, like: (Array.isArray(like) ? like : []).map((i) => K[i]).filter(Boolean), easy: easy === 1, days: plan } : null;
  } catch { return null; }
}

// 코스를 그림 한 장으로 그린다.
export async function poster({ title, sub, days, foot }) {
  await document.fonts?.ready;
  const W = 1080, rows = days.reduce((n, d) => n + d.stops.length, 0), H = 330 + days.length * 96 + rows * 104 + 110, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), box = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); };
  const fit = (t, max) => { let s = t; while (g.measureText(s).width > max && s.length > 2) s = s.slice(0, -2) + '…'; return s; };
  g.fillStyle = '#BFE0D6'; g.fillRect(0, 0, W, H); box(40, 250, W - 80, H - 290, 44, '#FFFFFF');
  g.fillStyle = '#1D2A44'; g.font = "400 78px 'Yeon Sung', sans-serif"; g.fillText(fit(title, W - 120), 60, 130);
  g.font = "500 34px 'Noto Sans KR', sans-serif"; g.fillText(fit(sub, W - 120), 62, 200);
  let y = 330;
  for (const d of days) {
    g.fillStyle = '#D9381E'; g.font = "700 40px 'Noto Sans KR', sans-serif"; g.fillText(d.name, 84, y); y += 66;
    for (const x of d.stops) {
      box(84, y - 34, 14, 62, 7, CATS[x.cat].ink); g.fillStyle = '#4A5670'; g.font = "500 32px 'Noto Sans KR', sans-serif"; g.fillText(x.time, 122, y + 10);
      g.fillStyle = '#1D2A44'; g.font = "700 40px 'Noto Sans KR', sans-serif"; g.fillText(fit(x.name, W - 420), 240, y + 12);
      g.fillStyle = '#4A5670'; g.font = "500 28px 'Noto Sans KR', sans-serif"; g.textAlign = 'right'; g.fillText(x.desk ? '대여소' : CATS[x.cat].name, W - 84, y + 10); g.textAlign = 'left'; y += 104;
    }
    y += 30;
  }
  g.fillStyle = '#4A5670'; g.font = "500 28px 'Noto Sans KR', sans-serif"; g.fillText(foot, 84, H - 76);
  return c.toDataURL('image/png');
}
