// منطق اللعبة: يعمل على جهاز المقدّم فقط، وهو المرجع الوحيد للحالة
import { uid, shuffle, clone, rand } from './util.js';
import { FLAGS, flagUrl, WORDS, NUMS } from './questions.js';
import { wheelSegsFrom, defaultWheel } from './wheel.js';
import { pollPublic } from './polls.js';

// الإعدادات الفعّالة: إعدادات المرحلة الحالية في البطولة إذا وُجدت
export const S = (g) => (g.match && g.match.cfg) || g.settings;

export const ROUND_ORDER = ['board', 'order', 'closest', 'zoom', 'charades', 'speed', 'final'];
export const ROUND_NAMES = { board: 'لوحة الفئات', speed: 'جولة السرعة', final: 'الرهان الأخير', charades: 'مثّلها بدون كلام', zoom: 'الصورة المقرّبة', order: 'رتّب الأحداث', closest: 'أقرب رقم' };
export const ROUND_ICONS = { board: '🎯', speed: '⚡', final: '💰', charades: '🎭', zoom: '🔍', order: '🔢', closest: '🧮' };
export const ROUND_DESC = {
  board: 'اختاروا الفئة والقيمة، وكل ما ارتفعت القيمة صعب السؤال',
  speed: 'أول فريق يضغط الزر يجاوب',
  final: 'راهنوا بجزء من نقاطكم على سؤال واحد',
  charades: 'واحد يمثّل الكلمة بدون كلام، والفريق يخمّن قبل ما يخلص الوقت',
  zoom: 'الصورة تبتعد شوي شوي، وكل ما خمّنتوا أبكر كانت النقاط أكثر',
  order: 'كل الفرق ترتب في نفس الوقت، والأسرع والأدق ياخذ أكثر',
  closest: 'سؤال جوابه رقم، كل فريق يكتب تخمينه، والأقرب ياخذ ٣٠٠ نقطة، واللي يجيبه بالضبط ياخذ ٥٠٠',
};
export const LIFELINES = {
  fifty: { name: 'حذف إجابتين', icon: '✂️' },
  steal: { name: 'سرقة السؤال', icon: '🕵️' },
  double: { name: 'مضاعفة النقاط', icon: '💥' },
};
export const SURPRISES = {
  double: { name: 'نقاط مضاعفة!', icon: '💥', desc: 'هذا السؤال قيمته مضاعفة' },
  gift: { name: 'هدية!', icon: '🎁', desc: 'النقاط لكم بدون سؤال' },
  all: { name: 'سؤال للكل!', icon: '📣', desc: 'كل الفرق تجاوب، وكل إجابة صحيحة تاخذ النقاط' },
};
export const FORMATS = { multi: 'مجموعات جماعية ثم خروج المغلوب', knockout: 'خروج المغلوب', groups: 'مجموعات ثنائية ثم خروج المغلوب', league: 'دوري' };
const GROUP_NAMES = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح'];

export function defaultSettings() {
  return {
    answerTime: 30,
    passTime: 15,
    passMode: 'all', // all | one | none
    passRatio: 0.5,
    choicesMode: 'hidden',
    choicesRatio: 0.5,
    wrongPenalty: false,
    showAnswer: true,
    phones: true,
    sounds: true,
    surprises: true,
    lifelines: { fifty: true, steal: true, double: true },
    rounds: { board: true, order: false, closest: false, zoom: false, charades: false, speed: true, final: true },
    wheel: false,
    wheelCfg: defaultWheel(),
    auto: false,
    theme: 'dark',
    charadesTime: 60,
    charadesSkips: 3,
    zoomCount: 4,
    zoomTime: 20,
    orderCount: 3,
    orderTime: 45,
    closestCount: 3,
    closestTime: 30,
    betTime: 25,
    boardRows: 5,
    boardCats: 6,
    speedCount: 5,
    speedPoints: 200,
    speedTime: 10,
    finalTime: 45,
  };
}

export function newGame({ code, title, mode, teams, categories, settings, format, groupsN, advance }) {
  const g = {
    v: 1,
    code,
    title,
    mode,
    createdAt: Date.now(),
    seq: 0,
    settings: { ...defaultSettings(), ...settings },
    teams,
    categories,
    used: {},
    online: {},
    match: null,
    history: [],
    tournament: null,
    screen: { kind: 'lobby' },
  };
  if (mode === 'tournament') {
    g.tournament = { format, groupsN: groupsN || 2, advance: advance || 2, drawOrder: [], drawn: 0, drawDone: false, groups: [], matches: [], koBuilt: false, champion: null, podium: [] };
  }
  return g;
}

export const teamById = (g, id) => g.teams.find((t) => t.id === id);

// ---------------- اختيار الأسئلة ----------------
function catById(bank, id) {
  return bank.categories.find((c) => c.id === id);
}

const AUTO_TYPES = ['mc', 'tf', 'order'];
function pickQuestion(g, bank, { cats, d, types }) {
  if (S(g).auto) types = (types || AUTO_TYPES).filter((t) => AUTO_TYPES.includes(t));
  const pool = [];
  for (const cid of cats) {
    const c = catById(bank, cid);
    if (!c) continue;
    for (const q of c.questions) {
      if (types && !types.includes(q.type)) continue;
      if (q.zoom) continue;
      pool.push({ q, cat: cid });
    }
  }
  if (!pool.length) return null;
  const score = (x) => (g.used[x.q.id] ? 100 : 0) + (d ? Math.abs((x.q.d || 2) - d) * 10 : 0);
  let best = Infinity;
  for (const x of pool) best = Math.min(best, score(x));
  const cands = pool.filter((x) => score(x) === best);
  const pick = cands[rand(cands.length)];
  g.used[pick.q.id] = true;
  return instQ(pick.q, pick.cat, bank);
}

function instQ(q, catId, bank) {
  const c = catById(bank, catId);
  const out = { id: q.id, type: q.type, text: q.text, image: q.image || null, cat: catId, catName: c?.name || '', catIcon: c?.icon || '', d: q.d || 2 };
  if (q.zoom) out.zoom = q.zoom;
  if (q.info) out.info = q.info;
  if (q.type === 'mc') {
    const ord = shuffle(q.choices.map((_, i) => i));
    out._p = ord;
    out.choices = ord.map((i) => q.choices[i]);
    out.correct = ord.indexOf(q.answer ?? 0);
    out.answerText = q.choices[q.answer ?? 0];
  } else if (q.type === 'tf') {
    out.choices = ['صح', 'خطأ'];
    out.correct = q.answer ? 0 : 1;
    out.answerText = q.answer ? 'صح' : 'خطأ';
  } else if (q.type === 'order') {
    const n = q.items.length;
    let perm = shuffle(q.items.map((_, i) => i));
    if (n > 1 && perm.every((v, i) => v === i)) perm = perm.slice(1).concat(perm[0]);
    out._p = perm;
    out.items = perm.map((i) => q.items[i]);
    out.correctOrder = q.items.map((_, k) => perm.indexOf(k));
    out.labels = q.labels || ['الأقدم', 'الأحدث'];
    out.answerText = q.items.join(' ← ');
  } else {
    out.answerText = q.answer;
  }
  return out;
}

function autoJudge(q, a) {
  if (a == null) return null;
  if (q.type === 'mc' || q.type === 'tf') return Number(a) === q.correct;
  if (q.type === 'order') return Array.isArray(a) && a.length === q.correctOrder.length && a.every((v, i) => v === q.correctOrder[i]);
  return null;
}

// ---------------- المباراة ----------------
export function stageOf(g, tm) {
  if (!tm) return null;
  if (tm.stage === 'g' || tm.stage === 'gm' || tm.stage === 'lg') return 'group';
  const t = g.tournament;
  if (tm.stage === 'ko' && t.koSize && tm.round === Math.log2(t.koSize) - 1) return 'final';
  return 'ko';
}
export function cfgFor(g, stage) {
  const base = g.settings;
  const st = stage && base.stages ? base.stages[stage] : null;
  if (!st) return { ...base };
  return { ...base, ...st, rounds: { ...base.rounds, ...st.rounds }, lifelines: base.lifelines };
}

