// رسم شاشة العرض (تُستخدم في التلفزيون وفي معاينة المقدّم)
import { esc, ar } from './util.js';
import { ROUND_NAMES, ROUND_DESC, SURPRISES, LIFELINES, FORMATS, standings, koRoundName, ranking, needsTiebreak } from './engine.js';

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const team = (p, id) => p.teams.find((t) => t.id === id) || { name: '—', color: '#555', icon: '❔' };

function chip(p, id, extra = '') {
  const t = team(p, id);
  return `<span class="tchip ${extra}" style="--c:${t.color}"><b>${esc(t.icon)}</b>${esc(t.name)}</span>`;
}

export function viewKey(p) {
  const s = p.screen?.kind;
  const m = p.match;
  if (s === 'match' && m) {
    const c = m.cur;
    return ['m', m.ri, m.stage, c?.kind, c?.cell?.join('-'), c?.q?.id, c?.state === 'surprise' ? 's' : ''].join('|');
  }
  return s + '|' + (p.screen?.rec?.id || '');
}

export function renderStage(p) {
  if (!p) return `<div class="center-msg"><div class="spinner"></div><p>جاري الاتصال...</p></div>`;
  const k = p.screen?.kind || 'lobby';
  let body = '';
  if (k === 'lobby') body = lobby(p);
  else if (k === 'draw') body = draw(p);
  else if (k === 'bracket') body = bracket(p);
  else if (k === 'standings') body = standingsView(p);
  else if (k === 'result') body = result(p);
  else if (k === 'podium') body = podium(p);
  else if (k === 'match' && p.match) body = matchView(p);
  else body = lobby(p);
  return `<div class="stage-inner k-${k}">${body}</div>`;
}

// ---------- الانتظار ----------
function lobby(p) {
  const t = p.tournament;
  const sub = p.mode === 'tournament' ? `بطولة — ${FORMATS[t.format]}` : 'مباراة سريعة';
  return `
  <div class="lobby">
    <div class="logo-burst">🏆</div>
    <h1 class="big-title">${esc(p.title)}</h1>
    <div class="sub">${sub}</div>
    <div class="teams-grid n${Math.min(p.teams.length, 8)}">
      ${p.teams.map((tm) => `<div class="team-card" style="--c:${tm.color}"><div class="ti">${esc(tm.icon)}</div><div class="tn">${esc(tm.name)}</div>${p.settings.phones ? `<div class="online ${isOnline(p, tm.id) ? 'on' : ''}">${isOnline(p, tm.id) ? 'متصل' : 'غير متصل'}</div>` : ''}</div>`).join('')}
    </div>
    <div class="code-line">رمز المسابقة <b dir="ltr">${esc(p.code)}</b></div>
  </div>`;
}

export function isOnline(p, id) {
  const t = p.online?.[id];
  return t && p.now - t < 25000;
}

// ---------- القرعة ----------
function draw(p) {
  const t = p.tournament;
  const shown = new Set(t.drawOrder.slice(0, t.drawn));
  const last = t.drawOrder[t.drawn - 1];
  const slot = (id) => (id && shown.has(id) ? `<div class="slot filled ${id === last ? 'pop' : ''}">${chip(p, id)}</div>` : `<div class="slot empty">؟</div>`);
  let grid = '';
  if (t.format === 'groups') {
    grid = `<div class="groups-draw">${t.groups.map((g) => `<div class="gcol"><h3>المجموعة ${g.name}</h3>${g.teams.map(slot).join('')}</div>`).join('')}</div>`;
  } else if (t.format === 'league') {
    grid = `<div class="league-draw">${t.drawOrder.map(slot).join('')}</div>`;
  } else {
    const r0 = t.matches.filter((m) => m.stage === 'ko' && m.round === 0).sort((a, b) => a.slot - b.slot);
    grid = `<div class="ko-draw">${r0.map((m) => `<div class="pair">${slot(m.a)}<span class="vs">ضد</span>${m.b ? slot(m.b) : '<div class="slot bye">يتأهل مباشرة</div>'}</div>`).join('')}</div>`;
  }
  const lastT = last ? team(p, last) : null;
  return `
  <div class="draw-view">
    <h2 class="screen-title">🎲 القرعة</h2>
    ${lastT ? `<div class="draw-last A" style="--c:${lastT.color}">${esc(lastT.icon)} ${esc(lastT.name)}</div>` : `<div class="draw-last waiting">بانتظار السحب...</div>`}
    ${grid}
  </div>`;
}

