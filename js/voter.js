// صفحة التصويت للجمهور: يمسحون الرمز من التلفزيون ويصوّتون
import { $, esc, ar, toast, uid } from './util.js';
import { rpc, joinRoom } from './net.js';
import { POLL_GROUPS } from './polls.js';
import { toggleTheme, themeIcon } from './fx.js';

export async function voterApp(root, code) {
  code = code.toUpperCase();
  let p = null;
  let lastSeq = -1;
  let bestLease = 0;
  let vid = localStorage.getItem('qg_vid');
  if (!vid) { vid = uid('v'); localStorage.setItem('qg_vid', vid); }
  let name = localStorage.getItem('qg_vname') || '';
  const mine = JSON.parse(localStorage.getItem('qg_votes') || '{}');
  const saveMine = () => { try { localStorage.setItem('qg_votes', JSON.stringify(mine)); } catch {} };

  root.innerHTML = '<div class="center-msg"><div class="spinner"></div><p>جاري الاتصال...</p></div>';
  try { p = await rpc('qg_game_public', { p_code: code }); } catch {}
  if (!p) {
    root.innerHTML = '<div class="center-msg"><h2>ما لقينا المسابقة</h2><p class="muted">تأكد من الرمز</p></div>';
    return;
  }
  document.title = 'صوّت — ' + p.title;
  const room = joinRoom(code, (ev, np) => {
    if (ev !== 'st' || !np) return;
    const ls = np.lease || 0;
    if (ls && ls < bestLease) return;
    const newer = ls > bestLease;
    if (newer) bestLease = ls;
    if (!newer && np.seq < lastSeq && np.seq !== 0) return;
    const changed = np.seq !== lastSeq || newer;
    lastSeq = np.seq;
    p = np;
    if (changed) render();
  }, (s) => { if (s === 'SUBSCRIBED') room.send('ev', { type: 'sync' }); });
  setInterval(() => room.send('ev', { type: 'sync' }), 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) room.send('ev', { type: 'sync' }); });

  const teamOf = (id) => p.teams.find((t) => t.id === id) || { name: '—', icon: '❔', color: '#888' };
  let lastKey = '';
  function render() {
    const ae = document.activeElement;
    if (ae && ae.id === 'vname') name = ae.value;
    const q = p.poll;
    const key = q ? [q.run, q.state, mine[q.run] ?? ''].join('|') : 'none';
    if (ae && ae.id === 'vname' && key === lastKey) return;
    lastKey = key;
    let body;
    if (!q) body = '<div class="msg" style="margin-top:30px">⏳ بانتظار السؤال الجاي<small>خلّ هالصفحة مفتوحة، وأول ما يطلع سؤال بيظهر لك هنا</small></div>';
    else {
      const gr = POLL_GROUPS[q.group] || POLL_GROUPS.aud;
      const my = mine[q.run];
      const lab = (i) => (q.teams ? `${esc(teamOf(q.teams[i]).icon)} ${esc(teamOf(q.teams[i]).name)}` : esc(q.options[i]));
      if (q.state === 'open') {
        body = `<div class="muted" style="margin-top:14px;font-weight:700">${gr.icon} ${gr.name}</div><div class="vt-q">${esc(q.text)}</div>
          <div class="vt-opts">${q.options.map((_, i) => `<button class="btn ${my === i ? 'sel' : ''}" data-o="${i}">${my === i ? '✅ ' : ''}${lab(i)}</button>`).join('')}</div>
          <p class="muted" style="text-align:center;margin-top:12px">${my != null ? 'وصل صوتك ✓ تقدر تغيّره لين ينقفل التصويت' : 'اختر جوابك'}</p>`;
      } else if (q.state === 'closed') {
        body = `<div class="vt-q">${esc(q.text)}</div><div class="msg">🔒 انقفل التصويت<small>${my != null ? `اخترت: ${lab(my)}` : 'ما لحقت تصوّت هالمرة'}</small></div>`;
      } else {
        const ok = q.correct != null && my === q.correct;
        const verdict = q.correct == null ? '' : my == null ? '' : ok ? '<div class="verdict ok">🎉 جوابك صح!</div>' : '<div class="verdict no">❌ مو هالمرة</div>';
        body = `<div class="vt-q">${esc(q.text)}</div>${verdict}
          <div class="vt-opts">${q.options.map((_, i) => `<div class="btn ${q.correct === i ? 'sel' : ''}" style="justify-content:space-between"><span>${q.correct === i ? '✅ ' : ''}${lab(i)}</span><b>${ar(q.counts?.[i] || 0)}</b></div>`).join('')}</div>`;
      }
    }
    root.innerHTML = `<div class="voter">
      <div class="row between" style="align-items:center"><h1>🗳️ ${esc(p.title)}</h1><button class="theme-btn" id="themeBtn">${themeIcon()}</button></div>
      <label class="f">اسمك (عشان يطلع على الشاشة إذا جاوبت صح)</label><input type="text" id="vname" value="${esc(name)}" placeholder="اختياري" maxlength="24">
      ${body}</div>`;
    $('#themeBtn').onclick = (e) => { toggleTheme(); e.target.textContent = themeIcon(); };
    const ni = $('#vname');
    ni.oninput = () => { name = ni.value; localStorage.setItem('qg_vname', name.trim()); };
    ni.onchange = () => {
      const q2 = p.poll;
      if (q2 && q2.state === 'open' && mine[q2.run] != null) room.send('ev', { type: 'vote', run: q2.run, o: mine[q2.run], vid, n: name.trim() });
    };
    root.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => {
      const q2 = p.poll;
      if (!q2 || q2.state !== 'open') return;
      const o = Number(b.dataset.o);
      mine[q2.run] = o;
      saveMine();
      room.send('ev', { type: 'vote', run: q2.run, o, vid, n: name.trim() });
      navigator.vibrate?.(30);
      toast('وصل صوتك ✓', 'ok');
      render();
    }));
  }
  render();
}