export function startMatch(g, bank, teamIds, tMatchId = null) {
  const tm = tMatchId && g.tournament ? g.tournament.matches.find((x) => x.id === tMatchId) : null;
  const stage = stageOf(g, tm);
  const s = cfgFor(g, stage);
  const rounds = ROUND_ORDER.filter((r) => s.rounds[r]);
  if (!rounds.length) rounds.push('board');
  const m = {
    id: uid('m'),
    tMatchId,
    stage,
    cfg: s,
    cut: tm && tm.stage === 'gm' ? Math.min(g.tournament.advance, teamIds.length - 1) : 1,
    startedAt: Date.now(),
    teams: teamIds.slice(),
    scores: Object.fromEntries(teamIds.map((t) => [t, 0])),
    rounds,
    ri: 0,
    stage: 'intro', // intro | play | roundEnd | done
    life: Object.fromEntries(teamIds.map((t) => [t, { fifty: s.lifelines.fifty ? 1 : 0, steal: s.lifelines.steal ? 1 : 0, double: s.lifelines.double ? 1 : 0 }])),
    board: null,
    turn: 0,
    speed: null,
    cur: null,
    tieWinner: null,
    log: [],
  };
  g.match = m;
  if (g.tournament && !g.tournament.startedAt) g.tournament.startedAt = Date.now();
  setupRound(g, bank);
  g.screen = { kind: 'match' };
  return m;
}

function setupRound(g, bank) {
  const m = g.match;
  const r = m.rounds[m.ri];
  m.stage = 'intro';
  m.cur = null;
  if (r === 'board') {
    const s = S(g);
    let cats = g.categories.filter((c) => catById(bank, c));
    if (cats.length > s.boardCats) cats = shuffle(cats).slice(0, s.boardCats);
    const rows = Math.max(2, Math.min(5, s.boardRows));
    const dmap = { 2: [1, 3], 3: [1, 2, 3], 4: [1, 2, 3, 3], 5: [1, 1, 2, 3, 3] }[rows];
    m.board = {
      cols: cats.map((cid) => {
        const c = catById(bank, cid);
        return { cat: cid, name: c.name, icon: c.icon, color: c.color, cells: dmap.map((d, i) => ({ v: (i + 1) * 100, d, used: false, s: null })) };
      }),
    };
    if (s.surprises) {
      const all = [];
      m.board.cols.forEach((col, ci) => col.cells.forEach((_, ri) => all.push([ci, ri])));
      const kinds = shuffle(['double', 'gift', 'all']).slice(0, m.board.cols.length >= 4 ? 3 : 2);
      shuffle(all).slice(0, kinds.length).forEach(([ci, ri], k) => (m.board.cols[ci].cells[ri].s = kinds[k]));
    }
  } else if (r === 'speed') {
    m.speed = { left: S(g).speedCount, total: S(g).speedCount };
  } else if (r === 'final') {
    const cats = g.categories.filter((c) => catById(bank, c));
    const cat = cats[rand(cats.length)];
    const q = pickQuestion(g, bank, { cats: [cat], d: 3, types: ['mc', 'open', 'tf'] }) || pickQuestion(g, bank, { cats, d: 3, types: ['mc', 'open', 'tf'] });
    m.cur = { kind: 'final', state: 'bet', q, bets: {}, subs: {}, result: {}, revealed: false, timer: null, base: { ...m.scores } };
  } else if (r === 'zoom') {
    m.zoom = { left: S(g).zoomCount, total: S(g).zoomCount };
  } else if (r === 'order') {
    m.ord = { left: S(g).orderCount, total: S(g).orderCount };
  } else if (r === 'closest') {
    const n = S(g).closestCount || 3;
    m.cl = { left: n, total: n };
  } else if (r === 'charades') {
    m.ch = { order: m.teams.slice(), ti: 0 };
  }
}

export function beginRound(g) {
  const m = g.match;
  m.stage = 'play';
  if (m.rounds[m.ri] === 'board') m.cur = null;
  if (m.rounds[m.ri] === 'final' && m.cur && S(g).auto) timerStart(m.cur, S(g).betTime);
}

export function roundDone(g) {
  const m = g.match;
  const r = m.rounds[m.ri];
  if (r === 'board') return m.board.cols.every((c) => c.cells.every((x) => x.used)) && !m.cur;
  if (r === 'speed') return m.speed.left <= 0 && !m.cur;
  if (r === 'zoom') return m.zoom.left <= 0 && !m.cur;
  if (r === 'order') return m.ord.left <= 0 && !m.cur;
  if (r === 'closest') return m.cl.left <= 0 && !m.cur;
  if (r === 'charades') return m.ch.ti >= m.ch.order.length && !m.cur;
  if (r === 'final') return m.cur?.state === 'reveal';
  return true;
}

export function nextRound(g, bank) {
  const m = g.match;
  if (m.ri < m.rounds.length - 1) {
    m.ri++;
    setupRound(g, bank);
  } else {
    m.stage = 'done';
    m.cur = null;
  }
}

export function endRoundEarly(g, bank) {
  const m = g.match;
  m.cur = null;
  nextRound(g, bank);
}

function timerStart(cur, secs) {
  cur.timer = { end: Date.now() + secs * 1000, dur: secs, paused: false, left: null };
}
export function timerPause(g) {
  const t = g.match?.cur?.timer;
  if (!t || t.paused || !t.end) return;
  t.left = Math.max(0, t.end - Date.now());
  t.end = null;
  t.paused = true;
}
export function timerResume(g) {
  const t = g.match?.cur?.timer;
  if (!t || !t.paused) return;
  t.end = Date.now() + t.left;
  t.paused = false;
  t.left = null;
}
export function timerAdd(g, secs) {
  const t = g.match?.cur?.timer;
  if (!t) return;
  if (t.paused) t.left += secs * 1000;
  else if (t.end) t.end += secs * 1000;
  t.dur += secs;
}

export const activeTeam = (cur) => (cur && cur.queue ? cur.queue[cur.ai] : cur?.active ?? null);

// ---------- لوحة الفئات ----------
export const turnTeam = (m) => m.teams[m.turn % m.teams.length];

export function pickCell(g, bank, ci, ri) {
  const m = g.match;
  if (m.stage !== 'play' || m.cur) return false;
  const col = m.board.cols[ci];
  const cell = col?.cells[ri];
  if (!cell || cell.used) return false;
  const tt = turnTeam(m);
  const sp = S(g).wheel ? m.spin : null;
  if (S(g).wheel) {
    if (!sp || sp.turn !== tt || Date.now() < sp.at + sp.dur) return false;
    if (sp.res.type === 'lose') return false;
    if (sp.res.type === 'cat' && sp.res.ci !== ci) return false;
  }
  if (sp && (sp.res.type === 'bonus' || sp.res.type === 'minus')) m.scores[tt] += (sp.res.type === 'bonus' ? 1 : -1) * (sp.res.pts || 0);
  const cur = {
    kind: 'board',
    base: { ...m.scores },
    cell: [ci, ri],
    value: cell.v,
    surprise: cell.s,
    doubled: cell.s === 'double',
    q: null,
    queue: [tt],
    ai: 0,
    stealBy: null,
    subs: {},
    result: {},
    removed: [],
    revealed: false,
    timer: null,
    state: cell.s ? 'surprise' : 'answer',
  };
  if (cell.s !== 'gift') cur.q = pickQuestion(g, bank, { cats: [col.cat], d: cell.d });
  if (cell.s !== 'gift' && !cur.q) return false;
  cur.hideChoices = cell.s !== 'all' && choicesHidden(g, cur.q);
  const others = rotateFrom(m.teams, tt).slice(1);
  if (cell.s === 'all') cur.queue = [];
  else if (S(g).passMode === 'all') cur.queue.push(...others);
  else if (S(g).passMode === 'one') cur.queue.push(...others.slice(0, 1));
  if (sp && sp.res.type === 'x2') cur.doubled = true;
  m.spin = null;
  m.cur = cur;
  if (cur.state === 'answer') timerStart(cur, S(g).answerTime);
  return true;
}

