// رسم شاشة العرض (تُستخدم في التلفزيون وفي معاينة المقدّم)
import { esc, ar } from './util.js';
import { wheelSegsFrom, wheelResText } from './wheel.js';
import { qrSvg } from './qr.js';
import { POLL_GROUPS } from './polls.js';
import { ROUND_NAMES, ROUND_DESC, ROUND_ICONS, SURPRISES, LIFELINES, FORMATS, standings, koRoundName, ranking, needsTiebreak, zoomPoints } from './engine.js';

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
    return ['m', m.ri, m.stage, c?.kind, c?.cell?.join('-'), c?.q?.id, c?.state === 'surprise' ? 's' : '', c?.kind === 'charades' ? c.team + c.state : '', m.spin ? m.spin.at : ''].join('|');
  }
  return s + '|' + (p.screen?.rec?.id || '') + '|' + (p.screen?.i ?? '') + '|' + (p.screen?.at ?? '') + '|' + (s === 'poll' ? (p.poll?.run || '') + (p.poll?.state || '') + (p.poll?.correct ?? '') : '');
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
  else if (k === 'opening') body = opening(p);
  else if (k === 'awards') body = awards(p);
  else if (k === 'poll' && p.poll) body = pollView(p);
  else if (k === 'hall') body = hallView(p);
  else if (k === 'match' && p.match) body = matchView(p);
  else body = lobby(p);
  return `<div class="stage-inner k-${k}">${body}</div>`;
}

// ---------- الانتظار ----------
function lobby(p) {
  const t = p.tournament;
  const sub = p.mode === 'tournament' ? `بطولة — ${FORMATS[t.format]}` : 'مباراة سريعة';
  if (p.settings.phones && p.teams.length <= 18 && p.teams.some((tm) => !isOnline(p, tm.id))) return qrLobby(p, sub);
  return `
  <div class="lobby">
    <div class="logo-burst">🏆</div>
    <h1 class="big-title">${esc(p.title)}</h1>
    <div class="sub">${sub}</div>
    <div class="teams-grid n${Math.min(p.teams.length, 8)} stg">
      ${p.teams.map((tm) => `<div class="team-card" style="--c:${tm.color}"><div class="ti">${esc(tm.icon)}</div><div class="tn">${esc(tm.name)}</div>${p.settings.phones ? `<div class="online ${isOnline(p, tm.id) ? 'on' : ''}">${isOnline(p, tm.id) ? 'متصل' : 'غير متصل'}</div>` : ''}</div>`).join('')}
    </div>
    <div class="code-line">رمز المسابقة <b dir="ltr">${esc(p.code)}</b></div>
  </div>`;
}

