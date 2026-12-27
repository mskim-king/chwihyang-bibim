// 공공데이터 서버를 흉내 낸다. 응답 모양은 공개 명세와 공개 코드에서 확인한 형식이다.
import http from 'node:http';
export const KEY = 'test+key/==';
const wrap = (item, totalCount) => ({ response: { header: { resultCode: '00', resultMsg: 'OK' }, body: { items: item.length ? { item: item.length === 1 ? item[0] : item } : '', totalCount: totalCount ?? item.length } } });
const NAMES = { 12: '볼거리', 14: '전시관', 28: '체험장', 38: '전통시장', 39: '밥집' };
const PLACE = { 111: ['전주시 완산구', 35.815, 127.15], 113: ['전주시 덕진구', 35.845, 127.12], 140: ['익산시', 35.948, 126.957], 130: ['군산시', 35.986, 126.711], 730: ['무주군', 36.0068, 127.6608] };
function tour(q) {
  const p = PLACE[q.get('lDongSignguCd')], type = q.get('contentTypeId');
  if (!type && Number(q.get('numOfRows')) > 1) { const all = Object.keys(NAMES).flatMap((t) => { const x = new URLSearchParams(q); x.set('contentTypeId', t); const r = tour(x).response.body.items; return [].concat(r.item || []); }); return wrap(all); }
  if (!p || q.get('lDongRegnCd') !== '52') return wrap([], 0);
  const list = Array.from({ length: 8 }, (_, i) => ({ contentid: `${q.get('lDongSignguCd')}${type}${i}`, contenttypeid: type, title: `${NAMES[type]} ${i + 1}호`, addr1: `전북특별자치도 ${p[0]} 시험로 ${i + 1}`, mapx: String(p[2] + i * 0.004), mapy: String(p[1] + (i % 3) * 0.004), firstimage: '', tel: '063-000-0000', cat3: type === '39' && i > 4 ? 'A05020900' : '' }));
  if (type === '12' && q.get('lDongSignguCd') === '111') list[5].title = '경기전 <img src=x onerror=alert(1)>';
  list.push({ ...list[0], contentid: `x${type}`, title: '다른 동네', addr1: '전북특별자치도 완주군 시험로 1' });
  return wrap(list);
}
const market = Array.from({ length: 3 }, (_, i) => ({ 가맹점명: `상점${i}`, '소속 시장명(또는 상점가)': '전주남부시장', 소재지: `전북특별자치도 전주시 완산구 풍남문2길 ${i}`, '지류형 가맹 여부': 'Y', '디지털형 가맹 여부': 'N' }));
const route = [['S1', 1], ['S9', 2], ['S2', 3]];
export const talks = [], asked = [], seen = [], REST = 'rest-secret';
const blog = (q) => ({ meta: { total_count: 1234 }, documents: q === '없는집' ? [] : [{ title: `<b>${q}</b> 다녀왔어요`, contents: '국물이 &quot;진해요&quot; <b>추천</b>', url: 'https://blog.test/1', blogname: '맛집일기', thumbnail: 'http://img.test/a.jpg', datetime: '2026-11-02T10:00:00.000+09:00' }, { title: '다른 가게', contents: '상관없는 글', url: 'https://blog.test/2', blogname: 'x', thumbnail: '', datetime: '' }, { title: q, contents: '', url: 'javascript:alert(1)', blogname: 'y', thumbnail: '', datetime: '' }] });
export const mock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://m'), q = u.searchParams, p = u.pathname; seen.push(p);
  const json = (o, c = 200) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (p === '/oas/docs' && q.get('namespace') === '15175138/v1') return json({ paths: { '/15175138/v1/uddi:fest': { get: { summary: '전북특별자치도_문화축제정보_20171231' } } } });
  if (p === '/oas/docs') return json({ paths: { '/3060079/v1/uddi:old': { get: { summary: '가맹점 현황_20250731' } }, '/3060079/v1/uddi:new': { get: { summary: '가맹점 현황_20261031' } } } });
  if (p === '/v2/search/blog') return req.headers.authorization === `KakaoAK ${REST}` ? json(blog(q.get('query'))) : json({ message: 'bad' }, 401);
  if (p === '/ai/chat/completions') {
    let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => {
      if (req.headers.authorization !== 'Bearer ai-secret') return json({ error: 'bad' }, 401);
      const b = JSON.parse(raw), data = JSON.parse(b.messages[1].content); talks.push({ body: b, data });
      const say = (o) => json({ choices: [{ message: { content: '```json\n' + JSON.stringify(o) + '\n```' } }] });
      if (data.places) { const by = (k) => data.places.filter((x) => x.kind === k).map((x) => x.id), [s, e, m, r] = ['see', 'eat', 'shop', 'rest'].map(by); return say({ days: data.dates.map((_, d) => [{ id: s[d], why: '가깝고 유명해요 <b>' }, { id: e[d], why: '맵지 않은 비빔밥이 있어요' }, { id: m[d], why: '지역 시장' }, { id: r[d], why: '쉬기 좋아요' }, { id: 'ghost', why: '없는 곳' }, { id: s[0], why: '중복' }]), summary: '천천히 걷는 코스예요', give: data.people.map((x) => ({ name: x.name, text: '이동을 조금 더 해요' })) }); }
      return say(data.names ? { names: data.names.map((_, i) => `Place ${i + 1}`) } : { region: '전주', days: 2, budget: 47300, like: ['eat', 'hack', 'rest'], easy: true, avoid: '매운 것', wish: '', understood: '부모님과 천천히 걷는 여행이군요.' });
    });
    return;
  }
  if (p === '/v1/directions' || p === '/v2/routing/walk') {
    if (req.headers.authorization !== `KakaoAK ${REST}`) return json({ code: -401, msg: 'bad key' }, 401);
    asked.push(Object.fromEntries(q));
    if (p === '/v1/directions') {
      const [[x1, y1], [x2, y2]] = [q.get('origin'), q.get('destination')].map((v) => v.split(',').map(Number));
      if (x1 === x2) return json({ routes: [{ result_code: 104, result_msg: '출발지와 도착지가 5 m 이내' }] });
      if (x1 === 127.111 && q.get('roadevent') !== '1') return json({ routes: [{ result_code: 105, result_msg: '시작 지점 주변의 도로에 유고 정보(교통 장애)가 있음' }] });
      return json({ routes: [{ result_code: 0, result_msg: '길찾기 성공', summary: { distance: 5400, duration: 840, fare: { taxi: 7900, toll: 1200 } }, sections: [{ roads: [{ vertexes: [x1, y1, x1, y2] }, { vertexes: [x1, y2, x2, y2] }], guides: [{ name: '', guidance: '출발지', distance: 0 }, { name: '시험사거리', guidance: '우회전', distance: 320 }] }] }] });
    }
    const n = (k) => Number(q.get(k)), all = [[n('start_x'), n('start_y')], ...(q.get('via_x') ? q.get('via_x').split(',').map((x, i) => [Number(x), Number(q.get('via_y').split(',')[i])]) : []), [n('end_x'), n('end_y')]];
    return json({ status: 'OK', route: { properties: { distance: 900, duration: 780 }, legs: all.slice(1).map((b, i) => ({ properties: { distance: 450, duration: 390 }, steps: [{ properties: { distance: 450, guidance: '<b>직진</b>' }, path: { points: [all[i], [all[i][0], b[1]], b] } }] })) } });
  }
  if (q.get('serviceKey') !== KEY) { res.writeHead(200); return res.end('<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>'); }
  if (p.includes('/KorWithService2/') && process.env.MOCK_NO_EASY) { res.writeHead(403); return res.end('Forbidden'); }
  if (p.endsWith('/EngService2/areaBasedList2')) return json(wrap(q.get('lDongSignguCd') === '111' ? [{ contentid: '9001', title: 'Sight No. 2 (볼거리 2호)', addr1: '2, Siheom-ro, Jeonju-si', mapx: '127.154', mapy: '35.819' }, { contentid: '9002', title: 'No Korean', addr1: '', mapx: '127.15', mapy: '35.81' }] : []));
  if (p.endsWith('/KorWithService2/areaBasedList2')) return json(wrap(q.get('lDongSignguCd') === '111' ? [{ contentid: '111121' }, { contentid: '111123' }] : []));
  if (p.endsWith('/detailWithTour2')) return json(wrap([{ contentid: q.get('contentId'), wheelchair: '대여가능(2대)<br>안내소_무장애 편의시설', restroom: '장애인 화장실 있음', elevator: '없음', parking: '', brailepromotion: '안내판 있음_시각장애인 편의시설' }]));
  if (p.endsWith('/areaBasedList2')) return json(tour(q));
  if (p.endsWith('/searchStay2')) return json(wrap(q.get('lDongSignguCd') === '111' ? [{ contentid: '700', contenttypeid: '32', title: '한옥스테이 온', addr1: '전북특별자치도 전주시 완산구 은행로 1', mapx: '127.152', mapy: '35.816', tel: '063-7' }, { contentid: '701', contenttypeid: '32', title: '밥집 1호', addr1: '전북특별자치도 전주시 완산구 시험로 1', mapx: '127.151', mapy: '35.815', tel: '' }] : []));
  if (p.endsWith('/detailInfo2')) return json(wrap([{ roomtitle: '온돌', roomoffseasonminfee1: '70000', roomoffseasonminfee2: '90000' }, { roomtitle: '작은방', roomoffseasonminfee1: '50,000', roomoffseasonminfee2: '0' }]));
  if (p.endsWith('/searchFestival2')) return json(wrap([{ contentid: '900', contenttypeid: '15', title: '전주 겨울빛축제', addr1: '전북특별자치도 전주시 완산구 태조로 44', eventstartdate: '20270102', eventenddate: '20270110', mapx: '127.15', mapy: '35.815', tel: '<b>063-1</b>' }, { contentid: '902', contenttypeid: '15', title: '2026 전주단오', addr1: '전북특별자치도 전주시 덕진구 권삼득로 390', eventstartdate: '20260619', eventenddate: '20260620', mapx: '127.12', mapy: '35.84' }, { contentid: '901', contenttypeid: '15', title: '진안 봄축제', addr1: '전북특별자치도 진안군 진안읍 1', eventstartdate: '20270401', eventenddate: '20270403', mapx: '127.4', mapy: '35.8' }]));
  if (p.endsWith('fstvl_api')) return json({ header: { resultCode: '00' }, body: { items: { item: [{ fstvlNm: '2027년 제3회 전주겨울빛축제', opar: '경기전 앞', fstvlStartDate: '2027-01-02', fstvlEndDate: '2027-01-10', fstvlCo: '빛 전시', mnnstNm: '전주시', rdnmadr: '전북특별자치도 전주시 완산구 태조로 44' }, { fstvlNm: '한옥 눈꽃축제', opar: '향교', fstvlStartDate: '2027-01-20', fstvlEndDate: '2027-01-21', mnnstNm: '전주시', insttNm: '전북특별자치도 전주시', rdnmadr: '' }] }, totalCount: 2 } });
  if (p === '/api/15175138/v1/uddi:fest') return json({ data: [{ 축제명: '전주단오축제', 개최장소: '덕진공원', 축제시작일자: '2017-05-30', 축제종료일자: '2017-05-31', 소재지: '전주시 덕진구 기린대로 451' }, { 축제명: '거꾸로축제', 개최장소: 'x', 축제시작일자: '2017-05-30', 축제종료일자: '2017-03-12', 소재지: '전주시 덕진구 1' }], totalCount: 2 });
  if (p.endsWith('/detailCommon2')) return json(wrap([{ contentid: q.get('contentId'), overview: `오래된 곳이에요.<br>${'천천히 둘러보기 좋아요. '.repeat(12)}` }]));
  if (p.endsWith('/detailImage2')) return json(wrap([1, 2].map((n) => ({ originimgurl: `http://tong.visitkorea.or.kr/${n}.jpg` })).concat({ originimgurl: 'https://evil.test/x.jpg' })));
  if (p.endsWith('/detailIntro2') && q.get('contentTypeId') === '12') return json(wrap([{ usetime: '09:00~18:00', restdate: '연중무휴', parking: '가능' }]));
  if (p.endsWith('/detailIntro2') && q.get('contentTypeId') === '32') return json(wrap([{ checkintime: '15:00', checkouttime: '11:00', parkinglodging: '가능' }]));
  if (p.endsWith('/detailIntro2')) return json(wrap(q.get('contentTypeId') === '39' ? [{ contentid: q.get('contentId'), firstmenu: '비빔밥', treatmenu: '비빔밥<br>육회 &amp; 모주', opentimefood: '10:00~20:00<br />', restdatefood: '매주 월요일', parkingfood: '' }] : []));
  if (p.endsWith('/LocgoHubTarService1/areaBasedList1')) return process.env.MOCK_NO_HUB ? json({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30' } } }, 403) : json(wrap(q.get('baseYm') === '202610' && q.get('signguCd') === '52111' ? [{ hubTatsCd: 'a1', hubTatsNm: '새로뜬정원', hubRank: '1', hubCtgryLclsNm: '관광지', hubCtgryMclsNm: '자연관광', signguNm: '전주시 완산구', hubBsicAdres: '전북특별자치도 전주시', mapX: '127.15', mapY: '35.81' }, { hubTatsCd: 'a2', hubTatsNm: '전주볼거리 3호', hubRank: '2', hubCtgryLclsNm: '관광지', signguNm: '전주시 완산구' }, { hubTatsCd: 'a3', hubTatsNm: '한옥호텔', hubRank: '3', hubCtgryLclsNm: '숙박', mapX: '127.15', mapY: '35.81' }] : []));
  if (p.includes('/TrainInfo/')) { const d = q.get('depPlandTime'), from = q.get('depPlaceId'); return json(wrap(from === 'NAT010032' && q.get('arrPlaceId') === 'NAT040257' ? [['0704', '0846', 501], ['0949', '1129', 543], ['1604', '1746', 513]].map(([a, b, n]) => ({ depplacename: '용산', arrplacename: '전주', depplandtime: Number(`${d}${a}00`), arrplandtime: Number(`${d}${b}00`), traingradename: 'KTX', trainno: n, adultcharge: 34600 })) : [])); }
  if (p.includes('/ExpBusInfo/')) { res.writeHead(403); return res.end('Forbidden'); }
  if (p.includes('/SuburbsBusInfo/')) { const d = q.get('depPlandTime'), now = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replaceAll('-', ''); if (d === now && q.get('depTerminalId') === 'NAI5551501' && q.get('arrTerminalId') === 'NAI5493301') return json(wrap([{ depPlaceNm: '무주', arrPlaceNm: '전주', depPlandTime: `${d}0800`, arrPlandTime: `${d}0930`, gradeNm: '일반' }])); return json(wrap(d === now && q.get('depTerminalId') === 'NAI5493301' && q.get('arrTerminalId') === 'NAI5563201' ? [{ depPlaceNm: '전주시외터미널', arrPlaceNm: '장수', depPlandTime: `${d}0910`, arrPlandTime: `${d}1030`, gradeNm: '일반', charge: 9800 }] : [])); }
  if (p.endsWith('/getCrdntPrxmtSttnList')) return json(wrap([Number(q.get('gpsLati')) > 35.82 ? { nodeid: 'S2', citycode: 35010, nodenm: '도착정류소', gpslati: 35.845, gpslong: 127.12 } : { nodeid: 'S1', citycode: 35010, nodenm: '출발정류소', gpslati: 35.815, gpslong: 127.15 }]));
  if (p.endsWith('/getSttnThrghRouteList')) return json(wrap([{ routeid: 'R1', routeno: 79 }, { routeid: `only${q.get('nodeid')}`, routeno: 5 }]));
  if (p.endsWith('/getRouteAcctoThrghSttnList')) return json(wrap(route.map(([nodeid, nodeord]) => ({ nodeid, nodeord }))));
  if (p.includes('/ArvlInfoInqireService/')) { res.writeHead(403); return res.end('Forbidden'); }
  if (p.endsWith('/getCtyCodeList')) return json(wrap([{ citycode: 35010, cityname: '전라북도 전주시' }, { citycode: 35020, cityname: '전라북도 군산시' }]));
  if (p === '/api/3060079/v1/uddi:new') { const n = Number(q.get('perPage')), at = (Number(q.get('page')) - 1) * n; return json({ data: market.slice(at, at + n), totalCount: 3 }); }
  if (p.endsWith('/franchiseV3')) return json(q.get('cond[usage_rgn_cd::EQ]') === '52111' ? { data: [{ frcs_nm: '밥집 1호', frcs_addr: '전북특별자치도 전주시 완산구 시험로 1', bzmn_stts: '01', crtr_ymd: '20261101' }, { frcs_nm: '닫은집', frcs_addr: '전북특별자치도 전주시', bzmn_stts: '03' }], matchCount: 2 } : { data: [], matchCount: 0 });
  if (p.endsWith('prkplce_info_api')) return json({ header: { resultCode: '00' }, body: { items: { item: [{ prkplceNm: '한옥 공영주차장', rdnmadr: '전북특별자치도 전주시 완산구 시험로 9', latitude: '35.846', longitude: '127.121', prkcmprt: '40', prkplceSe: '공영', parkingchrgeInfo: '무료', referenceDate: '2026-05-01' }, { prkplceNm: '부산', rdnmadr: '부산광역시', latitude: '35.1', longitude: '129.0' }] }, totalCount: '2' } });
  if (p.endsWith('car_rental_api')) return json({ header: { resultCode: '00' }, body: { items: { item: [{ entrpsNm: '시험렌터카', rdnmadr: '전북특별자치도 전주시 덕진구 시험로 3', latitude: '35.84', longitude: '127.13', cmhvhclChrge: '60000', phoneNumber: '063-111-1111', weekdayOperOpenHhmm: '09:00', weekdayOperColseHhmm: '18:00' }] }, totalCount: '1' } });
  json({}, 404);
});
