// 화면과 서버가 함께 쓰는 지역 정보.
// codes: 법정동 시군구 코드(뒤 3자리). featured: 대표 볼거리를 먼저 추천할 때만 쓴다.
// near: 셋째 날에 갈 수 있는 옆 시군. 가까운 순서로 적었다.
export const SIDO = '52';
export const REGIONS = {
  jeonju: {
    name: '전주', city: '전주시', line: '맛과 한옥의 도시', codes: ['110', '111', '113'],
    center: [35.8151, 127.15], box: [35.71, 35.91, 127.0, 127.25],
    featured: ['경기전', '전주한옥마을', '전동성당', '오목대', '덕진공원'],
    eatText: '전주비빔밥, 콩나물국밥', seeText: '경기전, 전주한옥마을',
    market: '남부시장', buy: ['한지 부채', '초코파이', '모주'],
    near: ['iksan', 'wanju', 'gimje', 'imsil', 'gunsan'],
  },
  iksan: {
    name: '익산', city: '익산시', line: '백제를 걷는 하루', codes: ['140'],
    center: [35.9483, 126.9577], box: [35.85, 36.16, 126.84, 127.16],
    featured: ['미륵사지', '왕궁리', '보석박물관', '아가페정원'],
    eatText: '황등비빔밥, 고구마 간식', seeText: '미륵사지, 왕궁리 유적',
    market: '북부시장', buy: ['고구마', '보석 공예품', '마'],
    near: ['jeonju', 'gunsan', 'wanju', 'gimje'],
  },
  gunsan: {
    name: '군산', city: '군산시', line: '시간이 멈춘 항구', codes: ['130'],
    center: [35.9869, 126.711], box: [35.65, 36.13, 125.9, 126.95],
    featured: ['경암동', '근대역사박물관', '신흥동', '은파호수공원', '선유도'],
    eatText: '짬뽕, 단팥빵', seeText: '경암동 철길마을, 선유도',
    market: '공설시장', buy: ['단팥빵', '박대', '김'],
    near: ['iksan', 'gimje', 'buan', 'jeonju'],
  },
  jeongeup: {
    name: '정읍', city: '정읍시', line: '쌍화차 향 가득한 단풍의 도시', codes: ['180'],
    center: [35.5699, 126.856], box: [35.42, 35.77, 126.66, 127.12],
    featured: ['내장산', '무성서원', '정읍사', '구절초'],
    eatText: '쌍화차, 한우', seeText: '내장산, 무성서원',
    market: '샘고을시장', buy: ['쌍화차', '귀리', '한우'],
    near: ['gochang', 'buan', 'gimje', 'sunchang', 'imsil'],
  },
  namwon: {
    name: '남원', city: '남원시', line: '춘향과 지리산의 고장', codes: ['190'],
    center: [35.4164, 127.3905], box: [35.26, 35.62, 127.18, 127.7],
    featured: ['광한루', '지리산', '춘향테마파크', '실상사'],
    eatText: '추어탕, 흑돼지', seeText: '광한루원, 지리산 뱀사골',
    market: '공설시장', buy: ['목기', '김부각', '추어탕'],
    near: ['imsil', 'sunchang', 'jangsu'],
  },
  gimje: {
    name: '김제', city: '김제시', line: '하늘과 땅이 만나는 지평선', codes: ['210'],
    center: [35.8036, 126.8809], box: [35.66, 35.95, 126.58, 127.12],
    featured: ['벽골제', '금산사', '망해사'],
    eatText: '쌀밥, 한우', seeText: '벽골제, 금산사',
    market: '전통시장', buy: ['지평선쌀', '한우', '파프리카'],
    near: ['jeonju', 'iksan', 'gunsan', 'buan', 'jeongeup', 'wanju'],
  },
  wanju: {
    name: '완주', city: '완주군', line: '산골 로컬푸드의 고장', codes: ['710'],
    center: [35.9048, 127.162], box: [35.58, 36.17, 126.96, 127.48],
    featured: ['삼례문화예술촌', '대둔산', '송광사', '위봉'],
    eatText: '순두부찌개, 로컬푸드', seeText: '삼례문화예술촌, 대둔산',
    market: '봉동생강골시장', buy: ['곶감', '생강', '딸기'],
    near: ['jeonju', 'iksan', 'jinan', 'gimje', 'imsil'],
  },
  jinan: {
    name: '진안', city: '진안군', line: '마이산이 솟은 고원', codes: ['720'],
    center: [35.7917, 127.4249], box: [35.58, 36.02, 127.22, 127.65],
    featured: ['마이산', '탑사', '운일암반일암', '용담호'],
    eatText: '산채비빔밥, 홍삼 요리', seeText: '마이산, 운일암반일암',
    market: '고원시장', buy: ['홍삼', '인삼', '표고버섯'],
    near: ['jangsu', 'muju', 'wanju', 'imsil'],
  },
  muju: {
    name: '무주', city: '무주군', line: '반딧불이가 사는 산골', codes: ['730'],
    center: [36.0068, 127.6608], box: [35.78, 36.12, 127.45, 127.95],
    featured: ['덕유산', '반디랜드', '태권도원', '라제통문', '적상산'],
    eatText: '어죽, 산채정식', seeText: '덕유산 향적봉, 반디랜드',
    market: '반딧불장터', buy: ['머루와인', '천마', '사과'],
    near: ['jinan', 'jangsu'],
  },
  jangsu: {
    name: '장수', city: '장수군', line: '사과와 한우가 자라는 고원', codes: ['740'],
    center: [35.6473, 127.5212], box: [35.45, 35.88, 127.36, 127.75],
    featured: ['논개', '의암', '장안산', '뜬봉샘', '방화동'],
    eatText: '한우, 오미자차', seeText: '의암공원, 장안산',
    market: '장수시장', buy: ['사과', '한우', '오미자'],
    near: ['jinan', 'muju', 'namwon', 'imsil'],
  },
  imsil: {
    name: '임실', city: '임실군', line: '치즈가 익어 가는 마을', codes: ['750'],
    center: [35.6178, 127.289], box: [35.42, 35.78, 126.97, 127.5],
    featured: ['임실치즈테마파크', '옥정호', '붕어섬', '국사봉'],
    eatText: '치즈 피자, 다슬기탕', seeText: '임실치즈테마파크, 옥정호 출렁다리',
    market: '임실시장', buy: ['치즈', '요구르트', '고추'],
    near: ['jeonju', 'wanju', 'jinan', 'jangsu', 'namwon', 'sunchang', 'jeongeup'],
  },
  sunchang: {
    name: '순창', city: '순창군', line: '장맛이 깊어지는 고장', codes: ['770'],
    center: [35.3744, 127.1375], box: [35.23, 35.58, 126.87, 127.32],
    featured: ['강천산', '고추장', '채계산', '용궐산'],
    eatText: '순대, 한정식', seeText: '강천산, 고추장민속마을',
    market: '순창시장', buy: ['고추장', '된장', '장아찌'],
    near: ['imsil', 'namwon', 'jeongeup'],
  },
  gochang: {
    name: '고창', city: '고창군', line: '고인돌과 청보리의 들녘', codes: ['790'],
    center: [35.4358, 126.702], box: [35.28, 35.63, 126.33, 126.82],
    featured: ['고창읍성', '선운사', '고인돌', '학원농장', '운곡'],
    eatText: '풍천장어, 바지락', seeText: '고창읍성, 선운사',
    market: '고창전통시장', buy: ['복분자', '땅콩', '천일염'],
    near: ['jeongeup', 'buan'],
  },
  buan: {
    name: '부안', city: '부안군', line: '바다와 산이 만나는 변산', codes: ['800'],
    center: [35.7316, 126.7334], box: [35.45, 35.87, 126.0, 126.85],
    featured: ['채석강', '내소사', '변산', '곰소', '직소폭포'],
    eatText: '백합죽, 바지락죽', seeText: '채석강, 내소사',
    market: '부안상설시장', buy: ['곰소젓갈', '천일염', '오디'],
    near: ['gochang', 'jeongeup', 'gimje', 'gunsan'],
  },
};
// 저장한 가맹점·주차장 자료가 지금 지역 목록으로 만든 것인지 확인하는 표시
export const REGION_SET = Object.keys(REGIONS).join(',');
export const CATS = {
  eat: { name: '먹기', tint: '#FDE4DC', ink: '#D9381E', weight: 3 },
  see: { name: '구경하기', tint: '#DDEFE7', ink: '#2A6F5B', weight: 0.7 },
  act: { name: '체험하기', tint: '#E3E9F5', ink: '#2B4A8B', weight: 1.5 },
  shop: { name: '장보기', tint: '#F3E3DA', ink: '#8C4A2C', weight: 2 },
  rest: { name: '쉬어 가기', tint: '#FFF0C6', ink: '#9A6200', weight: 1 },
};
export const inRegion = (r, lat, lng) => lat >= r.box[0] && lat <= r.box[1] && lng >= r.box[2] && lng <= r.box[3];
