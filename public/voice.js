// 말한 내용을 글로 바꿔 입력란에 넣는다. 브라우저에 들어 있는 음성 인식을 쓰며 이 앱은 소리를 저장하거나 보내지 않는다.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const KEYBOARD = '키보드에 있는 마이크 단추로도 말해서 쓸 수 있어요.';
const WHY = { 'not-allowed': '마이크를 쓸 수 없어요. 브라우저 설정에서 마이크를 허용해 주세요.', 'service-not-allowed': '이 브라우저에서는 음성 입력을 쓸 수 없어요.', 'audio-capture': '마이크를 찾지 못했어요.', network: '음성 인식에 연결하지 못했어요.', 'no-speech': '말소리를 듣지 못했어요. 다시 눌러 말해 주세요.', 'language-not-supported': '이 브라우저는 한국어 음성 입력을 지원하지 않아요.' };
let now = null; // 한 번에 하나만 듣는다.
export function stopVoice() { now?.abort(); }

// field: 글을 넣을 입력란, button: 누를 단추, tell: 안내 글을 보여 주는 함수
export function voice(field, button, tell) {
  const label = button.textContent, idle = () => { button.textContent = label; button.setAttribute('aria-pressed', 'false'); };
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    if (now?.button === button) return now.stop();
    if (!Speech) { tell(`이 브라우저에서는 음성 입력을 쓸 수 없어요. ${KEYBOARD}`); return field.focus(); }
    stopVoice();
    const before = field.value.trim(), max = field.maxLength > 0 ? field.maxLength : 400, rec = new Speech();
    let heard = '', failed = '', done = false, timer;
    rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    const end = () => {
      if (done) return; done = true; clearTimeout(timer);
      if (now?.button === button) now = null;
      idle();
      if (!button.isConnected) return;
      if (failed) tell(failed); else if (heard) { field.dispatchEvent(new Event('change')); tell(field.value.length >= max ? '쓸 수 있는 길이가 찼어요. 줄이고 싶으면 고쳐 주세요.' : '받아 적었어요. 틀린 곳은 고치고, 더 말하려면 다시 누르세요.'); } else tell(`${WHY['no-speech']} ${KEYBOARD}`);
    };
    rec.onresult = (e) => {
      if (done) return;
      if (!button.isConnected) return rec.abort();
      heard = Array.from(e.results, (r) => r[0].transcript.trim()).filter(Boolean).join(' ');
      if (heard) field.value = [before, heard].filter(Boolean).join(' ').slice(0, max);
    };
    rec.onerror = (e) => { if (e.error !== 'aborted' && !(e.error === 'no-speech' && heard)) failed = `${WHY[e.error] || '음성을 받아 적지 못했어요.'} ${KEYBOARD}`; };
    rec.onend = end;
    now = { button, stop: () => { try { rec.stop(); } catch {} setTimeout(end, 1500); }, abort: () => { failed = ''; try { rec.abort(); } catch {} end(); } };
    try { rec.start(); } catch { failed = `음성 입력을 시작하지 못했어요. ${KEYBOARD}`; return end(); }
    // 어떤 브라우저는 끝났다고 알려 주지 않는다. 오래 걸리면 스스로 멈춘다.
    timer = setTimeout(() => now?.button === button && now.stop(), 60000);
    button.textContent = '듣는 중, 누르면 멈춰요'; button.setAttribute('aria-pressed', 'true'); tell('지금 말해 주세요.');
  });
  return button;
}
