// 이용 통계. 이름, 연락처, 위치, 기기 번호는 보내지 않는다. 실패해도 앱은 그대로 쓴다.
import { call } from './bridge.js';
const OFF = 'chwihyang-bibim-nolog', sent = new Set();
let off = false; try { off = localStorage.getItem(OFF) === '1'; } catch {}
export const tracking = () => !off;
export function setTracking(on) { off = !on; try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch {} }
export function track(type, data) {
  const body = JSON.stringify({ type, ...data });
  if (off || sent.has(body) || sent.size > 150) return; // 같은 기록은 한 번만 보낸다.
  sent.add(body);
  call('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
}