// ---------- عجلة الحظ ----------
export function wheelSegments(g) {
  return wheelSegsFrom(g.match.board, S(g).wheelCfg);
}
export function needsSpin(g) {
  const m = g.match;
  if (!S(g).wheel || !m || m.stage !== 'play' || m.cur || m.rounds[m.ri] !== 'board') return false;
  return !m.spin || m.spin.turn !== turnTeam(m);
}
export function spinWheel(g, team) {
  const m = g.match;
  if (!needsSpin(g)) return false;
  const tt = turnTeam(m);
  if (team && team !== tt) return false;
  const segs = wheelSegments(g);
  const idx = rand(segs.length);
  const seg = 360 / segs.length;
  const target = (360 - (idx * seg + seg / 2)) % 360;
  const from = ((m.spinRot || 0) % 360 + 360) % 360;
  const to = from + 360 * 6 + ((target - from + 360) % 360);
  m.spinRot = to;
  m.spin = { segs, idx, res: segs[idx], at: Date.now(), dur: 5000, turn: tt, from, to };
  return true;
}
export function spinDone(m) {
  return m.spin && Date.now() >= m.spin.at + m.spin.dur;
}
export function wheelLose(g) {
  const m = g.match;
  if (!m?.spin || m.spin.res.type !== 'lose') return false;
  m.turn = (m.teams.indexOf(m.spin.turn) + 1) % m.teams.length;
  m.spin = null;
  return true;
}

// ---------- مثّلها بدون كلام ----------
function nextWord(g) {
  const all = WORDS.flatMap(([c, ws]) => ws.map((w) => [c, w]));
  let pool = all.filter(([, w]) => !g.used['w:' + w]);
  if (!pool.length) {
    for (const [, w] of all) delete g.used['w:' + w];
    pool = all;
  }
  const pick = pool[rand(pool.length)];
  g.used['w:' + pick[1]] = true;
  return pick;
}
export function charadesReady(g) {
  const m = g.match;
  if (m.cur || m.stage !== 'play' || m.ch.ti >= m.ch.order.length) return false;
  m.cur = { kind: 'charades', state: 'ready', team: m.ch.order[m.ch.ti], word: null, wordCat: null, got: [], skipped: [], timer: null, revealed: false, result: {}, base: { ...m.scores } };
  return true;
}
export function charadesStart(g) {
  const cur = g.match?.cur;
  if (!cur || cur.kind !== 'charades' || cur.state !== 'ready') return false;
  cur.state = 'play';
  [cur.wordCat, cur.word] = nextWord(g);
  timerStart(cur, S(g).charadesTime);
  return true;
}
export function charadesHit(g, team, ok) {
  const m = g.match;
  const cur = m?.cur;
  if (!cur || cur.kind !== 'charades' || cur.state !== 'play') return false;
  if (team && team !== cur.team) return false;
  if (ok) {
    cur.got.push(cur.word);
    m.scores[cur.team] += 100;
  } else {
    if (cur.skipped.length >= S(g).charadesSkips) return false;
    cur.skipped.push(cur.word);
  }
  [cur.wordCat, cur.word] = nextWord(g);
  cur.lastHit = { ok, at: Date.now() };
  return true;
}
function charadesEnd(cur) {
  cur.state = 'reveal';
  cur.revealed = true;
  cur.timer = null;
  cur.won = { team: cur.team, pts: cur.got.length * 100 };
}

// ---------- الصورة المقرّبة ----------
export const zoomElapsed = (z) => z.elapsed + (z.running ? Date.now() - z.start : 0);
export const zoomPoints = (z) => Math.max(100, Math.round((500 * (1 - Math.min(1, zoomElapsed(z) / z.dur))) / 10) * 10);
export function zoomShow(g, bank) {
  const m = g.match;
  if (m.cur || m.zoom.left <= 0) return false;
  let q = null;
  const okType = (x) => x.type === 'mc' || x.type === 'tf' || (x.type === 'open' && !S(g).auto);
  const own = [];
  const imgPool = [];
  const cids = new Set([...g.categories, ...bank.categories.filter((c) => c.scope === 'private').map((c) => c.id)]);
  for (const cid of cids) {
    const c = catById(bank, cid);
    if (!c) continue;
    for (const x of c.questions) {
      if (!x.image || !okType(x) || g.used[x.id]) continue;
      if (x.zoom) own.push([x, cid]);
      else if (g.categories.includes(cid)) imgPool.push([x, cid]);
    }
  }
  const pool2 = own.length ? own : imgPool;
  if (pool2.length) {
    const [x, cid] = pool2[rand(pool2.length)];
    g.used[x.id] = true;
    q = instQ(x, cid, bank);
  } else {
    let pool = FLAGS.filter(([c]) => !g.used['f:' + c]);
    if (!pool.length) { FLAGS.forEach(([c]) => delete g.used['f:' + c]); pool = FLAGS; }
    const [code, name] = pool[rand(pool.length)];
    g.used['f:' + code] = true;
    const others = shuffle(FLAGS.filter(([c]) => c !== code)).slice(0, 3).map(([, n]) => n);
    q = instQ({ id: 'flag-' + code, type: 'mc', text: 'لمن هذا العلم؟', choices: [name, ...others], answer: 0, image: flagUrl(code), d: 2 }, null, bank);
    q.catName = 'أعلام الدول';
    q.catIcon = '🏳️';
  }
  const zf = q.zoom || null;
  m.cur = { kind: 'zoom', state: 'buzz', q, base: { ...m.scores }, teams: m.teams.slice(), order: [], locked: [], active: null, subs: {}, result: {}, revealed: false, timer: null, zoom: { start: Date.now(), dur: S(g).zoomTime * 1000, elapsed: 0, running: true, fx: zf ? zf.x : 25 + rand(50), fy: zf ? zf.y : 25 + rand(50), zs: zf ? zf.s : 8 } };
  return true;
}

// ---------- رتّب الأحداث ----------
export function orderShow(g, bank) {
  const m = g.match;
  if (m.cur || m.ord.left <= 0) return false;
  const q = pickQuestion(g, bank, { cats: g.categories, types: ['order'] }) || pickQuestion(g, bank, { cats: bank.categories.map((c) => c.id), types: ['order'] });
  if (!q) return false;
  m.cur = { kind: 'order', state: 'answer', q, subs: {}, result: {}, cp: {}, pts: {}, revealed: false, timer: null, base: { ...m.scores } };
  timerStart(m.cur, S(g).orderTime);
  return true;
}
export function orderMark(g, team, full) {
  const cur = g.match?.cur;
  if (!cur || cur.kind !== 'order' || cur.state !== 'answer') return false;
  if (full) cur.subs[team] = { a: cur.q.correctOrder.slice(), t: Date.now(), byHost: true };
  else cur.subs[team] = { a: [], t: Date.now(), byHost: true };
  if (g.match.teams.every((t) => cur.subs[t])) orderFinish(g);
  return true;
}
export function orderFinish(g) {
  const m = g.match;
  const cur = m.cur;
  if (!cur || cur.kind !== 'order' || cur.state !== 'answer') return false;
  const n = cur.q.correctOrder.length;
  let firstFull = null;
  for (const t of m.teams) {
    const s = cur.subs[t];
    const cp = s && Array.isArray(s.a) ? s.a.filter((v, i) => v === cur.q.correctOrder[i]).length : 0;
    cur.cp[t] = cp;
    cur.result[t] = cp === n;
    cur.pts[t] = cp * 50 + (cp === n ? 100 : 0);
    if (cp === n && (!firstFull || s.t < cur.subs[firstFull].t)) firstFull = t;
  }
  if (firstFull && m.teams.length > 1) { cur.pts[firstFull] += 50; cur.fastest = firstFull; }
  for (const t of m.teams) m.scores[t] += cur.pts[t];
  reveal(cur);
  return true;
}

function rotateFrom(list, first) {
  const i = list.indexOf(first);
  return list.slice(i).concat(list.slice(0, i));
}

export function continueSurprise(g) {
  const m = g.match;
  const cur = m.cur;
  if (!cur || cur.state !== 'surprise') return;
  if (cur.surprise === 'gift') {
    const tt = cur.queue[0];
    m.scores[tt] += cur.value;
    cur.result[tt] = true;
    cur.state = 'reveal';
    cur.revealed = true;
    cur.gift = true;
    return;
  }
  cur.state = 'answer';
  timerStart(cur, S(g).answerTime + (cur.surprise === 'all' ? 10 : 0));
}

