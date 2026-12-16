// المخطط الذكي للبطولة: يختار الشكل والجولات حسب عدد الفرق والوقت المتاح
import { ar } from './util.js';

export const GAME_KEYS = ['board', 'wheel', 'order', 'closest', 'zoom', 'charades', 'speed', 'final'];
export const GAME_NAMES = {
  board: '🎯 لوحة الفئات',
  wheel: '🎡 عجلة الحظ',
  order: '🔢 رتّب الأحداث',
  closest: '🧮 أقرب رقم',
  zoom: '🔍 الصورة المقرّبة',
  charades: '🎭 مثّلها بدون كلام',
  speed: '⚡ جولة السرعة',
  final: '💰 الرهان الأخير',
};
export const STAGE_NAMES = { group: 'دور المجموعات', ko: 'الأدوار الإقصائية', final: 'النهائي' };

const NO_ROUNDS = { board: false, order: false, closest: false, zoom: false, charades: false, speed: false, final: false };

// تقدير مدة مباراة بالدقائق
export function estimateMatch(cfg, nTeams, base, nCats = 99) {
  const a = (base.answerTime || 20) / 60;
  const r = cfg.rounds || {};
  let t = 1.2;
  if (r.board) {
    const q = Math.min(cfg.boardCats, nCats) * cfg.boardRows;
    t += 0.35 + q * (a + 0.45 + (cfg.wheel ? 0.2 : 0));
  }
  if (r.order) t += 0.35 + cfg.orderCount * (((base.orderTime || 45) / 60) * 0.7 + 0.35);
  if (r.zoom) t += 0.35 + cfg.zoomCount * 0.75;
  if (r.closest) t += 0.35 + (cfg.closestCount || 2) * (((base.closestTime || 30) / 60) * 0.8 + 0.45);
  if (r.charades) t += 0.35 + nTeams * ((cfg.charadesTime || base.charadesTime || 60) / 60 + 0.6);
  if (r.speed) t += 0.35 + cfg.speedCount * 0.6;
  if (r.final) t += 0.35 + 2.3;
  return t;
}

// الشكل المقترح حسب عدد الفرق
export function autoStructure(n) {
  if (n <= 6) return { format: 'multi', groupsN: 1, advance: 2 };
  if (n <= 12) return { format: 'multi', groupsN: 2, advance: 2 };
  if (n <= 24) return { format: 'multi', groupsN: 4, advance: 1 };
  return { format: 'multi', groupsN: 6, advance: 1 };
}

const groupSizes = (n, G) => Array.from({ length: G }, (_, i) => Math.floor(n / G) + (i < n % G ? 1 : 0));
const C2 = (k) => (k * (k - 1)) / 2;

// قائمة المباريات المتوقعة: [{stage, teams}]
export function matchList(n, st) {
  const out = [];
  if (st.format === 'multi') {
    const sizes = groupSizes(n, st.groupsN);
    sizes.forEach((k) => out.push({ stage: 'group', teams: k }));
    const E = st.groupsN === 1 ? Math.min(2, n) : Math.min(n, st.groupsN * st.advance);
    if (E >= 2) {
      for (let i = 0; i < E - 2; i++) out.push({ stage: 'ko', teams: 2 });
      out.push({ stage: 'final', teams: 2 });
    }
  } else if (st.format === 'groups') {
    const G = Math.max(2, Math.min(8, st.groupsN, Math.floor(n / 2)));
    const sizes = groupSizes(n, G);
    sizes.forEach((k) => { for (let i = 0; i < C2(k); i++) out.push({ stage: 'group', teams: 2 }); });
    const E = Math.min(n, G * st.advance);
    for (let i = 0; i < E - 2; i++) out.push({ stage: 'ko', teams: 2 });
    out.push({ stage: 'final', teams: 2 });
  } else if (st.format === 'league') {
    for (let i = 0; i < C2(n); i++) out.push({ stage: 'group', teams: 2 });
  } else {
    for (let i = 0; i < n - 2; i++) out.push({ stage: 'ko', teams: 2 });
    out.push({ stage: 'final', teams: 2 });
  }
  return out;
}

export function estimateTournament(n, st, stages, base, nCats) {
  const list = matchList(n, st);
  const rows = { group: { count: 0, mins: 0 }, ko: { count: 0, mins: 0 }, final: { count: 0, mins: 0 } };
  for (const m of list) {
    const e = estimateMatch(stages[m.stage], m.teams, base, nCats);
    rows[m.stage].count++;
    rows[m.stage].mins += e;
  }
  const draw = 4;
  const between = list.length * 1.5;
  const podium = 2;
  const total = draw + between + podium + rows.group.mins + rows.ko.mins + rows.final.mins;
  return { rows, total, matches: list.length, extra: draw + between + podium };
}

function stageDefaults(stage, groupSize, allow) {
  const s = { rounds: { ...NO_ROUNDS }, wheel: false, boardCats: 4, boardRows: 2, speedCount: 3, orderCount: 1, closestCount: 2, zoomCount: 2, charadesTime: 45 };
  const R = s.rounds;
  if (stage === 'group') {
    R.board = allow.board;
    R.speed = allow.speed;
    R.final = allow.final;
    s.boardCats = Math.max(3, Math.min(6, groupSize));
    s.boardRows = groupSize > 3 ? 3 : 4;
    s.speedCount = 4;
  } else if (stage === 'ko') {
    R.board = allow.board;
    R.speed = allow.speed;
    R.final = allow.final;
  } else {
    R.board = allow.board;
    s.wheel = allow.board && allow.wheel;
    R.order = allow.order;
    R.closest = allow.closest;
    R.zoom = allow.zoom;
    R.charades = allow.charades;
    R.speed = allow.speed;
    R.final = allow.final;
  }
  // إذا ما بقى شي، نحط أي لعبة مسموحة
  if (!Object.values(R).some(Boolean)) {
    for (const k of ['board', 'speed', 'order', 'closest', 'zoom', 'final', 'charades']) if (allow[k]) { R[k] = true; break; }
  }
  return s;
}

