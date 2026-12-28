// 알뜰 여행 안내에 쓰는 할인 정보. 공개 API 가 없어 공식 안내와 보도를 사람이 확인해 적었다.
// 해가 바뀌거나 할인율이 바뀌면 이 파일만 고치면 된다. 확인하지 못한 값은 null 로 두고 화면에서 "앱에서 확인"이라고 알린다.
import { nameKey } from './same.js';
export const CHECKED = '2026-12-27', RATE_CHECKED = '2026-12-28'; // RATE_CHECKED: 지역화폐 할인율만 다시 확인한 날

const CHAK = '지역상품권 chak', HOME = '고향사랑페이';
// 시군의 발표를 아직 찾지 못한 해. 정부 기준은 확정된 할인율이 아니므로 rate 는 비워 두어 아끼는 돈을 셈하지 않는다. 발표되면 rate 와 limit 를 적고 how 를 바꾼다.
const WAIT = (base) => `2027년 할인율 발표를 아직 확인하지 못했어요(2026년 12월 28일 기준). 정부 기준은 ${base}%지만 다를 수 있으니 앱에서 확인하세요`;
// rate: 할인·적립을 더한 비율(%). limit: 한 달 구매 한도(만 원). 해마다 다르므로 연도별로 적는다.
export const LOCAL = {
  jeonju: { name: '전주사랑상품권', app: '전주사랑상품권', 2026: { rate: 10, limit: 30 }, 2027: { rate: 11, limit: 20, how: '충전할 때 1%, 결제하면 10%를 돌려받아요' } },
  iksan: { name: '익산 다이로움', app: '익산 다이로움', 2026: { rate: 10, limit: 60 }, 2027: { rate: 13, limit: 50, how: '예산이 떨어지면 할인이 끝나요' } },
  gunsan: { name: '군산사랑상품권', app: CHAK, 2026: { rate: 10 }, 2027: { rate: 11, limit: 50, how: '2027년분은 1월 4일부터 팔아요', from: '2027-01-04' } },
  jeongeup: { name: '정읍사랑상품권', app: CHAK, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: null, how: WAIT(14) } },
  namwon: { name: '남원사랑상품권', app: CHAK, 2026: { rate: 12, how: '살 때 10% 할인, 결제하면 2%를 돌려받아요' }, 2027: { rate: 14, how: '살 때 10% 할인, 결제하면 4%를 돌려받아요' } },
  gimje: { name: '김제사랑상품권', app: HOME, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: null, how: WAIT(14) } },
  wanju: { name: '완주사랑상품권', app: CHAK, 2026: { rate: 10, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: null, how: WAIT(13) } },
  jinan: { name: '진안고원행복상품권', app: CHAK, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: null, how: WAIT(14) } },
  muju: { name: '무주사랑상품권', app: CHAK, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: 15, limit: 100, how: '살 때 바로 15%를 깎아 줘요' } },
  jangsu: { name: '장수사랑상품권', app: CHAK, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: 14 } },
  imsil: { name: '임실사랑상품권', app: CHAK, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: null, how: WAIT(14) } },
  sunchang: { name: '순창사랑상품권', app: CHAK, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: null, how: WAIT(14) } },
  gochang: { name: '고창사랑상품권', app: HOME, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: 14, limit: 70, how: '카드로 충전할 때 10% 할인, 결제하면 4%를 돌려받아요. 종이 상품권은 10%예요' } },
  buan: { name: '부안사랑상품권', app: HOME, 2026: { rate: 12, how: '2026년 11월 전북도 발표 기준이에요' }, 2027: { rate: null, how: WAIT(14) } },
};
export function localOf(region, date) {
  const x = LOCAL[region], y = x[date.slice(0, 4)];
  return { name: x.name, app: x.app, rate: null, limit: null, how: '', ...(y || {}), closed: Boolean(y?.from && date < y.from) };
}

// 디지털 온누리상품권. 2027년부터 살 때 5% 할인에 쓴 곳에 따라 더 돌려준다.
export function onnuriOf(date) {
  if (date < '2027-01-01') return { market: 10, street: 10, how: '12월 31일까지 살 때 10%를 깎아 주는 특별할인 중이에요' };
  return { market: 10, street: 8, how: '살 때 5% 할인받고, 결제하면 전통시장은 5%, 골목 가게는 3%를 더 돌려받아요. 설과 추석에는 전통시장 혜택이 15%까지 올라요' };
}