function pointsFor(g, cur, team) {
  let p = cur.value * (cur.doubled ? 2 : 1);
  if (cur.kind === 'board' && cur.surprise !== 'all' && cur.ai > 0 && team !== cur.stealBy) p = Math.round((p * S(g).passRatio) / 10) * 10;
  return withChoices(g, cur, p);
}
// لما تنكشف الخيارات تنقص النقاط
function withChoices(g, cur, p) {
  if (!cur.choicesShown) return p;
  const r = S(g).choicesRatio ?? 0.5;
  return Math.round((p * r) / 10) * 10;
}
export const choicesHidden = (g, q) => q?.type === 'mc' && S(g).choicesMode !== 'shown' && !S(g).auto;
export function showChoices(g) {
  const cur = g.match?.cur;
  if (!cur || !cur.hideChoices) return false;
  cur.hideChoices = false;
  cur.choicesShown = true;
  cur.chPts = choicesPrice(g, cur);
  return true;
}
export function choicesPrice(g, cur) {
  const base = cur.kind === 'board' ? cur.value * (cur.doubled ? 2 : 1) : S(g).speedPoints;
  return withChoices(g, { ...cur, choicesShown: true }, base);
}

export function judge(g, ok) {
  const m = g.match;
  const cur = m.cur;
  if (!cur || cur.state !== 'answer') return;
  if (cur.kind === 'board') {
    const team = cur.queue[cur.ai];
    const pts = pointsFor(g, cur, team);
    cur.result[team] = ok;
    if (ok) {
      m.scores[team] += pts;
      cur.won = { team, pts };
      reveal(cur);
    } else {
      if (S(g).wrongPenalty) m.scores[team] -= pts;
      cur.ai++;
      cur.removed = [];
      if (cur.ai < cur.queue.length) {
        timerStart(cur, S(g).passTime);
      } else reveal(cur);
    }
  } else if (cur.kind === 'speed' || cur.kind === 'zoom') {
    const team = cur.active;
    cur.result[team] = ok;
    if (ok) {
      const pts = cur.kind === 'zoom' ? cur.buzzPts : cur.tiebreak ? 0 : withChoices(g, cur, S(g).speedPoints);
      m.scores[team] += pts;
      cur.won = { team, pts };
      if (cur.tiebreak) m.tieWinner = team;
      reveal(cur);
    } else {
      if (S(g).wrongPenalty && !cur.tiebreak && cur.kind === 'speed') m.scores[team] -= Math.round(S(g).speedPoints / 2);
      cur.locked.push(team);
      cur.active = null;
      cur.subs = {};
      const next = cur.order.find((t) => !cur.locked.includes(t));
      const eligible = cur.teams.filter((t) => !cur.locked.includes(t));
      if (next) {
        cur.active = next;
        timerStart(cur, S(g).speedTime);
      } else if (eligible.length) {
        cur.state = 'buzz';
        cur.timer = null;
        if (cur.kind === 'zoom') { cur.zoom.start = Date.now(); cur.zoom.running = true; }
      } else reveal(cur);
    }
  }
}

function reveal(cur) {
  cur.state = 'reveal';
  cur.revealed = true;
  cur.timer = null;
  if (cur.zoom) { cur.zoom.elapsed = zoomElapsed(cur.zoom); cur.zoom.running = false; }
}

export function revealNow(g) {
  const cur = g.match?.cur;
  if (!cur || cur.kind === 'final') return;
  if (cur.kind === 'order') return orderFinish(g);
  if (cur.kind === 'closest') return closestFinish(g);
  if (cur.kind === 'charades') return charadesEnd(cur);
  reveal(cur);
}

// للمقدّم: اختيار الخيار الذي قاله الفريق شفهياً
export function hostChoose(g, idx) {
  const cur = g.match?.cur;
  if (!cur || cur.state !== 'answer' || !cur.q) return;
  const team = activeTeam(cur);
  if (team) cur.subs[team] = { a: idx };
  judge(g, idx === cur.q.correct);
}

// كل الفرق تجاوب (مفاجأة سؤال للكل)
export function judgeAllTeam(g, team, ok) {
  const cur = g.match?.cur;
  if (!cur || cur.surprise !== 'all') return;
  cur.result[team] = ok;
}
export function finishAll(g) {
  const m = g.match;
  const cur = m.cur;
  if (!cur || cur.surprise !== 'all') return;
  for (const t of m.teams) {
    if (cur.result[t] == null && cur.subs[t]) cur.result[t] = autoJudge(cur.q, cur.subs[t].a);
    if (cur.result[t] === true) m.scores[t] += cur.value;
    else if (cur.result[t] === false && S(g).wrongPenalty) m.scores[t] -= cur.value;
  }
  reveal(cur);
}

export function nextAfterReveal(g) {
  const m = g.match;
  const cur = m.cur;
  if (!cur || cur.state !== 'reveal') return;
  pushPast(m, cur);
  statQuestion(g, cur);
  if (cur.kind === 'board') {
    const [ci, ri] = cur.cell;
    m.board.cols[ci].cells[ri].used = true;
    m.turn = (m.teams.indexOf(cur.queue[0] ?? turnTeam(m)) + 1) % m.teams.length;
    m.cur = null;
    if (m.board.cols.every((c) => c.cells.every((x) => x.used))) m.stage = 'roundEnd';
  } else if (cur.kind === 'zoom') {
    m.cur = null;
    m.zoom.left--;
    if (m.zoom.left <= 0) m.stage = 'roundEnd';
  } else if (cur.kind === 'order') {
    m.cur = null;
    m.ord.left--;
    if (m.ord.left <= 0) m.stage = 'roundEnd';
  } else if (cur.kind === 'closest') {
    m.cur = null;
    m.cl.left--;
    if (m.cl.left <= 0) m.stage = 'roundEnd';
  } else if (cur.kind === 'charades') {
    m.cur = null;
    m.ch.ti++;
    if (m.ch.ti >= m.ch.order.length) m.stage = 'roundEnd';
  } else if (cur.kind === 'speed') {
    m.cur = null;
    if (cur.tiebreak) {
      // بعد سؤال الحسم نرجع لشاشة النهاية دايماً: إذا فاز أحد تطلع النتيجة، وإذا ما فاز أحد يقدر المقدم يعيد الحسم
      m.stage = 'done';
      return;
    }
    m.speed.left--;
    if (m.speed.left <= 0) m.stage = 'roundEnd';
  }
}

export function onTimeout(g) {
  const cur = g.match?.cur;
  if (cur?.kind === 'zoom' && cur.state === 'buzz' && cur.zoom.running && zoomElapsed(cur.zoom) >= cur.zoom.dur) {
    reveal(cur);
    return true;
  }
  if (!cur || !cur.timer || cur.timer.paused) return false;
  if (Date.now() < cur.timer.end) return false;
  if (cur.kind === 'charades') { charadesEnd(cur); return true; }
  if (cur.kind === 'order') { orderFinish(g); return true; }
  if (cur.kind === 'closest') { closestFinish(g); return true; }
  if (cur.kind === 'zoom' && cur.state === 'answer') { judge(g, false); return true; }
  if (cur.kind === 'final' && cur.state === 'bet') { finalShow(g); return true; }
  if (cur.kind === 'board') {
    if (cur.surprise === 'all') {
      finishAll(g);
      return true;
    }
    const team = cur.queue[cur.ai];
    const sub = cur.subs[team];
    if (sub && cur.q.type === 'open') {
      cur.timer = null; // ينتظر حكم المقدّم
      return true;
    }
    judge(g, false);
    return true;
  }
  if (cur.kind === 'speed') {
    if (cur.state === 'answer') {
      judge(g, false);
      return true;
    }
  }
  if (cur.kind === 'final' && cur.state === 'answer') {
    finalLock(g);
    return true;
  }
  return false;
}

// إجابة من جوال فريق
export function submit(g, team, a) {
  const m = g.match;
  const cur = m?.cur;
  if (!cur || !m.teams.includes(team)) return false;
  if (cur.kind === 'final') {
    if (cur.state !== 'answer') return false;
    cur.subs[team] = { a, t: Date.now() };
    return true;
  }
  if (cur.state !== 'answer') return false;
  if (cur.kind === 'closest') return closestSet(g, team, a);
  if (cur.kind === 'order') {
    if (cur.subs[team]) return false;
    cur.subs[team] = { a, t: Date.now() };
    if (m.teams.every((t) => cur.subs[t])) orderFinish(g);
    return true;
  }
  if (cur.surprise === 'all') {
    if (cur.subs[team]) return false;
    cur.subs[team] = { a, t: Date.now() };
    if (m.teams.every((t) => cur.subs[t])) finishAll(g);
    return true;
  }
  if (activeTeam(cur) !== team) return false;
  cur.subs[team] = { a, t: Date.now() };
  const verdict = autoJudge(cur.q, a);
  if (verdict != null) judge(g, verdict);
  return true;
}

