// 화면과 서버가 함께 쓰는 지역 정보.
// codes: 법정동 시군구 코드(뒤 3자리). featured: 대표 볼거리를 먼저 추천할 때만 쓴다.
export const SIDO = '52';
export const REGIONS = {
  jeonju: {
    name: '전주', city: '전주시', line: '맛과 한옥의 도시', codes: ['110', '111', '113'],
    center: [35.8151, 127.15], box: [35.71, 35.91, 127.0, 127.25],
    featured: ['경기전', '전주한옥마을', '전동성당', '오목대', '덕진공원'],
    eatText: '전주비빔밥, 콩나물국밥', seeText: '경기전, 전주한옥마을',
    market: '남부시장', buy: ['한지 부채', '초코파이', '모주'],
  },
  iksan: {
    name: '익산', city: '익산시', line: '백제를 걷는 하루', codes: ['140'],
    center: [35.9483, 126.9577], box: [35.85, 36.16, 126.84, 127.16],
    featured: ['미륵사지', '왕궁리', '보석박물관', '아가페정원'],
    eatText: '황등비빔밥, 고구마 간식', seeText: '미륵사지, 왕궁리 유적',
    market: '북부시장', buy: ['고구마', '보석 공예품', '마'],
  },
  gunsan: {
    name: '군산', city: '군산시', line: '시간이 멈춘 항구', codes: ['130'],
    center: [35.9869, 126.711], box: [35.65, 36.13, 125.9, 126.95],
    featured: ['경암동', '근대역사박물관', '신흥동', '은파호수공원', '선유도'],
    eatText: '짬뽕, 단팥빵', seeText: '경암동 철길마을, 선유도',
    market: '공설시장', buy: ['단팥빵', '박대', '김'],
  },
};
export const CATS = {
  eat: { name: '먹기', tint: '#FDE4DC', ink: '#D9381E', weight: 3 },
  see: { name: '구경하기', tint: '#DDEFE7', ink: '#2A6F5B', weight: 0.7 },
  act: { name: '체험하기', tint: '#E3E9F5', ink: '#2B4A8B', weight: 1.5 },
  shop: { name: '장보기', tint: '#F3E3DA', ink: '#8C4A2C', weight: 2 },
  rest: { name: '쉬어 가기', tint: '#FFF0C6', ink: '#9A6200', weight: 1 },
};
export const inRegion = (r, lat, lng) => lat >= r.box[0] && lat <= r.box[1] && lng >= r.box[2] && lng <= r.box[3];
