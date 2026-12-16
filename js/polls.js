// سؤال الجمهور وسؤال الشباب: أسئلة جانبية يجهزها المقدّم ويطلقها وقت ما يبي
import { uid, clone } from './util.js';

export const POLL_GROUPS = {
  aud: { name: 'سؤال الجمهور', icon: '📣' },
  youth: { name: 'سؤال الشباب', icon: '🙋‍♂️' },
};

export function addPoll(g, data) {
  g.polls = g.polls || [];
  const p = { id: uid('pq'), group: data.group || 'aud', kind: data.kind || 'custom', text: data.text, options: data.options || [], correct: data.correct ?? null, scope: data.scope || 'match' };
  g.polls.push(p);
  return p;
}
export function updatePoll(g, id, data) {
  const p = (g.polls || []).find((x) => x.id === id);
  if (p) Object.assign(p, data);
  return p;
}
export function deletePoll(g, id) {
  g.polls = (g.polls || []).filter((x) => x.id !== id);
}

// فرق «توقّع الفائز»: المباراة الحالية، أو الجاية، أو كل الفرق للبطولة
function predictTeams(g, scope) {
  if (scope === 'champion') return { teams: g.teams.map((t) => t.id), ref: 'champion' };
  if (g.match) return { teams: g.match.teams.slice(), ref: g.match.tMatchId || g.match.id };
  const t = g.tournament;
  if (t) {
    const nx = t.matches.find((x) => x.status === 'pending' && (x.teams ? x.teams.length > 1 : x.a && x.b));
    if (nx) return { teams: nx.teams ? nx.teams.slice() : [nx.a, nx.b], ref: nx.id };
  }
  return { teams: g.teams.map((t) => t.id), ref: null };
}

export function launchPoll(g, id) {
  const p = (g.polls || []).find((x) => x.id === id);
  if (!p) return null;
  const run = { run: uid('pr'), pid: p.id, group: p.group, kind: p.kind, text: p.text, state: 'open', votes: {}, at: Date.now(), correct: null };
  if (p.kind === 'predict') {
    const { teams, ref } = predictTeams(g, p.scope);
    run.teams = teams;
    run.options = teams.map((tid) => g.teams.find((t) => t.id === tid)?.name || '—');
    run.ref = ref;
  } else {
    run.options = p.options.slice();
    run.correct = p.correct;
  }
  g.pollRuns = (g.pollRuns || []).concat([run]).slice(-30);
  // التصويت مفتوح لسؤال واحد بس في نفس الوقت
  for (const r of g.pollRuns) if (r !== run && r.state === 'open') r.state = 'closed';
  const prev = g.screen?.kind === 'poll' ? g.screen.prev : g.screen;
  g.screen = { kind: 'poll', run: run.run, prev: prev ? clone(prev) : null };
  return run;
}
export const runById = (g, id) => (g.pollRuns || []).find((r) => r.run === id);

export function vote(g, runId, vid, o, name) {
  const r = runById(g, runId);
  if (!r || r.state !== 'open' || !vid) return false;
  o = Number(o);
  if (!(o >= 0 && o < r.options.length)) return false;
  const nm = String(name || '').trim().slice(0, 24);
  const old = r.votes[vid];
  if (old && old.o === o && old.n === nm) return false;
  r.votes[vid] = { o, n: nm };
  return true;
}

// الفائز الحقيقي لسؤال التوقّع لما يكون معروف
export function predictAnswer(g, r) {
  if (r.kind !== 'predict') return null;
  let w = null;
  if (r.ref === 'champion') w = g.tournament?.champion || null;
  else if (!r.ref) {
    // مباراة سريعة: أول مباراة خلصت بعد ما انسأل السؤال
    const h = g.history.find((x) => x.at > r.at && x.teams.some((t) => r.teams.includes(t)));
    if (h) w = h.winner;
  } else {
    const tm = g.tournament?.matches.find((x) => x.id === r.ref);
    if (tm && tm.status === 'done') w = tm.w;
    else {
      const h = g.history.slice().reverse().find((x) => x.tMatchId === r.ref || x.id === r.ref);
      if (h) w = h.winner;
    }
  }
  if (!w) return null;
  const i = r.teams.indexOf(w);
  return i >= 0 ? i : null;
}

export function setPollState(g, runId, state) {
  const r = runById(g, runId);
  if (!r) return false;
  if (state === 'revealed' && r.kind === 'predict') {
    const a = predictAnswer(g, r);
    if (a != null) r.correct = a;
  }
  r.state = state;
  return true;
}
export function showRun(g, runId) {
  const r = runById(g, runId);
  if (!r) return false;
  const prev = g.screen?.kind === 'poll' ? g.screen.prev : g.screen;
  g.screen = { kind: 'poll', run: r.run, prev: prev ? clone(prev) : null };
  return true;
}
export function pollBack(g) {
  if (g.screen?.kind !== 'poll') return;
  const prev = g.screen.prev;
  g.screen = prev && prev.kind !== 'poll' ? prev : g.match ? { kind: 'match' } : { kind: 'lobby' };
  if (g.match && g.screen.kind !== 'match' && prev?.kind === 'match') g.screen = { kind: 'match' };
}

// الملخص العام اللي يوصل للشاشة والجوالات (بدون أصوات الأفراد)
export function pollPublic(g) {
  const shown = g.screen?.kind === 'poll' ? runById(g, g.screen.run) : null;
  const open = (g.pollRuns || []).find((r) => r.state === 'open');
  const r = shown || open;
  if (!r) return null;
  const counts = r.options.map(() => 0);
  const votes = Object.values(r.votes);
  for (const v of votes) counts[v.o]++;
  const out = { run: r.run, group: r.group, kind: r.kind, text: r.text, options: r.options, teams: r.teams || null, state: r.state, counts: r.state === 'revealed' ? counts : null, total: votes.length, shown: !!shown, hasCorrect: r.correct != null };
  if (r.state === 'revealed') {
    out.correct = r.correct;
    if (r.correct != null) out.winners = votes.filter((v) => v.o === r.correct && v.n).map((v) => v.n);
  }
  return out;
}