// وسائل المساعدة
export function canUseLife(g, team, kind) {
  const m = g.match;
  const cur = m?.cur;
  if (!cur || cur.kind !== 'board' || cur.state !== 'answer' || cur.surprise === 'all') return false;
  if (!m.life[team] || m.life[team][kind] < 1) return false;
  if (kind === 'fifty') return activeTeam(cur) === team && cur.q.type === 'mc' && cur.q.choices.length >= 4 && !cur.removed.length;
  if (kind === 'double') return activeTeam(cur) === team && cur.ai === 0 && !cur.doubled;
  if (kind === 'steal') return activeTeam(cur) !== team && !cur.stealBy && !(team in cur.result) && cur.queue.indexOf(team) !== cur.ai;
  return false;
}

export function useLife(g, team, kind) {
  if (!canUseLife(g, team, kind)) return false;
  const m = g.match;
  const cur = m.cur;
  m.life[team][kind]--;
  if (kind === 'fifty') {
    const wrong = cur.q.choices.map((_, i) => i).filter((i) => i !== cur.q.correct);
    cur.removed = shuffle(wrong).slice(0, 2);
  } else if (kind === 'double') {
    cur.doubled = true;
  } else if (kind === 'steal') {
    cur.stealBy = team;
    const q = cur.queue.filter((t, i) => i <= cur.ai || t !== team);
    q.splice(cur.ai + 1, 0, team);
    cur.queue = q;
  }
  cur.lastLife = { team, kind, at: Date.now() };
  return true;
}

// ---------- جولة السرعة ----------
export function speedShow(g, bank, { tiebreak = false, teams = null } = {}) {
  const m = g.match;
  if (m.cur) return false;
  const q = pickQuestion(g, bank, { cats: g.categories, d: tiebreak ? 2 : null, types: ['mc', 'open', 'tf'] });
  if (!q) return false;
  m.cur = { kind: 'speed', state: 'buzz', q, teams: teams || m.teams.slice(), order: [], locked: [], active: null, subs: {}, result: {}, revealed: false, timer: null, tiebreak, openedAt: Date.now(), base: { ...m.scores }, hideChoices: choicesHidden(g, q) };
  return true;
}

export function buzz(g, team) {
  const cur = g.match?.cur;
  if (!cur || (cur.kind !== 'speed' && cur.kind !== 'zoom')) return false;
  if (!cur.teams.includes(team) || cur.locked.includes(team) || cur.order.includes(team)) return false;
  if (cur.state !== 'buzz' && cur.state !== 'answer') return false;
  cur.order.push(team);
  if (cur.state === 'buzz') {
    const t0 = cur.kind === 'zoom' ? cur.zoom.start : cur.openedAt;
    if (t0 && cur.order.length === 1) statFast(g, team, Date.now() - t0);
    cur.active = team;
    cur.state = 'answer';
    if (cur.kind === 'zoom') {
      cur.zoom.elapsed = zoomElapsed(cur.zoom);
      cur.zoom.running = false;
      cur.buzzPts = zoomPoints(cur.zoom);
    }
    timerStart(cur, S(g).speedTime);
  }
  return true;
}

// ---------- الرهان الأخير ----------
export function maxBet(g, team) {
  return Math.max(0, g.match.scores[team] || 0);
}
export function setBet(g, team, amount) {
  const cur = g.match?.cur;
  if (!cur || cur.kind !== 'final' || cur.state !== 'bet' || !g.match.teams.includes(team)) return false;
  cur.bets[team] = Math.max(0, Math.min(maxBet(g, team), Math.round(Number(amount) || 0)));
  return true;
}
export function finalShow(g) {
  const cur = g.match?.cur;
  if (!cur || cur.state !== 'bet') return;
  for (const t of g.match.teams) if (cur.bets[t] == null) cur.bets[t] = 0;
  cur.state = 'answer';
  timerStart(cur, S(g).finalTime);
}
export function finalLock(g) {
  const cur = g.match?.cur;
  if (!cur || cur.state !== 'answer') return;
  cur.state = 'judge';
  cur.timer = null;
  for (const t of g.match.teams) {
    if (cur.result[t] != null) continue;
    const s = cur.subs[t];
    const v = s ? autoJudge(cur.q, s.a) : null;
    if (v != null) cur.result[t] = v;
    else if (!s && cur.q.type !== 'open') cur.result[t] = false;
  }
}
export function finalJudge(g, team, ok) {
  const cur = g.match?.cur;
  if (!cur || cur.kind !== 'final' || cur.state !== 'judge') return;
  cur.result[team] = ok;
}
export function finalReveal(g) {
  const m = g.match;
  const cur = m.cur;
  if (!cur || cur.state !== 'judge') return;
  for (const t of m.teams) {
    const b = cur.bets[t] || 0;
    if (cur.result[t] === true) m.scores[t] += b;
    else m.scores[t] -= b;
  }
  reveal(cur);
  m.stage = 'roundEnd';
  statQuestion(g, cur);
}

// ---------- نهاية المباراة ----------
export function ranking(m) {
  return m.teams.slice().sort((a, b) => m.scores[b] - m.scores[a] || (b === m.tieWinner) - (a === m.tieWinner));
}
export function needsTiebreak(m) {
  const r = ranking(m);
  const cut = m.cut || 1;
  if (r.length <= cut || m.tieWinner) return null;
  const edge = m.scores[r[cut - 1]];
  if (m.scores[r[cut]] !== edge) return null;
  const tied = r.filter((t) => m.scores[t] === edge);
  return tied.length > 1 ? tied : null;
}
export function startTiebreak(g, bank) {
  const m = g.match;
  const tied = needsTiebreak(m);
  if (!tied) return false;
  m.stage = 'play';
  m.cur = null;
  return speedShow(g, bank, { tiebreak: true, teams: tied });
}

export function finishMatch(g) {
  const m = g.match;
  const r = ranking(m);
  statMatch(g, m, r);
  const rec = { id: m.id, teams: m.teams, scores: { ...m.scores }, winner: r[0], at: Date.now(), tMatchId: m.tMatchId, cut: m.cut || 1, order: r };
  g.history.push(rec);
  if (g.tournament && m.tMatchId) {
    const tm = g.tournament.matches.find((x) => x.id === m.tMatchId);
    if (tm) {
      if (tm.teams) {
        tm.scores = { ...m.scores };
        tm.ranking = r;
      } else {
        tm.sa = m.scores[tm.a];
        tm.sb = m.scores[tm.b];
      }
      tm.w = r[0];
      tm.status = 'done';
      advanceTournament(g);
    }
  }
  g.screen = { kind: 'result', rec };
  g.match = null;
}

export function abandonMatch(g) {
  const m = g.match;
  if (m?.tMatchId && g.tournament) {
    const tm = g.tournament.matches.find((x) => x.id === m.tMatchId);
    if (tm && tm.status === 'live') tm.status = 'pending';
  }
  g.match = null;
  g.screen = g.tournament ? { kind: g.tournament.format === 'league' ? 'standings' : 'bracket' } : { kind: 'lobby' };
}

export function adjustScore(g, team, delta) {
  const m = g.match;
  if (!m || !(team in m.scores)) return;
  m.scores[team] += delta;
}

// ---------------- البطولة ----------------
export function doDraw(g) {
  const t = g.tournament;
  if (!t || t.drawDone) return;
  t.drawOrder = shuffle(g.teams.map((x) => x.id));
  t.drawn = 0;
  t.matches = [];
  t.groups = [];
  if (t.format === 'groups') {
    const G = Math.max(2, Math.min(8, t.groupsN, Math.floor(g.teams.length / 2)));
    t.groupsN = G;
    t.groups = Array.from({ length: G }, (_, i) => ({ name: GROUP_NAMES[i], teams: [] }));
    t.drawOrder.forEach((id, i) => t.groups[i % G].teams.push(id));
    t.groups.forEach((gr, gi) => roundRobin(gr.teams).forEach((rnd, ri) => rnd.forEach(([a, b]) => t.matches.push({ id: uid('tm'), stage: 'g', group: gi, rr: ri, a, b, status: 'pending' }))));
    t.matches.sort((x, y) => x.rr - y.rr || x.group - y.group);
  } else if (t.format === 'multi') {
    const G = Math.max(1, Math.min(6, t.groupsN));
    t.groupsN = G;
    t.groups = Array.from({ length: G }, (_, i) => ({ name: GROUP_NAMES[i], teams: [] }));
    t.drawOrder.forEach((id, i) => t.groups[i % G].teams.push(id));
    t.groups.forEach((gr, gi) => t.matches.push({ id: uid('tm'), stage: 'gm', group: gi, teams: gr.teams.slice(), status: 'pending' }));
  } else if (t.format === 'league') {
    roundRobin(t.drawOrder).forEach((rnd, ri) => rnd.forEach(([a, b]) => t.matches.push({ id: uid('tm'), stage: 'lg', rr: ri, a, b, status: 'pending' })));
  } else {
    buildKO(t, t.drawOrder);
  }
  t.drawDone = true;
  g.screen = { kind: 'draw' };
}