// ---------- شجرة البطولة ----------
function koTree(p) {
  const t = p.tournament;
  const ko = t.matches.filter((m) => m.stage === 'ko');
  const R = Math.log2(t.koSize);
  const cols = [];
  for (let r = 0; r < R; r++) {
    const ms = ko.filter((m) => m.round === r).sort((a, b) => a.slot - b.slot);
    cols.push(`<div class="kcol"><h4>${koRoundName(t.koSize / 2 ** r)}</h4><div class="kms">${ms.map((m) => koBox(p, m)).join('')}</div></div>`);
  }
  const champ = t.champion ? `<div class="kcol champ"><h4>البطل</h4><div class="kms"><div class="champ-box">🏆 ${chip(p, t.champion)}</div></div></div>` : '';
  return `<div class="ktree s${Math.min(t.koSize, 32)}">${cols.join('')}${champ}</div>`;
}
function koBox(p, m) {
  const row = (id, s) => {
    if (!id) return `<div class="kr tbd">${m.status === 'bye' ? 'استراحة' : '—'}</div>`;
    const tm = team(p, id);
    const win = m.w === id && m.status === 'done';
    const lose = m.status === 'done' && m.w !== id;
    return `<div class="kr ${win ? 'win' : ''} ${lose ? 'lose' : ''}" style="--c:${tm.color}"><span>${esc(tm.icon)} ${esc(tm.name)}</span><b>${s != null && m.status === 'done' ? ar(s) : ''}</b></div>`;
  };
  return `<div class="kbox ${m.status}">${row(m.a, m.sa)}${row(m.b, m.sb)}${m.status === 'live' ? '<div class="live-dot">مباشر</div>' : ''}</div>`;
}

function groupTables(p) {
  const t = p.tournament;
  const gm = t.matches.filter((m) => m.stage === 'g');
  return `<div class="gtables g${Math.min(t.groups.length, 8)}">${t.groups
    .map((g, gi) => {
      const st = standings(p, g.teams, gm.filter((m) => m.group === gi));
      return `<div class="gtable"><h3>المجموعة ${g.name}</h3>${table(p, st, t.advance)}</div>`;
    })
    .join('')}</div>`;
}

function table(p, st, adv = 0) {
  return `<table class="stable"><thead><tr><th>#</th><th>الفريق</th><th>لعب</th><th>فاز</th><th>خسر</th><th>الفارق</th><th>النقاط</th></tr></thead><tbody>
  ${st.map((r, i) => `<tr class="${i < adv ? 'adv' : ''}"><td>${ar(i + 1)}</td><td>${chip(p, r.id)}</td><td>${ar(r.p)}</td><td>${ar(r.w)}</td><td>${ar(r.l)}</td><td dir="ltr">${ar(r.f - r.a)}</td><td><b>${ar(r.pts)}</b></td></tr>`).join('')}
  </tbody></table>`;
}

function bracket(p) {
  const t = p.tournament;
  if (!t) return lobby(p);
  if (t.format === 'league') return standingsView(p);
  let inner;
  if (t.format === 'groups' && !t.koBuilt) inner = groupTables(p);
  else inner = koTree(p);
  return `<div class="bracket-view"><h2 class="screen-title">${t.format === 'groups' && !t.koBuilt ? '📊 ترتيب المجموعات' : '🗺️ شجرة البطولة'}</h2>${inner}${nextUp(p)}</div>`;
}

function standingsView(p) {
  const t = p.tournament;
  if (!t) return lobby(p);
  if (t.format === 'groups') return `<div class="bracket-view"><h2 class="screen-title">📊 ترتيب المجموعات</h2>${groupTables(p)}${nextUp(p)}</div>`;
  const st = standings(p, p.teams.map((x) => x.id), t.matches);
  return `<div class="bracket-view"><h2 class="screen-title">📊 جدول الدوري</h2><div class="ltable">${table(p, st, 1)}</div>${nextUp(p)}</div>`;
}