// شاشة الانتظار مع رمز مسح لكل فريق: يمسحونه بكاميرا الجوال ويدخلون على طول
function qrLobby(p, sub) {
  const n = p.teams.length;
  const cols = n <= 5 ? n : n <= 10 ? 5 : 6;
  const rows = Math.ceil(n / cols);
  const qs = Math.floor(Math.max(90, Math.min(230, 640 / rows - 84, 1480 / cols - 56)));
  const base = location.origin + location.pathname;
  const cards = p.teams.map((tm) => {
    const on = isOnline(p, tm.id);
    const inner = on
      ? `<div class="qr-ok" style="width:${qs}px;height:${qs}px"><span>✅</span><b>متصل</b></div>`
      : `<div class="qr-img" style="width:${qs}px;height:${qs}px">${qrSvg(`${base}?t=${p.code}&k=${tm.id}`, { size: qs })}</div>`;
    return `<div class="qr-card ${on ? 'on' : ''}" style="--c:${tm.color}"><div class="qr-name"><span>${esc(tm.icon)}</span>${esc(tm.name)}</div>${inner}</div>`;
  }).join('');
  return `<div class="lobby qr-lobby">
    <div class="qr-head"><h1 class="big-title" style="font-size:${rows > 2 ? 46 : 60}px">${esc(p.title)}</h1><div class="sub">${sub}</div></div>
    <div class="qr-hint">📱 كل فريق يمسح رمزه بكاميرا الجوال</div>
    <div class="qr-grid stg" style="grid-template-columns:repeat(${cols}, auto)">${cards}</div>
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
  if (t.format === 'groups' || t.format === 'multi') {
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

function multiGroups(p) {
  const t = p.tournament;
  return `<div class="groups-draw stg">${t.groups
    .map((g, gi) => {
      const m = t.matches.find((x) => x.stage === 'gm' && x.group === gi);
      const live = m?.status === 'live';
      const ids = m?.ranking || g.teams;
      const rows = ids.map((id, i) => {
        const q = m?.ranking && i < t.advance;
        return `<div class="slot filled" style="justify-content:space-between;display:flex;padding:0 14px;${q ? 'background:var(--ok-bg);border-radius:14px' : ''}">${chip(p, id)}${m?.ranking ? `<b style="color:var(--gold);font-family:var(--display)">${ar(m.scores[id])}${q ? ' ✓' : ''}</b>` : ''}</div>`;
      }).join('');
      return `<div class="gcol ${live ? 'live' : ''}" style="${live ? 'border-color:var(--gold)' : ''}"><h3>المجموعة ${g.name}</h3><div class="muted" style="text-align:center;font-size:18px">${m?.status === 'done' ? 'انتهت' : live ? '🔴 تلعب الحين' : 'لم تلعب بعد'}</div>${rows}</div>`;
    })
    .join('')}</div>`;
}

function groupTables(p) {
  const t = p.tournament;
  if (t.format === 'multi') return multiGroups(p);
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
  const grp = (t.format === 'groups' || t.format === 'multi') && !t.koBuilt;
  const inner = grp ? groupTables(p) : koTree(p);
  return `<div class="bracket-view"><h2 class="screen-title">${grp ? '📊 المجموعات' : '🗺️ شجرة البطولة'}</h2>${inner}${nextUp(p)}</div>`;
}

function standingsView(p) {
  const t = p.tournament;
  if (!t) return lobby(p);
  if (t.format === 'groups' || t.format === 'multi') return `<div class="bracket-view"><h2 class="screen-title">📊 المجموعات</h2>${groupTables(p)}${nextUp(p)}</div>`;
  const st = standings(p, p.teams.map((x) => x.id), t.matches);
  return `<div class="bracket-view"><h2 class="screen-title">📊 جدول الدوري</h2><div class="ltable">${table(p, st, 1)}</div>${nextUp(p)}</div>`;
}

function nextUp(p) {
  const t = p.tournament;
  if (t.champion) return `<div class="next-up done">🏆 البطل: ${chip(p, t.champion)}</div>`;
  const nm = t.matches.find((m) => m.status === 'live') || t.matches.find((m) => m.status === 'pending' && (m.teams || (m.a && m.b)));
  if (!nm) return '';
  const lbl = nm.status === 'live' ? 'المباراة الحالية' : 'المباراة القادمة';
  if (nm.teams) return `<div class="next-up">${lbl}: <b style="color:var(--gold)">المجموعة ${t.groups[nm.group].name}</b> <span class="muted">(${ar(nm.teams.length)} فرق مع بعض)</span></div>`;
  return `<div class="next-up">${lbl}: ${chip(p, nm.a)} <span class="vs">ضد</span> ${chip(p, nm.b)}</div>`;
}

// ---------- النتائج ----------
function result(p) {
  const rec = p.screen.rec;
  if (!rec) return lobby(p);
  const order = rec.order || rec.teams.slice().sort((a, b) => rec.scores[b] - rec.scores[a] || (b === rec.winner) - (a === rec.winner));
  const w = team(p, rec.winner);
  return `
  <div class="result-view">
    <div class="confetti"></div>
    <div class="crown">👑</div>
    <h2 class="winner-name" style="--c:${w.color}">${esc(w.icon)} ${esc(w.name)}</h2>
    <div class="sub">${rec.cut > 1 ? `المتأهلون: ${order.slice(0, rec.cut).map((id) => esc(team(p, id).name)).join(' و')}` : 'الفائز في المباراة'}</div>
    <div class="final-scores stg">
      ${order.map((id, i) => { const t = team(p, id); return `<div class="fs-row ${i < (rec.cut || 1) ? 'first' : ''}" style="--c:${t.color}"><span class="pos">${ar(i + 1)}</span><span class="nm">${esc(t.icon)} ${esc(t.name)}</span><b>${ar(rec.scores[id])}</b></div>`; }).join('')}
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
const hostNow = (p) => Date.now() - (p._off || 0);
export function spinPhase(p) {
  const m = p.match;
  if (!p.settings.wheel || !m || m.cur || m.stage !== 'play' || m.rounds[m.ri] !== 'board') return null;
  const turn = m.teams[m.turn % m.teams.length];
  const sp = m.spin && m.spin.turn === turn ? m.spin : null;
  if (!sp) return 'idle';
  const t = hostNow(p) - sp.at;
  if (t < sp.dur + 1600 || sp.res.type === 'lose') return 'wheel';
  return 'board';
}

function matchView(p) {
  const m = p.match;
  const r = m.rounds[m.ri];
  const c = m.cur;
  let center = '';
  const sph = spinPhase(p);
  if (m.stage === 'intro') center = roundIntro(p, m, r);
  else if (m.stage === 'done') center = matchDone(p, m);
  else if (m.stage === 'roundEnd' && (!c || c.kind !== 'final')) center = roundEnd(p, m, r);
  else if (c?.state === 'surprise') center = surprise(p, c);
  else if (c?.gift) center = `<div class="surprise A"><div class="s-icon">🎁</div><div class="s-name">هدية!</div><div class="s-desc">${chip(p, c.queue[0])}</div><div class="s-val">+${ar(c.value)} نقطة</div></div>`;
  else if (c?.kind === 'final') center = finalView(p, m, c);
  else if (c?.kind === 'charades') center = charadesView(p, m, c);
  else if (c?.kind === 'order') center = orderRoundView(p, m, c);
  else if (c?.kind === 'closest') center = closestView(p, m, c);
  else if (c?.kind === 'zoom') center = zoomView(p, m, c);
  else if (c && c.q) center = questionView(p, m, c);
  else if (c) center = '';
  else if (r === 'board' && (sph === 'idle' || sph === 'wheel')) center = wheelView(p, m, sph);
  else if (r === 'board') center = boardView(p, m);
  else if (r === 'speed') center = waitView('⚡', 'استعدوا... السؤال جاي');
  else if (r === 'zoom') center = waitView('🔍', 'استعدوا للصورة الجاية');
  else if (r === 'order') center = waitView('🔢', 'استعدوا للترتيب');
  else if (r === 'closest') center = waitView('🧮', 'استعدوا... سؤال الأرقام جاي');
  else if (r === 'charades') center = waitView('🎭', 'الفريق التالي يستعد');
  const left = r === 'speed' && m.speed ? m.speed : r === 'zoom' && m.zoom ? m.zoom : r === 'order' && m.ord ? m.ord : r === 'closest' && m.cl ? m.cl : null;
  const header = `<div class="mhead"><div class="mtitle">${esc(p.title)}</div><div class="mround">${ROUND_ICONS[r] || ''} ${ROUND_NAMES[r] || ''}${left ? ` <small>${ar(Math.min(left.total, left.total - left.left + 1))} من ${ar(left.total)}</small>` : ''}</div></div>`;
  return `<div class="match">${header}<div class="mcenter">${center}</div>${scorebar(p, m)}</div>`;
}

function waitView(icon, text) {
  return `<div class="speed-wait A"><div class="bolt">${icon}</div><div>${text}</div></div>`;
}

// ---------- عجلة الحظ ----------
function wheelSvg(segs) {
  const n = segs.length;
  const R = 290;
  const cx = 300;
  const seg = (2 * Math.PI) / n;
  const pt = (a, r) => [cx + r * Math.sin(a), cx - r * Math.cos(a)];
  return segs
    .map((s, i) => {
      const a0 = i * seg;
      const a1 = a0 + seg;
      const [x0, y0] = pt(a0, R);
      const [x1, y1] = pt(a1, R);
      const mid = a0 + seg / 2;
      const [tx, ty] = pt(mid, R * 0.64);
      const deg = (mid * 180) / Math.PI;
      const label = s.name.length > 12 ? s.name.slice(0, 11) + '…' : s.name;
      return `<path d="M${cx},${cx} L${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 ${seg > Math.PI ? 1 : 0},1 ${x1.toFixed(1)},${y1.toFixed(1)} Z" fill="${s.color || '#888'}" fill-opacity="${i % 2 ? 0.78 : 0.92}" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>
        <g transform="translate(${tx.toFixed(1)},${ty.toFixed(1)}) rotate(${deg.toFixed(1)})"><text text-anchor="middle" y="-8" font-size="30">${esc(s.icon)}</text><text text-anchor="middle" y="26" font-size="${n > 7 ? 18 : 21}" font-weight="700" fill="#fff" font-family="Noto Kufi Arabic, sans-serif">${esc(label)}</text></g>`;
    })
    .join('');
}
function segsFor(p, m) {
  if (m.spin) return m.spin.segs;
  return wheelSegsFrom(m.board, p.settings.wheelCfg);
}
export { wheelSvg };
function wheelView(p, m, phase) {
  const turn = m.teams[m.turn % m.teams.length];
  const sp = m.spin && m.spin.turn === turn ? m.spin : null;
  const segs = segsFor(p, m);
  let rot = '';
  let side = '';
  if (sp) {
    const el = Math.max(0, hostNow(p) - sp.at) / 1000;
    rot = `class="wheel-rot" style="--from:${sp.from}deg;--to:${sp.to}deg;--dur:${sp.dur / 1000}s;--delay:-${Math.min(el, sp.dur / 1000).toFixed(2)}s"`;
    const resDelay = Math.max(0, sp.dur / 1000 - el);
    const res = esc(wheelResText(sp.res));
    side = `<div class="wt">${chip(p, turn, 'big')}</div><div class="wr" style="--res-delay:${resDelay.toFixed(2)}s">${res}</div>`;
  } else {
    rot = `style="transform:rotate(${(m.spinRot || 0) % 360}deg);transform-origin:300px 300px"`;
    side = `<div class="wt">🎡 عجلة الحظ</div><div style="font-size:30px;margin-top:18px">دور ${chip(p, turn, 'big')}</div><div class="muted" style="font-size:24px;margin-top:16px">دوّروا العجلة من الجوال</div>`;
  }
  return `<div class="wheel-scene A"><div class="wheel-wrap"><div class="wheel-pointer"></div><svg class="wheel" viewBox="0 0 600 600"><g ${rot}>${wheelSvg(segs)}</g><circle cx="300" cy="300" r="292" fill="none" stroke="var(--gold)" stroke-width="6"/></svg><div class="wheel-hub">🎡</div></div><div class="wheel-side">${side}</div></div>`;
}

// ---------- مثّلها ----------
function charadesView(p, m, c) {
  if (c.state === 'ready') {
    return `<div class="ch-main A"><div class="ch-icon">🎭</div><div class="ch-title">دور ${chip(p, c.team, 'big')}</div><div class="ch-cat">جهزوا الممثل. الكلمة بتطلع على جوال الفريق</div></div>`;
  }
  if (c.state === 'reveal') {
    return `<div class="ch-main A"><div class="ch-title">${chip(p, c.team, 'big')}</div><div class="ch-count">+${ar(c.got.length * 100)}</div><div class="muted" style="font-size:26px">${ar(c.got.length)} كلمات صحيحة</div>
      <div class="ch-words">${c.got.map((w) => `<span>${esc(w)}</span>`).join('')}${c.skipped.map((w) => `<span class="skip">${esc(w)}</span>`).join('')}</div></div>`;
  }
  return `<div class="charades"><div class="ch-main"><div class="muted" style="font-size:28px">يمثّل الحين</div><div class="ch-title">${chip(p, c.team, 'big')}</div>
      <div class="ch-cat">الفئة: <b style="color:var(--text)">${esc(c.wordCat || '')}</b></div>
      <div class="ch-count" style="margin-top:20px">${ar(c.got.length)}</div><div class="muted" style="font-size:24px">كلمات صحيحة</div>
      <div class="ch-words">${c.got.map((w) => `<span>${esc(w)}</span>`).join('')}</div></div>
    <div class="qside">${timerHtml(c)}<div class="muted" style="font-size:22px">التخطي: ${ar(c.skipped.length)} من ${ar(p.settings.charadesSkips || 3)}</div></div></div>`;
}

// ---------- الصورة المقرّبة ----------
function zoomView(p, m, c) {
  const z = c.zoom;
  const q = c.q;
  const revealed = c.revealed;
  const active = c.active;
  let side = '';
  if (c.state === 'reveal') side = c.won ? `<div class="who win">${chip(p, c.won.team)}<div class="plus">+${ar(c.won.pts)}</div></div>` : `<div class="who none">ما أحد عرفها</div>`;
  else if (c.state === 'answer') side = `${timerHtml(c)}<div class="who">يجاوب${chip(p, active, 'big')}</div><div class="zoom-pts">على<b>${ar(c.buzzPts)}</b>نقطة</div>`;
  else side = `<div class="zoom-pts">النقاط الحين<b class="zpts">${ar(500)}</b></div><div class="who buzz-open">⚡ اضغطوا الزر!</div>`;
  if (c.order?.length) side += `<div class="queue buzz">${c.order.map((id, i) => `<span class="${(c.locked || []).includes(id) ? 'done' : id === active ? 'now' : ''}">${ar(i + 1)}. ${chip(p, id)}</span>`).join('')}</div>`;
  const chosen = new Set(revealed ? Object.values(c.subs || {}).map((s) => Number(s?.a)) : []);
  const choices = q.choices ? `<div class="choices n${q.choices.length}" style="margin-top:16px">${q.choices.map((ch, i) => `<div class="choice ${revealed && q.correct === i ? 'correct' : ''} ${revealed && chosen.has(i) && q.correct !== i ? 'wrong' : ''}" style="font-size:24px;padding:12px 16px"><span class="L" style="width:40px;height:40px;font-size:20px">${LETTERS[i]}</span><span>${esc(ch)}</span></div>`).join('')}</div>` : '';
  return `<div class="qview"><div class="A" style="display:flex;flex-direction:column;align-items:center">
      <div class="qmeta" style="width:760px"><span class="qcat">${esc(q.catIcon)} ${esc(q.catName)}</span><span class="qval">${esc(q.text)}</span></div>
      <div class="zoom-box" style="height:400px;--fx:${z.fx}%;--fy:${z.fy}%" data-zd="${z.dur}" data-zz="${z.zs || 8}" data-ze="${z.elapsed}" data-zs="${z.start}" data-zr="${z.running && !revealed ? 1 : 0}" data-zrev="${revealed ? 1 : 0}"><img src="${esc(q.image)}" alt="" referrerpolicy="no-referrer"${zfit(q.zoom)}></div>
      <div style="width:760px">${choices}${!q.choices && revealed && q.answerText ? `<div class="choice correct" style="font-size:30px;padding:14px 20px;margin-top:16px;justify-content:center">✅ ${esc(q.answerText)}</div>` : ''}</div></div>
    <div class="qside">${side}</div></div>`;
}

// صورة مرفوعة: نحطها بحجمها الحقيقي داخل الإطار عشان نقطة التقريب تكون مضبوطة
function zfit(zm) {
  if (!zm || !zm.a) return '';
  const W = 760;
  const H = 400;
  const w = zm.a > W / H ? W : H * zm.a;
  const h = zm.a > W / H ? W / zm.a : H;
  return ` style="position:absolute;object-fit:fill;left:${((W - w) / 2).toFixed(1)}px;top:${((H - h) / 2).toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"`;
}

// ---------- رتّب ----------
function orderRoundView(p, m, c) {
  const q = c.q;
  let side;
  if (c.state === 'reveal') {
    const n = q.items.length;
    side = `<div class="order-res">${m.teams
      .slice()
      .sort((a, b) => (c.pts[b] || 0) - (c.pts[a] || 0))
      .map((id) => `<div class="orr ${c.cp[id] === n ? 'full' : ''}">${chip(p, id)}<span>${ar(c.cp[id] || 0)}/${ar(n)}${c.fastest === id ? ' ⚡' : ''}</span><b>+${ar(c.pts[id] || 0)}</b></div>`)
      .join('')}</div>`;
  } else {
    side = timerHtml(c) + `<div class="answered-list">${m.teams.map((id) => `<div class="al ${c.subs?.[id] ? 'done' : ''}">${chip(p, id)}${c.subs?.[id] ? '✓' : '…'}</div>`).join('')}</div>`;
  }
  return `<div class="qview"><div class="qmain A"><div class="qmeta"><span class="qcat">${esc(q.catIcon)} ${esc(q.catName)}</span><span class="qval">🔢 رتّبوا من جوالاتكم</span></div>
    <div class="qtext ${q.text.length > 70 ? 'long' : ''}">${esc(q.text)}</div>${questionBody(p, c, { showChosen: false })}</div>
    <div class="qside">${side}</div></div>`;
}

// ---------- أقرب رقم ----------
const nf = (n) => Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
function closestView(p, m, c) {
  const q = c.q;
  let side;
  let main;
  if (c.state === 'reveal') {
    const ans = q.answer;
    const rows = m.teams
      .map((id) => ({ id, a: c.subs?.[id]?.a, d: c.subs?.[id] ? Math.abs(c.subs[id].a - ans) : Infinity }))
      .sort((a, b) => a.d - b.d);
    side = `<div class="order-res cl-res">${rows.map((r, i) => `<div class="orr ${(c.winners || []).includes(r.id) ? 'full' : ''} stg-i" style="animation-delay:${0.25 + i * 0.25}s">${chip(p, r.id)}<span>${r.a != null ? nf(r.a) : '—'}</span><b>${(c.winners || []).includes(r.id) ? '+' + ar(c.pts?.[r.id] || 0) : r.a != null ? 'فرق ' + nf(r.d) : ''}</b></div>`).join('')}</div>`;
    main = `<div class="cl-answer pop">${c.exact ? '🎯 ' : '✅ '}${nf(ans)} <small>${esc(q.unit)}</small></div>`;
  } else {
    side = timerHtml(c) + `<div class="answered-list">${m.teams.map((id) => `<div class="al ${c.subs?.[id] ? 'done' : ''}">${chip(p, id)}${c.subs?.[id] ? '✓' : '…'}</div>`).join('')}</div>`;
    main = `<div class="cl-hint">✍️ اكتبوا تخمينكم من الجوال<small>الأقرب ياخذ ${ar(300)}، والجواب بالضبط ${ar(500)}</small></div>`;
  }
  return `<div class="qview"><div class="qmain A"><div class="qmeta"><span class="qcat">🧮 أقرب رقم</span><span class="qval">الوحدة: ${esc(q.unit)}</span></div>
    <div class="qtext ${q.text.length > 70 ? 'long' : ''}">${esc(q.text)}</div>${main}</div>
    <div class="qside">${side}</div></div>`;
}

// ---------- فقرة الافتتاح ----------
const hostNowS = (p) => Date.now() - (p._off || 0);
export function openingLen(n) { return 3 + n * 0.45 + 1.6 + 5 + 1.5; }
function opening(p) {
  const sc = p.screen;
  const el = Math.max(0, (hostNowS(p) - sc.at) / 1000);
  const d = (t) => `animation-delay:${(t - el).toFixed(2)}s`;
  const n = p.teams.length;
  const date = new Date(sc.at).toLocaleDateString('ar-BH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const t = p.tournament;
  const sub = p.mode === 'tournament' ? `بطولة ${ar(n)} فرق — ${FORMATS[t.format]}` : `${ar(n)} فرق`;
  const cs = 3 + n * 0.45 + 1.6;
  const cols = n <= 4 ? n : n <= 8 ? 4 : n <= 12 ? 6 : 8;
  return `<div class="opening">
    <div class="op-burst op-in" style="${d(0)}">🏆</div>
    <h1 class="big-title op-in" style="${d(0.5)};font-size:${n > 12 ? 64 : 84}px">${esc(p.title)}</h1>
    <div class="op-date op-in" style="${d(1.3)}">${esc(date)}</div>
    <div class="op-sub op-in" style="${d(1.9)}">${sub}</div>
    <div class="op-teams" style="grid-template-columns:repeat(${cols},minmax(0,${n <= 4 ? 300 : 230}px))">${p.teams.map((tm, i) => `<div class="op-team op-pop" style="--c:${tm.color};${d(3 + i * 0.45)}"><span>${esc(tm.icon)}</span>${esc(tm.name)}</div>`).join('')}</div>
    <div class="op-dim" style="${d(cs - 0.3)}"></div>
    ${[5, 4, 3, 2, 1].map((k, i) => `<div class="op-num" style="${d(cs + i)}">${ar(k)}</div>`).join('')}
    <div class="op-go" style="${d(cs + 5)}">يلا نبدأ! 🚀</div>
  </div>`;
}

// ---------- الجوائز ----------
function awards(p) {
  const sc = p.screen;
  const list = sc.list || [];
  const a = list[sc.i || 0];
  if (!a) return `<div class="center-msg"><h2>ما فيه جوائز</h2></div>`;
  return `<div class="awards">
    <div class="aw-head">🏅 جوائز البطولة <small>${ar((sc.i || 0) + 1)} من ${ar(list.length)}</small></div>
    <div class="aw-card A">
      <div class="aw-icon">${esc(a.icon)}</div>
      <div class="aw-title">${esc(a.title)}</div>
      <div class="aw-team pop" style="animation-delay:.6s">${chip(p, a.team, 'big')}</div>
      <div class="aw-val">${esc(a.value)}</div>
    </div>
    <div class="aw-dots">${list.map((_, i) => `<i class="${i === (sc.i || 0) ? 'on' : i < (sc.i || 0) ? 'done' : ''}"></i>`).join('')}</div>
  </div>`;
}

// ---------- سؤال الجمهور / الشباب ----------
function pollView(p) {
  const q = p.poll;
  const gr = POLL_GROUPS[q.group] || POLL_GROUPS.aud;
  const url = location.origin + location.pathname + '?v=' + p.code;
  const rev = q.state === 'revealed';
  const max = rev ? Math.max(1, ...q.counts) : 1;
  const lab = (i) => (q.teams ? chip(p, q.teams[i]) : `<span>${esc(q.options[i])}</span>`);
  const opts = q.options.map((_, i) => {
    if (!rev) return `<div class="pv-opt stg-i" style="animation-delay:${0.15 + i * 0.12}s"><b>${LETTERS[i] || ar(i + 1)}</b>${lab(i)}</div>`;
    const pct = q.total ? Math.round((q.counts[i] / q.total) * 100) : 0;
    const ok = q.correct === i;
    return `<div class="pv-bar ${ok ? 'ok' : ''} ${q.correct != null && !ok ? 'dim' : ''}"><div class="fill" style="--w:${(q.counts[i] / max) * 100}%"></div><div class="lbl">${ok ? '✅ ' : ''}${lab(i)}</div><div class="num">${ar(q.counts[i])} <small>(${ar(pct)}٪)</small></div></div>`;
  }).join('');
  const side = q.state === 'open'
    ? `<div class="pv-qr">${qrSvg(url, { size: 300 })}</div><div class="pv-scan">📱 امسح وصوّت من جوالك</div><div class="pv-total">عدد الأصوات: <b>${ar(q.total)}</b></div>`
    : rev
      ? `<div class="pv-total big">${ar(q.total)}<small>صوت</small></div>${q.correct != null ? `<div class="pv-win"><div class="h">🎉 جاوبوا صح (${ar(q.winners?.length || 0)})</div><div class="names">${(q.winners || []).slice(0, 24).map((n) => `<span>${esc(n)}</span>`).join('') || '<span class="muted">ما أحد كتب اسمه</span>'}${(q.winners || []).length > 24 ? `<span>و${ar(q.winners.length - 24)} غيرهم</span>` : ''}</div></div>` : ''}`
      : `<div class="pv-lock">🔒</div><div class="pv-scan">انقفل التصويت</div><div class="pv-total">عدد الأصوات: <b>${ar(q.total)}</b></div>`;
  return `<div class="pollv">
    <div class="pv-main A"><div class="pv-head">${gr.icon} ${gr.name}</div><div class="pv-q">${esc(q.text)}</div><div class="pv-opts ${rev ? 'rev' : ''}">${opts}</div></div>
    <div class="pv-side A">${side}</div>
  </div>`;
}

// ---------- لوحة الشرف ----------
function hallView(p) {
  const list = p.screen.list || [];
  return `<div class="hall"><div class="hall-head">🏆 لوحة الشرف</div>
    <div class="hall-list stg">${list.length ? list.map((x, i) => `<div class="hall-row" style="--c:${x.color || 'var(--gold)'}"><div class="hr-rank">${i === 0 ? '👑' : '🏆'}</div><div class="hr-main"><div class="hr-team">${esc(x.icon || '')} ${esc(x.name)}</div><div class="hr-t">${esc(x.title)}</div></div><div class="hr-date">${esc(x.date || '')}</div></div>`).join('') : '<div class="muted" style="font-size:30px;text-align:center">ما فيه بطولات منتهية للحين</div>'}</div></div>`;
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
        <div class="scs" data-tid="${id}" data-score="${m.scores[id]}">${ar(m.scores[id])}</div>
        ${m.rounds[m.ri] === 'board' && lifeIcons ? `<div class="scl">${lifeIcons}</div>` : ''}
      </div>`;
    })
    .join('')}</div>`;
}

function roundIntro(p, m, r) {
  return `<div class="round-intro A">
    <div class="ri-num">${m.stage ? { group: 'دور المجموعات', ko: 'الأدوار الإقصائية', final: '🏆 النهائي' }[m.stage] + ' · ' : ''}الجولة ${ar(m.ri + 1)} من ${ar(m.rounds.length)}</div>
    <div class="ri-icon">${ROUND_ICONS[r] || ''}</div>
    <div class="ri-name">${ROUND_NAMES[r]}</div>
    <div class="ri-desc">${ROUND_DESC[r]}</div>
    <div class="ri-teams">${m.teams.map((id) => chip(p, id)).join('<span class="vs">ضد</span>')}</div>
  </div>`;
}

function roundEnd(p, m, r) {
  const rk = ranking(m);
  return `<div class="round-end A"><div class="re-title">انتهت ${ROUND_NAMES[r]}</div>
  <div class="final-scores stg">${rk.map((id, i) => { const t = team(p, id); return `<div class="fs-row ${i === 0 ? 'first' : ''}" style="--c:${t.color}"><span class="pos">${ar(i + 1)}</span><span class="nm">${esc(t.icon)} ${esc(t.name)}</span><b>${ar(m.scores[id])}</b></div>`; }).join('')}</div></div>`;
}

function matchDone(p, m) {
  const tie = needsTiebreak(m);
  const rk = ranking(m);
  return `<div class="round-end A"><div class="re-title">${tie ? '⚖️ تعادل! سؤال الحسم' : 'انتهت المباراة'}</div>${(m.cut || 1) > 1 && !tie ? `<div class="sub" style="margin:-12px 0 18px">يتأهل أول ${ar(m.cut)}</div>` : ''}
  <div class="final-scores">${rk.map((id, i) => { const t = team(p, id); return `<div class="fs-row ${i === 0 && !tie ? 'first' : ''}" style="--c:${t.color}"><span class="pos">${ar(i + 1)}</span><span class="nm">${esc(t.icon)} ${esc(t.name)}${m.tieWinner === id ? ' ⚡' : ''}</span><b>${ar(m.scores[id])}</b></div>`; }).join('')}</div></div>`;
}

function boardView(p, m) {
  const turn = m.teams[m.turn % m.teams.length];
  const b = m.board;
  const sp = p.settings.wheel && m.spin && m.spin.turn === turn ? m.spin : null;
  const res = sp?.res;
  const banner = sp ? `🎡 ${res.type === 'cat' ? `العجلة اختارت <b>${esc(res.icon)} ${esc(res.name)}</b>` : RES_TEXT[res.type]}، ${chip(p, turn)} يختار القيمة` : `دور ${chip(p, turn)} يختار`;
  return `<div class="board-wrap">
    <div class="turn-banner">${banner}</div>
    <div class="board cols${b.cols.length} stg">
      ${b.cols.map((col, ci) => `<div class="bcol ${res?.type === 'cat' ? (res.ci === ci ? 'hl' : 'dim') : ''}"><div class="bhead" style="--c:${col.color}"><span>${esc(col.icon)}</span>${esc(col.name)}</div>${col.cells.map((cell, ri) => `<div class="bcell ${cell.used ? 'used' : ''}" data-cell="${ci}-${ri}">${cell.used ? '' : ar(cell.v)}</div>`).join('')}</div>`).join('')}
    </div>
  </div>`;
}

function surprise(p, c) {
  const s = SURPRISES[c.surprise];
  return `<div class="surprise A"><div class="s-icon">${s.icon}</div><div class="s-name">${s.name}</div><div class="s-desc">${s.desc}</div><div class="s-val">${ar(c.value * (c.surprise === 'double' ? 2 : 1))} نقطة</div></div>`;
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
  if (q.type === 'mc' && !q.choices) {
    if (!revealed) out += `<div class="q-hidden">🗣️ جاوبوا بصوتكم<small>الخيارات مخفية، وإذا طلعت تنقص النقاط</small></div>`;
  } else if (q.type === 'mc' || q.type === 'tf') {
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
  if (c.choicesShown && !revealed) out += `<div style="text-align:center"><span class="ch-badge">👀 الخيارات ظهرت: السؤال صار بـ ${ar(c.chPts || 0)}</span></div>`;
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
  const value = c.kind === 'board' ? `<span class="qval">${c.choicesShown ? `<s style="opacity:.5">${ar(c.value * (c.doubled ? 2 : 1))}</s> ${ar(c.chPts || 0)}` : ar(c.value * (c.doubled ? 2 : 1))}${c.doubled ? ' 💥' : ''}</span>` : c.tiebreak ? '<span class="qval">⚖️ سؤال الحسم</span>' : '';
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
  root.querySelectorAll('.zoom-box[data-zd]').forEach((el) => {
    const dur = Number(el.dataset.zd);
    let elapsed = Number(el.dataset.ze);
    if (el.dataset.zr === '1') elapsed += Date.now() - offset - Number(el.dataset.zs);
    const pr = el.dataset.zrev === '1' ? 1 : Math.min(1, elapsed / dur);
    const scale = 1 + (Number(el.dataset.zz || 8) - 1) * (1 - pr) ** 2;
    const img = el.querySelector('img');
    if (img) img.style.transform = `scale(${scale.toFixed(3)})`;
    const pts = root.querySelector('.zpts');
    if (pts) pts.textContent = ar(Math.max(100, Math.round((500 * (1 - pr)) / 10) * 10));
  });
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