export function drawRevealMore(g, n = 1) {
  const t = g.tournament;
  if (!t) return;
  t.drawn = Math.min(t.drawOrder.length, t.drawn + n);
}

function roundRobin(ids) {
  const list = ids.slice();
  if (list.length % 2) list.push(null);
  const n = list.length;
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

function buildKO(t, entrants) {
  const n = entrants.length;
  let size = 1;
  while (size < n) size *= 2;
  const byes = size - n;
  const R = Math.log2(size);
  let idx = 0;
  const first = [];
  for (let p = 0; p < size / 2; p++) {
    if (p < byes) first.push([entrants[idx++], null]);
    else first.push([entrants[idx++], entrants[idx++]]);
  }
  // توزيع مباريات الاستراحة على الشجرة بدل تجميعها في أعلاها
  const order = spreadOrder(size / 2);
  const arranged = order.map((i) => first[i]);
  let prev = arranged.map(([a, b], slot) => {
    const m = { id: uid('tm'), stage: 'ko', round: 0, slot, a, b, status: b ? 'pending' : 'bye', w: b ? null : a };
    t.matches.push(m);
    return m;
  });
  for (let r = 1; r < R; r++) {
    const cur = [];
    for (let s = 0; s < prev.length / 2; s++) {
      const m = { id: uid('tm'), stage: 'ko', round: r, slot: s, a: null, b: null, status: 'pending', from: [prev[2 * s].id, prev[2 * s + 1].id] };
      t.matches.push(m);
      cur.push(m);
    }
    prev = cur;
  }
  t.koBuilt = true;
  t.koSize = size;
  resolveKO(t);
}

function spreadOrder(n) {
  // ترتيب يباعد بين المواقع: 0, n/2, n/4, 3n/4...
  if (n <= 1) return [0];
  const res = [];
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    res.push(r);
  }
  const inv = new Array(n);
  res.forEach((v, i) => (inv[v] = i));
  return inv;
}

function resolveKO(t) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of t.matches) {
      if (m.stage !== 'ko' || !m.from || m.status !== 'pending') continue;
      const [fa, fb] = m.from.map((id) => t.matches.find((x) => x.id === id));
      const wa = fa && (fa.status === 'done' || fa.status === 'bye') ? fa.w : null;
      const wb = fb && (fb.status === 'done' || fb.status === 'bye') ? fb.w : null;
      if (wa && m.a !== wa) { m.a = wa; changed = true; }
      if (wb && m.b !== wb) { m.b = wb; changed = true; }
    }
  }
}

export function standings(g, teamIds, matches) {
  const rows = Object.fromEntries(teamIds.map((id) => [id, { id, p: 0, w: 0, l: 0, pts: 0, f: 0, a: 0 }]));
  for (const m of matches) {
    if (m.status !== 'done') continue;
    const A = rows[m.a];
    const B = rows[m.b];
    if (!A || !B) continue;
    A.p++; B.p++;
    A.f += m.sa; A.a += m.sb; B.f += m.sb; B.a += m.sa;
    if (m.w === m.a) { A.w++; A.pts += 3; B.l++; } else { B.w++; B.pts += 3; A.l++; }
  }
  return Object.values(rows).sort((x, y) => y.pts - x.pts || y.f - y.a - (x.f - x.a) || y.f - x.f);
}

export function koRoundName(teamsInRound) {
  return { 2: 'النهائي', 4: 'نصف النهائي', 8: 'ربع النهائي', 16: 'دور الـ١٦', 32: 'دور الـ٣٢', 64: 'دور الـ٦٤' }[teamsInRound] || 'الدور الأول';
}

export function matchLabel(g, tm) {
  const t = g.tournament;
  if (tm.stage === 'g' || tm.stage === 'gm') return 'المجموعة ' + t.groups[tm.group].name;
  if (tm.stage === 'lg') return 'الدوري — الجولة ' + (tm.rr + 1);
  return koRoundName(t.koSize / 2 ** tm.round);
}

function advanceTournament(g) {
  const t = g.tournament;
  if (t.format === 'groups' && !t.koBuilt) {
    const gm = t.matches.filter((m) => m.stage === 'g');
    if (gm.every((m) => m.status === 'done')) {
      const tables = t.groups.map((gr, gi) => standings(g, gr.teams, gm.filter((m) => m.group === gi)));
      const adv = Math.max(1, Math.min(t.advance, Math.min(...t.groups.map((x) => x.teams.length))));
      let entrants = [];
      if (adv >= 2) {
        // الأول من كل مجموعة يواجه الثاني من المجموعة التالية
        const G = tables.length;
        for (let i = 0; i < G; i++) entrants.push(tables[i][0].id, tables[(i + 1) % G][1].id);
        for (let k = 2; k < adv; k++) tables.forEach((tb) => tb[k] && entrants.push(tb[k].id));
        entrants = [...new Set(entrants)];
      } else {
        entrants = tables.map((tb) => tb[0].id);
      }
      if (entrants.length >= 2) buildKO(t, entrants);
    }
  }
  if (t.format === 'multi' && !t.koBuilt) {
    const gm = t.matches.filter((m) => m.stage === 'gm');
    if (gm.every((m) => m.status === 'done')) {
      const tables = t.groups.map((gr, gi) => gm.find((m) => m.group === gi).ranking.map((id) => ({ id })));
      const adv = Math.max(1, Math.min(t.advance, Math.min(...t.groups.map((x) => x.teams.length))));
      let entrants = [];
      const G = tables.length;
      if (G === 1) entrants = tables[0].slice(0, Math.max(2, adv)).map((x) => x.id);
      else if (adv >= 2) {
        for (let i = 0; i < G; i++) entrants.push(tables[i][0].id, tables[(i + 1) % G][1].id);
        for (let k = 2; k < adv; k++) tables.forEach((tb) => tb[k] && entrants.push(tb[k].id));
      } else entrants = tables.map((tb) => tb[0].id);
      entrants = [...new Set(entrants)];
      if (entrants.length >= 2) buildKO(t, entrants);
      else { t.champion = entrants[0]; t.podium = tables[0].slice(0, 3).map((x) => x.id); }
    }
  }
  if (t.koBuilt) {
    resolveKO(t);
    const ko = t.matches.filter((m) => m.stage === 'ko');
    const final = ko.find((m) => m.round === Math.log2(t.koSize) - 1);
    if (final && final.status === 'done') {
      const second = final.w === final.a ? final.b : final.a;
      const semis = ko.filter((m) => m.round === final.round - 1 && m.status === 'done');
      const thirdC = semis.map((m) => ({ id: m.w === m.a ? m.b : m.a, s: m.w === m.a ? m.sb : m.sa })).sort((x, y) => y.s - x.s);
      t.champion = final.w;
      let third = thirdC[0]?.id;
      if (!third && t.format === 'multi') {
        const gm = t.matches.filter((m) => m.stage === 'gm' && m.ranking);
        third = gm.flatMap((m) => m.ranking.map((id) => ({ id, s: m.scores[id] }))).filter((x) => x.id !== final.w && x.id !== second).sort((a, b) => b.s - a.s)[0]?.id;
      }
      t.podium = [final.w, second, third].filter(Boolean);
    }
  }
  if (t.format === 'league') {
    if (t.matches.every((m) => m.status === 'done')) {
      const st = standings(g, g.teams.map((x) => x.id), t.matches);
      t.champion = st[0].id;
      t.podium = st.slice(0, 3).map((x) => x.id);
    }
  }
}

export function nextTournamentMatch(g) {
  const t = g.tournament;
  if (!t) return null;
  return t.matches.find((m) => m.status === 'pending' && (m.teams ? m.teams.length > 1 : m.a && m.b)) || null;
}