// التخطيط: يرجع الشكل والمراحل والتقدير، ويصغّر الجولات لين يناسب الوقت
export function planTournament({ n, minutes, games, base, nCats = 99, structure = null }) {
  const allow = Object.fromEntries(GAME_KEYS.map((k) => [k, games.includes(k)]));
  const st = structure || autoStructure(n);
  const gSize = st.format === 'multi' ? Math.ceil(n / st.groupsN) : 2;
  const stages = { group: stageDefaults('group', gSize, allow), ko: stageDefaults('ko', 2, allow), final: stageDefaults('final', 2, allow) };
  const est = () => estimateTournament(n, st, stages, base, nCats);
  const G = stages.group;
  const K = stages.ko;
  const F = stages.final;
  const hasOther = (x, k) => Object.entries(x.rounds).some(([kk, v]) => v && kk !== k);
  const steps = [
    () => G.speedCount > 3 && (G.speedCount = 3),
    () => K.speedCount > 2 && (K.speedCount = 2),
    () => F.charadesTime > 30 && F.rounds.charades && (F.charadesTime = 30),
    () => F.zoomCount > 1 && F.rounds.zoom && (F.zoomCount = 1),
    () => F.closestCount > 1 && F.rounds.closest && (F.closestCount = 1),
    () => K.boardCats > 3 && (K.boardCats = 3),
    () => G.boardRows > 3 && (G.boardRows = 3),
    () => G.boardRows > 2 && (G.boardRows = 2),
    () => F.speedCount > 2 && (F.speedCount = 2),
    () => F.rounds.zoom && hasOther(F, 'zoom') && !(F.rounds.zoom = false),
    () => F.wheel && !(F.wheel = false),
    () => F.rounds.order && hasOther(F, 'order') && !(F.rounds.order = false),
    () => F.rounds.closest && hasOther(F, 'closest') && !(F.rounds.closest = false),
    () => G.speedCount > 2 && (G.speedCount = 2),
    () => K.rounds.final && hasOther(K, 'final') && !(K.rounds.final = false),
    () => F.rounds.charades && hasOther(F, 'charades') && !(F.rounds.charades = false),
    () => G.boardCats > 3 && (G.boardCats = Math.max(3, G.boardCats - 1)),
    () => G.boardCats > 3 && (G.boardCats = Math.max(3, G.boardCats - 1)),
    () => G.rounds.final && hasOther(G, 'final') && !(G.rounds.final = false),
    () => K.boardCats > 2 && (K.boardCats = 2),
    () => G.rounds.speed && hasOther(G, 'speed') && !(G.rounds.speed = false),
  ];
  let e = est();
  if (minutes) {
    for (const step of steps) {
      if (e.total <= minutes) break;
      if (step()) e = est();
    }
    // وقت زايد كثير: نضيف شوي حماس
    if (e.total < minutes * 0.75) {
      const adds = [
        () => allow.order && !K.rounds.order && (K.rounds.order = true),
        () => allow.closest && !K.rounds.closest && (K.rounds.closest = true) && (K.closestCount = 1),
        () => G.speedCount < 5 && allow.speed && G.rounds.speed && (G.speedCount = 5),
        () => F.charadesTime < 60 && F.rounds.charades && (F.charadesTime = 60),
        () => allow.zoom && !K.rounds.zoom && (K.rounds.zoom = true),
      ];
      for (const add of adds) {
        const before = JSON.stringify(stages);
        if (!add()) continue;
        const ne = est();
        if (ne.total > minutes * 0.95) Object.assign(stages, JSON.parse(before));
        e = est();
      }
    }
  }
  return { structure: st, stages, estimate: e };
}

export function describeStructure(n, st, groupNames = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح']) {
  if (st.format === 'multi') {
    const sizes = groupSizes(n, st.groupsN);
    if (st.groupsN === 1) return `مباراة جماعية لكل الفرق (${ar(n)})، وأول فريقين يتأهلون للنهائي`;
    const E = st.groupsN * st.advance;
    const next = E <= 2 ? 'النهائي' : E <= 4 ? 'نصف النهائي' : E <= 8 ? 'ربع النهائي' : 'الأدوار الإقصائية';
    return `${st.groupsN === 2 ? 'مجموعتين' : ar(st.groupsN) + ' مجموعات'} (${sizes.map((s, i) => `${groupNames[i]}: ${ar(s)}`).join('، ')})، كل مجموعة تلعب مباراة جماعية، ويتأهل ${st.advance === 1 ? 'الأول' : `أول ${ar(st.advance)}`} من كل مجموعة إلى ${next}`;
  }
  if (st.format === 'knockout') return `خروج المغلوب: ${ar(n - 1)} مباريات ثنائية`;
  if (st.format === 'league') return `دوري: كل فريق ضد الكل، ${ar(C2(n))} مباراة`;
  return `${ar(st.groupsN)} مجموعات بمباريات ثنائية، ثم خروج المغلوب`;
}

export const fmtMins = (m) => {
  m = Math.round(m);
  if (m < 60) return `${ar(m)} دقيقة`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hs = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : `${ar(h)} ساعات`;
  return r ? `${hs} و${ar(r)} دقيقة` : hs;
};
