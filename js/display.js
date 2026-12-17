// شاشة العرض (التلفزيون)
import { $ } from './util.js';
import { rpc, joinRoom } from './net.js';
import { renderStage, tickTimers, viewKey, spinPhase } from './render.js';
import { sfx, unlockAudio, setSound } from './sound.js';
import { confetti, countUp, applyTheme } from './fx.js';

// يُستخدم في شاشة العرض وفي وضع الشاشة الكاملة عند المقدّم
export function createStage(stage, { sounds = true } = {}) {
  let p = null;
  let prev = null;
  let offset = 0;
  let lastKey = '';
  let lastPhase = '';
  const draw = () => {
    if (!p) return;
    p._off = offset;
    const key = viewKey(p);
    stage.classList.toggle('no-anim', key === lastKey);
    const fresh = key !== lastKey;
    lastKey = key;
    stage.innerHTML = renderStage(p);
    lastPhase = spinPhase(p) || '';
    // عدّ النقاط
    const ps = prev?.match?.scores || {};
    stage.querySelectorAll('.scs[data-tid]').forEach((el) => {
      const id = el.dataset.tid;
      const to = Number(el.dataset.score);
      if (ps[id] != null && ps[id] !== to && prev?.match?.id === p.match?.id) countUp(el, ps[id], to);
    });
    // قلب الخلايا اللي انستخدمت
    const pb = prev?.match?.board;
    if (pb && p.match?.board && prev.match.id === p.match.id) {
      p.match.board.cols.forEach((col, ci) => col.cells.forEach((cell, ri) => {
        if (cell.used && !pb.cols[ci]?.cells[ri]?.used) stage.querySelector(`[data-cell="${ci}-${ri}"]`)?.classList.add('flip');
      }));
    }
    return fresh;
  };
  const tick = (onTick) => {
    tickTimers(stage, offset, onTick);
    if (p && (spinPhase(p) || '') !== lastPhase) draw();
  };
  return {
    apply(np) {
      if (!np) return false;
      offset = Date.now() - np.now;
      const changed = np.seq !== p?.seq || (np.hid && np.hid !== p?.hid);
      prev = p;
      p = np;
      if (changed) {
        if (sounds) playSounds(prev, p);
        celebrate(prev, p);
        draw();
      } else if (p.screen?.kind === 'lobby') draw();
      return changed;
    },
    tick,
    draw,
    get state() { return p; },
    get offset() { return offset; },
  };
}

export async function displayApp(root, code) {
  code = code.toUpperCase();
  root.innerHTML = `<div class="display-root"><div class="stage" id="stage"></div>
    <div class="stage-tools"><button class="theme-btn" id="fsBtn" title="ملء الشاشة">⛶</button></div>
    <div class="start-overlay" id="ov"><div style="font-size:80px">📺</div><div class="big">اضغط هنا لبدء العرض</div><div class="muted">عشان تشتغل الأصوات وملء الشاشة</div></div></div>`;
  const stage = $('#stage');
  const fit = () => {
    const s = Math.min(innerWidth / 1600, innerHeight / 900);
    stage.style.transform = `translate(${(innerWidth - 1600 * s) / 2}px, ${(innerHeight - 900 * s) / 2}px) scale(${s})`;
  };
  addEventListener('resize', fit);
  fit();
  const fs = () => document.documentElement.requestFullscreen?.().catch(() => {});
  $('#fsBtn').onclick = fs;
  $('#ov').onclick = () => {
    unlockAudio();
    $('#ov').remove();
    fs();
    try { navigator.wakeLock?.request('screen'); } catch {}
  };
  const st = createStage(stage);
  let bestLease = 0;
  const apply = (np) => {
    if (!np) return;
    const ls = np.lease || 0;
    if (ls && ls < bestLease) return; // من جهاز تحكم قديم
    const newer = ls > bestLease;
    if (newer) bestLease = ls;
    if (!newer && st.state && np.seq < st.state.seq && np.seq !== 0) return;
    applyTheme(np.settings?.theme || 'dark');
    setSound(np.settings?.sounds !== false);
    st.apply(np);
    document.title = np.title + ' — شاشة العرض';
  };
  try {
    apply(await rpc('qg_game_public', { p_code: code }));
  } catch {}
  if (!st.state) stage.innerHTML = `<div class="center-msg" style="height:900px"><h1 style="font-size:60px">ما لقينا المسابقة</h1></div>`;
  const did = Math.random().toString(36).slice(2, 10);
  const room = joinRoom(code, (ev, payload) => ev === 'st' && apply(payload), (s) => {
    if (s === 'SUBSCRIBED') room.send('ev', { type: 'sync', role: 'display', did });
  });
  setInterval(() => room.send('ev', { type: 'sync', role: 'display', did }), 12000);
  let lastSec = null;
  setInterval(() => st.tick((secs) => {
    if (secs === lastSec) return;
    lastSec = secs;
    if (secs <= 5 && secs > 0) sfx.urgent();
    else if (secs === 0) sfx.timeup();
  }), 200);
}