function nextUp(p) {
  const t = p.tournament;
  if (t.champion) return `<div class="next-up done">🏆 البطل: ${chip(p, t.champion)}</div>`;
  const nm = t.matches.find((m) => m.status === 'live') || t.matches.find((m) => m.status === 'pending' && m.a && m.b);
  if (!nm) return '';
  return `<div class="next-up">${nm.status === 'live' ? 'المباراة الحالية' : 'المباراة القادمة'}: ${chip(p, nm.a)} <span class="vs">ضد</span> ${chip(p, nm.b)}</div>`;
}

// ---------- النتائج ----------
function result(p) {
  const rec = p.screen.rec;
  if (!rec) return lobby(p);
  const order = rec.teams.slice().sort((a, b) => rec.scores[b] - rec.scores[a] || (b === rec.winner) - (a === rec.winner));
  const w = team(p, rec.winner);
  return `
  <div class="result-view">
    <div class="confetti"></div>
    <div class="crown">👑</div>
    <h2 class="winner-name" style="--c:${w.color}">${esc(w.icon)} ${esc(w.name)}</h2>
    <div class="sub">الفائز في المباراة</div>
    <div class="final-scores">
      ${order.map((id, i) => { const t = team(p, id); return `<div class="fs-row ${i === 0 ? 'first' : ''}" style="--c:${t.color}"><span class="pos">${ar(i + 1)}</span><span class="nm">${esc(t.icon)} ${esc(t.name)}</span><b>${ar(rec.scores[id])}</b></div>`; }).join('')}
    </div>
  </div>`;
}

function podium(p) {
  const t = p.tournament;
  const pod = t?.podium || [];
  const place = (i, cls, medal) => {
    const id = pod[i];
    if (!id) return '';
    const tm = team(p, id);
    return `<div class="pod ${cls}" style="--c:${tm.color}"><div class="pod-team"><div class="pi">${esc(tm.icon)}</div><div class="pn">${esc(tm.name)}</div></div><div class="pod-block"><span>${medal}</span></div></div>`;
  };
  return `
  <div class="podium-view">
    <div class="confetti"></div>
    <h2 class="screen-title">🏆 ${esc(p.title)}</h2>
    <div class="podium">${place(1, 'p2', '🥈')}${place(0, 'p1', '🥇')}${place(2, 'p3', '🥉')}</div>
    ${pod[0] ? `<div class="champ-line">بطل البطولة: <b style="color:${team(p, pod[0]).color}">${esc(team(p, pod[0]).name)}</b></div>` : ''}
  </div>`;
}

// ---------- المباراة ----------
function matchView(p) {
  const m = p.match;
  const r = m.rounds[m.ri];
  const c = m.cur;
  let center = '';
  if (m.stage === 'intro') center = roundIntro(p, m, r);
  else if (m.stage === 'done') center = matchDone(p, m);
  else if (m.stage === 'roundEnd' && !c) center = roundEnd(p, m, r);
  else if (c?.state === 'surprise') center = surprise(p, c);
  else if (c?.gift) center = `<div class="surprise A"><div class="s-icon">🎁</div><div class="s-name">هدية!</div><div class="s-desc">${chip(p, c.queue[0])}</div><div class="s-val">+${ar(c.value)} نقطة</div></div>`;
  else if (c && !c.q) center = '';
  else if (c && c.kind === 'final') center = finalView(p, m, c);
  else if (c) center = questionView(p, m, c);
  else if (r === 'board') center = boardView(p, m);
  else if (r === 'speed') center = speedWait(p, m);
  else center = '';
  const header = `<div class="mhead"><div class="mtitle">${esc(p.title)}</div><div class="mround">${ROUND_NAMES[r] || ''}${r === 'speed' && m.speed ? ` <small>سؤال ${ar(Math.min(m.speed.total, m.speed.total - m.speed.left + 1))} من ${ar(m.speed.total)}</small>` : ''}</div></div>`;
  return `<div class="match">${header}<div class="mcenter">${center}</div>${scorebar(p, m)}</div>`;
}

