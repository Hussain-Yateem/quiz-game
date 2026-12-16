// الاتصال: قاعدة البيانات والاتصال المباشر
// على الجهاز المحلي (localhost) تستخدم نسخة تجريبية داخل المتصفح بدل الخادم
import { createClient } from './vendor/supabase.js';

const URL = 'https://ejvhuaxzqdwrffroepwm.supabase.co';
const KEY = 'sb_publishable_0Tukoj5mlamzbAb0GD9DPg_vxLCyD5q';

const MOCK = ['localhost', '127.0.0.1'].includes(location.hostname);

let sb = null;
function client() {
  if (!sb) sb = createClient(URL, KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 20 } } });
  return sb;
}

// ---------- نسخة تجريبية محلية (للاختبار فقط) ----------
import { defaultBank } from './questions.js';
const EMPTY = () => ({ hosts: {}, sessions: {}, games: {}, cats: {}, qs: {}, log: [] });
const mockDb = {
  load() {
    let d;
    try { d = JSON.parse(localStorage.getItem('qg_mockdb2') || 'null'); } catch {}
    if (!d) {
      d = EMPTY();
      defaultBank().categories.forEach((c, i) => {
        d.cats[c.id] = { id: c.id, owner: null, scope: 'public', name: c.name, icon: c.icon, color: c.color, sort: i };
        c.questions.forEach(({ id, ...q }) => (d.qs[id] = { id, cat: c.id, author: null, data: q, status: 'public', at: Date.now() }));
      });
    }
    return d;
  },
  save(d) { localStorage.setItem('qg_mockdb2', JSON.stringify(d)); },
};
const nid = (p) => p + Math.random().toString(36).slice(2, 10);
function mHost(d, token) {
  const hid = d.sessions[token];
  const h = hid && Object.values(d.hosts).find((x) => x.id === hid);
  if (!h || h.status !== 'active') throw new Error('auth');
  return h;
}
const mAdmin = (h) => h.role === 'owner' || h.role === 'admin';
const mCanCat = (d, h, cid) => { const c = d.cats[cid]; return c && ((c.scope === 'private' && c.owner === h.id) || (c.scope === 'public' && mAdmin(h))); };
const mLog = (d, h, action, detail) => d.log.unshift({ at: new Date().toISOString(), actor: h?.id, action, detail });
const nameOf = (d, id) => Object.values(d.hosts).find((x) => x.id === id)?.name;
function mSession(d, h) { const t = 'tok_' + Math.random().toString(36).slice(2); d.sessions[t] = h.id; return t; }
const mockRpc = {
  qg_register(d, { p_user, p_pass, p_name, p_phone }) {
    const u = p_user.trim().toLowerCase();
    if (u.length < 3) throw new Error('bad_user');
    if (p_pass.length < 6) throw new Error('bad_pass');
    if (!p_name || p_name.trim().length < 2) throw new Error('bad_name');
    if (d.hosts[u]) throw new Error('user_taken');
    const first = !Object.keys(d.hosts).length;
    const h = (d.hosts[u] = { id: nid('h'), username: u, pass: p_pass, name: p_name.trim(), phone: p_phone || null, role: first ? 'owner' : 'host', status: 'active', created_at: new Date().toISOString(), last_login: new Date().toISOString() });
    mLog(d, h, 'register', { username: u });
    return mSession(d, h);
  },
  qg_login(d, { p_user, p_pass }) {
    const h = d.hosts[p_user.trim().toLowerCase()];
    if (!h || h.pass !== p_pass) throw new Error('bad_login');
    if (h.status !== 'active') throw new Error('suspended');
    h.last_login = new Date().toISOString();
    mLog(d, h, 'login', null);
    return mSession(d, h);
  },
  qg_logout(d, { p_token }) { delete d.sessions[p_token]; },
  qg_me(d, { p_token }) { const h = mHost(d, p_token); return { id: h.id, username: h.username, name: h.name, phone: h.phone, role: h.role, created_at: h.created_at, pending: mAdmin(h) ? Object.values(d.qs).filter((q) => q.status === 'pending').length : 0 }; },
  qg_profile_update(d, { p_token, p_name, p_phone }) { const h = mHost(d, p_token); h.name = p_name.trim(); h.phone = p_phone; },
  qg_change_password(d, { p_token, p_old, p_new }) { const h = mHost(d, p_token); if (h.pass !== p_old) throw new Error('bad_login'); if (p_new.length < 6) throw new Error('bad_pass'); h.pass = p_new; },
  qg_bank_get(d, { p_token }) {
    const h = mHost(d, p_token);
    const cats = Object.values(d.cats).filter((c) => c.scope === 'public' || c.owner === h.id).sort((a, b) => (a.scope === b.scope ? a.sort - b.sort : a.scope === 'public' ? -1 : 1));
    return { v: 2, categories: cats.map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color, scope: c.scope, questions: Object.values(d.qs).filter((q) => q.cat === c.id).map((q) => ({ ...q.data, id: q.id, status: q.status, target: q.target, note: q.note, author: nameOf(d, q.author) })) })) };
  },
  qg_cat_save(d, { p_token, p_cat }) {
    const h = mHost(d, p_token);
    if (p_cat.id && d.cats[p_cat.id]) { if (!mCanCat(d, h, p_cat.id)) throw new Error('forbidden'); Object.assign(d.cats[p_cat.id], { name: p_cat.name, icon: p_cat.icon, color: p_cat.color }); return p_cat.id; }
    const sc = p_cat.scope || 'private';
    if (sc === 'public' && !mAdmin(h)) throw new Error('forbidden');
    const id = nid('c_');
    d.cats[id] = { id, owner: sc === 'public' ? null : h.id, scope: sc, name: p_cat.name, icon: p_cat.icon, color: p_cat.color, sort: Object.keys(d.cats).length };
    mLog(d, h, 'cat_create', { name: p_cat.name });
    return id;
  },
  qg_cat_delete(d, { p_token, p_id }) { const h = mHost(d, p_token); if (!mCanCat(d, h, p_id)) throw new Error('forbidden'); delete d.cats[p_id]; for (const q of Object.values(d.qs)) if (q.cat === p_id) delete d.qs[q.id]; },
  qg_q_save(d, { p_token, p_cat, p_q }) {
    const h = mHost(d, p_token);
    if (!mCanCat(d, h, p_cat)) throw new Error('forbidden');
    const { id, ...data } = p_q;
    const pub = d.cats[p_cat].scope === 'public';
    if (id && d.qs[id]) { Object.assign(d.qs[id], { data, cat: p_cat, status: pub ? 'public' : 'private', note: null }); return id; }
    const nq = nid('q_');
    d.qs[nq] = { id: nq, cat: p_cat, author: h.id, data, status: pub ? 'public' : 'private', at: Date.now() };
    return nq;
  },
  qg_q_delete(d, { p_token, p_id }) { const h = mHost(d, p_token); if (!d.qs[p_id] || !mCanCat(d, h, d.qs[p_id].cat)) throw new Error('forbidden'); delete d.qs[p_id]; },
  qg_q_submit(d, { p_token, p_id, p_target }) {
    const h = mHost(d, p_token); const q = d.qs[p_id];
    if (!q || d.cats[q.cat]?.owner !== h.id || !['private', 'rejected'].includes(q.status)) throw new Error('forbidden');
    Object.assign(q, { status: 'pending', target: p_target, submitted_at: new Date().toISOString(), note: null });
    mLog(d, h, 'q_submit', { id: p_id });
  },
  qg_q_withdraw(d, { p_token, p_id }) { const h = mHost(d, p_token); const q = d.qs[p_id]; if (q && q.author === h.id && q.status === 'pending') q.status = 'private'; },
  qg_bank_import(d, { p_token, p_bank }) {
    const h = mHost(d, p_token); let n = 0;
    for (const c of p_bank.categories) { const cid = nid('c_'); d.cats[cid] = { id: cid, owner: h.id, scope: 'private', name: c.name, icon: c.icon, color: c.color, sort: 0 }; for (const q of c.questions || []) { const { id, ...data } = q; const qid = nid('q_'); d.qs[qid] = { id: qid, cat: cid, author: h.id, data, status: 'private', at: Date.now() }; n++; } }
    return n;
  },
  qg_admin_overview(d, { p_token }) {
    const h = mHost(d, p_token); if (!mAdmin(h)) throw new Error('forbidden');
    const qs = Object.values(d.qs);
    const users = Object.values(d.hosts).map((u) => ({ id: u.id, username: u.username, name: u.name, phone: u.phone, role: u.role, status: u.status, created_at: u.created_at, last_login: u.last_login, games: Object.values(d.games).filter((g) => g.host === u.id).length, questions: qs.filter((q) => d.cats[q.cat]?.owner === u.id).length, submitted: qs.filter((q) => q.author === u.id && ['pending', 'public'].includes(q.status) && d.cats[q.cat]?.scope === 'private').length }));
    return { stats: { users: users.length, active_week: users.length, new_week: users.length, games: Object.keys(d.games).length, games_week: Object.keys(d.games).length, public_q: qs.filter((q) => d.cats[q.cat]?.scope === 'public').length, private_q: qs.filter((q) => d.cats[q.cat]?.scope === 'private').length, pending: qs.filter((q) => q.status === 'pending').length }, users };
  },
  qg_admin_pending(d, { p_token }) {
    const h = mHost(d, p_token); if (!mAdmin(h)) throw new Error('forbidden');
    return Object.values(d.qs).filter((q) => q.status === 'pending').map((q) => { const a = Object.values(d.hosts).find((x) => x.id === q.author); return { ...q.data, id: q.id, target: q.target, target_name: d.cats[q.target]?.name, author: a?.name, author_user: a?.username, submitted_at: q.submitted_at, updated: Object.values(d.qs).some((x) => x.source === q.id) }; });
  },
  qg_admin_review(d, { p_token, p_id, p_approve, p_note, p_target, p_data }) {
    const h = mHost(d, p_token); if (!mAdmin(h)) throw new Error('forbidden');
    const q = d.qs[p_id]; if (!q || q.status !== 'pending') throw new Error('not_found');
    if (p_approve) {
      const tgt = p_target || q.target; const data = p_data || q.data;
      const copy = Object.values(d.qs).find((x) => x.source === q.id);
      if (copy) Object.assign(copy, { data, cat: tgt }); else { const nq = nid('q_'); d.qs[nq] = { id: nq, cat: tgt, author: q.author, data, status: 'public', source: q.id, at: Date.now() }; }
      Object.assign(q, { status: 'public', data, target: tgt, note: p_note });
    } else Object.assign(q, { status: 'rejected', note: p_note });
    mLog(d, h, p_approve ? 'q_approve' : 'q_reject', { text: q.data.text.slice(0, 80) });
  },
  qg_admin_user_update(d, { p_token, p_user, p_status, p_role }) {
    const h = mHost(d, p_token); if (!mAdmin(h)) throw new Error('forbidden');
    const t = Object.values(d.hosts).find((x) => x.id === p_user);
    if (!t || t.role === 'owner' || t.id === h.id || (h.role === 'admin' && (t.role !== 'host' || p_role))) throw new Error('forbidden');
    if (p_status) { t.status = p_status; if (p_status === 'suspended') for (const [k, v] of Object.entries(d.sessions)) if (v === t.id) delete d.sessions[k]; mLog(d, h, 'user_' + p_status, { username: t.username }); }
    if (p_role) { t.role = p_role; mLog(d, h, 'role_' + p_role, { username: t.username }); }
  },
  qg_admin_reset_password(d, { p_token, p_user, p_new }) {
    const h = mHost(d, p_token); const t = Object.values(d.hosts).find((x) => x.id === p_user);
    if (!t || !((h.role === 'owner' && t.role !== 'owner') || (h.role === 'admin' && t.role === 'host'))) throw new Error('forbidden');
    t.pass = p_new; mLog(d, h, 'password_reset', { username: t.username });
  },
  qg_admin_delete_user(d, { p_token, p_user }) {
    const h = mHost(d, p_token); if (h.role !== 'owner') throw new Error('forbidden');
    const t = Object.values(d.hosts).find((x) => x.id === p_user); if (!t || t.role === 'owner') throw new Error('forbidden');
    delete d.hosts[t.username]; mLog(d, h, 'user_delete', { username: t.username });
  },
  qg_admin_user_games(d, { p_token, p_user }) {
    const h = mHost(d, p_token); if (!mAdmin(h)) throw new Error('forbidden');
    return Object.values(d.games).filter((g) => g.host === p_user).map((g) => ({ code: g.code, title: g.title, mode: g.hostState?.mode, created_at: g.updated, updated_at: g.updated, teams: g.hostState?.teams?.length || 0, matches: g.hostState?.history?.length || 0 }));
  },
  qg_admin_log(d, { p_token }) {
    const h = mHost(d, p_token); if (!mAdmin(h)) throw new Error('forbidden');
    return d.log.slice(0, 200).map((l) => ({ at: l.at, action: l.action, detail: l.detail, who: nameOf(d, l.actor) }));
  },
  qg_game_create(d, { p_token, p_title }) {
    const h = mHost(d, p_token);
    const c = Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[01IO]/g, 'X');
    d.games[c] = { code: c, host: h.id, title: p_title, public: null, hostState: null, updated: new Date().toISOString() };
    mLog(d, h, 'game_create', { code: c, title: p_title });
    return c;
  },
  qg_game_save(d, { p_token, p_code, p_title, p_public, p_host }) {
    const h = mHost(d, p_token); const g = d.games[p_code];
    if (!g || g.host !== h.id) throw new Error('not_found');
    Object.assign(g, { title: p_title, public: p_public, hostState: p_host, updated: new Date().toISOString() });
  },
  qg_game_list(d, { p_token }) {
    const h = mHost(d, p_token);
    return Object.values(d.games).filter((g) => g.host === h.id).sort((a, b) => b.updated.localeCompare(a.updated)).map((g) => { const hs = g.hostState || {}; const ch = hs.tournament?.champion && (hs.teams || []).find((t) => t.id === hs.tournament.champion); return { code: g.code, title: g.title, updated_at: g.updated, mode: hs.mode, champ: ch ? { name: ch.name, icon: ch.icon, color: ch.color } : null, teams: (hs.teams || []).length }; });
  },
  qg_game_host(d, { p_token, p_code }) { const h = mHost(d, p_token); const g = d.games[p_code]; return g && g.host === h.id ? g.hostState : null; },
  qg_game_delete(d, { p_token, p_code }) { const h = mHost(d, p_token); if (d.games[p_code]?.host === h.id) delete d.games[p_code]; },
  qg_public_bank(d) {
    return { categories: Object.values(d.cats).filter((c) => c.scope === 'public').sort((a, b) => a.sort - b.sort).map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color, questions: Object.values(d.qs).filter((q) => q.cat === c.id && ['mc', 'tf', 'order'].includes(q.data.type)).map((q) => ({ ...q.data, id: q.id })) })) };
  },
  qg_game_public(d, { p_code }) { return d.games[(p_code || '').toUpperCase()]?.public ?? null; },
};

