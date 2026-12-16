// جوال الفريق: زر السرعة، الإجابة الصامتة، الرهان، وسائل المساعدة
import { $, esc, ar, toast } from './util.js';
import { rpc, joinRoom } from './net.js';
import { LIFELINES, ROUND_NAMES, SURPRISES, teamNextMatch, matchLabel } from './engine.js';

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

export async function teamApp(root, code, teamId) {
  code = code.toUpperCase();
  let p = null;
  let room = null;
  let lastSeq = -1;
  let orderSel = [];
  let orderQ = null;
  let betVal = null;
  let betQ = null;
  let openDraft = '';
  let pickedLocal = {}; // qid -> answer index chosen locally
  let buzzedLocal = null;

  root.innerHTML = `<div class="center-msg"><div class="spinner"></div><p>جاري الاتصال...</p></div>`;
  try {
    p = await rpc('qg_game_public', { p_code: code });
  } catch {}
  if (!p) {
    root.innerHTML = `<div class="center-msg"><h2>ما لقينا المسابقة</h2><p class="muted">تأكد من الرابط</p></div>`;
    return;
  }
  const me = () => p.teams.find((t) => t.id === teamId);
  if (!me()) {
    root.innerHTML = `<div class="center-msg"><h2>الفريق غير موجود</h2><p class="muted">اطلب الرابط الصحيح من المقدّم</p></div>`;
    return;
  }
  document.title = me().name + ' — ' + p.title;

  const send = (type, extra = {}) => room?.send('ev', { type, team: teamId, ...extra });
  room = joinRoom(code, (event, payload) => {
    if (event !== 'st' || !payload) return;
    if (payload.seq < lastSeq && payload.seq !== 0) return;
    const changed = payload.seq !== lastSeq;
    lastSeq = payload.seq;
    p = payload;
    if (changed) render();
  }, (s) => {
    if (s === 'SUBSCRIBED') send('hello');
    const d = $('#tconn');
    if (d) d.classList.toggle('on', s === 'SUBSCRIBED');
  });
  setInterval(() => send('hello'), 8000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) send('sync'); });

  const T = (id) => p.teams.find((t) => t.id === id) || { name: '—', color: '#555', icon: '❔' };
  const chip = (id) => { const t = T(id); return `<span class="tchip" style="--c:${t.color}"><b>${esc(t.icon)}</b>${esc(t.name)}</span>`; };

  function render() {
    const t = me();
    const m = p.match;
    const inMatch = m && m.teams.includes(teamId);
    const score = inMatch ? m.scores[teamId] : null;
    root.innerHTML = `<div class="team-app" style="--c:${t.color}">
      <div class="team-head"><span class="conn on" id="tconn"></span><span class="ic">${esc(t.icon)}</span><span class="nm">${esc(t.name)}</span>${score != null ? `<span class="tsc">${ar(score)}</span>` : ''}</div>
      <div class="team-body" id="tb">${body(m, inMatch)}</div></div>`;
    bind();
  }

  function waitingMsg() {
    const tr = p.tournament;
    if (p.screen?.kind === 'result' && p.screen.rec?.teams.includes(teamId)) {
      const won = p.screen.rec.winner === teamId;
      return `<div class="verdict ${won ? 'ok' : 'no'}">${won ? '🏆 فزتم!' : 'خسرتم هالمرة 💔'}</div><div class="msg"><small>${ar(p.screen.rec.scores[teamId])} نقطة</small></div>`;
    }
    if (tr) {
      if (tr.champion === teamId) return `<div class="verdict ok">🏆 أنتم أبطال البطولة!</div>`;
      if (!tr.drawDone) return `<div class="msg">⏳ بانتظار القرعة<small>تابعوا الشاشة</small></div>`;
      const nm = teamNextMatch(p, teamId);
      if (nm) {
        const opp = nm.a === teamId ? nm.b : nm.a;
        return `<div class="msg">مباراتكم القادمة<small>${esc(matchLabel(p, nm))}</small></div><div style="text-align:center">${opp ? chip(opp) : '<span class="muted">الخصم يتحدد بعد المباريات الجارية</span>'}</div>`;
      }
      if (tr.champion) return `<div class="msg">انتهت البطولة 👏<small>البطل: ${esc(T(tr.champion).name)}</small></div>`;
      const ko = tr.koBuilt || tr.format === 'knockout';
      return `<div class="msg">${ko ? 'خرجتم من البطولة 💔<small>شكراً على المشاركة</small>' : 'بانتظار نهاية المباريات<small>تابعوا الشاشة</small>'}</div>`;
    }
    return `<div class="msg">⏳ بانتظار بدء المباراة<small>خلّوا هالصفحة مفتوحة</small></div>`;
  }

  function body(m, inMatch) {
    if (!inMatch) {
      if (m) return `<div class="msg">👀 مباراة جارية<small>${m.teams.map((id) => esc(T(id).name)).join(' ضد ')}</small></div>` + waitingMsg();
      return waitingMsg();
    }
    const r = m.rounds[m.ri];
    const c = m.cur;
    if (m.stage === 'intro') return `<div class="msg">استعدوا!<small>الجولة ${ar(m.ri + 1)}: ${ROUND_NAMES[r]}</small></div>`;
    if (m.stage === 'done') return `<div class="msg">انتهت الجولات<small>تابعوا الشاشة للنتيجة</small></div>`;
    if (!c && m.stage === 'roundEnd') return `<div class="msg">انتهت ${ROUND_NAMES[r]}<small>نقاطكم: ${ar(m.scores[teamId])}</small></div>`;
    if (!c && r === 'board') {
      const turn = m.teams[m.turn % m.teams.length];
      if (turn !== teamId) return `<div class="msg">دور ${esc(T(turn).name)} يختار</div>`;
      return `<div class="msg" style="padding:6px">🎯 دوركم! اختاروا سؤال</div>
        <div class="t-board host-board" style="grid-template-columns:repeat(${m.board.cols.length},1fr)">${m.board.cols.map((col, ci) => `<div class="hb-col"><div class="hb-head">${esc(col.icon)}<br>${esc(col.name)}</div>${col.cells.map((cell, ri) => `<button class="${cell.used ? 'used' : ''}" data-pick="${ci}|${ri}">${ar(cell.v)}</button>`).join('')}</div>`).join('')}</div>`;
    }
    if (!c && r === 'speed') return `<div class="msg">⚡ استعدوا للسؤال الجاي</div><button class="buzzer" disabled>اضغط</button>`;
    if (!c) return `<div class="msg">⏳</div>`;
    if (c.state === 'surprise') {
      const s = SURPRISES[c.surprise];
      return `<div class="msg"><span style="font-size:70px">${s.icon}</span><br>${s.name}<small>${s.desc}</small></div>`;
    }
    if (c.kind === 'board') return boardBody(m, c);
    if (c.kind === 'speed') return speedBody(m, c);
    if (c.kind === 'final') return finalBody(m, c);
    return '';
  }

  function verdict(c) {
    const r = c.result?.[teamId];
    const ans = c.q?.answerText ? `<div class="t-q" style="text-align:center">الإجابة: <b>${esc(c.q.answerText)}</b></div>` : '';
    if (c.won?.team === teamId) return `<div class="verdict ok">✅ صح! +${ar(c.won.pts)}</div>${ans}`;
    if (r === true) return `<div class="verdict ok">✅ صح!</div>${ans}`;
    if (r === false) return `<div class="verdict no">❌ خطأ</div>${ans}`;
    if (c.won) return `<div class="msg">${esc(T(c.won.team).name)} جاوب صح</div>${ans}`;
    return `<div class="msg">انكشفت الإجابة</div>${ans}`;
  }

  function answerUI(c, { allowOpenText = true } = {}) {
    const q = c.q;
    const sent = c.subs?.[teamId];
    if (q.type === 'mc' || q.type === 'tf') {
      if (sent) return `<div class="msg">📨 تم إرسال إجابتكم<small>${esc(q.choices[pickedLocal[q.id]] ?? '')}</small></div>`;
      return `<div class="t-choices">${q.choices.map((ch, i) => `<button class="btn ${(c.removed || []).includes(i) ? 'removed' : ''}" data-ans="${i}"><span class="L">${LETTERS[i]}</span>${esc(ch)}</button>`).join('')}</div>`;
    }
    if (q.type === 'order') {
      if (sent) return `<div class="msg">📨 تم إرسال الترتيب</div>`;
      if (orderQ !== q.id) { orderQ = q.id; orderSel = []; }
      return `<p class="muted" style="margin:0;text-align:center">اضغطوا العناصر بالترتيب: من ${esc(q.labels?.[0] || 'الأول')} إلى ${esc(q.labels?.[1] || 'الأخير')}</p>
        <div class="order-pick">${q.items.map((it, i) => { const pos = orderSel.indexOf(i); return `<button class="op ${pos >= 0 ? 'sel' : ''}" data-ord="${i}"><span class="num">${pos >= 0 ? ar(pos + 1) : ''}</span>${esc(it)}</button>`; }).join('')}</div>
        <div class="row"><button class="btn ghost grow" data-ordreset>مسح</button><button class="btn primary grow" data-ordsend ${orderSel.length === q.items.length ? '' : 'disabled'}>إرسال</button></div>`;
    }
    if (sent) return `<div class="msg">📨 تم إرسال إجابتكم</div>`;
    return `<div class="msg" style="padding:10px">🎤 قولوا الإجابة بصوت عالي</div>${allowOpenText ? `<p class="muted" style="text-align:center;margin:0">أو اكتبوها هنا عشان ما يسمعكم أحد:</p><input type="text" id="openIn" value="${esc(openDraft)}" placeholder="اكتب الإجابة"><button class="btn primary wide" data-opensend>إرسال</button>` : ''}`;
  }

  function lifeButtons(m, c, kinds) {
    const life = m.life?.[teamId] || {};
    const items = kinds.filter((k) => p.settings.lifelines?.[k]);
    if (!items.length) return '';
    return `<div class="lifebar">${items.map((k) => {
      let ok = life[k] > 0;
      if (k === 'fifty') ok = ok && c.q.type === 'mc' && c.q.choices.length >= 4 && !(c.removed || []).length && !c.subs?.[teamId];
      if (k === 'double') ok = ok && c.ai === 0 && !c.doubled && !c.subs?.[teamId];
      if (k === 'steal') ok = ok && !c.stealBy && !(teamId in (c.result || {}));
      return `<button class="btn" data-life="${k}" ${ok ? '' : 'disabled'}><span>${LIFELINES[k].icon}</span>${LIFELINES[k].name}</button>`;
    }).join('')}</div>`;
  }

  function boardBody(m, c) {
    if (c.state === 'reveal') return c.gift ? `<div class="verdict ok">🎁 +${ar(c.value)}</div>` : verdict(c);
    const qHead = `<div class="t-q"><div class="muted" style="font-size:14px">${esc(c.q.catIcon)} ${esc(c.q.catName)}، ${ar(c.value * (c.doubled ? 2 : 1))} نقطة${c.doubled ? ' 💥' : ''}</div>${esc(c.q.text)}</div>`;
    if (c.surprise === 'all') return `<div class="msg" style="padding:6px">📣 سؤال للكل!</div>${qHead}${answerUI(c)}`;
    const active = c.queue[c.ai];
    if (active === teamId) {
      return `<div class="msg" style="padding:6px">${c.ai > 0 ? (c.stealBy === teamId ? '🕵️ سرقتوا السؤال!' : '↪️ السؤال تحوّل لكم!') : '🎯 جاوبوا الحين!'}</div>${qHead}${answerUI(c)}${p.settings.phones ? lifeButtons(m, c, ['fifty', 'double']) : ''}`;
    }
    const tried = teamId in (c.result || {});
    return `<div class="msg">${tried ? '❌ إجابتكم كانت خطأ' : `${esc(T(active).name)} يجاوب الحين`}${!tried && c.queue.includes(teamId) ? '<small>إذا أخطأوا ممكن يتحول السؤال لكم</small>' : ''}</div>${qHead}${!tried ? lifeButtons(m, c, ['steal']) : ''}`;
  }

  function speedBody(m, c) {
    if (!c.teams.includes(teamId)) return `<div class="msg">⚖️ سؤال حسم بين فرق ثانية</div>`;
    if (c.state === 'reveal') return verdict(c);
    const locked = (c.locked || []).includes(teamId);
    const pos = (c.order || []).indexOf(teamId);
    if (c.state === 'answer' && c.active === teamId) {
      const q = c.q;
      return `<div class="msg" style="padding:6px">⚡ أنتم الأسرع! جاوبوا</div><div class="t-q">${esc(q.text)}</div>${answerUI(c, { allowOpenText: false })}`;
    }
    if (locked) return `<div class="verdict no">❌ خطأ</div><div class="msg"><small>انتظروا السؤال الجاي</small></div>`;
    const canBuzz = pos < 0 && (c.state === 'buzz' || c.state === 'answer');
    return `<div class="t-q">${esc(c.q.text)}</div>
      ${pos >= 0 ? `<div class="msg">ضغطتوا ${pos === 0 ? 'أول' : 'رقم ' + ar(pos + 1)}!${c.active && c.active !== teamId ? `<small>${esc(T(c.active).name)} يجاوب الحين</small>` : ''}</div>` : c.state === 'answer' ? `<div class="msg"><small>${esc(T(c.active).name)} ضغط أول</small></div>` : ''}
      <button class="buzzer ${buzzedLocal === c.q.id ? 'pressed' : ''}" data-buzz ${canBuzz ? '' : 'disabled'}>اضغط!</button>`;
  }

  function finalBody(m, c) {
    if (c.state === 'bet') {
      const max = Math.max(0, m.scores[teamId] || 0);
      if (betQ !== m.id) { betQ = m.id; betVal = Math.round(max / 2 / 100) * 100; }
      betVal = Math.min(betVal, max);
      const placed = c.bets?.[teamId] != null;
      return `<div class="msg" style="padding:6px">💰 الرهان الأخير<small>الفئة: ${esc(c.q?.catIcon || '')} ${esc(c.q?.catName || '')}</small></div>
        <div class="bet-ui card"><div class="muted">كم تراهنون؟</div><div class="amt" id="betAmt">${ar(betVal)}</div>
        <input type="range" id="betRange" min="0" max="${max}" step="${max >= 500 ? 50 : 10}" value="${betVal}" ${max === 0 ? 'disabled' : ''}>
        <div class="row" style="margin-top:8px"><button class="btn small ghost grow" data-betq="0">صفر</button><button class="btn small ghost grow" data-betq="0.5">النص</button><button class="btn small ghost grow" data-betq="1">الكل</button></div></div>
        <button class="btn primary wide big" data-betsend>${placed ? '✓ تم — تحديث الرهان' : 'ثبّت الرهان'}</button>${max === 0 ? '<p class="muted" style="text-align:center">نقاطكم صفر، فالرهان صفر</p>' : ''}`;
    }
    if (c.state === 'answer') return `<div class="t-q">${esc(c.q.text)}</div>${answerUI(c)}`;
    if (c.state === 'judge') return `<div class="msg">⏳ المقدّم يراجع الإجابات</div>`;
    return verdict(c) + `<div class="msg"><small>الرهان: ${ar(c.bets?.[teamId] || 0)}</small></div>`;
  }

  function bind() {
    const tb = $('#tb');
    if (!tb) return;
    tb.onclick = (e) => {
      const el = e.target.closest('button');
      if (!el || el.disabled) return;
      const c = p.match?.cur;
      if (el.dataset.pick) {
        const [ci, ri] = el.dataset.pick.split('|').map(Number);
        send('pick', { ci, ri });
        el.style.outline = '3px solid #fff';
      } else if (el.dataset.ans != null) {
        pickedLocal[c.q.id] = Number(el.dataset.ans);
        send('answer', { a: Number(el.dataset.ans) });
        el.classList.add('picked');
        tb.querySelectorAll('[data-ans]').forEach((b) => (b.disabled = true));
      } else if (el.dataset.ord != null) {
        const i = Number(el.dataset.ord);
        if (orderSel.includes(i)) orderSel = orderSel.filter((x) => x !== i);
        else orderSel.push(i);
        render();
      } else if (el.hasAttribute('data-ordreset')) {
        orderSel = [];
        render();
      } else if (el.hasAttribute('data-ordsend')) {
        send('answer', { a: orderSel.slice() });
        el.disabled = true;
      } else if (el.hasAttribute('data-opensend')) {
        const v = $('#openIn').value.trim();
        if (!v) return toast('اكتب الإجابة', 'bad');
        send('answer', { a: v });
        openDraft = '';
        el.disabled = true;
      } else if (el.dataset.life) {
        const k = el.dataset.life;
        if (!confirm(`استخدام «${LIFELINES[k].name}»؟ تقدرون تستخدمونها مرة وحدة بس`)) return;
        send('life', { kind: k });
        el.disabled = true;
      } else if (el.hasAttribute('data-buzz')) {
        buzzedLocal = c.q.id;
        send('buzz');
        navigator.vibrate?.(80);
        el.classList.add('pressed');
        el.disabled = true;
      } else if (el.dataset.betq != null) {
        const max = Math.max(0, p.match.scores[teamId] || 0);
        betVal = Math.round((max * Number(el.dataset.betq)) / 10) * 10;
        $('#betRange').value = betVal;
        $('#betAmt').textContent = ar(betVal);
      } else if (el.hasAttribute('data-betsend')) {
        send('bet', { amount: betVal });
        toast('تم إرسال الرهان ✓', 'ok');
      }
    };
    const br = $('#betRange');
    if (br) br.oninput = () => { betVal = Number(br.value); $('#betAmt').textContent = ar(betVal); };
    const oi = $('#openIn');
    if (oi) oi.oninput = () => (openDraft = oi.value);
  }

  render();
  // في حال ما وصلت الحالة المباشرة، نطلبها
  setTimeout(() => send('sync'), 600);
}
