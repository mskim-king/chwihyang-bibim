// 가맹점·주차장·렌터카 자료를 받아 전북 14개 시군만 data/live 에 저장한다.
// 사용법: npm run data            (모두)
//         npm run data onnuri     (하나만: onnuri, local, parking, rental)
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from '../lib/env.mjs';
import { LIVE } from '../lib/benefit.mjs';
import { serviceKey } from '../lib/datago.mjs';
import { REGION_SET } from '../public/regions.js';
import { fetchOnnuri, fetchLocal, fetchParking, fetchRental } from '../lib/bulk.mjs';

loadEnv();
if (!serviceKey()) { console.error('.env 에 DATA_GO_KR_KEY 를 넣은 뒤 다시 실행하세요.'); process.exit(1); }
const JOBS = { onnuri: ['온누리상품권 가맹점', fetchOnnuri], local: ['지역화폐 가맹점', fetchLocal], parking: ['주차장', fetchParking], rental: ['렌터카', fetchRental] };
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
    await fs.writeFile(`${file}.tmp`, JSON.stringify({ asOf, regions: REGION_SET, rows }));
    await fs.rename(`${file}.tmp`, file); // 받다가 멈춰도 지난 자료가 깨지지 않게 마지막에 바꾼다.
    console.log(`  전체 ${read.toLocaleString()}건 가운데 전북 ${count.toLocaleString()}건 저장 (기준 ${asOf})`);
  } catch (e) { failed++; console.error(`  실패: ${e.message}`); }
}
process.exit(failed ? 1 : 0);