// 전북투어패스 통합이용권. 처음 들어간 시각부터 시간을 센다.
export const PASS = [{ hours: 24, price: 5900 }, { hours: 48, price: 12900 }, { hours: 72, price: 18500 }];
export const PASS_MORE = {
  jeonju: '전주한옥마을권 5,900원',
  gunsan: '군산 시간여행권 13,900원',
  namwon: '남원춘향여행권 4,900원, 광한루원만 가면 단독권 800원(정가 4,000원)',
  muju: '무주반디여행권(36시간)',
};
// 통합이용권으로 들어가는 곳. [이름, 어른 입장료, 관광공사 자료에서 쓰는 다른 이름...]. 입장료는 투어패스 누리집에 단독권 정가가 있는 곳만 적었다.
export const PASS_SPOTS = {
  jeonju: [['경기전', 3000, '전주 경기전'], ['전주동물원'], ['전주자연생태관', 0, '전주자연생태박물관'], ['완판본문화관'], ['전북특별자치도어린이창의체험관', 0, '전북어린이창의체험관', '전라북도어린이창의체험관'], ['전주디지털독립영화관'], ['러쉬실내카트장'], ['한옥카트장'], ['전북특별자치도관광기념품100선관', 0, '전북특별자치도 관광기념품 100선 판매관'], ['아몽아트'], ['닥터곽갤러리'], ['JJ공예사랑']],
  iksan: [['익산보석박물관', 0, '보석박물관'], ['익산교도소세트장', 0, '교도소세트장', '익산 교도소 세트장', '성당포구 교도소세트장'], ['왕궁포레스트']],
  gunsan: [['군산근대역사박물관'], ['군산근대미술관', 0, '구 일본제18은행 군산지점'], ['군산근대건축관', 0, '구 조선은행 군산지점', '근대건축관 (구)조선은행군산지점'], ['군산진포해양테마공원', 0, '진포해양테마공원'], ['군산3.1운동100주년기념관', 0, '3.1운동100주년기념관', '군산3.1운동기념관'], ['채만식문학관'], ['군산금강미래체험관', 0, '금강미래체험관', '금강철새조망대']],
  jeongeup: [['국립전북기상과학관', 0, '정읍기상과학관'], ['정읍칠보물테마유원지', 0, '칠보물테마유원지'], ['이화곤충공방']],
  namwon: [['광한루원', 4000, '광한루', '남원 광한루원'], ['남원시천문과학관', 0, '남원항공우주천문대', '남원천문과학관'], ['백두대간생태교육장전시관', 0, '백두대간생태교육장', '백두대간생태교육장체험관'], ['수지미술관'], ['지리산허브밸리', 0, '남원지리산허브밸리'], ['남원춘향VR체험관', 0, '춘향VR체험관']],
  gimje: [['김제 벽골제', 0, '벽골제', '벽골제관광지'], ['벽골제 짚풀공방'], ['벽골제 목공방'], ['벽골제 공예체험장'], ['벽골제 창작스튜디오'], ['팔봉도예공방', 0, '팔봉도예']],
  wanju: [['대한민국술테마박물관'], ['고산자연휴양림'], ['완주민들레동산힐링센터'], ['드림뜰힐링팜']],
  jinan: [['진안고원치유숲', 0, '진안고원 치유의숲']],
  muju: [['무주반디랜드 곤충박물관', 0, '반디랜드', '무주반디랜드', '반디랜드 곤충박물관'], ['무주반디랜드 천문과학관', 0, '반디별천문과학관', '반디랜드 천문과학관'], ['무주머루와인동굴', 2000, '머루와인동굴'], ['무주태권도원', 0, '태권도원'], ['무주목재문화체험장', 0, '목재문화체험장']],
  jangsu: [['방화동목재문화체험장', 0, '장수목재문화체험장']],
  imsil: [['옥정호 붕어섬생태공원', 4000, '붕어섬', '옥정호 출렁다리', '옥정호 출렁다리 및 붕어섬생태공원', '붕어섬생태공원', '옥정호 붕어섬 생태공원'], ['전북특별자치도119안전체험관', 0, '전북119안전체험관', '전라북도119안전체험관'], ['전북특별자치도종합사격장', 0, '전북종합사격장', '전라북도종합사격장']],
  sunchang: [['강천산군립공원', 0, '강천산', '강천산군립공원(순창)', '순창 강천산군립공원'], ['순창건강장수체험과학관', 0, '건강장수체험과학관'], ['순창발효소스토굴', 0, '발효소스토굴'], ['순창발효테마파크 홍메관', 0, '순창발효테마파크']],
  gochang: [['고창읍성', 0, '고창읍성(모양성)'], ['고창 고인돌박물관', 3000, '고인돌박물관', '고창고인돌박물관', '고창 세계유산 고인돌박물관']],
  buan: [['부안청자박물관'], ['부안누에타운', 0, '누에타운'], ['줄포만갯벌생태공원', 0, '부안줄포만갯벌생태공원', '줄포만 갯벌생태공원'], ['부안신재생에너지테마파크', 0, '신재생에너지테마파크'], ['금구원야외조각미술관', 0, '금구원조각공원', '금구원조각미술관'], ['부안청림천문대', 0, '청림천문대'], ['새만금메타버스체험관']],
};
const passKeys = Object.fromEntries(Object.entries(PASS_SPOTS).map(([r, list]) => [r, new Map(list.flatMap((x) => [x[0], ...x.slice(2)].map((n) => [nameKey(n), x])))]));
export function passOf(region, spot) {
  const x = passKeys[region]?.get(nameKey(spot.name));
  return x ? { name: x[0], fee: x[1] || null } : null;
}
// 일정에서 투어패스로 들어가는 곳을 세고, 정가를 아는 곳만으로도 이득인지 본다. 같은 시설은 한 번만 쓸 수 있다.
export function passAdvice(days, regionOfDay) {
  const hit = new Map();
  days.forEach((day, d) => day.forEach((x) => { const p = passOf(regionOfDay(d), x.spot); if (p) hit.set(p.name, p); }));
  const list = [...hit.values()], pass = PASS[Math.min(days.length, 3) - 1], known = list.reduce((a, p) => a + (p.fee || 0), 0), blank = list.filter((p) => !p.fee).length;
  return { list, pass, known, blank, verdict: known > pass.price ? 'buy' : !list.length ? 'none' : blank ? 'check' : 'skip' };
}