export async function rpc(name, args) {
  if (MOCK) {
    await new Promise((r) => setTimeout(r, 30));
    const d = mockDb.load();
    const out = mockRpc[name](d, args);
    mockDb.save(d);
    return JSON.parse(JSON.stringify(out ?? null));
  }
  const { data, error } = await client().rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

// ---------- الاتصال المباشر ----------
// role: 'host' | 'display' | 'team'
export function joinRoom(code, onMessage, onStatus = () => {}) {
  const name = 'qg-' + code.toUpperCase();
  if (MOCK) {
    const bc = new BroadcastChannel(name);
    bc.onmessage = (e) => onMessage(e.data.event, e.data.payload);
    setTimeout(() => onStatus('SUBSCRIBED'), 10);
    return {
      send(event, payload) { bc.postMessage({ event, payload }); },
      close() { bc.close(); },
    };
  }
  const ch = client().channel(name, { config: { broadcast: { self: false, ack: false } } });
  ch.on('broadcast', { event: 'st' }, ({ payload }) => onMessage('st', payload));
  ch.on('broadcast', { event: 'ev' }, ({ payload }) => onMessage('ev', payload));
  let ready = false;
  const queue = [];
  ch.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      ready = true;
      while (queue.length) { const [e, p] = queue.shift(); ch.send({ type: 'broadcast', event: e, payload: p }); }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      ready = false;
    }
    onStatus(status);
  });
  return {
    send(event, payload) {
      if (ready) ch.send({ type: 'broadcast', event, payload });
      else { queue.push([event, payload]); if (queue.length > 20) queue.shift(); }
    },
    close() { client().removeChannel(ch); },
  };
}

export const isMock = MOCK;