function scorebar(p, m) {
  const c = m.cur;
  const active = c ? (c.queue ? c.queue[c.ai] : c.active) : null;
  const turn = m.rounds[m.ri] === 'board' && !c && m.stage === 'play' ? m.teams[m.turn % m.teams.length] : null;
  return `<div class="scorebar n${m.teams.length}">${m.teams
    .map((id) => {
      const t = team(p, id);
      const life = m.life?.[id] || {};
      const lifeIcons = Object.entries(LIFELINES).filter(([k]) => p.settings.lifelines?.[k]).map(([k, v]) => `<i class="${life[k] > 0 ? '' : 'used'}" title="${v.name}">${v.icon}</i>`).join('');
      const answered = c?.subs?.[id] ? '<span class="ans-dot">✓</span>' : '';
      return `<div class="sc ${id === active ? 'active' : ''} ${id === turn ? 'turn' : ''}" style="--c:${t.color}">
        <div class="sci">${esc(t.icon)}</div>
        <div class="scn">${esc(t.name)}${answered}</div>
        <div class="scs" data-score="${m.scores[id]}">${ar(m.scores[id])}</div>
        ${m.rounds[m.ri] === 'board' && lifeIcons ? `<div class="scl">${lifeIcons}</div>` : ''}
      </div>`;
    })
    .join('')}</div>`;
}

function roundIntro(p, m, r) {
  return `<div class="round-intro A">
    <div class="ri-num">الجولة ${ar(m.ri + 1)} من ${ar(m.rounds.length)}</div>
    <div class="ri-name">${ROUND_NAMES[r]}</div>
    <div class="ri-desc">${ROUND_DESC[r]}</div>
    <div class="ri-teams">${m.teams.map((id) => chip(p, id)).join('<span class="vs">ضد</span>')}</div>
  </div>`;
}

function roundEnd(p, m, r) {
  const rk = ranking(m);
  return `<div class="round-end A"><div class="re-title">انتهت ${ROUND_NAMES[r]}</div>
  <div class="final-scores">${rk.map((id, i) => { const t = team(p, id); return `<div class="fs-row ${i === 0 ? 'first' : ''}" style="--c:${t.color}"><span class="pos">${ar(i + 1)}</span><span class="nm">${esc(t.icon)} ${esc(t.name)}</span><b>${ar(m.scores[id])}</b></div>`; }).join('')}</div></div>`;
}

function matchDone(p, m) {
  const tie = needsTiebreak(m);
  const rk = ranking(m);
  return `<div class="round-end A"><div class="re-title">${tie ? '⚖️ تعادل! سؤال الحسم' : 'انتهت المباراة'}</div>
  <div class="final-scores">${rk.map((id, i) => { const t = team(p, id); return `<div class="fs-row ${i === 0 && !tie ? 'first' : ''}" style="--c:${t.color}"><span class="pos">${ar(i + 1)}</span><span class="nm">${esc(t.icon)} ${esc(t.name)}${m.tieWinner === id ? ' ⚡' : ''}</span><b>${ar(m.scores[id])}</b></div>`; }).join('')}</div></div>`;
}

function boardView(p, m) {
  const turn = m.teams[m.turn % m.teams.length];
  const b = m.board;
  return `<div class="board-wrap">
    <div class="turn-banner">دور ${chip(p, turn)} يختار</div>
    <div class="board cols${b.cols.length}">
      ${b.cols.map((col) => `<div class="bcol"><div class="bhead" style="--c:${col.color}"><span>${esc(col.icon)}</span>${esc(col.name)}</div>${col.cells.map((cell) => `<div class="bcell ${cell.used ? 'used' : ''}">${cell.used ? '' : ar(cell.v)}</div>`).join('')}</div>`).join('')}
    </div>
  </div>`;
}

function surprise(p, c) {
  const s = SURPRISES[c.surprise];
  return `<div class="surprise A"><div class="s-icon">${s.icon}</div><div class="s-name">${s.name}</div><div class="s-desc">${s.desc}</div><div class="s-val">${ar(c.value * (c.surprise === 'double' ? 2 : 1))} نقطة</div></div>`;
}

function speedWait(p, m) {
  return `<div class="speed-wait A"><div class="bolt">⚡</div><div>استعدوا... السؤال جاي</div></div>`;
}

function timerHtml(c) {
  if (!c.timer) return `<div class="timer idle"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/></svg><span>—</span></div>`;
  return `<div class="timer" data-timer-end="${c.timer.end ?? ''}" data-timer-left="${c.timer.left ?? ''}" data-timer-dur="${c.timer.dur}" data-paused="${c.timer.paused ? 1 : 0}">
    <svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="44"/><circle class="fg" cx="50" cy="50" r="44"/></svg><span></span></div>`;
}

