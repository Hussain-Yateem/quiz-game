// شاشة العرض (التلفزيون)
import { $ } from './util.js';
import { rpc, joinRoom } from './net.js';
import { renderStage, tickTimers, viewKey } from './render.js';
import { sfx, unlockAudio, setSound } from './sound.js';

export async function displayApp(root, code) {
  code = code.toUpperCase();
  root.innerHTML = `<div class="display-root"><div class="stage" id="stage"></div>
    <div class="start-overlay" id="ov"><div style="font-size:90px">📺</div><div class="big">اضغط هنا لبدء العرض</div><div class="muted">عشان تشتغل الأصوات وملء الشاشة</div></div></div>`;
  const stage = $('#stage');
  let p = null;
  let prev = null;
  let lastSeq = -1;
  let offset = 0;
  let lastKey = '';

  const fit = () => {
    const s = Math.min(innerWidth / 1600, innerHeight / 900);
    stage.style.transform = `translate(${(innerWidth - 1600 * s) / 2}px, ${(innerHeight - 900 * s) / 2}px) scale(${s})`;
  };
  addEventListener('resize', fit);
  fit();

  $('#ov').onclick = () => {
    unlockAudio();
    $('#ov').remove();
    document.documentElement.requestFullscreen?.().catch(() => {});
    try { navigator.wakeLock?.request('screen'); } catch {}
  };

  const draw = () => {
    const key = viewKey(p);
    stage.classList.toggle('no-anim', key === lastKey);
    lastKey = key;
    stage.innerHTML = renderStage(p);
    document.title = p ? p.title + ' — شاشة العرض' : 'شاشة العرض';
  };

  const apply = (np) => {
    if (!np) return;
    if (np.seq < lastSeq && np.seq !== 0) return;
    offset = Date.now() - np.now;
    const changed = np.seq !== lastSeq;
    lastSeq = np.seq;
    prev = p;
    p = np;
    setSound(p.settings?.sounds !== false);
    if (changed) {
      playSounds(prev, p);
      draw();
    } else {
      // تحديث حالة الاتصال فقط
      const k = p.screen?.kind;
      if (k === 'lobby') draw();
    }
  };

  try {
    apply(await rpc('qg_game_public', { p_code: code }));
  } catch {}
  if (!p) {
    stage.innerHTML = `<div class="center-msg" style="height:900px"><h1 style="font-size:60px">ما لقينا المسابقة</h1></div>`;
  }
  const room = joinRoom(code, (ev, payload) => ev === 'st' && apply(payload), (s) => {
    if (s === 'SUBSCRIBED') room.send('ev', { type: 'sync' });
  });
  setInterval(() => room.send('ev', { type: 'sync' }), 15000);

  let lastSec = null;
  setInterval(() => tickTimers(stage, offset, (secs) => {
    if (secs === lastSec) return;
    lastSec = secs;
    if (secs <= 5 && secs > 0) sfx.urgent();
    else if (secs === 0) sfx.timeup();
  }), 200);
}

function playSounds(a, b) {
  if (!a || !b) return;
  const ca = a.match?.cur;
  const cb = b.match?.cur;
  const sk = b.screen?.kind;
  if (sk !== a.screen?.kind && (sk === 'result' || sk === 'podium')) return sfx.fanfare();
  if (b.tournament && a.tournament && b.tournament.drawn > a.tournament.drawn) return sfx.draw();
  if (!cb) {
    if (a.match && b.match && a.match.stage !== b.match.stage && b.match.stage === 'intro') sfx.reveal();
    return;
  }
  if (cb.state === 'surprise' && ca?.state !== 'surprise') return sfx.surprise();
  if (!ca || ca.q?.id !== cb.q?.id || ca.kind !== cb.kind) return cb.kind === 'board' ? sfx.pick() : sfx.reveal();
  if ((cb.order?.length || 0) > (ca.order?.length || 0)) return sfx.buzz();
  if (cb.state === 'reveal' && ca.state !== 'reveal') return cb.won || Object.values(cb.result || {}).some((x) => x === true) ? sfx.correct() : sfx.wrong();
  const wrongA = Object.values(ca.result || {}).filter((x) => x === false).length;
  const wrongB = Object.values(cb.result || {}).filter((x) => x === false).length;
  if (wrongB > wrongA) return sfx.wrong();
  if ((cb.locked?.length || 0) > (ca.locked?.length || 0)) return sfx.wrong();
  if (cb.state !== ca.state) return sfx.reveal();
  if (cb.lastLife && cb.lastLife.at !== ca.lastLife?.at) return sfx.surprise();
}