export function startTournamentMatch(g, bank, tmId) {
  const t = g.tournament;
  const tm = t.matches.find((m) => m.id === tmId) || nextTournamentMatch(g);
  const ids = tm ? tm.teams || [tm.a, tm.b] : [];
  if (!tm || ids.some((x) => !x) || ids.length < 2) return false;
  tm.status = 'live';
  startMatch(g, bank, ids, tm.id);
  return true;
}

export function teamNextMatch(g, teamId) {
  const t = g.tournament;
  if (!t) return null;
  return t.matches.find((m) => (m.status === 'pending' || m.status === 'live') && (m.teams ? m.teams.includes(teamId) : m.a === teamId || m.b === teamId)) || null;
}

// ---------------- الحالة العامة (بدون أسرار) ----------------
export function publicState(g) {
  const p = {
    v: g.v,
    code: g.code,
    title: g.title,
    mode: g.mode,
    seq: g.seq,
    now: Date.now(),
    teams: g.teams,
    online: g.online,
    screen: g.screen,
    tournament: g.tournament,
    history: g.history.slice(-30),
    settings: {
      phones: S(g).phones,
      sounds: S(g).sounds,
      lifelines: S(g).lifelines,
      passRatio: S(g).passRatio,
      showAnswer: S(g).showAnswer,
      speedPoints: S(g).speedPoints,
      auto: !!S(g).auto,
      wheel: !!S(g).wheel,
      theme: S(g).theme || 'dark',
      charadesSkips: S(g).charadesSkips,
      wheelCfg: S(g).wheelCfg || null,
    },
    match: null,
    poll: pollPublic(g),
    ping: g.ping || 0,
  };
  const m = g.match;
  if (m) {
    const pm = clone(m);
    delete pm.log;
    delete pm.past;
    delete pm.undoInfo;
    const cur = pm.cur;
    if (cur) {
      const showAns = cur.revealed && S(g).showAnswer;
      if (cur.q) delete cur.q._p;
      if (cur.hideChoices && cur.q && !showAns) { delete cur.q.choices; delete cur.q.correct; }
      if (cur.q && !cur.revealed) delete cur.q.info;
      if (cur.kind === 'closest' && !cur.revealed && cur.q) delete cur.q.answer;
      delete cur.base;
      if (cur.q && !showAns) {
        delete cur.q.correct;
        delete cur.q.correctOrder;
        delete cur.q.answerText;
      }
      if (cur.kind === 'final' && cur.state === 'bet' && cur.q) {
        cur.q = { catName: cur.q.catName, catIcon: cur.q.catIcon, hidden: true };
      }
      if (!cur.revealed) {
        // إخفاء الإجابات الصامتة قبل الكشف
        const subs = {};
        for (const [t, s] of Object.entries(cur.subs || {})) subs[t] = { done: true };
        cur.subs = subs;
        if (cur.kind === 'final') {
          cur.bets = Object.fromEntries(Object.keys(cur.bets || {}).map((t) => [t, -1]));
          cur.result = {};
        }
        if (cur.surprise === 'all') cur.result = {};
      }
    }
    p.match = pm;
  }
  return p;
}

// ---------- تصحيح النتيجة بعد الكشف ----------
function pushPast(m, cur) {
  if (!cur.base || cur.gift) return;
  const rec = clone(cur);
  if (rec.q) { delete rec.q.image; delete rec.q._p; }
  delete rec.timer;
  rec.after = { ...m.scores };
  rec.at = Date.now();
  m.past = (m.past || []).concat([rec]).slice(-12);
}

// الأسئلة اللي يقدر المقدّم يصحح نتيجتها: الحالي (لو انكشف) + السابقة
export function correctable(g) {
  const m = g.match;
  if (!m) return [];
  const out = (m.past || []).map((rec) => ({ key: 'a' + rec.at, rec, live: false })).reverse();
  if (m.cur && m.cur.base && (m.cur.state === 'reveal' || m.cur.revealed) && !m.cur.gift) out.unshift({ key: 'cur', rec: m.cur, live: true });
  return out;
}
function recByKey(m, key) {
  if (key === 'cur') return m.cur;
  return (m.past || []).find((r) => 'a' + r.at === key);
}
export function adjustRec(g, key, team, delta) {
  const m = g.match;
  const rec = m && recByKey(m, key);
  if (!rec || !rec.base || !(team in m.scores)) return false;
  m.scores[team] += delta;
  if (rec !== m.cur) rec.after[team] += delta;
  return true;
}
export const verdictKinds = (rec) => ['board', 'speed', 'zoom', 'final'].includes(rec.kind);

// كم نقطة يستاهل الفريق في هذا السؤال حسب الحكم: ok | no | none
function deltaFor(g, rec, team, v) {
  if (v === 'none') return 0;
  const s = S(g);
  if (rec.kind === 'board') {
    let p = rec.value * (rec.doubled ? 2 : 1);
    if (rec.surprise === 'all') return v === 'ok' ? rec.value : s.wrongPenalty ? -rec.value : 0;
    const idx = rec.queue.indexOf(team);
    if (idx > 0 && team !== rec.stealBy) p = Math.round((p * s.passRatio) / 10) * 10;
    p = withChoices(g, rec, p);
    return v === 'ok' ? p : s.wrongPenalty ? -p : 0;
  }
  if (rec.kind === 'speed') {
    if (rec.tiebreak) return 0;
    return v === 'ok' ? withChoices(g, rec, s.speedPoints) : s.wrongPenalty ? -Math.round(s.speedPoints / 2) : 0;
  }
  if (rec.kind === 'zoom') return v === 'ok' ? rec.buzzPts || 100 : 0;
  if (rec.kind === 'final') {
    const b = rec.bets?.[team] || 0;
    return v === 'ok' ? b : -b;
  }
  return 0;
}
export function recDelta(m, rec, team) {
  const after = rec === m.cur ? m.scores : rec.after;
  return (after[team] || 0) - (rec.base[team] || 0);
}
export function overrideResult(g, key, team, v) {
  const m = g.match;
  const rec = m && recByKey(m, key);
  if (!rec || !rec.base || !verdictKinds(rec) || !(team in m.scores)) return false;
  const cur = rec === m.cur;
  // الرهان الأخير قبل الكشف: نغيّر الحكم بس
  if (rec.kind === 'final' && !rec.revealed) {
    rec.result[team] = v === 'ok';
    return true;
  }
  const old = recDelta(m, rec, team);
  const nd = deltaFor(g, rec, team, v);
  m.scores[team] += nd - old;
  if (!cur) rec.after[team] += nd - old;
  if (v === 'none') delete rec.result[team];
  else rec.result[team] = v === 'ok';
  if (v === 'ok' && rec.kind !== 'final') {
    if (!rec.won || rec.won.team === team || rec.result[rec.won.team] !== true) rec.won = { team, pts: nd };
  } else if (rec.won && rec.won.team === team) {
    const other = Object.keys(rec.result).find((t) => rec.result[t] === true && t !== team);
    rec.won = other ? { team: other, pts: deltaFor(g, rec, other, 'ok') } : null;
  }
  if (rec.kind === 'speed' && rec.tiebreak) {
    if (v === 'ok') m.tieWinner = team;
    else if (m.tieWinner === team) m.tieWinner = null;
  }
  return true;
}
export function verdictOf(rec, team) {
  const r = rec.result?.[team];
  return r === true ? 'ok' : r === false ? 'no' : 'none';
}

// تعديل جواب السؤال الحالي بعد ما صححه المقدّم في البنك
export function refreshQuestion(g, nq) {
  const cur = g.match?.cur;
  if (!cur || !cur.q || cur.q.id !== nq.id) return false;
  const q = cur.q;
  q.text = nq.text;
  if (q.type === 'mc' && nq.type === 'mc' && q._p && nq.choices.length === q._p.length) {
    q.choices = q._p.map((i) => nq.choices[i]);
    q.correct = q._p.indexOf(nq.answer ?? 0);
    q.answerText = nq.choices[nq.answer ?? 0];
  } else if (q.type === 'tf' && nq.type === 'tf') {
    q.correct = nq.answer ? 0 : 1;
    q.answerText = nq.answer ? 'صح' : 'خطأ';
  } else if (q.type === 'order' && nq.type === 'order' && q._p && nq.items.length === q._p.length) {
    q.items = q._p.map((i) => nq.items[i]);
    q.correctOrder = nq.items.map((_, k) => q._p.indexOf(k));
    q.answerText = nq.items.join(' ← ');
  } else if (q.type === 'open' && nq.type === 'open') {
    q.answerText = nq.answer;
  } else return false;
  // إعادة التصحيح التلقائي للإجابات المرسلة من الجوالات بعد الكشف
  if (cur.revealed && verdictKinds(cur)) {
    for (const [t, sub] of Object.entries(cur.subs || {})) {
      const v = autoJudge(q, sub?.a);
      if (v != null && verdictOf(cur, t) !== (v ? 'ok' : 'no')) overrideResult(g, 'cur', t, v ? 'ok' : 'no');
    }
  } else if (cur.kind === 'final' && cur.state === 'judge') {
    for (const [t, sub] of Object.entries(cur.subs || {})) {
      const v = autoJudge(q, sub?.a);
      if (v != null) cur.result[t] = v;
    }
  }
  return true;
}