function questionBody(p, c, { showChosen = true } = {}) {
  const q = c.q;
  const revealed = c.revealed;
  let out = '';
  if (q.image) out += `<img class="qimg" src="${esc(q.image)}" alt="" referrerpolicy="no-referrer">`;
  if (q.type === 'mc' || q.type === 'tf') {
    const chosen = new Set();
    if (showChosen && revealed) Object.values(c.subs || {}).forEach((s) => s && s.a != null && chosen.add(Number(s.a)));
    out += `<div class="choices n${q.choices.length}">${q.choices
      .map((ch, i) => {
        const cls = [(c.removed || []).includes(i) ? 'removed' : '', revealed && q.correct === i ? 'correct' : '', revealed && chosen.has(i) && q.correct !== i ? 'wrong' : ''].join(' ');
        return `<div class="choice ${cls}"><span class="L">${LETTERS[i]}</span><span class="T">${esc(ch)}</span></div>`;
      })
      .join('')}</div>`;
  } else if (q.type === 'order') {
    const items = revealed && q.correctOrder ? q.correctOrder.map((i) => q.items[i]) : q.items;
    out += `<div class="order-list ${revealed && q.correctOrder ? 'solved' : ''}"><div class="ol-lab">${esc(q.labels?.[0] || '')}</div>${items.map((it, i) => `<div class="oitem"><span class="L">${revealed && q.correctOrder ? ar(i + 1) : LETTERS[i]}</span>${esc(it)}</div>`).join('')}<div class="ol-lab">${esc(q.labels?.[1] || '')}</div></div>`;
  } else if (revealed && q.answerText) {
    out += `<div class="open-answer">${esc(q.answerText)}</div>`;
  } else if (!revealed) {
    out += `<div class="open-hint">🎤 إجابة مفتوحة</div>`;
  }
  if (revealed && (q.type === 'mc' || q.type === 'tf') && q.answerText && !q.choices) out += `<div class="open-answer">${esc(q.answerText)}</div>`;
  return out;
}

function questionView(p, m, c) {
  const q = c.q;
  const active = c.queue ? c.queue[c.ai] : c.active;
  let side = '';
  if (c.kind === 'board') {
    if (c.surprise === 'all') {
      side = `<div class="who all">📣 كل الفرق تجاوب</div><div class="answered-list">${m.teams.map((id) => `<div class="al ${c.subs?.[id] ? 'done' : ''}">${chip(p, id)}${c.revealed ? (c.result[id] ? '✅' : '❌') : c.subs?.[id] ? '✓' : '…'}</div>`).join('')}</div>`;
    } else if (c.state === 'reveal') {
      side = c.won ? `<div class="who win">${chip(p, c.won.team)}<div class="plus">+${ar(c.won.pts)}</div></div>` : `<div class="who none">ما أحد جاوب صح</div>`;
    } else {
      const isPass = c.ai > 0;
      side = `<div class="who">${isPass ? (active === c.stealBy ? '🕵️ سرقة!' : '↪️ تحويل السؤال') : 'يجاوب الآن'}${chip(p, active, 'big')}</div>`;
      if (c.queue.length > 1) side += `<div class="queue">${c.queue.map((id, i) => `<span class="${i < c.ai ? 'done' : i === c.ai ? 'now' : ''}">${chip(p, id)}</span>`).join('')}</div>`;
    }
    if (c.lastLife && Date.now() - c.lastLife.at < 8000) side += `<div class="life-flash">${LIFELINES[c.lastLife.kind].icon} ${esc(team(p, c.lastLife.team).name)} استخدم ${LIFELINES[c.lastLife.kind].name}</div>`;
  } else if (c.kind === 'speed') {
    if (c.state === 'buzz') side = `<div class="who buzz-open">⚡ اضغطوا الزر!</div>`;
    else if (c.state === 'reveal') side = c.won ? `<div class="who win">${chip(p, c.won.team)}<div class="plus">${c.tiebreak ? 'فاز بالحسم!' : '+' + ar(c.won.pts)}</div></div>` : `<div class="who none">ما أحد جاوب صح</div>`;
    else side = `<div class="who">أسرع فريق${chip(p, active, 'big')}</div>`;
    if (c.order?.length) side += `<div class="queue buzz">${c.order.map((id, i) => `<span class="${(c.locked || []).includes(id) ? 'done' : id === active ? 'now' : ''}">${ar(i + 1)}. ${chip(p, id)}</span>`).join('')}</div>`;
  }
  const value = c.kind === 'board' ? `<span class="qval">${ar(c.value * (c.doubled ? 2 : 1))}${c.doubled ? ' 💥' : ''}</span>` : c.tiebreak ? '<span class="qval">⚖️ سؤال الحسم</span>' : '';
  return `<div class="qview">
    <div class="qmain A">
      <div class="qmeta"><span class="qcat">${esc(q.catIcon)} ${esc(q.catName)}</span>${value}</div>
      <div class="qtext ${q.text.length > 90 ? 'long' : ''}">${esc(q.text)}</div>
      ${questionBody(p, c)}
    </div>
    <div class="qside">${c.state === 'reveal' ? '' : timerHtml(c)}${side}</div>
  </div>`;
}

