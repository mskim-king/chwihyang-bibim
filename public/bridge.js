// 서버에 요청을 보내는 곳. 보통은 fetch 를 쓰고, Streamlit 안에서는 파이썬을 거친다.
const inStreamlit = window.parent !== window && new URLSearchParams(location.search).has('streamlitUrl');
const waiting = new Map(), prefix = Math.random().toString(36).slice(2);
let count = 0;
const post = (type, data) => window.parent.postMessage({ isStreamlitMessage: true, type: `streamlit:${type}`, ...data }, '*');
// 앞선 요청이 덮이지 않게 답을 받지 못한 요청을 모두 다시 보낸다. 같은 번호는 파이썬이 한 번만 처리한다.
const sendAll = () => post('setComponentValue', { dataType: 'json', value: [...waiting].map(([id, w]) => ({ id, ...w.request })) });

if (inStreamlit) {
  document.documentElement.classList.add('in-streamlit');
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'streamlit:render') return;
    for (const [id, answer] of Object.entries(e.data.args?.answers || {})) {
      waiting.get(id)?.done(answer);
      waiting.delete(id);
    }
  });
  post('componentReady', { apiVersion: 1 });
  post('setFrameHeight', { height: 800 });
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
