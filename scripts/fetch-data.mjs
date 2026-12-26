// 가맹점·주차장·렌터카 자료를 받아 전주·익산·군산만 data/live 에 저장한다.
// 사용법: npm run data            (모두)
//         npm run data onnuri     (하나만: onnuri, local, parking, rental)
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from '../lib/env.mjs';
import { LIVE } from '../lib/benefit.mjs';
import { serviceKey, getJson, HOSTS } from '../lib/datago.mjs';
import { LOCAL_URL, fetchOnnuri, fetchLocal, fetchParking, fetchRental } from '../lib/bulk.mjs';

loadEnv();
if (!serviceKey()) { console.error('.env 에 DATA_GO_KR_KEY 를 넣은 뒤 다시 실행하세요.'); process.exit(1); }
const JOBS = { onnuri: ['온누리상품권 가맹점', fetchOnnuri], local: ['지역화폐 가맹점', fetchLocal], parking: ['주차장', fetchParking], rental: ['렌터카', fetchRental] };
// 임시 점검: 어떤 요청 모양이 맞는지 서버 기록에서 확인한다.
const tryAll = (label, list) => async () => { for (const [url, p] of list) { console.log(`  시도 ${label} ${JSON.stringify(p)}`); try { const b = await getJson(url, p, { timeout: 20000 }); console.log('   ->', JSON.stringify(b).slice(0, 350)); } catch (e) { console.log('   -> 오류', e.message); } } };
const L = LOCAL_URL(), S = `${HOSTS.std()}/openapi/tn_pubr_prkplce_info_api`, R = `${HOSTS.std()}/openapi/tn_pubr_public_car_rental_api`;
const PROBE = {
  local: tryAll('지역화폐', [[L, { page: '1', perPage: '2' }], [L, { pageNo: '1', numOfRows: '2', type: 'json' }], [L, { pageNo: '1', numOfRows: '2', resultType: 'json' }], [L, { page: '1', perPage: '2', returnType: 'JSON', 'cond[usage_rgn_cd::EQ]': '45110' }], [L, { page: '1', perPage: '2', returnType: 'json', 'cond[usage_rgn_cd::EQ]': '52111' }]]),
  parking: tryAll('주차장', [[S, { pageNo: '1', numOfRows: '2', type: 'json' }], [S, { pageNo: '0', numOfRows: '2', type: 'json' }], [S, { pageNo: '1', numOfRows: '2', type: 'xml' }]]),
  rental: tryAll('렌터카', [[R, { pageNo: '1', numOfRows: '2', type: 'json' }], [R, { pageNo: '1', numOfRows: '2', type: 'xml' }]]),
};
const asked = process.argv.slice(2);
const names = asked.length ? asked : Object.keys(JOBS);
let failed = 0;
await fs.mkdir(LIVE(), { recursive: true });
for (const n of names) {
  if (!Object.hasOwn(JOBS, n)) { console.error(`모르는 자료입니다: ${n}`); failed++; continue; }
  const [label, run] = JOBS[n];
  console.log(`${label} 받는 중`);
  try {
    const { asOf, rows, read } = await run(console.log);
    const count = Array.isArray(rows) ? rows.length : Object.values(rows).reduce((a, r) => a + r.length, 0);
    if (!read) throw new Error('받은 자료가 0건이라 저장하지 않았습니다');
    const file = path.join(LIVE(), `${n}.json`);
    await fs.writeFile(`${file}.tmp`, JSON.stringify({ asOf, rows }));
    await fs.rename(`${file}.tmp`, file); // 받다가 멈춰도 지난 자료가 깨지지 않게 마지막에 바꾼다.
    console.log(`  전체 ${read.toLocaleString()}건 가운데 세 지역 ${count.toLocaleString()}건 저장 (기준 ${asOf})`);
  } catch (e) { failed++; console.error(`  실패: ${e.message}`); if (PROBE[n]) await PROBE[n](); }
}
process.exit(failed ? 1 : 0);
