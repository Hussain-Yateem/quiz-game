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

// ---------- نسخة تجريبية محلية ----------
const mockDb = {
  load() {
    try { return JSON.parse(localStorage.getItem('qg_mockdb') || '{"hosts":{},"sessions":{},"games":{}}'); } catch { return { hosts: {}, sessions: {}, games: {} }; }
  },
  save(d) { localStorage.setItem('qg_mockdb', JSON.stringify(d)); },
};
function mockHost(d, token) {
  const hid = d.sessions[token];
  if (!hid) throw new Error('auth');
  return hid;
}
const mockRpc = {
  qg_register({ p_user, p_pass }) {
    const d = mockDb.load(); const u = p_user.trim().toLowerCase();
    if (u.length < 3) throw new Error('bad_user');
    if (p_pass.length < 6) throw new Error('bad_pass');
    if (d.hosts[u]) throw new Error('user_taken');
    d.hosts[u] = { id: u, pass: p_pass, bank: null };
    const t = 'tok_' + Math.random().toString(36).slice(2); d.sessions[t] = u; mockDb.save(d); return t;
  },
  qg_login({ p_user, p_pass }) {
    const d = mockDb.load(); const u = p_user.trim().toLowerCase();
    if (!d.hosts[u] || d.hosts[u].pass !== p_pass) throw new Error('bad_login');
    const t = 'tok_' + Math.random().toString(36).slice(2); d.sessions[t] = u; mockDb.save(d); return t;
  },
  qg_logout({ p_token }) { const d = mockDb.load(); delete d.sessions[p_token]; mockDb.save(d); },
  qg_bank_get({ p_token }) { const d = mockDb.load(); return d.hosts[mockHost(d, p_token)].bank; },
  qg_bank_save({ p_token, p_bank }) { const d = mockDb.load(); d.hosts[mockHost(d, p_token)].bank = p_bank; mockDb.save(d); },
  qg_game_create({ p_token, p_title }) {
    const d = mockDb.load(); const hid = mockHost(d, p_token);
    const c = Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[01IO]/g, 'X');
    d.games[c] = { code: c, host: hid, title: p_title, public: null, hostState: null, updated: new Date().toISOString() }; mockDb.save(d); return c;
  },
  qg_game_save({ p_token, p_code, p_title, p_public, p_host }) {
    const d = mockDb.load(); const hid = mockHost(d, p_token); const g = d.games[p_code];
    if (!g || g.host !== hid) throw new Error('not_found');
    Object.assign(g, { title: p_title, public: p_public, hostState: p_host, updated: new Date().toISOString() }); mockDb.save(d);
  },
  qg_game_list({ p_token }) {
    const d = mockDb.load(); const hid = mockHost(d, p_token);
    return Object.values(d.games).filter((g) => g.host === hid).sort((a, b) => b.updated.localeCompare(a.updated)).map((g) => ({ code: g.code, title: g.title, updated_at: g.updated, mode: g.hostState?.mode }));
  },
  qg_game_host({ p_token, p_code }) { const d = mockDb.load(); const hid = mockHost(d, p_token); const g = d.games[p_code]; return g && g.host === hid ? g.hostState : null; },
  qg_game_delete({ p_token, p_code }) { const d = mockDb.load(); const hid = mockHost(d, p_token); if (d.games[p_code]?.host === hid) delete d.games[p_code]; mockDb.save(d); },
  qg_game_public({ p_code }) { const d = mockDb.load(); return d.games[(p_code || '').toUpperCase()]?.public ?? null; },
};

export async function rpc(name, args) {
  if (MOCK) {
    await new Promise((r) => setTimeout(r, 30));
    return mockRpc[name](args);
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