function finalView(p, m, c) {
  if (c.state === 'bet') {
    return `<div class="final-bet A"><div class="fb-title">💰 الرهان الأخير</div>
      <div class="fb-cat">الفئة: <b>${esc(c.q?.catIcon || '')} ${esc(c.q?.catName || '')}</b></div>
      <div class="fb-sub">كل فريق يحدد كم نقطة يراهن عليها</div>
      <div class="answered-list">${m.teams.map((id) => `<div class="al ${c.bets?.[id] != null ? 'done' : ''}">${chip(p, id)}${c.bets?.[id] != null ? '✓ راهن' : '… يفكر'}</div>`).join('')}</div></div>`;
  }
  const q = c.q;
  let side = '';
  if (c.state === 'answer') side = timerHtml(c) + `<div class="answered-list">${m.teams.map((id) => `<div class="al ${c.subs?.[id] ? 'done' : ''}">${chip(p, id)}${c.subs?.[id] ? '✓' : '…'}</div>`).join('')}</div>`;
  else if (c.state === 'judge') side = `<div class="who">⏳ المقدّم يراجع الإجابات</div>`;
  else
    side = `<div class="final-res">${m.teams
      .map((id) => {
        const ok = c.result?.[id];
        const s = c.subs?.[id];
        const ans = s?.a != null ? (q.choices ? q.choices[Number(s.a)] : s.a) : '—';
        return `<div class="fr ${ok ? 'ok' : 'no'}">${chip(p, id)}<div class="fra">${esc(ans)}</div><div class="frb">${ok ? '+' : '−'}${ar(c.bets?.[id] || 0)}</div></div>`;
      })
      .join('')}</div>`;
  return `<div class="qview">
    <div class="qmain A"><div class="qmeta"><span class="qcat">${esc(q.catIcon)} ${esc(q.catName)}</span><span class="qval">💰 الرهان الأخير</span></div>
      <div class="qtext">${esc(q.text)}</div>${questionBody(p, c, { showChosen: false })}</div>
    <div class="qside">${side}</div></div>`;
}

// ---------- المؤقت ----------
export function tickTimers(root, offset = 0, onTick) {
  root.querySelectorAll('.timer[data-timer-dur]').forEach((el) => {
    const dur = Number(el.dataset.timerDur) * 1000;
    let left;
    if (el.dataset.paused === '1') left = Number(el.dataset.timerLeft);
    else left = Number(el.dataset.timerEnd) + offset - Date.now();
    left = Math.max(0, left);
    const frac = dur ? left / dur : 0;
    const fg = el.querySelector('.fg');
    if (fg) fg.style.strokeDashoffset = String(276.5 * (1 - frac));
    const secs = Math.ceil(left / 1000);
    const span = el.querySelector('span');
    const txt = el.dataset.paused === '1' ? '⏸' : ar(secs);
    if (span.textContent !== txt) {
      span.textContent = txt;
      if (onTick && el.dataset.paused !== '1') onTick(secs);
    }
    el.classList.toggle('low', secs <= 5 && left > 0);
    el.classList.toggle('out', left <= 0);
  });
}