// 지역화폐로 냈을 때 아끼는 돈. 가맹점 목록에 있는 곳만 센다.
export const saving = (rate, amounts) => (rate ? Math.floor(amounts.reduce((a, b) => a + b, 0) * rate / 1000) * 10 : 0);

export const TOUR_CARD = ['gimje', 'namwon', 'gochang', 'muju', 'sunchang', 'imsil'];
// 관광주민증은 새 서비스로 옮기느라 2027년 1월 6일 저녁부터 8일쯤까지 멈춘다.
export const cardPaused = (date) => date >= '2027-01-06' && date <= '2027-01-08';
// 여행비 일부를 지역화폐로 돌려주는 사업. year 는 조건을 확인한 해. 다음 해 모집이 발표되면 여기만 고친다.
export const REFUND = {
  gochang: { name: '고창반띵여행', year: 2026, rate: 50, max: 100000, young: { rate: 70, max: 140000 }, sights: 2, use: '고창 가맹점과 온라인 고창마켓', where: '고창군 누리집' },
};
// 숙박 할인. on 은 지금 쓸 수 있는 달(없으면 새 일정이 나와야 한다).
export const STAY_DEALS = [
  { name: '숙박세일 페스타', text: '여행 예약 앱에서 할인권을 받아요. 2026년에는 1박 2만~3만 원, 2박 이상 5만~7만 원을 깎아 줬어요. 봄, 여름, 가을에 나왔고 2027년 일정은 아직 확인되지 않았어요.', link: 'https://ktostay.visitkorea.or.kr', label: '할인권 일정 보기' },
  { name: '농촌공감여행', text: '농촌체험마을에서 자면 20%, 월~목요일에는 최대 50%를 깎아 줬어요(한 사람 2만 원까지). 2026년에는 4월부터 11월까지 했고 2027년 일정은 아직 확인되지 않았어요.' },
  { name: '부안, 하루 더 살아보기', only: 'buan', text: '2026년 봄에는 부안사랑인 회원이 부안에서 자면 1박 최대 7만 원, 2박 이상 최대 17만 원을 돌려줬어요. 다시 하는지 부안군 누리집에서 확인하세요.' },
];
export const LINKS = { pass: 'https://www.jbtourpass.kr', love: 'https://lovecard.jb.go.kr', card: 'https://korean.visitkorea.or.kr/dgtourcard/' };
