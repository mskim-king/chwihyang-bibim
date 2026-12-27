// 지역화폐 충전액, 남은 돈 쓸 곳, 고명 도장, 여행비 환급 계산. 화면과 떼어 놓아 시험하기 쉽게 한다.
import { saving } from './deals.js';

// 지역화폐를 낼 수 있는 종류의 가게인지. 음식점(39)과 상점(38)만 보고, 가게마다 다른 시장과 상점가는 뺀다.
const MARKET = /시장|상점가|아케이드/;
export const isMarket = (p) => MARKET.test(p.name);
export const isShop = (p, cat) => (p.type ? ['38', '39'].includes(String(p.type)) : ['eat', 'shop'].includes(cat)) && !isMarket(p);

// 시군별로 미리 충전할 돈. 가맹점 목록에 있는 곳의 예산만 더하고, 남지 않게 천 원 아래는 버린다.
export function charges(days, { regionOf, cash, usable, info }) {
  const by = new Map();
  days.forEach((day, d) => {
    const region = regionOf(d), x = by.get(region) || by.set(region, { region, d, stops: [], sum: 0 }).get(region);
    day.forEach((stop) => { if (!stop.spot.desk && usable(stop.spot)) { const won = cash(d, stop.cat); x.stops.push({ name: stop.spot.name, won }); x.sum += won; } });
  });
  return [...by.values()].map((x) => {
    const lo = info(x.region, x.d), whole = Math.floor(x.sum / 1000) * 1000, cap = lo.limit ? lo.limit * 10000 : Infinity, load = Math.min(whole, cap);
    return { ...x, lo, load, over: whole > cap, saved: lo.closed ? 0 : saving(lo.rate, [load]) };
  });
}

// 남은 돈을 쓸 곳. 마지막 장소에서 역이나 터미널로 가는 길에 덜 돌아가는 곳부터. 적게 남았으면 상점을 앞에 둔다.
export function onTheWay(list, from, to, km, won) {
  const extra = (x) => (from ? km(from, x) : 0) + (to ? km(x, to) - (from ? km(from, to) : 0) : 0);
  return list.map((x) => ({ x, away: Math.max(0, extra(x)), near: from ? km(from, x) : null }))
    .sort((a, b) => (won && won < 10000 ? (b.x.cat === 'shop') - (a.x.cat === 'shop') : 0) || a.away - b.away);
}

// 여행비 환급 어림. 하루 예산에는 숙박비와 교통비가 없어 실제보다 적게 나올 수 있다.
export const refundOf = (r, spend, young = false) => Math.min(Math.floor(spend * (young ? r.young.rate : r.rate) / 100 / 1000) * 1000, young ? r.young.max : r.max);

// 고명 도장. 시군마다 하나, 여섯 개가 모이면 한 그릇이다. 휴대폰에만 적는다.
const KEY = 'chwihyang-bibim-stamps';
export const FULL = 6;
export function stamps() { try { const x = JSON.parse(localStorage.getItem(KEY)); return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; } catch { return {}; } }
export function stamp(region, date) { const x = stamps(); if (x[region]) delete x[region]; else x[region] = date; try { localStorage.setItem(KEY, JSON.stringify(x)); } catch {} return x; }
