// 서버에 요청을 보내는 곳. 보통은 fetch 를 쓰고, Streamlit 안에서는 파이썬을 거친다.
const inStreamlit = window.parent !== window && new URLSearchParams(location.search).has('streamlitUrl');
const waiting = new Map(), prefix = Math.random().toString(36).slice(2);
let count = 0;
const post = (type, data) => window.parent.postMessage({ isStreamlitMessage: true, type: `streamlit:${type}`, ...data }, '*');
// 아이폰 Safari 에서는 이 화면이 Streamlit 보다 먼저 켜져 준비 신호를 놓칠 수 있다. 그러면 이후 요청이 모두 무시되므로,
// Streamlit 이 처음 답할 때(render)까지 신호를 되풀이하고 요청은 그 뒤에 보낸다.
let ready = false, sentAt = 0, gotShared;
// 주소에 담겨 온 친구의 코스. 없으면 빈 글자.
export const sharedCode = new Promise((ok) => { gotShared = ok; });
if (!inStreamlit) gotShared(new URLSearchParams(location.search).get('plan') || '');
const hello = () => { post('componentReady', { apiVersion: 1 }); post('setFrameHeight', { height: 800 }); };
// 앞선 요청이 덮이지 않게 답을 받지 못한 요청을 모두 다시 보낸다. 같은 번호는 파이썬이 한 번만 처리한다.
const sendAll = () => { if (!ready || !waiting.size) return; sentAt = Date.now(); post('setComponentValue', { dataType: 'json', value: [...waiting].map(([id, w]) => ({ id, ...w.request })) }); };

if (inStreamlit) {
  document.documentElement.classList.add('in-streamlit');
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'streamlit:render') return;
    const first = !ready; ready = true;
    if (first) gotShared(e.data.args?.shared || '');
    for (const [id, answer] of Object.entries(e.data.args?.answers || {})) {
      waiting.get(id)?.done(answer);
      waiting.delete(id);
    }
    if (first) sendAll();
  });
  hello();
  let tries = 0;
  const knock = setInterval(() => { if (ready || ++tries > 300) clearInterval(knock); else hello(); }, 200);
  // 휴대폰에서 다른 앱에 다녀오면 연결이 끊겨 답을 놓칠 수 있다. 오래 답이 없는 요청은 다시 보낸다.
  setInterval(() => { if (waiting.size && Date.now() - sentAt > 12000) sendAll(); }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(sendAll, 1500); });
}

export async function call(url, { method = 'GET', headers, body } = {}) {
  let ok, data;
  if (inStreamlit) {
    const answer = await new Promise((done) => {
      waiting.set(`${prefix}-${++count}`, { request: { path: url, method, body: body ?? null }, done });
      queueMicrotask(sendAll);
    });
    ({ ok, body: data } = answer);
  } else {
    let res;
    try { res = await fetch(url, { method, headers, body }); } catch { throw new Error('인터넷 연결을 확인해 주세요'); }
    ok = res.ok; data = await res.json().catch(() => ({}));
  }
  if (!ok) throw new Error(data?.error || '자료를 가져오지 못했습니다');
  return data;
}