// ---------- أقرب رقم ----------
export function closestShow(g) {
  const m = g.match;
  if (m.cur || !m.cl || m.cl.left <= 0) return false;
  let pool = NUMS.map((x, i) => i).filter((i) => !g.used['n:' + i]);
  if (!pool.length) { NUMS.forEach((_, i) => delete g.used['n:' + i]); pool = NUMS.map((_, i) => i); }
  const i = pool[rand(pool.length)];
  g.used['n:' + i] = true;
  const [text, answer, unit] = NUMS[i];
  const q = { id: 'num-' + i, type: 'num', text, answer, unit, catName: 'أقرب رقم', catIcon: '🧮', answerText: `${fmtNum(answer)} ${unit}` };
  m.cur = { kind: 'closest', state: 'answer', q, subs: {}, result: {}, revealed: false, timer: null, base: { ...m.scores }, openedAt: Date.now() };
  timerStart(m.cur, S(g).closestTime || 30);
  return true;
}
export const fmtNum = (n) => Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
// يقبل الأرقام العربية والإنجليزية والفواصل
export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٬,\s]/g, '').replace('٫', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function closestSet(g, team, v) {
  const m = g.match;
  const cur = m?.cur;
  if (!cur || cur.kind !== 'closest' || cur.state !== 'answer' || !m.teams.includes(team)) return false;
  const n = parseNum(v);
  if (n == null) return false;
  cur.subs[team] = { a: n, t: Date.now() };
  if (m.teams.every((t) => cur.subs[t])) closestFinish(g);
  return true;
}
export function closestFinish(g) {
  const m = g.match;
  const cur = m.cur;
  if (!cur || cur.kind !== 'closest' || cur.state !== 'answer') return false;
  const ans = cur.q.answer;
  let best = Infinity;
  for (const t of m.teams) if (cur.subs[t]) best = Math.min(best, Math.abs(cur.subs[t].a - ans));
  cur.winners = [];
  cur.pts = {};
  for (const t of m.teams) {
    const s = cur.subs[t];
    const win = s && Math.abs(s.a - ans) === best;
    cur.result[t] = !!win;
    cur.pts[t] = win ? (best === 0 ? 500 : 300) : 0;
    if (win) { cur.winners.push(t); m.scores[t] += cur.pts[t]; }
  }
  cur.exact = best === 0;
  if (cur.winners.length) cur.won = { team: cur.winners[0], pts: cur.pts[cur.winners[0]] };
  reveal(cur);
  return true;
}

// ---------- الإحصائيات والجوائز ----------
function stats(g) {
  if (!g.stats) g.stats = { fast: null, correct: {}, cat: {}, bet: null, comeback: null, top: null, closest: {}, exact: [] };
  return g.stats;
}
function statFast(g, team, ms) {
  const st = stats(g);
  if (ms > 150 && (!st.fast || ms < st.fast.ms)) st.fast = { team, ms };
}
function statQuestion(g, cur) {
  const st = stats(g);
  if (cur.gift) return;
  for (const [t, ok] of Object.entries(cur.result || {})) {
    if (ok !== true) continue;
    st.correct[t] = (st.correct[t] || 0) + 1;
    const cat = cur.q?.catName;
    if (cat && cur.kind !== 'closest') {
      st.cat[cat] = st.cat[cat] || {};
      st.cat[cat][t] = (st.cat[cat][t] || 0) + 1;
      st.catIcons = st.catIcons || {};
      st.catIcons[cat] = cur.q.catIcon || '';
    }
  }
  if (cur.kind === 'final') {
    for (const [t, b] of Object.entries(cur.bets || {})) {
      if (b > 0 && (!st.bet || b > st.bet.amount)) st.bet = { team: t, amount: b, won: cur.result[t] === true };
    }
  }
  if (cur.kind === 'closest') {
    for (const t of cur.winners || []) st.closest[t] = (st.closest[t] || 0) + 1;
    if (cur.exact) for (const t of cur.winners) st.exact.push({ team: t, q: cur.q.text });
  }
  // أكبر فارق تأخّر لكل فريق في المباراة
  const m = g.match;
  if (m) {
    m.gap = m.gap || {};
    for (const t of m.teams) {
      const others = m.teams.filter((x) => x !== t).map((x) => m.scores[x]);
      if (!others.length) continue;
      const d = m.scores[t] - Math.max(...others);
      m.gap[t] = Math.min(m.gap[t] ?? 0, d);
    }
  }
}
function statMatch(g, m, r) {
  const st = stats(g);
  const w = r[0];
  const behind = -(m.gap?.[w] ?? 0);
  if (behind > 0 && (!st.comeback || behind > st.comeback.gap)) st.comeback = { team: w, gap: behind };
  for (const t of m.teams) if (!st.top || m.scores[t] > st.top.score) st.top = { team: t, score: m.scores[t] };
}
// جمع الأعداد بالعربي: إجابة واحدة، إجابتين، ٣ إجابات، ١١ إجابة
function cnt(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${fmtNum(n)} ${few}`;
  return `${fmtNum(n)} ${many}`;
}
export function computeAwards(g) {
  const st = g.stats;
  if (!st) return [];
  const out = [];
  const maxOf = (obj) => {
    let best = null;
    for (const [t, v] of Object.entries(obj || {})) if (!best || v > best[1]) best = [t, v];
    return best;
  };
  if (st.fast) out.push({ icon: '⚡', title: 'أسرع جرس', team: st.fast.team, value: `ضغطوا الزر بعد ${fmtNum(Math.round(st.fast.ms / 100) / 10)} ثانية بس` });
  const c = maxOf(st.correct);
  if (c && c[1] > 0) out.push({ icon: '🧠', title: 'العقل المدبّر', team: c[0], value: `${cnt(c[1], 'إجابة صحيحة وحدة', 'إجابتين صحيحتين', 'إجابات صحيحة', 'إجابة صحيحة')}` });
  const cats = Object.entries(st.cat || {}).map(([cat, o]) => [cat, maxOf(o)]).filter(([, b]) => b && b[1] >= 2).sort((a, b) => b[1][1] - a[1][1]).slice(0, 3);
  for (const [cat, b] of cats) out.push({ icon: st.catIcons?.[cat] || '📚', title: `ملوك ${cat}`, team: b[0], value: `${cnt(b[1], 'إجابة وحدة', 'إجابتين صحيحتين', 'إجابات صحيحة', 'إجابة صحيحة')} في الفئة` });
  if (st.bet) out.push({ icon: '💰', title: 'أجرأ رهان', team: st.bet.team, value: `راهنوا بـ ${fmtNum(st.bet.amount)} نقطة و${st.bet.won ? 'كسبوها 🎉' : 'خسروها 😅'}` });
  if (st.comeback && st.comeback.gap >= 100) out.push({ icon: '🔥', title: 'أكبر عودة', team: st.comeback.team, value: `كانوا متأخرين ${fmtNum(st.comeback.gap)} نقطة وفازوا` });
  const cl = maxOf(st.closest);
  if (cl && cl[1] > 0) out.push({ icon: '🧮', title: 'عين الصقر', team: cl[0], value: st.exact?.some((e) => e.team === cl[0]) ? 'جابوا الرقم بالضبط!' : `الأقرب في ${cnt(cl[1], 'سؤال أرقام واحد', 'سؤالين', 'أسئلة', 'سؤال')}` });
  if (st.top) out.push({ icon: '🚀', title: 'أعلى نتيجة في مباراة', team: st.top.team, value: `${fmtNum(st.top.score)} نقطة` });
  return out;
}
