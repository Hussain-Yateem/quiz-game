// جوال الفريق: زر السرعة، الإجابة الصامتة، الرهان، وسائل المساعدة
import { $, esc, ar, toast } from './util.js';
import { rpc, joinRoom } from './net.js';
import { LIFELINES, ROUND_NAMES, ROUND_ICONS, SURPRISES, teamNextMatch, matchLabel } from './engine.js';
import { toggleTheme, themeIcon } from './fx.js';
import { wheelResText } from './wheel.js';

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
  let numQ = null;
  let numDraft = '';
  let numEdit = false;
  let numSent = '';
  const nf = (n) => Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
  let pickedLocal = {}; // qid -> answer index chosen locally
  let buzzedLocal = null;
  let offset = 0;
  let bestLease = 0;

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
    const ls = payload.lease || 0;
    if (ls && ls < bestLease) return; // من جهاز تحكم قديم
    const newer = ls > bestLease;
    if (newer) bestLease = ls;
    if (!newer && payload.seq < lastSeq && payload.seq !== 0) return;
    const changed = payload.seq !== lastSeq || newer;
    lastSeq = payload.seq;
    p = payload;
    offset = Date.now() - payload.now;
    if (changed) render();
  }, (s) => {
    if (s === 'SUBSCRIBED') send('hello');
    const d = $('#tconn');
    if (d) d.classList.toggle('on', s === 'SUBSCRIBED');
  });
  setInterval(() => send('hello'), 8000);
  // إبقاء الشاشة شغالة
  let wl = null;
  const lock = async () => { try { if (!wl && navigator.wakeLock) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => (wl = null)); } } catch {} };
  lock();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) lock(); });
  document.addEventListener('click', lock, { once: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) send('sync'); });

  const T = (id) => p.teams.find((t) => t.id === id) || { name: '—', color: '#555', icon: '❔' };
  const chip = (id) => { const t = T(id); return `<span class="tchip" style="--c:${t.color}"><b>${esc(t.icon)}</b>${esc(t.name)}</span>`; };

  let lastKey = '';
  function render() {
    const t = me();
    const ae = document.activeElement;
    if (ae && ae.id === 'openIn') openDraft = ae.value;
    if (ae && ae.id === 'numIn') numDraft = ae.value;
    // لا نعيد الرسم وهم يكتبون، إلا إذا تغيّر السؤال نفسه
    const cc = p.match?.cur;
    const key = [cc?.kind, cc?.state, cc?.q?.id, cc?.active, !!cc?.subs?.[teamId]].join('|');
    if (ae && (ae.id === 'numIn' || ae.id === 'openIn') && key === lastKey) return;
    lastKey = key;
    const m = p.match;
    const inMatch = m && m.teams.includes(teamId);
    const score = inMatch ? m.scores[teamId] : null;
    root.innerHTML = `<div class="team-app" style="--c:${t.color}">
      <div class="team-head"><span class="ic">${esc(t.icon)}</span><span class="nm">${esc(t.name)} <span class="conn on" id="tconn" style="display:inline-block;vertical-align:middle"></span></span>${score != null ? `<span class="tsc">${ar(score)}</span>` : ''}<button class="theme-btn" id="themeBtn">${themeIcon()}</button></div>
      <div class="team-body" id="tb">${body(m, inMatch)}</div></div>`;
    bind();
  }

  function waitingMsg() {
    const tr = p.tournament;
    if (p.screen?.kind === 'result' && p.screen.rec?.teams.includes(teamId)) {
      const rec = p.screen.rec;
      const cut = rec.cut || 1;
      const pos = (rec.order || [rec.winner]).indexOf(teamId);
      const won = cut > 1 ? pos >= 0 && pos < cut : rec.winner === teamId;
      return `<div class="verdict ${won ? 'ok' : 'no'}">${won ? (cut > 1 ? '🎉 تأهلتوا!' : '🏆 فزتم!') : cut > 1 ? 'ما تأهلتوا هالمرة 💔' : 'خسرتم هالمرة 💔'}</div><div class="msg"><small>${ar(rec.scores[teamId])} نقطة${cut > 1 && pos >= 0 ? `، المركز ${ar(pos + 1)}` : ''}</small></div>`;
    }
    if (tr) {
      if (tr.champion === teamId) return `<div class="verdict ok">🏆 أنتم أبطال البطولة!</div>`;
      if (!tr.drawDone) return `<div class="msg">⏳ بانتظار القرعة<small>تابعوا الشاشة</small></div>`;
      const nm = teamNextMatch(p, teamId);
      if (nm && nm.teams) {
        return `<div class="msg">مباراتكم القادمة<small>${esc(matchLabel(p, nm))}: ${ar(nm.teams.length)} فرق مع بعض</small></div><div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center">${nm.teams.filter((x) => x !== teamId).map(chip).join('')}</div>`;
      }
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
      if (turn !== teamId) return `<div class="msg">دور ${esc(T(turn).name)} ${p.settings.wheel ? 'يدوّر العجلة ويختار' : 'يختار'}</div>`;
      const sp = p.settings.wheel && m.spin && m.spin.turn === turn ? m.spin : null;
      if (p.settings.wheel && !sp) return `<div class="msg" style="padding:10px">🎯 دوركم!</div><button class="btn primary wide wheel-btn" data-spin>🎡 دوّروا العجلة</button>`;
      if (sp && Date.now() - offset < sp.at + sp.dur) return `<div class="msg">🎡 العجلة تدور...</div>`;
      if (sp && sp.res.type === 'lose') return `<div class="verdict no">💨 خسرتوا الدور</div>`;
      const onlyCi = sp && sp.res.type === 'cat' ? sp.res.ci : null;
      const head = sp ? (sp.res.type === 'cat' ? `🎡 الفئة: ${esc(sp.res.icon)} ${esc(sp.res.name)}<small>اختاروا القيمة</small>` : `${esc(wheelResText(sp.res))}<small>اختاروا أي سؤال</small>`) : '🎯 دوركم! اختاروا سؤال';
      return `<div class="msg" style="padding:6px">${head}</div>
        <div class="t-board host-board" style="grid-template-columns:repeat(${m.board.cols.length},1fr)">${m.board.cols.map((col, ci) => `<div class="hb-col"><div class="hb-head">${esc(col.icon)}<br>${esc(col.name)}</div>${col.cells.map((cell, ri) => `<button class="${cell.used ? 'used' : ''} ${onlyCi != null && onlyCi !== ci ? 'dim' : ''}" data-pick="${ci}|${ri}">${ar(cell.v)}</button>`).join('')}</div>`).join('')}</div>`;
    }
    if (!c && (r === 'speed' || r === 'zoom')) return `<div class="msg">${ROUND_ICONS[r]} استعدوا للسؤال الجاي</div><button class="buzzer" disabled>اضغط</button>`;
    if (!c && r === 'order') return `<div class="msg">🔢 استعدوا للترتيب الجاي</div>`;
    if (!c && r === 'closest') return `<div class="msg">🧮 استعدوا لسؤال الأرقام</div>`;
    if (!c && r === 'charades') return `<div class="msg">🎭 استعدوا</div>`;
    if (!c) return `<div class="msg">⏳</div>`;
    if (c.state === 'surprise') {
      const s = SURPRISES[c.surprise];
      return `<div class="msg"><span style="font-size:70px">${s.icon}</span><br>${s.name}<small>${s.desc}</small></div>`;
    }
    if (c.kind === 'board') return boardBody(m, c);
    if (c.kind === 'speed' || c.kind === 'zoom') return speedBody(m, c);
    if (c.kind === 'charades') return charadesBody(m, c);
    if (c.kind === 'order') return orderBody(m, c);
    if (c.kind === 'closest') return closestBody(m, c);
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
      if (q.type === 'mc' && !q.choices) return `<div class="msg">🗣️ قولوا الجواب بصوتكم<small>الخيارات مخفية، والمقدّم يقدر يطلعها بنقاط أقل</small></div>`;
      if (sent) return `<div class="msg">📨 تم إرسال إجابتكم<small>${esc(q.choices?.[pickedLocal[q.id]] ?? '')}</small></div>`;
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
      if (k === 'fifty') ok = ok && c.q.type === 'mc' && (c.q.choices?.length || 0) >= 4 && !(c.removed || []).length && !c.subs?.[teamId];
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

  function charadesBody(m, c) {
    const mine = c.team === teamId;
    if (c.state === 'ready') {
      return mine
        ? `<div class="msg">🎭 دوركم تمثّلون!<small>اختاروا واحد يمثّل، وياخذ هالجوال بيده. الكلمة بتطلع له بس.</small></div><button class="btn primary wide big" data-chstart>جاهزين، ابدأ ▶</button>`
        : `<div class="msg">🎭 ${esc(T(c.team).name)} بيمثّل<small>تابعوا الشاشة</small></div>`;
    }
    if (c.state === 'reveal') return `<div class="verdict ${mine ? 'ok' : ''}">${mine ? `+${ar(c.got.length * 100)}` : esc(T(c.team).name) + ' خلص'}</div><div class="msg"><small>${ar(c.got.length)} كلمات صحيحة</small></div>`;
    if (!mine) return `<div class="msg">🎭 ${esc(T(c.team).name)} يمثّل الحين<small>${ar(c.got.length)} كلمات صحيحة لين الحين</small></div>`;
    const left = (p.settings.charadesSkips || 3) - c.skipped.length;
    return `<div class="muted" style="text-align:center">الفئة: <b>${esc(c.wordCat || '')}</b></div>
      <div class="secret-word" id="secret">👆 اضغط مطوّلاً هنا عشان تشوف الكلمة</div>
      <div class="grid2"><button class="btn ok big" data-chhit="1">✓ خمّنوها</button><button class="btn big" data-chhit="0" ${left > 0 ? '' : 'disabled'}>تخطي (${ar(left)})</button></div>
      <div class="muted" style="text-align:center">${ar(c.got.length)} كلمات صحيحة</div>`;
  }

  function closestBody(m, c) {
    const q = c.q;
    if (c.state === 'reveal') {
      const mine = c.subs?.[teamId]?.a;
      const win = (c.winners || []).includes(teamId);
      return `<div class="verdict ${win ? 'ok' : 'no'}">${win ? (c.exact ? `🎯 بالضبط! +${ar(c.pts?.[teamId] || 0)}` : `✅ أنتم الأقرب! +${ar(c.pts?.[teamId] || 0)}`) : '❌ فيه فريق أقرب'}</div>
        <div class="t-q" style="text-align:center">الجواب: <b>${nf(q.answer)} ${esc(q.unit)}</b>${mine != null ? `<div class="muted" style="margin-top:6px">تخمينكم: ${nf(mine)}</div>` : ''}</div>`;
    }
    if (numQ !== q.id) { numQ = q.id; numDraft = ''; numEdit = false; numSent = ''; }
    const sent = c.subs?.[teamId];
    if (sent && !numEdit) return `<div class="t-q">${esc(q.text)}</div><div class="msg">📨 تم الإرسال<small>${esc(numSent || 'تخمينكم وصل')} ${numSent ? esc(q.unit) : ''}</small></div><button class="btn ghost wide" data-numedit>✏️ تعديل التخمين</button>`;
    return `<div class="t-q">${esc(q.text)}</div>
      <input type="text" inputmode="decimal" id="numIn" value="${esc(numDraft)}" placeholder="اكتبوا الرقم" style="font-size:30px;text-align:center;direction:ltr">
      <div class="muted" style="text-align:center;margin:6px 0">الوحدة: ${esc(q.unit)}</div>
      <button class="btn primary wide" data-numsend>إرسال التخمين</button>`;
  }

  function orderBody(m, c) {
    if (c.state === 'reveal') {
      const n = c.q.items.length;
      const cp = c.cp?.[teamId] || 0;
      return `<div class="verdict ${cp === n ? 'ok' : 'no'}">${cp === n ? '✅ ترتيب كامل!' : `${ar(cp)} من ${ar(n)} في مكانها`}</div><div class="msg"><small>+${ar(c.pts?.[teamId] || 0)} نقطة${c.fastest === teamId ? '، والأسرع ⚡' : ''}</small></div>
        <div class="t-q"><div class="muted" style="font-size:13px">الترتيب الصحيح</div>${c.q.correctOrder ? c.q.correctOrder.map((i, k) => `<div>${ar(k + 1)}. ${esc(c.q.items[i])}</div>`).join('') : ''}</div>`;
    }
    return `<div class="t-q">${esc(c.q.text)}</div>${answerUI(c)}`;
  }

  function bind() {
    const tb0 = $('#themeBtn');
    if (tb0) tb0.onclick = () => { toggleTheme(); tb0.textContent = themeIcon(); };
    const sec = $('#secret');
    if (sec) {
      const show = (e) => { e.preventDefault(); const w = p.match?.cur?.word; sec.classList.add('show'); sec.innerHTML = `<div class="w">${esc(w || '')}</div>`; };
      const hide = () => { sec.classList.remove('show'); sec.textContent = '👆 اضغط مطوّلاً هنا عشان تشوف الكلمة'; };
      sec.addEventListener('pointerdown', show);
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => sec.addEventListener(ev, hide));
      sec.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const tb = $('#tb');
    if (!tb) return;
    tb.onclick = (e) => {
      const el = e.target.closest('button');
      if (!el || el.disabled) return;
      const c = p.match?.cur;
      if (el.hasAttribute('data-spin')) {
        send('spin');
        el.disabled = true;
        navigator.vibrate?.(40);
      } else if (el.hasAttribute('data-chstart')) {
        send('chstart');
        el.disabled = true;
      } else if (el.dataset.chhit != null) {
        send('chhit', { ok: el.dataset.chhit === '1' });
        navigator.vibrate?.(30);
      } else if (el.dataset.pick) {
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
      } else if (el.hasAttribute('data-numsend')) {
        const v = $('#numIn').value.trim();
        const norm = v.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٬,\s]/g, '').replace('٫', '.');
        if (!/^-?\d+(\.\d+)?$/.test(norm)) return toast('اكتب رقم بس', 'bad');
        send('answer', { a: norm });
        numSent = nf(Number(norm));
        numEdit = false;
        numDraft = '';
        el.disabled = true;
        navigator.vibrate?.(30);
      } else if (el.hasAttribute('data-numedit')) {
        numEdit = true;
        render();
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
    const ni = $('#numIn');
    if (ni) ni.oninput = () => (numDraft = ni.value);
  }

  render();
  let spinShown = null;
  setInterval(() => {
    const sp = p?.match?.spin;
    if (sp && spinShown !== sp.at && Date.now() - offset >= sp.at + sp.dur) { spinShown = sp.at; render(); }
  }, 300);
  // في حال ما وصلت الحالة المباشرة، نطلبها
  setTimeout(() => send('sync'), 600);
}