function celebrate(a, b) {
  if (!a || !b) return;
  const sk = b.screen?.kind;
  if (sk !== a.screen?.kind && (sk === 'result' || sk === 'podium')) setTimeout(() => confetti(220), sk === 'podium' ? 1600 : 300);
  if (sk === 'awards' && (a.screen?.kind !== 'awards' || a.screen.i !== b.screen.i)) setTimeout(() => confetti(140), 700);
  const ca = a.match?.cur;
  const cb = b.match?.cur;
  if (cb && cb.won && cb.state === 'reveal' && ca?.state !== 'reveal') confetti(90);
}

export function playSounds(a, b) {
  if (!a || !b) return;
  const ca = a.match?.cur;
  const cb = b.match?.cur;
  const sk = b.screen?.kind;
  if (sk !== a.screen?.kind && (sk === 'result' || sk === 'podium')) return sfx.fanfare();
  if (b.ping && b.ping !== a.ping) return sfx.fanfare();
  if (sk === 'awards' && (a.screen?.kind !== 'awards' || a.screen.i !== b.screen.i)) return sfx.fanfare();
  if (sk === 'opening' && a.screen?.kind !== 'opening') return sfx.reveal();
  if (b.tournament && a.tournament && b.tournament.drawn > a.tournament.drawn) return sfx.draw();
  if (b.match?.spin && b.match.spin.at !== a.match?.spin?.at) return sfx.spin();
  if (!cb) {
    if (a.match && b.match && a.match.stage !== b.match.stage && b.match.stage === 'intro') sfx.reveal();
    return;
  }
  if (cb.kind === 'charades' && ca?.kind === 'charades' && cb.lastHit && cb.lastHit.at !== ca.lastHit?.at) return cb.lastHit.ok ? sfx.correct() : sfx.pick();
  if (cb.state === 'surprise' && ca?.state !== 'surprise') return sfx.surprise();
  if (!ca || ca.q?.id !== cb.q?.id || ca.kind !== cb.kind || (cb.kind === 'charades' && ca.state !== cb.state && cb.state !== 'reveal')) return cb.kind === 'board' ? sfx.pick() : sfx.reveal();
  if ((cb.order?.length || 0) > (ca.order?.length || 0)) return sfx.buzz();
  if (cb.state === 'reveal' && ca.state !== 'reveal') return cb.won || Object.values(cb.result || {}).some((x) => x === true) ? sfx.correct() : sfx.wrong();
  const wrongA = Object.values(ca.result || {}).filter((x) => x === false).length;
  const wrongB = Object.values(cb.result || {}).filter((x) => x === false).length;
  if (wrongB > wrongA) return sfx.wrong();
  if ((cb.locked?.length || 0) > (ca.locked?.length || 0)) return sfx.wrong();
  if (cb.state !== ca.state) return sfx.reveal();
  if (cb.lastLife && cb.lastLife.at !== ca.lastLife?.at) return sfx.surprise();
}
