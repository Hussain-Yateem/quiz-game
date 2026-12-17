// تطبيق المقدّم: الدخول، الحسابات، بنك الأسئلة، الإدارة، إنشاء المسابقات، ولوحة التحكم
import { $, $$, esc, ar, uid, clone, debounce, toast, copyText, arabicErr, TEAM_COLORS, TEAM_ICONS, CAT_ICONS, shuffle } from './util.js';
import { rpc, joinRoom } from './net.js';
import * as E from './engine.js';
import { GAME_KEYS, GAME_NAMES, STAGE_NAMES, planTournament, estimateTournament, autoStructure, describeStructure, fmtMins } from './plan.js';
import { renderStage, tickTimers, viewKey, spinPhase } from './render.js';
import { createStage } from './display.js';
import { unlockAudio, setSound, sfx } from './sound.js';
import { toggleTheme, themeIcon, applyTheme, getTheme } from './fx.js';
import { WHEEL_TYPES, defaultWheel, wheelSegsFrom, wheelResText } from './wheel.js';
import { wheelSvg } from './render.js';
import { qrSvg } from './qr.js';
import * as P from './polls.js';

const LS_TOKEN = 'qg_token';
const LS_USER = 'qg_user';
let token = localStorage.getItem(LS_TOKEN);
let root;
let me = null; // { id, username, name, role, pending }

const base = () => location.origin + location.pathname;
const links = {
  display: (c) => `${base()}?d=${c}`,
  team: (c, id) => `${base()}?t=${c}&k=${id}`,
  host: (c) => `${base()}?h=${c}`,
};
const isAdmin = () => me && (me.role === 'owner' || me.role === 'admin');
const ROLE_NAMES = { owner: 'المالك', admin: 'مشرف', host: 'مقدّم' };

export async function hostApp(el, params) {
  root = el;
  if (!token) return homeView(params);
  try {
    me = await rpc('qg_me', { p_token: token });
  } catch (e) {
    if (String(e?.message).includes('auth')) {
      localStorage.removeItem(LS_TOKEN);
      token = null;
      return homeView(params);
    }
    root.innerHTML = `<div class="center-msg"><h2>تعذّر الاتصال</h2><p class="muted">${esc(arabicErr(e))}</p><button class="btn primary" onclick="location.reload()">إعادة المحاولة</button></div>`;
    return;
  }
  if (params.get('h')) return gameView(params.get('h').toUpperCase(), params.get('links') === '1');
  if (params.get('new') === '1') return newGameView();
  return dashboard(params.get('tab') || 'games');
}

function go(q) {
  location.href = base() + (q ? '?' + q : '');
}

function logout() {
  rpc('qg_logout', { p_token: token }).catch(() => {});
  localStorage.removeItem(LS_TOKEN);
  token = null;
  go('');
}

async function guarded(fn) {
  try {
    return await fn();
  } catch (e) {
    toast(arabicErr(e), 'bad');
    if (String(e?.message).includes('auth')) setTimeout(logout, 1500);
    throw e;
  }
}

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('ar-BH', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (d) => (d ? new Date(d).toLocaleString('ar-BH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
function ago(d) {
  if (!d) return 'ما دخل للحين';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'الحين';
  if (s < 3600) return `قبل ${ar(Math.floor(s / 60))} دقيقة`;
  if (s < 86400) return `قبل ${ar(Math.floor(s / 3600))} ساعة`;
  if (s < 86400 * 30) return `قبل ${ar(Math.floor(s / 86400))} يوم`;
  return fmtDate(d);
}

// ======================= الصفحة الرئيسية والدخول =======================
function homeView(params) {
  root.innerHTML = `
  <div class="app">
    <div class="row" style="justify-content:flex-end"><button class="theme-btn" id="themeBtn">${themeIcon()}</button></div>
    <div class="hero" style="padding-top:10px"><div class="logo">🏆</div><h1>تحدي الفرق</h1><p>مسابقات جماعية بين الفرق</p></div>
    <div class="mode-cards">
      <a class="mode-card" href="?solo"><div class="mi">🧠</div><div class="mt">العب لوحدك</div><div class="md">أسئلة سريعة بنقاط وسلسلة</div></a>
      <div class="mode-card" id="goHost"><div class="mi">🏆</div><div class="mt">سوّ مسابقة</div><div class="md">فرق وبطولات، بمقدّم أو تلقائي</div></div>
    </div>
    <div class="card stack" style="margin-top:16px">
      <h2 style="margin:0">دخول برمز المسابقة</h2>
      <p class="muted" style="margin:0">للمشاركين وشاشة العرض</p>
      <input type="text" id="joinCode" placeholder="ABC123" dir="ltr" style="text-transform:uppercase;text-align:center;font-size:22px;letter-spacing:4px" maxlength="8">
      <button class="btn primary wide" id="joinBtn">دخول</button>
      <div id="joinOut"></div>
    </div>
    <div class="card stack" style="margin-top:16px" id="hostCard">
      <h2 style="margin:0">للمقدّم</h2>
      <div class="seg" id="authSeg"><button class="on" data-m="login">تسجيل الدخول</button><button data-m="reg">حساب جديد</button></div>
      <div id="regOnly" class="hidden">
        <label class="f">اسمك</label><input type="text" id="nm" autocomplete="name" placeholder="الاسم اللي يظهر للآخرين">
        <label class="f">رقم الجوال (اختياري)</label><input type="text" id="ph" inputmode="tel" dir="ltr" autocomplete="tel">
      </div>
      <label class="f">اسم المستخدم</label><input type="text" id="u" autocomplete="username" dir="ltr" value="${esc(localStorage.getItem(LS_USER) || '')}">
      <label class="f">كلمة السر</label><input type="password" id="pw" autocomplete="current-password" dir="ltr">
      <div id="pw2wrap" class="hidden"><label class="f">أعد كلمة السر</label><input type="password" id="pw2" dir="ltr"></div>
      <button class="btn primary wide" id="authBtn">دخول</button>
      <p class="muted hidden" id="forgot" style="font-size:13px;margin:0">نسيت كلمة السر؟ تواصل مع مدير اللعبة يغيرها لك.</p>
    </div>
  </div>`;
  let mode = 'login';
  $('#forgot').classList.remove('hidden');
  $('#themeBtn').onclick = () => { toggleTheme(); $('#themeBtn').textContent = themeIcon(); };
  $('#goHost').onclick = () => { $('#hostCard').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#u').focus(), 400); };
  $('#authSeg').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    mode = b.dataset.m;
    $$('#authSeg button').forEach((x) => x.classList.toggle('on', x === b));
    $('#pw2wrap').classList.toggle('hidden', mode !== 'reg');
    $('#regOnly').classList.toggle('hidden', mode !== 'reg');
    $('#forgot').classList.toggle('hidden', mode === 'reg');
    $('#authBtn').textContent = mode === 'reg' ? 'إنشاء الحساب' : 'دخول';
  };
  $('#authBtn').onclick = async () => {
    const u = $('#u').value.trim();
    const p = $('#pw').value;
    if (mode === 'reg') {
      if ($('#nm').value.trim().length < 2) return toast('اكتب اسمك', 'bad');
      if (p !== $('#pw2').value) return toast('كلمتا السر غير متطابقتين', 'bad');
    }
    $('#authBtn').disabled = true;
    try {
      token = mode === 'reg'
        ? await rpc('qg_register', { p_user: u, p_pass: p, p_name: $('#nm').value.trim(), p_phone: $('#ph').value.trim() })
        : await rpc('qg_login', { p_user: u, p_pass: p });
      localStorage.setItem(LS_TOKEN, token);
      localStorage.setItem(LS_USER, u);
      const back = params.get('h');
      go(back ? 'h=' + back : '');
    } catch (e) {
      toast(arabicErr(e), 'bad');
      $('#authBtn').disabled = false;
    }
  };
  $('#joinBtn').onclick = async () => {
    const c = $('#joinCode').value.trim().toUpperCase();
    if (!c) return;
    const out = $('#joinOut');
    out.innerHTML = '<div class="spinner"></div>';
    try {
      const p = await rpc('qg_game_public', { p_code: c });
      if (!p) {
        out.innerHTML = '<p class="muted">ما لقينا مسابقة بهذا الرمز</p>';
        return;
      }
      out.innerHTML = `<p class="muted">اختر فريقك:</p>
        ${p.teams.map((t) => `<a class="list-item" href="${links.team(c, t.id)}" style="text-decoration:none;color:inherit"><div class="li-icon" style="background:${t.color}">${esc(t.icon)}</div><div class="li-main"><div class="li-title">${esc(t.name)}</div></div></a>`).join('')}
        <a class="btn ghost wide" style="margin-top:10px" href="${links.display(c)}">📺 فتح شاشة العرض</a>`;
    } catch (e) {
      out.innerHTML = `<p class="muted">${esc(arabicErr(e))}</p>`;
    }
  };
}

// ======================= لوحة المقدّم الرئيسية =======================
let bank = null;
async function loadBank(force = false) {
  if (bank && !force) return bank;
  bank = await guarded(() => rpc('qg_bank_get', { p_token: token }));
  return bank;
}
const pubCats = () => bank.categories.filter((c) => c.scope === 'public');
const myCats = () => bank.categories.filter((c) => c.scope === 'private');
const canEditCat = (c) => c.scope === 'private' || isAdmin();

function shell(title, inner, { back = null, right = '' } = {}) {
  root.innerHTML = `
  <div class="topbar"><div class="in">${back ? `<button class="btn small ghost" id="backBtn">→</button>` : '<span style="font-size:24px">🏆</span>'}<h1>${title}</h1>${right}</div></div>
  <div class="app" id="page">${inner}</div>`;
  if (back) $('#backBtn').onclick = back;
}

async function dashboard(tab = 'games') {
  const tabs = [
    ['games', '🎮 مسابقاتي'],
    ['bank', '📚 الأسئلة'],
    ['account', '👤 حسابي'],
  ];
  if (isAdmin()) tabs.push(['admin', `🛡️ الإدارة${me.pending ? ` <span class="pill">${ar(me.pending)}</span>` : ''}`]);
  shell('تحدي الفرق', `<div class="tabs seg">${tabs.map(([k, v]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div><div id="tabBody"><div class="spinner"></div></div>`, {
    right: `<span class="muted" style="font-size:13px">${esc(me.name)}${me.role !== 'host' ? ` <span class="role-badge r-${me.role}">${ROLE_NAMES[me.role]}</span>` : ''}</span><button class="theme-btn" id="themeBtn">${themeIcon()}</button>`,
  });
  $('#themeBtn').onclick = () => { toggleTheme(); $('#themeBtn').textContent = themeIcon(); };
  $('.tabs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      history.replaceState(null, '', base() + (b.dataset.t === 'games' ? '' : '?tab=' + b.dataset.t));
      dashboard(b.dataset.t);
    }
  };
  if (tab === 'games') gamesTab();
  else if (tab === 'bank') bankTab();
  else if (tab === 'account') accountTab();
  else if (tab === 'admin' && isAdmin()) adminTab();
  else gamesTab();
}

async function gamesTab() {
  const body = $('#tabBody');
  let list = [];
  try {
    list = await guarded(() => rpc('qg_game_list', { p_token: token }));
  } catch {
    return;
  }
  body.innerHTML = `
    <div class="grid2"><button class="btn primary big" id="newBtn">➕ مسابقة جديدة</button><a class="btn big" href="?solo">🧠 العب لوحدك</a></div>
    <div style="margin-top:16px">${list.length ? '' : '<p class="muted" style="text-align:center">ما عندك مسابقات للحين</p>'}
    ${list
      .map(
        (g) => `<div class="list-item" data-code="${g.code}"><div class="li-icon">${g.mode === 'tournament' ? '🏆' : '⚡'}</div><div class="li-main"><div class="li-title">${esc(g.title || 'بدون اسم')}</div><div class="li-sub"><span dir="ltr">${g.code}</span>، ${g.mode === 'tournament' ? 'بطولة' : 'مباراة سريعة'}، ${fmtDate(g.updated_at)}</div></div><button class="btn small ghost" data-del="${g.code}">🗑</button></div>`,
      )
      .join('')}</div>`;
  $('#newBtn').onclick = () => go('new=1');
  body.onclick = async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      if (!confirm('حذف هذه المسابقة نهائياً؟')) return;
      await guarded(() => rpc('qg_game_delete', { p_token: token, p_code: del.dataset.del }));
      localStorage.removeItem('qg_game_' + del.dataset.del);
      gamesTab();
      return;
    }
    const it = e.target.closest('[data-code]');
    if (it) go('h=' + it.dataset.code);
  };
}

// ======================= حسابي =======================
function accountTab() {
  const body = $('#tabBody');
  body.innerHTML = `
    <div class="card stack">
      <div class="row"><div class="li-icon" style="font-size:30px">👤</div><div class="grow"><div style="font-weight:900;font-size:20px">${esc(me.name)}</div><div class="muted" dir="ltr" style="text-align:right">@${esc(me.username)}</div></div><span class="role-badge r-${me.role}">${ROLE_NAMES[me.role]}</span></div>
      <div class="muted" style="font-size:13px">عضو من ${fmtDate(me.created_at)}</div>
    </div>
    <div class="card stack" style="margin-top:14px">
      <h3 style="margin:0">بياناتي</h3>
      <label class="f">الاسم</label><input type="text" id="pn" value="${esc(me.name)}">
      <label class="f">رقم الجوال</label><input type="text" id="pp" dir="ltr" inputmode="tel" value="${esc(me.phone || '')}">
      <button class="btn primary" id="saveP">حفظ</button>
    </div>
    <div class="card stack" style="margin-top:14px">
      <h3 style="margin:0">تغيير كلمة السر</h3>
      <label class="f">كلمة السر الحالية</label><input type="password" id="po" dir="ltr">
      <label class="f">كلمة السر الجديدة</label><input type="password" id="pn1" dir="ltr">
      <label class="f">أعدها مرة ثانية</label><input type="password" id="pn2" dir="ltr">
      <button class="btn" id="savePw">تغيير كلمة السر</button>
    </div>
    <button class="btn bad wide" style="margin-top:20px" id="logoutBtn">تسجيل الخروج</button>`;
  $('#saveP').onclick = async () => {
    await guarded(() => rpc('qg_profile_update', { p_token: token, p_name: $('#pn').value, p_phone: $('#pp').value }));
    me.name = $('#pn').value.trim();
    me.phone = $('#pp').value.trim();
    toast('تم الحفظ ✓', 'ok');
    dashboard('account');
  };
  $('#savePw').onclick = async () => {
    if ($('#pn1').value !== $('#pn2').value) return toast('كلمتا السر غير متطابقتين', 'bad');
    await guarded(() => rpc('qg_change_password', { p_token: token, p_old: $('#po').value, p_new: $('#pn1').value }));
    toast('تم تغيير كلمة السر ✓', 'ok');
    ['#po', '#pn1', '#pn2'].forEach((s) => ($(s).value = ''));
  };
  $('#logoutBtn').onclick = () => confirm('تسجيل الخروج؟') && logout();
}

// ======================= بنك الأسئلة =======================
const TYPE_NAMES = { mc: 'اختيار من متعدد', tf: 'صح أو خطأ', open: 'إجابة مفتوحة', order: 'ترتيب' };
const D_NAMES = { 1: 'سهل', 2: 'متوسط', 3: 'صعب' };
const STATUS = {
  private: ['🔒 خاص', 's-private'],
  pending: ['⏳ بانتظار المراجعة', 's-pending'],
  public: ['✅ منشور في العام', 's-public'],
  rejected: ['❌ مرفوض', 's-rejected'],
};

function catRow(c) {
  const sub = [1, 2, 3].map((d) => `${D_NAMES[d]} ${ar(c.questions.filter((q) => (q.d || 2) === d).length)}`).join('، ');
  const pend = c.scope === 'private' ? c.questions.filter((q) => q.status === 'pending').length : 0;
  return `<div class="list-item" data-cat="${c.id}"><div class="li-icon" style="background:${c.color}">${esc(c.icon)}</div><div class="li-main"><div class="li-title">${esc(c.name)}</div><div class="li-sub">${ar(c.questions.length)} سؤال: ${sub}${pend ? `، ⏳ ${ar(pend)} بانتظار المراجعة` : ''}</div></div><span>←</span></div>`;
}

async function bankTab() {
  const body = $('#tabBody');
  try {
    await loadBank(true);
  } catch {
    return;
  }
  const pub = pubCats();
  const mine = myCats();
  const pubTotal = pub.reduce((s, c) => s + c.questions.length, 0);
  const myTotal = mine.reduce((s, c) => s + c.questions.length, 0);
  body.innerHTML = `
    <div class="section-head"><div><h3>🌍 البنك العام</h3><div class="muted">${ar(pub.length)} فئات، ${ar(pubTotal)} سؤال، متاح لكل المقدّمين</div></div>${isAdmin() ? '<button class="btn small" id="addPub">➕ فئة عامة</button>' : ''}</div>
    <div>${pub.map(catRow).join('') || '<p class="muted">ما فيه فئات عامة للحين</p>'}</div>
    <div class="section-head" style="margin-top:26px"><div><h3>🔒 أسئلتي الخاصة</h3><div class="muted">${ar(mine.length)} فئات، ${ar(myTotal)} سؤال، ما يشوفها غيرك</div></div><button class="btn small primary" id="addCat">➕ فئة جديدة</button></div>
    <div>${mine.map(catRow).join('') || '<div class="card muted" style="text-align:center">سوّ فئتك الأولى وأضف أسئلتك. وتقدر تقترح أي سؤال للبنك العام، ويوصل للمشرفين يراجعونه.</div>'}</div>
    <div class="card stack" style="margin-top:20px">
      <div class="row"><button class="btn small ghost grow" id="expBtn" ${mine.length ? '' : 'disabled'}>⬇️ تصدير أسئلتي</button><button class="btn small ghost grow" id="impBtn">⬆️ استيراد ملف</button></div>
      <input type="file" id="impFile" accept=".json,application/json" class="hidden">
    </div>`;
  const newCat = async (scope) => {
    const id = await guarded(() => rpc('qg_cat_save', { p_token: token, p_cat: { name: 'فئة جديدة', icon: '📚', color: TEAM_COLORS[bank.categories.length % TEAM_COLORS.length], scope } }));
    await loadBank(true);
    catEditor(id);
  };
  $('#addCat').onclick = () => newCat('private');
  $('#addPub') && ($('#addPub').onclick = () => newCat('public'));
  body.querySelectorAll('[data-cat]').forEach((el) => (el.onclick = () => catEditor(el.dataset.cat)));
  $('#expBtn').onclick = () => {
    const data = { v: 2, categories: mine.map((c) => ({ name: c.name, icon: c.icon, color: c.color, questions: c.questions.map(({ id, status, target, note, author, ...q }) => q) })) };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = 'my-questions.json';
    a.click();
  };
  $('#impBtn').onclick = () => $('#impFile').click();
  $('#impFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.categories)) throw new Error('bad');
      const n = await guarded(() => rpc('qg_bank_import', { p_token: token, p_bank: data }));
      toast(`تم استيراد ${ar(n)} سؤال لأسئلتك الخاصة ✓`, 'ok');
      bankTab();
    } catch {
      toast('الملف غير صالح', 'bad');
    }
  };
}

function catEditor(cid) {
  const c = bank.categories.find((x) => x.id === cid);
  if (!c) return dashboard('bank');
  const editable = canEditCat(c);
  const scopeLbl = c.scope === 'public' ? '🌍 فئة عامة' : '🔒 فئة خاصة';
  shell(esc(c.name), `
    ${editable ? `<div class="card stack">
      <div class="muted" style="font-size:13px">${scopeLbl}</div>
      <label class="f">اسم الفئة</label><input type="text" id="cn" value="${esc(c.name)}">
      <label class="f">الأيقونة</label><div class="row" id="ci">${CAT_ICONS.map((i) => `<button class="btn small ${i === c.icon ? 'primary' : 'ghost'}" data-i="${i}">${i}</button>`).join('')}</div>
      <label class="f">اللون</label><div class="colors" id="cc">${TEAM_COLORS.map((col) => `<button style="background:${col}" class="${col === c.color ? 'on' : ''}" data-c="${col}"></button>`).join('')}</div>
    </div>` : `<div class="card"><div class="row"><div class="li-icon" style="background:${c.color}">${esc(c.icon)}</div><div><b>${esc(c.name)}</b><div class="muted" style="font-size:13px">${scopeLbl}، للقراءة فقط. تقدر تضيف أسئلتك في فئاتك الخاصة وتقترحها للعام.</div></div></div></div>`}
    <div class="row between" style="margin:18px 0 10px"><h3 style="margin:0">الأسئلة (${ar(c.questions.length)})</h3>${editable ? '<button class="btn small primary" id="addQ">➕ سؤال</button>' : ''}</div>
    <div id="qlist">${c.questions.map((q, i) => {
      const st = c.scope === 'private' ? STATUS[q.status || 'private'] : null;
      return `<div class="qe-item" data-q="${i}"><div class="qt">${esc(q.text)}${st ? `<div><span class="status ${st[1]}">${st[0]}</span></div>` : ''}${c.scope === 'public' && q.author ? `<div class="muted" style="font-size:12px">بواسطة ${esc(q.author)}</div>` : ''}</div><div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end"><span class="badge d${q.d || 2}">${D_NAMES[q.d || 2]}</span><span class="badge">${TYPE_NAMES[q.type]}</span></div></div>`;
    }).join('')}</div>
    ${editable ? '<button class="btn bad wide" style="margin-top:24px" id="delCat">حذف الفئة</button>' : ''}`, { back: () => dashboard('bank') });
  if (editable) {
    const saveCat = debounce(() => rpc('qg_cat_save', { p_token: token, p_cat: { id: c.id, name: c.name, icon: c.icon, color: c.color } }).catch((e) => toast(arabicErr(e), 'bad')), 700);
    $('#cn').oninput = (e) => { c.name = e.target.value; saveCat(); };
    $('#ci').onclick = (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      c.icon = b.dataset.i;
      saveCat();
      $$('#ci button').forEach((x) => (x.className = 'btn small ' + (x === b ? 'primary' : 'ghost')));
    };
    $('#cc').onclick = (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      c.color = b.dataset.c;
      saveCat();
      $$('#cc button').forEach((x) => x.classList.toggle('on', x === b));
    };
    $('#addQ').onclick = () => qEditor(c, null);
    $('#delCat').onclick = async () => {
      if (!confirm(`حذف فئة «${c.name}» وكل أسئلتها؟`)) return;
      await guarded(() => rpc('qg_cat_delete', { p_token: token, p_id: c.id }));
      saveCat.flush?.();
      dashboard('bank');
    };
  }
  $('#qlist').onclick = (e) => {
    const it = e.target.closest('[data-q]');
    if (it) (editable ? qEditor : qViewer)(c, Number(it.dataset.q));
  };
}

function sheet(html, onMount) {
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `<div class="sheet">${html}</div>`;
  document.body.appendChild(back);
  const close = () => back.remove();
  back.addEventListener('click', (e) => {
    if (e.target === back) close();
  });
  onMount?.(back.firstElementChild, close);
  return close;
}

function answerSummary(q) {
  if (q.type === 'mc') return q.choices.map((ch, i) => `<div class="${i === q.answer ? 'ans-ok' : 'muted'}">${i === q.answer ? '✅' : '•'} ${esc(ch)}</div>`).join('');
  if (q.type === 'tf') return `<div class="ans-ok">✅ ${q.answer ? 'صح' : 'خطأ'}</div>`;
  if (q.type === 'order') return q.items.map((it, i) => `<div>${ar(i + 1)}. ${esc(it)}</div>`).join('');
  return `<div class="ans-ok">✅ ${esc(q.answer)}</div>`;
}

function qViewer(cat, idx) {
  const q = cat.questions[idx];
  sheet(`<h2>${esc(cat.icon)} ${esc(cat.name)}</h2><div class="q-host">${esc(q.text)}</div><div class="card" style="margin-top:10px">${answerSummary(q)}</div>
    <div class="muted" style="margin-top:8px;font-size:13px">${TYPE_NAMES[q.type]}، ${D_NAMES[q.d || 2]}${q.author ? `، بواسطة ${esc(q.author)}` : ''}</div>
    <button class="btn ghost wide" style="margin-top:16px" data-close>إغلاق</button>`, (el, close) => {
    el.onclick = (e) => e.target.closest('[data-close]') && close();
  });
}

// تصغير الصورة قبل الرفع عشان ما تثقّل الشاشات
function imgAspect(src) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(Math.round((i.naturalWidth / i.naturalHeight) * 1000) / 1000 || 1.5); i.onerror = () => res(1.5); i.src = src; });
}
async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let max = 900;
    let qual = 0.74;
    for (let k = 0; k < 6; k++) {
      const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.naturalWidth * sc));
      cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      const out = cv.toDataURL('image/jpeg', qual);
      if (out.length < 170000) return { data: out, a: Math.round((cv.width / cv.height) * 1000) / 1000 };
      max = Math.round(max * 0.82);
      qual = Math.max(0.5, qual - 0.06);
    }
    throw new Error('too_big');
  } finally {
    URL.revokeObjectURL(url);
  }
}
function zoomPicker(q) {
  const z = q.zoom;
  return `<label class="switch" style="margin-top:10px"><span>🔍 للصورة المقرّبة (تبدأ مقرّبة على نقطة تختارها)</span><input type="checkbox" id="zon" ${z ? 'checked' : ''}></label>
    ${z ? `<p class="muted" style="font-size:13px;margin:6px 0">اضغط على الصورة على النقطة اللي تبغى التقريب يبدأ منها، مثل العين أو البوز</p>
    <div style="text-align:center"><div style="position:relative;display:inline-block;line-height:0;cursor:crosshair"><img id="zimg" src="${esc(q.image)}" style="display:block;max-width:100%;max-height:52vh;border-radius:12px" alt=""><div class="zdot" style="left:${z.x}%;top:${z.y}%"></div></div></div>
    <label class="f">قوة التقريب في البداية</label><div class="seg">${[[3, 'خفيف'], [5, 'متوسط'], [8, 'قوي'], [12, 'قوي جداً']].map(([v, l]) => `<button data-zs="${v}" class="${z.s === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <label class="f">كذا بتبدأ على الشاشة</label><div class="zprev" style="aspect-ratio:${z.a || 1.6};max-height:40vh;max-width:${Math.round(40 * (z.a || 1.6))}vh;margin:0 auto"><img src="${esc(q.image)}" alt="" style="transform-origin:${z.x}% ${z.y}%;transform:scale(${z.s})"></div>
    <p class="muted" style="font-size:12px;margin:6px 0 0">صور الصورة المقرّبة ما تطلع في باقي الجولات عشان ما تنكشف</p>` : ''}`;
}

// محرر السؤال: يُستخدم للأسئلة الخاصة والعامة، وفي المراجعة (onSubmit مخصص)
function qEditor(cat, idx, { onSubmit = null, title = null, initial = null, saveLabel = null } = {}) {
  const isNew = idx == null && !initial;
  const src = initial || (isNew ? null : cat.questions[idx]);
  const q = src ? clone(src) : { type: 'mc', text: '', choices: ['', '', '', ''], answer: 0, d: 2 };
  const isPrivate = cat?.scope === 'private';
  const draw = (el, close) => {
    const body = () => {
      if (q.type === 'mc') {
        q.choices = q.choices || ['', '', '', ''];
        return `<label class="f">الخيارات (حدد الصحيح)</label>${q.choices.map((ch, i) => `<div class="choice-edit"><input type="radio" name="corr" value="${i}" ${q.answer === i ? 'checked' : ''}><input type="text" data-ch="${i}" value="${esc(ch)}" placeholder="الخيار ${ar(i + 1)}">${q.choices.length > 2 ? `<button class="btn small ghost" data-rm="${i}">✕</button>` : ''}</div>`).join('')}${q.choices.length < 6 ? '<button class="btn small ghost" id="addCh">➕ خيار</button>' : ''}`;
      }
      if (q.type === 'tf') return `<label class="f">الإجابة الصحيحة</label><div class="seg" id="tfSeg"><button data-v="1" class="${q.answer ? 'on' : ''}">صح</button><button data-v="0" class="${!q.answer ? 'on' : ''}">خطأ</button></div>`;
      if (q.type === 'open') return `<label class="f">الإجابة الصحيحة (يشوفها المقدّم بس)</label><input type="text" id="openAns" value="${esc(q.answer || '')}">`;
      q.items = q.items || ['', '', '', ''];
      q.labels = q.labels || ['الأقدم', 'الأحدث'];
      return `<label class="f">العناصر بالترتيب الصحيح (من الأول للأخير)</label>${q.items.map((it, i) => `<div class="choice-edit"><b>${ar(i + 1)}</b><input type="text" data-it="${i}" value="${esc(it)}">${q.items.length > 2 ? `<button class="btn small ghost" data-rmi="${i}">✕</button>` : ''}</div>`).join('')}${q.items.length < 6 ? '<button class="btn small ghost" id="addIt">➕ عنصر</button>' : ''}
      <div class="grid2"><div><label class="f">وصف البداية</label><input type="text" id="lab0" value="${esc(q.labels[0])}"></div><div><label class="f">وصف النهاية</label><input type="text" id="lab1" value="${esc(q.labels[1])}"></div></div>`;
    };
    const st = isPrivate && !isNew ? q.status || 'private' : null;
    const statusBox = st ? `<div class="status-box ${STATUS[st][1]}"><b>${STATUS[st][0]}</b>${st === 'pending' ? '<div>السؤال عند المشرفين يراجعونه. أي تعديل الحين يلغي الطلب.</div>' : ''}${st === 'rejected' && q.note ? `<div>سبب الرفض: ${esc(q.note)}</div>` : ''}${st === 'public' ? '<div>نسخة منه منشورة في البنك العام. إذا عدلته، تحتاج تقترحه مرة ثانية عشان يتحدث هناك.</div>' : ''}</div>` : '';
    el.innerHTML = `<h2>${title || (isNew ? 'سؤال جديد' : 'تعديل السؤال')}</h2>${statusBox}
      <label class="f">نوع السؤال</label><div class="seg" id="typeSeg">${Object.entries(TYPE_NAMES).map(([k, v]) => `<button data-t="${k}" class="${q.type === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <label class="f">نص السؤال</label><textarea id="qt">${esc(q.text)}</textarea>
      <label class="f">الصعوبة</label><div class="seg" id="dSeg">${[1, 2, 3].map((d) => `<button data-d="${d}" class="${(q.d || 2) === d ? 'on' : ''}">${D_NAMES[d]}</button>`).join('')}</div>
      <div id="tbody">${body()}</div>
      <label class="f">صورة (اختياري)</label>
      <div class="row" style="gap:8px;align-items:center"><label class="btn small">📷 ارفع صورة<input type="file" accept="image/*" id="qfile" hidden></label>${q.image && q.image.startsWith('data:') ? '<span class="muted grow">صورة مرفوعة ✓</span>' : `<input type="url" id="qimg" dir="ltr" class="grow" value="${esc(q.image || '')}" placeholder="أو الصق رابط صورة">`}${q.image ? '<button class="btn small ghost" id="rmImg">✕</button>' : ''}</div>
      ${q.image ? zoomPicker(q) : ''}
      <div class="row" style="margin-top:18px"><button class="btn primary grow" id="saveQ">${saveLabel || (onSubmit ? 'حفظ وقبول' : 'حفظ')}</button>${!isNew && !onSubmit ? '<button class="btn bad" id="delQ">حذف</button>' : ''}<button class="btn ghost" id="cancelQ">إلغاء</button></div>
      ${isPrivate && !isNew && !onSubmit ? (st === 'pending' ? '<button class="btn ghost wide" style="margin-top:10px" id="withdrawQ">↩️ سحب طلب النشر</button>' : `<div class="card stack" style="margin-top:14px"><b>📤 اقترحه للبنك العام</b><div class="muted" style="font-size:13px">يوصل للمشرفين، وإذا وافقوا ينضاف للكل باسمك</div><select id="target">${pubCats().map((pc) => `<option value="${pc.id}" ${pc.id === q.target ? 'selected' : ''}>${esc(pc.icon)} ${esc(pc.name)}</option>`).join('')}</select><button class="btn" id="submitQ" ${pubCats().length ? '' : 'disabled'}>إرسال للمراجعة</button></div>`) : ''}`;
    const sync = () => {
      q.text = $('#qt', el).value.trim();
      if ($('#qimg', el)) q.image = $('#qimg', el).value.trim() || undefined;
      $$('[data-ch]', el).forEach((i) => (q.choices[i.dataset.ch] = i.value));
      $$('[data-it]', el).forEach((i) => (q.items[i.dataset.it] = i.value));
      const r = $('input[name=corr]:checked', el);
      if (r) q.answer = Number(r.value);
      if ($('#openAns', el)) q.answer = $('#openAns', el).value.trim();
      if ($('#lab0', el)) q.labels = [$('#lab0', el).value, $('#lab1', el).value];
    };
    const validate = () => {
      sync();
      if (!q.text) return toast('اكتب نص السؤال', 'bad'), false;
      if (q.type === 'mc' && q.choices.some((x) => !String(x).trim())) return toast('عبّئ كل الخيارات أو احذف الفاضي', 'bad'), false;
      if (q.type === 'order' && q.items.some((x) => !String(x).trim())) return toast('عبّئ كل العناصر', 'bad'), false;
      if (q.type === 'open' && !q.answer) return toast('اكتب الإجابة الصحيحة', 'bad'), false;
      return true;
    };
    const payload = () => {
      const { status, target, note, author, ...rest } = q;
      if (rest.type !== 'mc') delete rest.choices;
      if (rest.type !== 'order') { delete rest.items; delete rest.labels; }
      if (isNew) delete rest.id;
      return rest;
    };
    el.onclick = async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.closest('#typeSeg')) {
        sync();
        const nt = t.dataset.t;
        if (nt !== q.type) {
          q.type = nt;
          if (nt === 'tf') q.answer = true;
          if (nt === 'mc') q.answer = 0;
          if (nt === 'open') q.answer = '';
        }
        draw(el, close);
      } else if (t.closest('#dSeg')) {
        sync();
        q.d = Number(t.dataset.d);
        draw(el, close);
      } else if (t.closest('#tfSeg')) {
        q.answer = t.dataset.v === '1';
        $$('#tfSeg button', el).forEach((b) => b.classList.toggle('on', b === t));
      } else if (t.id === 'addCh') { sync(); q.choices.push(''); draw(el, close); }
      else if (t.dataset.rm != null) { sync(); q.choices.splice(Number(t.dataset.rm), 1); if (q.answer >= q.choices.length) q.answer = 0; draw(el, close); }
      else if (t.id === 'addIt') { sync(); q.items.push(''); draw(el, close); }
      else if (t.dataset.rmi != null) { sync(); q.items.splice(Number(t.dataset.rmi), 1); draw(el, close); }
      else if (t.id === 'saveQ') {
        if (!validate()) return;
        t.disabled = true;
        try {
          if (onSubmit) await onSubmit(payload());
          else await guarded(() => rpc('qg_q_save', { p_token: token, p_cat: cat.id, p_q: payload() }));
          close();
          if (!onSubmit) { await loadBank(true); catEditor(cat.id); }
        } catch { t.disabled = false; }
      } else if (t.id === 'delQ') {
        if (!confirm('حذف السؤال؟')) return;
        await guarded(() => rpc('qg_q_delete', { p_token: token, p_id: q.id }));
        close();
        await loadBank(true);
        catEditor(cat.id);
      } else if (t.id === 'submitQ') {
        if (!validate()) return;
        const changed = JSON.stringify(payload()) !== JSON.stringify((({ status, target, note, author, ...r }) => r)(src));
        if (!changed && q.status === 'public') return toast('السؤال منشور أصلاً في البنك العام', 'ok');
        if (changed) await guarded(() => rpc('qg_q_save', { p_token: token, p_cat: cat.id, p_q: payload() }));
        await guarded(() => rpc('qg_q_submit', { p_token: token, p_id: q.id, p_target: $('#target', el).value }));
        toast('تم الإرسال للمراجعة ✓', 'ok');
        close();
        await loadBank(true);
        catEditor(cat.id);
      } else if (t.id === 'withdrawQ') {
        await guarded(() => rpc('qg_q_withdraw', { p_token: token, p_id: q.id }));
        close();
        await loadBank(true);
        catEditor(cat.id);
      } else if (t.id === 'cancelQ') close();
      else if (t.id === 'rmImg') { sync(); delete q.image; delete q.zoom; draw(el, close); }
      else if (t.dataset.zs) { sync(); q.zoom.s = Number(t.dataset.zs); draw(el, close); }
    };
    const zi = $('#zimg', el);
    if (zi) zi.onclick = (e) => {
      const r = zi.getBoundingClientRect();
      sync();
      q.zoom.x = Math.round(((e.clientX - r.left) / r.width) * 100);
      q.zoom.y = Math.round(((e.clientY - r.top) / r.height) * 100);
      draw(el, close);
    };
    const zon = $('#zon', el);
    if (zon) zon.onchange = async () => {
      sync();
      if (zon.checked) q.zoom = { x: 50, y: 40, s: 8, a: await imgAspect(q.image) };
      else delete q.zoom;
      draw(el, close);
    };
    const qf = $('#qfile', el);
    if (qf) qf.onchange = async () => {
      const f = qf.files[0];
      if (!f) return;
      sync();
      try {
        const r = await shrinkImage(f);
        q.image = r.data;
        q.zoom = { x: q.zoom?.x ?? 50, y: q.zoom?.y ?? 40, s: q.zoom?.s ?? 8, a: r.a };
        draw(el, close);
      } catch { toast('ما قدرنا نقرأ الصورة', 'bad'); }
    };
  };
  sheet('', draw);
}

// ======================= الإدارة =======================
const ACTIONS = {
  register: '🆕 سجّل حساب جديد',
  login: '🔑 دخل',
  password_change: '🔐 غيّر كلمة السر',
  password_reset: '🔐 غيّر كلمة سر',
  game_create: '🎮 أنشأ مسابقة',
  cat_create: '📁 أنشأ فئة',
  cat_delete: '🗑 حذف فئة',
  q_submit: '📤 اقترح سؤال للعام',
  q_approve: '✅ وافق على سؤال',
  q_reject: '❌ رفض سؤال',
  user_suspended: '⛔ أوقف حساب',
  user_active: '✔️ فعّل حساب',
  role_admin: '🛡️ رقّى لمشرف',
  role_host: '↘️ ألغى الإشراف عن',
  user_delete: '🗑 حذف حساب',
  import: '⬆️ استورد أسئلة',
};

async function adminTab(sub = 'review') {
  const body = $('#tabBody');
  body.innerHTML = `<div class="seg" id="adminSeg" style="margin-bottom:14px">${[['review', '📝 المراجعة'], ['users', '👥 المستخدمون'], ['stats', '📊 الإحصائيات'], ['log', '🕘 السجل']].map(([k, v]) => `<button data-s="${k}" class="${sub === k ? 'on' : ''}">${v}</button>`).join('')}</div><div id="adminBody"><div class="spinner"></div></div>`;
  $('#adminSeg').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) adminTab(b.dataset.s);
  };
  const ab = $('#adminBody');
  try {
    if (sub === 'review') await reviewView(ab);
    else if (sub === 'users') await usersView(ab);
    else if (sub === 'stats') await statsView(ab);
    else await logView(ab);
  } catch {}
}

async function reviewView(ab) {
  const [list] = await Promise.all([guarded(() => rpc('qg_admin_pending', { p_token: token })), loadBank(true)]);
  me.pending = list.length;
  const tabBtn = $('.tabs [data-t=admin]');
  if (tabBtn) tabBtn.innerHTML = `🛡️ الإدارة${me.pending ? ` <span class="pill">${ar(me.pending)}</span>` : ''}`;
  if (!list.length) {
    ab.innerHTML = '<div class="card" style="text-align:center"><div style="font-size:50px">🎉</div><b>ما فيه أسئلة بانتظار المراجعة</b></div>';
    return;
  }
  ab.innerHTML = `<p class="muted">${ar(list.length)} سؤال بانتظار المراجعة</p>${list
    .map((q, i) => `<div class="card review-card" style="margin-bottom:12px">
      <div class="row between"><span class="muted" style="font-size:13px">👤 ${esc(q.author || '—')} <span dir="ltr">@${esc(q.author_user || '')}</span>، ${ago(q.submitted_at)}</span>${q.updated ? '<span class="badge">تحديث لسؤال منشور</span>' : ''}</div>
      <div class="q-host" style="margin:8px 0">${esc(q.text)}</div>
      <div class="card" style="background:#0f1433">${answerSummary(q)}</div>
      <div class="muted" style="font-size:13px;margin:8px 0">${TYPE_NAMES[q.type]}، ${D_NAMES[q.d || 2]}${q.image ? '، فيه صورة' : ''}</div>
      <label class="f">ينضاف لفئة</label><select data-target="${i}">${pubCats().map((pc) => `<option value="${pc.id}" ${pc.id === q.target ? 'selected' : ''}>${esc(pc.icon)} ${esc(pc.name)}</option>`).join('')}</select>
      <div class="row" style="margin-top:10px"><button class="btn ok grow" data-ok="${i}">✅ قبول</button><button class="btn grow" data-edit="${i}">✏️ تعديل وقبول</button><button class="btn bad grow" data-no="${i}">❌ رفض</button></div>
    </div>`)
    .join('')}`;
  ab.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const i = Number(b.dataset.ok ?? b.dataset.edit ?? b.dataset.no);
    if (Number.isNaN(i)) return;
    const q = list[i];
    const target = $(`[data-target="${i}"]`, ab).value;
    const review = (approve, note, data) => guarded(() => rpc('qg_admin_review', { p_token: token, p_id: q.id, p_approve: approve, p_note: note, p_target: target, p_data: data }));
    if (b.dataset.ok != null) {
      await review(true, null, null);
      toast('تمت الموافقة ✓', 'ok');
      reviewView(ab);
    } else if (b.dataset.no != null) {
      const note = prompt('سبب الرفض (يشوفه صاحب السؤال):', '');
      if (note === null) return;
      await review(false, note, null);
      toast('تم الرفض', 'ok');
      reviewView(ab);
    } else {
      const { id, target: tg, target_name, author, author_user, submitted_at, updated, ...data } = q;
      qEditor({ scope: 'review' }, null, {
        initial: data,
        title: 'تعديل ثم قبول',
        onSubmit: async (payload) => {
          await review(true, 'تم التعديل قبل النشر', payload);
          toast('تمت الموافقة ✓', 'ok');
          reviewView(ab);
        },
      });
    }
  };
}

let usersCache = null;
async function usersView(ab, filter = '') {
  const ov = await guarded(() => rpc('qg_admin_overview', { p_token: token }));
  usersCache = ov.users;
  const draw = (f) => {
    const list = usersCache.filter((u) => !f || (u.name + ' ' + u.username + ' ' + (u.phone || '')).toLowerCase().includes(f.toLowerCase()));
    $('#ulist', ab).innerHTML = list
      .map((u) => `<div class="list-item" data-u="${u.id}"><div class="li-icon">${u.status === 'suspended' ? '⛔' : u.role === 'owner' ? '👑' : u.role === 'admin' ? '🛡️' : '👤'}</div><div class="li-main"><div class="li-title">${esc(u.name)} <span class="role-badge r-${u.role}">${ROLE_NAMES[u.role]}</span>${u.status === 'suspended' ? ' <span class="role-badge r-sus">موقوف</span>' : ''}</div><div class="li-sub"><span dir="ltr">@${esc(u.username)}</span>، آخر دخول ${ago(u.last_login)}، ${ar(u.games)} مسابقة، ${ar(u.questions)} سؤال</div></div><span>←</span></div>`)
      .join('') || '<p class="muted">ما فيه نتائج</p>';
  };
  ab.innerHTML = `<input type="text" id="usearch" placeholder="🔍 بحث بالاسم أو اسم المستخدم أو الجوال" value="${esc(filter)}"><div class="muted" style="margin:10px 0">${ar(usersCache.length)} مستخدم</div><div id="ulist"></div>`;
  draw(filter);
  $('#usearch', ab).oninput = (e) => draw(e.target.value);
  $('#ulist', ab).onclick = (e) => {
    const it = e.target.closest('[data-u]');
    if (it) userSheet(usersCache.find((u) => u.id === it.dataset.u), () => usersView(ab, $('#usearch', ab)?.value || ''));
  };
}

function userSheet(u, refresh) {
  const owner = me.role === 'owner';
  const canManage = u.role !== 'owner' && u.id !== me.id && (owner || u.role === 'host');
  sheet(`<h2>${esc(u.name)}</h2>
    <div class="card stack">
      <div class="row between"><span class="muted">اسم المستخدم</span><b dir="ltr">@${esc(u.username)}</b></div>
      <div class="row between"><span class="muted">الدور</span><span class="role-badge r-${u.role}">${ROLE_NAMES[u.role]}</span></div>
      <div class="row between"><span class="muted">الحالة</span><b>${u.status === 'suspended' ? '⛔ موقوف' : '✔️ نشط'}</b></div>
      <div class="row between"><span class="muted">الجوال</span><b dir="ltr">${esc(u.phone || '—')}</b></div>
      <div class="row between"><span class="muted">تاريخ التسجيل</span><b>${fmtDate(u.created_at)}</b></div>
      <div class="row between"><span class="muted">آخر دخول</span><b>${ago(u.last_login)}</b></div>
      <div class="row between"><span class="muted">الأسئلة الخاصة</span><b>${ar(u.questions)}</b></div>
      <div class="row between"><span class="muted">أسئلة اقترحها للعام</span><b>${ar(u.submitted)}</b></div>
    </div>
    <h3 style="margin:16px 0 8px">المسابقات (${ar(u.games)})</h3><div id="ugames"><div class="spinner"></div></div>
    ${canManage ? `<h3 style="margin:16px 0 8px">الإجراءات</h3><div class="stack">
      <button class="btn wide" data-act="status">${u.status === 'suspended' ? '✔️ تفعيل الحساب' : '⛔ إيقاف الحساب'}</button>
      ${owner ? `<button class="btn wide" data-act="role">${u.role === 'admin' ? '↘️ إلغاء الإشراف' : '🛡️ ترقية لمشرف'}</button>` : ''}
      <button class="btn wide" data-act="pw">🔐 تعيين كلمة سر جديدة</button>
      ${owner ? '<button class="btn bad wide" data-act="del">🗑 حذف الحساب نهائياً</button>' : ''}
    </div>` : ''}
    <button class="btn ghost wide" style="margin-top:14px" data-act="close">إغلاق</button>`, async (el, close) => {
    el.onclick = async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') return close();
      try {
        if (a === 'status') {
          const ns = u.status === 'suspended' ? 'active' : 'suspended';
          if (ns === 'suspended' && !confirm(`إيقاف حساب ${u.name}؟ ما راح يقدر يدخل لين تفعّله`)) return;
          await guarded(() => rpc('qg_admin_user_update', { p_token: token, p_user: u.id, p_status: ns, p_role: null }));
        } else if (a === 'role') {
          const nr = u.role === 'admin' ? 'host' : 'admin';
          if (!confirm(nr === 'admin' ? `ترقية ${u.name} لمشرف؟ بيقدر يراجع الأسئلة ويدير المقدّمين` : `إلغاء صلاحية الإشراف عن ${u.name}؟`)) return;
          await guarded(() => rpc('qg_admin_user_update', { p_token: token, p_user: u.id, p_status: null, p_role: nr }));
        } else if (a === 'pw') {
          const pw = prompt(`كلمة السر الجديدة لـ ${u.name} (٦ أحرف أو أكثر):`);
          if (!pw) return;
          await guarded(() => rpc('qg_admin_reset_password', { p_token: token, p_user: u.id, p_new: pw }));
          toast('تم تغيير كلمة السر. أرسلها له.', 'ok');
          return;
        } else if (a === 'del') {
          if (prompt(`حذف حساب ${u.name} نهائياً مع كل مسابقاته وأسئلته الخاصة.\nللتأكيد اكتب اسم المستخدم: ${u.username}`) !== u.username) return toast('ما تم الحذف', 'bad');
          await guarded(() => rpc('qg_admin_delete_user', { p_token: token, p_user: u.id }));
        }
        toast('تم ✓', 'ok');
        close();
        refresh();
      } catch {}
    };
    try {
      const games = await rpc('qg_admin_user_games', { p_token: token, p_user: u.id });
      $('#ugames', el).innerHTML = games.length
        ? games.map((g) => `<div class="list-item" style="cursor:default"><div class="li-icon">${g.mode === 'tournament' ? '🏆' : '⚡'}</div><div class="li-main"><div class="li-title">${esc(g.title || 'بدون اسم')}</div><div class="li-sub"><span dir="ltr">${g.code}</span>، ${ar(g.teams)} فرق، ${ar(g.matches)} مباراة، آخر تحديث ${ago(g.updated_at)}</div></div><a class="btn small ghost" target="_blank" href="${links.display(g.code)}">📺</a></div>`).join('')
        : '<p class="muted">ما سوى مسابقات للحين</p>';
    } catch (e) {
      $('#ugames', el).innerHTML = `<p class="muted">${esc(arabicErr(e))}</p>`;
    }
  });
}

async function statsView(ab) {
  const ov = await guarded(() => rpc('qg_admin_overview', { p_token: token }));
  const s = ov.stats;
  const card = (icon, n, label) => `<div class="stat"><div class="si">${icon}</div><div class="sn">${ar(n)}</div><div class="sl">${label}</div></div>`;
  ab.innerHTML = `<div class="stats-grid">
    ${card('👥', s.users, 'مستخدم مسجل')}${card('🟢', s.active_week, 'نشط هالأسبوع')}${card('🆕', s.new_week, 'تسجيل جديد هالأسبوع')}
    ${card('🎮', s.games, 'مسابقة')}${card('📅', s.games_week, 'مسابقة هالأسبوع')}${card('⏳', s.pending, 'بانتظار المراجعة')}
    ${card('🌍', s.public_q, 'سؤال في البنك العام')}${card('🔒', s.private_q, 'سؤال خاص')}
  </div>
  <h3 style="margin:20px 0 8px">الأكثر نشاطاً</h3>
  ${ov.users.slice().sort((a, b) => b.games - a.games || b.questions - a.questions).slice(0, 5).map((u, i) => `<div class="list-item" style="cursor:default"><div class="li-icon">${['🥇', '🥈', '🥉', '٤', '٥'][i]}</div><div class="li-main"><div class="li-title">${esc(u.name)}</div><div class="li-sub">${ar(u.games)} مسابقة، ${ar(u.questions)} سؤال</div></div></div>`).join('')}`;
}

async function logView(ab) {
  const log = await guarded(() => rpc('qg_admin_log', { p_token: token, p_limit: 200 }));
  ab.innerHTML = log.length
    ? `<div class="log">${log
        .map((l) => {
          const d = l.detail || {};
          const extra = d.title || d.username || d.name || d.text || (d.questions != null ? ar(d.questions) + ' سؤال' : '') || '';
          return `<div class="log-row"><div class="lw"><b>${esc(l.who || 'مستخدم محذوف')}</b> ${ACTIONS[l.action] || esc(l.action)}${extra ? `: <span class="muted">${esc(extra)}</span>` : ''}</div><div class="lt">${fmtTime(l.at)}</div></div>`;
        })
        .join('')}</div>`
    : '<p class="muted">السجل فاضي</p>';
}

// اختيار الفئات عند إنشاء المسابقة وفي الإعدادات
function catPicker(selected, { counts = true } = {}) {
  const grp = (title, cats) => (cats.length ? `<div class="muted" style="font-size:13px;margin:10px 0 6px">${title}</div><div class="cat-pick">${cats.map((c) => `<label class="${selected.includes(c.id) ? 'on' : ''}"><input type="checkbox" data-cat="${c.id}" ${selected.includes(c.id) ? 'checked' : ''}>${esc(c.icon)} ${esc(c.name)}${counts ? `<small>${ar(c.questions.length)}</small>` : ''}</label>`).join('')}</div>` : '');
  return grp('🌍 البنك العام', pubCats()) + grp('🔒 أسئلتي الخاصة', myCats().filter((c) => c.questions.length));
}

// ======================= مسابقة جديدة =======================
async function newGameView() {
  shell('مسابقة جديدة', '<div class="spinner"></div>', { back: () => go('') });
  try {
    await loadBank();
  } catch {
    return;
  }
  const st = {
    title: '',
    mode: 'quick',
    format: 'multi',
    groupsN: 2,
    advance: 2,
    teams: [0, 1].map((i) => ({ id: 't' + i, name: 'الفريق ' + ['الأول', 'الثاني'][i], color: TEAM_COLORS[i], icon: TEAM_ICONS[i] })),
    cats: pubCats().slice(0, 6).map((c) => c.id),
    s: E.defaultSettings(),
    smart: true,
    structAuto: true,
    minutes: 90,
    games: GAME_KEYS.slice(),
    stages: null,
    est: null,
    stageTab: 'group',
  };
  const replan = () => {
    if (st.mode !== 'tournament') return;
    const n = st.teams.length;
    const structure = st.structAuto ? null : { format: st.format, groupsN: st.groupsN, advance: st.advance };
    if (st.smart) {
      if (st.minutes) Object.assign(st.s, { answerTime: 20, passTime: 10, passMode: 'one' });
      const p = planTournament({ n, minutes: st.minutes, games: st.games, base: st.s, nCats: st.cats.length, structure });
      st.stages = p.stages;
      st.est = p.estimate;
      if (st.structAuto) Object.assign(st, p.structure);
    } else {
      if (!st.stages) st.stages = planTournament({ n, minutes: 0, games: st.games, base: st.s, nCats: st.cats.length, structure }).stages;
      if (st.structAuto) Object.assign(st, autoStructure(n));
      st.est = estimateTournament(n, { format: st.format, groupsN: st.groupsN, advance: st.advance }, st.stages, st.s, st.cats.length);
    }
  };
  const planCard = () => {
    const n = st.teams.length;
    const e = st.est;
    const ok = !st.minutes || e.total <= st.minutes + 2;
    const row = (k) => (e.rows[k].count ? `<tr><td>${STAGE_NAMES[k]}</td><td>${ar(e.rows[k].count)}</td><td>${fmtMins(e.rows[k].mins / e.rows[k].count)}</td><td><b>${fmtMins(e.rows[k].mins)}</b></td></tr>` : '');
    return `<div class="card stack" style="margin-top:14px">
      <h3 style="margin:0">🧠 التخطيط الذكي</h3>
      <div class="row">${[['family', '👨‍👩‍👧‍👦 بطولة عائلية: ساعة ونص'], ['fast', '⚡ بطولة سريعة: ساعة'], ['full', '🎉 بطولة كاملة بدون حد']].map(([k, v]) => `<button class="btn small ${st.smart && st.minutes === { family: 90, fast: 60, full: 0 }[k] ? 'primary' : 'ghost'}" data-preset="${k}">${v}</button>`).join('')}</div>
      <label class="switch"><span>عدّل البطولة تلقائياً حسب عدد الفرق والوقت</span><input type="checkbox" id="smartSw" ${st.smart ? 'checked' : ''}></label>
      <label class="f">الوقت المتاح للبطولة كاملة</label>
      <div class="seg" id="minSeg">${[[45, '٤٥ د'], [60, 'ساعة'], [90, 'ساعة ونص'], [120, 'ساعتين'], [0, 'بدون حد']].map(([m, l]) => `<button data-m="${m}" class="${st.minutes === m ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label class="f">الألعاب المسموحة (شيل اللي ما يناسبكم)</label>
      <div class="cat-pick" id="gamesPick">${GAME_KEYS.map((k) => `<label class="${st.games.includes(k) ? 'on' : ''}"><input type="checkbox" data-game="${k}" ${st.games.includes(k) ? 'checked' : ''}>${GAME_NAMES[k]}</label>`).join('')}</div>
      <div class="auto-banner" style="display:block;line-height:1.8"><b>الخطة:</b> ${esc(describeStructure(n, { format: st.format, groupsN: st.groupsN, advance: st.advance }))}</div>
      <table class="stable" style="font-size:14px"><thead><tr><th>المرحلة</th><th>المباريات</th><th>مدة المباراة</th><th>المجموع</th></tr></thead><tbody>
        ${row('group')}${row('ko')}${row('final')}
        <tr><td>القرعة والانتقالات والتتويج</td><td></td><td></td><td>${fmtMins(e.extra)}</td></tr>
      </tbody></table>
      <div class="row between"><b>المدة المتوقعة: ${fmtMins(e.total)}</b>${st.minutes ? `<span class="status ${ok ? 's-public' : 's-rejected'}">${ok ? '✅ ضمن الوقت' : '⚠️ أطول من الوقت'}</span>` : ''}</div>
      ${!st.smart ? '<p class="muted" style="font-size:13px;margin:0">التخطيط التلقائي متوقف لأنك عدلت يدوياً. شغّله عشان يرجع يضبط كل شي.</p>' : ''}
    </div>`;
  };
  const structCard = () => `<div class="card stack" style="margin-top:14px">
      <div class="row between"><h3 style="margin:0">🗂️ نظام البطولة</h3>${!st.structAuto ? '<button class="btn small ghost" id="structAuto">↺ تلقائي</button>' : '<span class="muted" style="font-size:13px">يتعدل تلقائياً</span>'}</div>
      <div class="seg" id="fmtSeg" style="flex-wrap:wrap">${Object.entries(E.FORMATS).map(([k, v]) => `<button data-f="${k}" class="${st.format === k ? 'on' : ''}" style="min-width:45%">${v}</button>`).join('')}</div>
      ${st.format === 'multi' || st.format === 'groups' ? `<div class="grid2"><div><label class="f">عدد المجموعات</label><select id="gN">${(st.format === 'multi' ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6, 7, 8]).map((n) => `<option value="${n}" ${st.groupsN === n ? 'selected' : ''}>${ar(n)}</option>`).join('')}</select></div><div><label class="f">المتأهلون من كل مجموعة</label><select id="adv">${[1, 2, 3].map((n) => `<option value="${n}" ${st.advance === n ? 'selected' : ''}>${ar(n)}</option>`).join('')}</select></div></div>` : ''}
      ${st.format === 'multi' ? '<p class="muted" style="margin:0;font-size:13px">كل مجموعة تلعب مباراة وحدة كل فرقها مع بعض (حتى ٦ فرق)، وبعدها مباريات ثنائية لين النهائي</p>' : '<p class="muted" style="margin:0;font-size:13px">كل مباراة بين فريقين</p>'}
    </div>`;
  const render = () => {
    replan();
    const maxT = st.mode === 'quick' ? 6 : 36;
    const minT = st.mode === 'quick' ? 2 : 3;
    $('#page').innerHTML = `
    <div class="card stack">
      <label class="f" style="margin-top:0">اسم المسابقة</label><input type="text" id="title" value="${esc(st.title)}" placeholder="مثال: بطولة العائلة">
      <label class="f">النوع</label><div class="seg" id="modeSeg"><button data-m="quick" class="${st.mode === 'quick' ? 'on' : ''}">⚡ مباراة سريعة</button><button data-m="tournament" class="${st.mode === 'tournament' ? 'on' : ''}">🏆 بطولة</button></div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="row between"><h3 style="margin:0">الفرق (${ar(st.teams.length)})</h3><div class="row"><button class="btn small ghost" id="addT5" ${st.teams.length + 5 > maxT || st.mode === 'quick' ? 'disabled' : ''}>+٥</button><button class="btn small primary" id="addT" ${st.teams.length >= maxT ? 'disabled' : ''}>➕ فريق</button></div></div>
      <p class="muted" style="font-size:13px;margin:6px 0 12px">اضغط على الرمز لتغييره</p>
      <div id="teams">${st.teams.map((t, i) => `<div class="team-row"><button class="ib" style="background:${t.color}" data-ic="${i}">${t.icon}</button><input type="text" data-tn="${i}" value="${esc(t.name)}">${st.teams.length > minT ? `<button class="x" data-rt="${i}">✕</button>` : ''}</div>`).join('')}</div>
    </div>
    ${st.mode === 'tournament' ? planCard() + structCard() + `<div class="card" style="margin-top:14px" id="stageBox">${stageEditor(st.stages, st.stageTab)}</div>` : ''}
    <div class="card" style="margin-top:14px">
      <h3 style="margin:0">الفئات</h3>
      ${catPicker(st.cats)}
    </div>
    <div class="card" style="margin-top:14px" id="setBox">${settingsForm(st.s, { tournament: st.mode === 'tournament' })}</div>
    <button class="btn primary wide big" style="margin-top:18px" id="create">إنشاء ${st.mode === 'tournament' ? 'البطولة' : 'المسابقة'} ✨</button>`;
    bind();
  };
  const bind = () => {
    $('#title').oninput = (e) => (st.title = e.target.value);
    $('#modeSeg').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      st.mode = b.dataset.m;
      if (st.mode === 'quick' && st.teams.length > 6) st.teams = st.teams.slice(0, 6);
      if (st.mode === 'tournament') while (st.teams.length < 4) addTeam();
      render();
    };
    const keep = (fn) => { const y = scrollY; fn(); render(); scrollTo(0, y); };
    $('#addT').onclick = () => keep(addTeam);
    $('#addT5') && ($('#addT5').onclick = () => keep(() => { for (let i = 0; i < 5; i++) addTeam(); }));
    $('#teams').oninput = (e) => { const i = e.target.dataset.tn; if (i != null) st.teams[i].name = e.target.value; };
    $('#teams').onclick = (e) => {
      const rt = e.target.closest('[data-rt]');
      if (rt) { keep(() => st.teams.splice(Number(rt.dataset.rt), 1)); return; }
      const ic = e.target.closest('[data-ic]');
      if (ic) iconPicker(st.teams[ic.dataset.ic], () => keep(() => {}));
    };
    $$('[data-cat]').forEach((cb) => (cb.onchange = () => {
      const id = cb.dataset.cat;
      st.cats = cb.checked ? [...st.cats, id] : st.cats.filter((x) => x !== id);
      if (st.mode === 'tournament') keep(() => {});
      else cb.parentElement.classList.toggle('on', cb.checked);
    }));
    if (st.mode === 'tournament') {
      $$('[data-preset]').forEach((b) => (b.onclick = () => keep(() => {
        const k = b.dataset.preset;
        st.smart = true;
        st.structAuto = true;
        st.games = GAME_KEYS.slice();
        st.minutes = k === 'family' ? 90 : k === 'fast' ? 60 : 0;
        if (!st.title.trim()) st.title = k === 'family' ? 'بطولة العائلة' : st.title;
        toast('تم ضبط البطولة ✓', 'ok');
      })));
      $('#smartSw').onchange = (e) => keep(() => (st.smart = e.target.checked));
      $('#minSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) keep(() => { st.minutes = Number(b.dataset.m); st.smart = true; }); };
      $$('[data-game]').forEach((cb) => (cb.onchange = () => keep(() => {
        st.games = cb.checked ? [...st.games, cb.dataset.game] : st.games.filter((x) => x !== cb.dataset.game);
        if (!st.smart) {
          for (const sk of ['group', 'ko', 'final']) {
            const sg = st.stages[sk];
            if (cb.dataset.game === 'wheel') { if (!cb.checked) sg.wheel = false; }
            else if (!cb.checked) sg.rounds[cb.dataset.game] = false;
          }
        }
      })));
      $('#fmtSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) keep(() => { st.format = b.dataset.f; st.structAuto = false; if (st.format === 'groups' && st.groupsN < 2) st.groupsN = 2; }); };
      $('#gN') && ($('#gN').onchange = (e) => keep(() => { st.groupsN = Number(e.target.value); st.structAuto = false; }));
      $('#adv') && ($('#adv').onchange = (e) => keep(() => { st.advance = Number(e.target.value); st.structAuto = false; }));
      $('#structAuto') && ($('#structAuto').onclick = () => keep(() => (st.structAuto = true)));
      bindStageEditor($('#stageBox'), st.stages, () => st.stageTab, (t) => (st.stageTab = t), () => keep(() => (st.smart = false)), st.games);
    }
    bindSettings($('#setBox'), st.s, { tournament: st.mode === 'tournament' });
    $('#create').onclick = create;
  };
  const addTeam = () => {
    const i = st.teams.length;
    const used = new Set(st.teams.map((t) => t.icon));
    st.teams.push({ id: uid('t'), name: 'فريق ' + ar(i + 1), color: TEAM_COLORS[i % TEAM_COLORS.length], icon: TEAM_ICONS.find((x) => !used.has(x)) || TEAM_ICONS[i % TEAM_ICONS.length] });
  };
  const create = async () => {
    if (!st.title.trim()) st.title = st.mode === 'tournament' ? 'بطولة التحدي' : 'تحدي الفرق';
    if (st.teams.some((t) => !t.name.trim())) return toast('اكتب اسم كل فريق', 'bad');
    if (new Set(st.teams.map((t) => t.name.trim())).size !== st.teams.length) return toast('أسماء الفرق لازم تكون مختلفة', 'bad');
    if (!st.cats.length) return toast('اختر فئة وحدة على الأقل', 'bad');
    if (st.mode === 'tournament') {
      for (const k of ['group', 'ko', 'final']) if (!Object.values(st.stages[k].rounds).some(Boolean)) return toast(`اختر لعبة وحدة على الأقل في ${STAGE_NAMES[k]}`, 'bad');
      if (st.format === 'multi' && Math.ceil(st.teams.length / st.groupsN) > 6) return toast('المجموعة الوحدة ما تزيد عن ٦ فرق، زيد عدد المجموعات', 'bad');
      st.s.stages = clone(st.stages);
      st.s.plan = { minutes: st.minutes, total: Math.round(st.est.total) };
    } else if (!Object.values(st.s.rounds).some(Boolean)) return toast('اختر جولة وحدة على الأقل', 'bad');
    $('#create').disabled = true;
    try {
      const code = await rpc('qg_game_create', { p_token: token, p_title: st.title });
      const g = E.newGame({ code, title: st.title.trim(), mode: st.mode, teams: st.teams.map((t) => ({ ...t, name: t.name.trim() })), categories: st.cats, settings: st.s, format: st.format, groupsN: st.groupsN, advance: st.advance });
      await rpc('qg_game_save', { p_token: token, p_code: code, p_title: g.title, p_public: E.publicState(g), p_host: g });
      localStorage.setItem('qg_game_' + code, JSON.stringify(g));
      go('h=' + code + '&links=1');
    } catch (e) {
      toast(arabicErr(e), 'bad');
      $('#create').disabled = false;
    }
  };
  render();
}

// محرر الجولات لكل مرحلة
function stageEditor(stages, tab) {
  const sg = stages[tab];
  const num = (k, label, opts) => `<div><label class="f">${label}</label><select data-sk="${k}">${opts.map((o) => `<option value="${o}" ${sg[k] === o ? 'selected' : ''}>${ar(o)}</option>`).join('')}</select></div>`;
  const sw = (k, label, on) => `<label class="switch"><span>${label}</span><input type="checkbox" data-sr="${k}" ${on ? 'checked' : ''}></label>`;
  return `<details ${stageEditor.open ? 'open' : ''} id="stDet"><summary style="cursor:pointer;list-style:none"><h3 style="margin:0">🎮 الألعاب في كل مرحلة <span class="muted" style="font-size:13px;font-weight:400">(اضغط للتخصيص)</span></h3></summary>
    <div class="seg" id="stTabs" style="margin-top:12px">${Object.entries(STAGE_NAMES).map(([k, v]) => `<button data-st="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    ${sw('board', GAME_NAMES.board, sg.rounds.board)}${sg.rounds.board ? sw('wheel', GAME_NAMES.wheel, sg.wheel) : ''}${sw('order', GAME_NAMES.order, sg.rounds.order)}${sw('closest', GAME_NAMES.closest, sg.rounds.closest)}${sw('zoom', GAME_NAMES.zoom, sg.rounds.zoom)}${sw('charades', GAME_NAMES.charades, sg.rounds.charades)}${sw('speed', GAME_NAMES.speed, sg.rounds.speed)}${sw('final', GAME_NAMES.final, sg.rounds.final)}
    <div class="grid2">${sg.rounds.board ? num('boardCats', 'فئات اللوحة', [2, 3, 4, 5, 6]) + num('boardRows', 'أسئلة كل فئة', [2, 3, 4, 5]) : ''}${sg.rounds.speed ? num('speedCount', 'أسئلة السرعة', [2, 3, 4, 5, 7]) : ''}${sg.rounds.order ? num('orderCount', 'أسئلة الترتيب', [1, 2, 3]) : ''}${sg.rounds.closest ? num('closestCount', 'أسئلة أقرب رقم', [1, 2, 3, 4]) : ''}${sg.rounds.zoom ? num('zoomCount', 'عدد الصور', [1, 2, 3, 4]) : ''}${sg.rounds.charades ? num('charadesTime', 'ثواني التمثيل', [30, 45, 60, 90]) : ''}</div>
  </details>`;
}
function bindStageEditor(box, stages, getTab, setTab, onChange) {
  const det = $('#stDet', box);
  det.ontoggle = () => (stageEditor.open = det.open);
  $('#stTabs', box).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    setTab(b.dataset.st);
    stageEditor.open = true;
    box.innerHTML = stageEditor(stages, getTab());
    bindStageEditor(box, stages, getTab, setTab, onChange);
  };
  box.querySelectorAll('[data-sr]').forEach((cb) => (cb.onchange = () => {
    const sg = stages[getTab()];
    if (cb.dataset.sr === 'wheel') sg.wheel = cb.checked;
    else sg.rounds[cb.dataset.sr] = cb.checked;
    stageEditor.open = true;
    onChange();
  }));
  box.querySelectorAll('[data-sk]').forEach((el) => (el.onchange = () => {
    stages[getTab()][el.dataset.sk] = Number(el.value);
    stageEditor.open = true;
    onChange();
  }));
}

function iconPicker(t, done) {
  sheet(`<h2>رمز الفريق ولونه</h2><div class="row" id="icons">${TEAM_ICONS.map((i) => `<button class="btn small ${i === t.icon ? 'primary' : 'ghost'}" data-i="${i}" style="font-size:22px">${i}</button>`).join('')}</div>
    <label class="f">اللون</label><div class="colors" id="cols">${TEAM_COLORS.map((c) => `<button style="background:${c}" class="${c === t.color ? 'on' : ''}" data-c="${c}"></button>`).join('')}</div>
    <button class="btn primary wide" style="margin-top:18px" id="ok">تم</button>`, (el, close) => {
    el.onclick = (e) => {
      const i = e.target.closest('[data-i]');
      const c = e.target.closest('[data-c]');
      if (i) { t.icon = i.dataset.i; $$('#icons button', el).forEach((b) => (b.className = 'btn small ' + (b === i ? 'primary' : 'ghost'))); }
      if (c) { t.color = c.dataset.c; $$('#cols button', el).forEach((b) => b.classList.toggle('on', b === c)); }
      if (e.target.id === 'ok') { close(); done(); }
    };
  });
}

function settingsForm(s, opts = {}) {
  const num = (k, label, opts) => `<div><label class="f">${label}</label><select data-s="${k}">${opts.map((o) => `<option value="${o}" ${s[k] === o ? 'selected' : ''}>${ar(o)}</option>`).join('')}</select></div>`;
  const sw = (path, label) => {
    const v = path.split('.').reduce((o, k) => o[k], s);
    return `<label class="switch"><span>${label}</span><input type="checkbox" data-sw="${path}" ${v ? 'checked' : ''}></label>`;
  };
  s.rounds = { board: false, order: false, closest: false, zoom: false, charades: false, speed: false, final: false, ...s.rounds };
  if (!s.closestCount) s.closestCount = 3;
  if (!s.closestTime) s.closestTime = 30;
  return `<h3 style="margin:0 0 6px">طريقة اللعب</h3>
    <div class="seg" data-seg="auto"><button data-v="0" class="${!s.auto ? 'on' : ''}">🎙️ بمقدّم</button><button data-v="1" class="${s.auto ? 'on' : ''}">🤖 تلقائي بدون مقدّم</button></div>
    <p class="muted" style="font-size:13px;margin:8px 0 0">${s.auto ? 'كل شي يمشي لحاله: الفرق تختار وتجاوب من جوالاتها، والتصحيح تلقائي. الأسئلة المفتوحة ما تنستخدم في هالوضع.' : 'المقدّم يتحكم بكل خطوة من جواله أو اللابتوب.'}</p>
    ${s.auto ? sw('autoAwards', '🏅 اعرض الجوائز تلقائياً قبل التتويج') : ''}
    <label class="f">مظهر شاشة العرض</label>
    <div class="seg" data-seg="theme"><button data-v="dark" class="${s.theme !== 'light' ? 'on' : ''}">🌙 داكن</button><button data-v="light" class="${s.theme === 'light' ? 'on' : ''}">☀️ فاتح</button></div>
    ${s.auto ? '' : `<label class="f">خيارات الأسئلة</label>
    <div class="seg" data-seg="choicesMode"><button data-v="hidden" class="${s.choicesMode !== 'shown' ? 'on' : ''}">🙈 مخفية لين تطلعها</button><button data-v="shown" class="${s.choicesMode === 'shown' ? 'on' : ''}">👀 ظاهرة من البداية</button></div>
    ${s.choicesMode !== 'shown' ? `<p class="muted" style="font-size:13px;margin:6px 0 0">الفريق يجاوب بصوته، وإذا ما عرفوا تطلع لهم الخيارات بنقاط أقل</p><label class="f">النقاط بعد ما تطلع الخيارات</label>
    <div class="seg" data-seg="choicesRatio"><button data-v="0.5" class="${(s.choicesRatio ?? 0.5) === 0.5 ? 'on' : ''}">النص</button><button data-v="0.75" class="${s.choicesRatio === 0.75 ? 'on' : ''}">ثلاثة أرباع</button><button data-v="1" class="${s.choicesRatio === 1 ? 'on' : ''}">بدون خصم</button></div>` : ''}`}
    ${opts.tournament ? '' : `    <h3 style="margin:22px 0 6px">الجولات</h3>
    ${sw('rounds.board', '🎯 لوحة الفئات')}${sw('wheel', '🎡 عجلة الحظ في لوحة الفئات')}${sw('rounds.order', '🔢 رتّب الأحداث')}${sw('rounds.closest', '🧮 أقرب رقم')}${sw('rounds.zoom', '🔍 الصورة المقرّبة')}${sw('rounds.charades', '🎭 مثّلها بدون كلام')}${sw('rounds.speed', '⚡ جولة السرعة')}${sw('rounds.final', '💰 الرهان الأخير')}
    <div class="grid2">${num('boardRows', 'أسئلة كل فئة في اللوحة', [3, 4, 5])}${num('boardCats', 'عدد الفئات في اللوحة', [2, 3, 4, 5, 6])}${num('orderCount', 'أسئلة الترتيب', [2, 3, 4, 5])}${num('closestCount', 'أسئلة أقرب رقم', [2, 3, 4, 5])}${num('zoomCount', 'عدد الصور', [3, 4, 5, 6, 8])}${num('speedCount', 'عدد أسئلة السرعة', [3, 5, 7, 10])}${num('speedPoints', 'نقاط سؤال السرعة', [100, 200, 300, 500])}</div>`}
    <div class="card row" style="margin-top:14px;align-items:center;gap:10px"><div class="grow"><b>🎡 خانات عجلة الحظ</b><div class="muted" style="font-size:13px">${wheelSummary(s.wheelCfg)}</div></div><button class="btn small" data-wheeled>تعديل</button></div>
    <details class="adv" style="margin-top:18px"><summary>⚙️ إعدادات متقدمة <span class="muted" style="font-size:13px;font-weight:400">(الأوقات، التحويل، المساعدات، الصوت)</span></summary>
    <h3 style="margin:16px 0 6px">الوقت والتحويل</h3>
    <div class="grid2">${num('answerTime', 'وقت الإجابة (ثانية)', [10, 15, 20, 30, 45, 60, 90])}${num('passTime', 'وقت الفريق المحوَّل له', [10, 15, 20, 30, 45])}${num('speedTime', 'وقت الإجابة في السرعة', [5, 10, 15, 20])}${num('orderTime', 'وقت الترتيب', [20, 30, 45, 60, 90])}${num('closestTime', 'وقت أقرب رقم', [20, 30, 45, 60])}${num('zoomTime', 'مدة ابتعاد الصورة', [10, 15, 20, 30])}${num('charadesTime', 'وقت التمثيل لكل فريق', [30, 45, 60, 90, 120])}${num('charadesSkips', 'مرات التخطي في التمثيل', [0, 1, 2, 3, 5])}${num('finalTime', 'وقت الرهان الأخير', [30, 45, 60, 90])}</div>
    <label class="f">إذا أخطأ الفريق أو انتهى وقته</label>
    <div class="seg" data-seg="passMode"><button data-v="all" class="${s.passMode === 'all' ? 'on' : ''}">يدور على الكل</button><button data-v="one" class="${s.passMode === 'one' ? 'on' : ''}">لفريق واحد</button><button data-v="none" class="${s.passMode === 'none' ? 'on' : ''}">بدون تحويل</button></div>
    <label class="f">نقاط السؤال المحوَّل</label>
    <div class="seg" data-seg="passRatio"><button data-v="1" class="${s.passRatio === 1 ? 'on' : ''}">كاملة</button><button data-v="0.5" class="${s.passRatio === 0.5 ? 'on' : ''}">النصف</button></div>
    <h3 style="margin:22px 0 6px">وسائل المساعدة</h3>
    ${sw('lifelines.fifty', '✂️ حذف إجابتين')}${sw('lifelines.steal', '🕵️ سرقة السؤال')}${sw('lifelines.double', '💥 مضاعفة النقاط')}
    <h3 style="margin:22px 0 6px">خيارات أخرى</h3>
    ${sw('surprises', '🎁 بطاقات مفاجأة في اللوحة')}${sw('wrongPenalty', '➖ خصم نقاط على الإجابة الخطأ')}${sw('showAnswer', '✅ إظهار الإجابة الصحيحة بعد كل سؤال')}${s.auto ? '' : sw('phones', '📱 الفرق تجاوب من جوالاتها')}${sw('sounds', '🔊 المؤثرات الصوتية')}
    </details>`;
}

function bindSettings(box, s, opts) {
  if (opts) box._opts = opts;
  const we = box.querySelector('[data-wheeled]');
  if (we) we.onclick = () => wheelEditor(s, () => { box.innerHTML = settingsForm(s, box._opts || {}); bindSettings(box, s, box._opts); });
  box.querySelectorAll('[data-s]').forEach((el) => (el.onchange = () => (s[el.dataset.s] = Number(el.value))));
  box.querySelectorAll('[data-sw]').forEach((el) => (el.onchange = () => {
    const p = el.dataset.sw.split('.');
    let o = s;
    while (p.length > 1) o = o[p.shift()];
    o[p[0]] = el.checked;
  }));
  box.querySelectorAll('[data-seg]').forEach((seg) => (seg.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = seg.dataset.seg;
    s[k] = k === 'passRatio' || k === 'choicesRatio' ? Number(b.dataset.v) : k === 'auto' ? b.dataset.v === '1' : b.dataset.v;
    if (k === 'auto' && s.auto) s.phones = true;
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    if (k === 'auto' || k === 'choicesMode') {
      const adv = box.querySelector('details.adv')?.open;
      box.innerHTML = settingsForm(s, box._opts || {});
      bindSettings(box, s, box._opts);
      if (adv) box.querySelector('details.adv').open = true;
    }
  }));
}

// ======================= محرر عجلة الحظ =======================
function wheelSummary(cfg) {
  cfg = cfg || defaultWheel();
  const n = (cfg.items || []).reduce((a, it) => a + (it.n || 0), 0);
  return `${cfg.cats === false ? 'بدون خانات الفئات' : 'خانات الفئات'}${n ? ` + ${ar(n)} خانات خاصة` : ''}`;
}
function wheelEditor(s, done) {
  const cfg = clone(s.wheelCfg || defaultWheel());
  const demoBoard = { cols: [['📜', 'تاريخ', '#c9a227'], ['🌍', 'جغرافيا', '#3e63dd'], ['⚽', 'رياضة', '#30a46c'], ['🔬', 'علوم', '#8e4ec6']].map(([icon, name, color]) => ({ icon, name, color, cells: [{ used: false }] })) };
  sheet('', (el, close) => {
    const draw = () => {
      const segs = wheelSegsFrom(demoBoard, cfg);
      el.innerHTML = `<h2>🎡 خانات عجلة الحظ</h2>
        <div style="display:flex;justify-content:center;margin:4px 0 10px"><svg viewBox="0 0 600 600" style="width:220px;height:220px">${wheelSvg(segs)}<circle cx="300" cy="300" r="292" fill="none" stroke="var(--gold)" stroke-width="6"/></svg></div>
        <p class="muted" style="font-size:13px;text-align:center;margin:0 0 10px">${ar(segs.length)} خانات (المعاينة بأربع فئات للتوضيح)</p>
        <label class="switch"><span>خانة لكل فئة من فئات اللوحة</span><input type="checkbox" id="wcats" ${cfg.cats !== false ? 'checked' : ''}></label>
        <div class="stack" style="gap:10px;margin-top:10px">${cfg.items.map((it, i) => `<div class="card stack" style="gap:8px;padding:12px">
          <div class="row" style="align-items:center;gap:8px"><input type="text" data-wi="${i}" data-f="icon" value="${esc(it.icon)}" style="width:52px;text-align:center;font-size:20px"><input type="text" data-wi="${i}" data-f="name" value="${esc(it.name)}" class="grow"><input type="color" data-wi="${i}" data-f="color" value="${esc(it.color)}" style="width:44px;height:40px;padding:2px"></div>
          <div class="muted" style="font-size:12px">${esc(WHEEL_TYPES[it.type]?.desc || '')}</div>
          <div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><span>كم مرة تتكرر:</span><div class="seg" style="flex:0 0 auto">${[0, 1, 2, 3].map((n) => `<button data-wn="${i}|${n}" class="${(it.n || 0) === n ? 'on' : ''}">${n ? ar(n) : 'لا'}</button>`).join('')}</div>
          ${it.type === 'bonus' || it.type === 'minus' ? `<span>النقاط:</span><select data-wi="${i}" data-f="pts">${[50, 100, 150, 200, 300, 500].map((v) => `<option value="${v}" ${it.pts === v ? 'selected' : ''}>${ar(v)}</option>`).join('')}</select>` : ''}
          ${['free', 'x2', 'lose'].includes(it.type) || it.id === 'bonus' || it.id === 'minus' ? '' : `<button class="btn small ghost" data-wdel="${i}">🗑 حذف</button>`}</div>
        </div>`).join('')}</div>
        <div class="row" style="margin-top:12px;flex-wrap:wrap;gap:8px"><button class="btn small ghost" data-wadd="task">➕ تحدي من عندك</button><button class="btn small ghost" data-wadd="bonus">➕ هدية نقاط</button><button class="btn small ghost" data-wadd="minus">➕ خصم نقاط</button><button class="btn small ghost" data-wreset>↺ الافتراضي</button></div>
        <div class="row" style="margin-top:18px"><button class="btn primary grow" id="wsave">حفظ</button><button class="btn ghost" id="wcancel">إلغاء</button></div>`;
    };
    draw();
    const sync = () => {
      $$('[data-wi]', el).forEach((inp) => {
        const it = cfg.items[Number(inp.dataset.wi)];
        const f = inp.dataset.f;
        it[f] = f === 'pts' ? Number(inp.value) : inp.value;
      });
      cfg.cats = $('#wcats', el).checked;
    };
    el.onchange = (e) => { sync(); draw(); };
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      sync();
      if (b.dataset.wn) { const [i, n] = b.dataset.wn.split('|').map(Number); cfg.items[i].n = n; draw(); }
      else if (b.dataset.wdel != null) { cfg.items.splice(Number(b.dataset.wdel), 1); draw(); }
      else if (b.dataset.wadd) {
        const t = b.dataset.wadd;
        const d = WHEEL_TYPES[t];
        cfg.items.push({ id: uid('w'), type: t, name: t === 'task' ? 'غنّوا مقطع' : t === 'bonus' ? 'هدية ٢٠٠' : 'خصم ٢٠٠', icon: d.icon, color: d.color, n: 1, pts: 200 });
        draw();
      } else if (b.hasAttribute('data-wreset')) { Object.assign(cfg, defaultWheel()); draw(); }
      else if (b.id === 'wcancel') close();
      else if (b.id === 'wsave') {
        for (const it of cfg.items) { it.name = String(it.name || '').trim().slice(0, 24) || WHEEL_TYPES[it.type]?.name; it.icon = String(it.icon || '').trim().slice(0, 4) || WHEEL_TYPES[it.type]?.icon; }
        s.wheelCfg = cfg;
        close();
        done?.();
      }
    };
  });
}

// ======================= لوحة التحكم أثناء اللعب =======================
let G = null; // حالة المسابقة
let room = null;
let connected = false;
let showPreview = localStorage.getItem('qg_preview') !== '0';
let lastBroadcast = 0;
// جهاز تحكم واحد فقط: لو انفتحت المسابقة في جهازين، واحد يتحكم والثاني يتفرج
const HID = Math.random().toString(36).slice(2, 10);
let lease = 0; // وقت استلام التحكم
let passive = true; // يبدأ متفرج لين يتأكد ما في جهاز ثاني
let probing = true;
let peer = null; // آخر حالة وصلت من جهاز التحكم الثاني
let claiming = false;

async function gameView(code, openLinks) {
  shell('...', '<div class="spinner"></div>', { back: () => go('') });
  let remote = null;
  try {
    [remote] = await Promise.all([guarded(() => rpc('qg_game_host', { p_token: token, p_code: code })), loadBank()]);
  } catch {
    return;
  }
  let local = null;
  try { local = JSON.parse(localStorage.getItem('qg_game_' + code)); } catch {}
  G = local && (!remote || local.seq >= remote.seq) ? local : remote;
  if (!G) {
    root.innerHTML = '<div class="center-msg"><h2>المسابقة غير موجودة</h2><a class="btn" href="' + base() + '">رجوع</a></div>';
    return;
  }
  G.online = G.online || {};
  room = joinRoom(code, onRoom, (s) => {
    connected = s === 'SUBSCRIBED';
    const dot = $('#connDot');
    if (dot) dot.classList.toggle('on', connected);
    if (connected) {
      if (probing) room.send('ev', { type: 'who' });
      else broadcast(true);
    }
  });
  // ننتظر شوي نشوف إذا في جهاز تحكم ثاني شغال
  setTimeout(() => {
    probing = false;
    if (!peer) becomeActive(false);
    else renderCtl();
  }, 3000);
  root.innerHTML = `
  <div class="topbar"><div class="in"><button class="btn small ghost" id="backBtn">→</button><span class="conn" id="connDot"></span><h1>${esc(G.title)}</h1><span class="code" dir="ltr">${code}</span><button class="theme-btn" id="themeBtn">${themeIcon()}</button></div></div>
  <div class="app game-app"><div class="ga-side">
    <div class="row" style="margin-bottom:12px">
      <button class="btn small ghost grow" id="linksBtn">🔗 الروابط</button>
      <button class="btn small ghost grow" id="screensBtn">📺 الشاشة</button>
      <button class="btn small grow" id="toolsBtn">🧰 الأدوات</button>
    </div>
    ${G.settings.auto ? `<div class="auto-banner" style="margin-bottom:12px"><span style="font-size:22px">🤖</span><div class="grow"><b>الوضع التلقائي</b><div class="muted" style="font-size:13px">افتح الشاشة الكاملة على التلفزيون، واللعبة تمشي لحالها</div></div></div>` : ''}
    <button class="btn primary wide" id="fullBtn" style="margin-bottom:12px">📺 فتح الشاشة الكاملة على هذا الجهاز</button>
    <div id="previewBox" class="${showPreview ? '' : 'hidden'}" style="margin-bottom:12px"><div class="preview-wrap" id="pw"><div class="stage no-anim" id="pstage"></div></div></div>
    </div><div id="ctl" class="ctl"></div>
  </div>`;
  $('#backBtn').onclick = () => go('');
  $('#linksBtn').onclick = linksSheet;
  $('#toolsBtn').onclick = toolsSheet;
  $('#screensBtn').onclick = screensSheet;
  $('#fullBtn').onclick = openFullStage;
  $('#themeBtn').onclick = () => { toggleTheme(); $('#themeBtn').textContent = themeIcon(); };
  $('#ctl').addEventListener('click', onCtlClick);
  window.addEventListener('resize', fitPreview);
  setInterval(loop, 250);
  setInterval(() => broadcast(true), 4000);
  window.addEventListener('beforeunload', () => saveRemote.flush());
  renderCtl();
  if (openLinks) linksSheet();
}

function becomeActive(bump) {
  passive = false;
  lease = Date.now();
  if (bump) G.seq = Math.max(G.seq, peer?.seq || 0) + 1;
  undoStack = [];
  snapNow();
  peer = null;
  G.online = G.online || {};
  if (fullStage) fullStage.apply(E.publicState(G));
  updateFsAction();
  broadcast(true);
  renderCtl();
}

async function goPassive(p) {
  if (passive) return;
  passive = true;
  peer = p || peer;
  try { await saveRemote.flush(); } catch {}
  updateFsAction();
  renderCtl();
}

// طلب التحكم من الجهاز الثاني
function claimControl() {
  if (claiming) return;
  claiming = true;
  renderCtl();
  room.send('ev', { type: 'handover', hid: HID });
  setTimeout(finishClaim, 4000);
}
async function finishClaim() {
  if (!claiming) return;
  claiming = false;
  try {
    const remote = await rpc('qg_game_host', { p_token: token, p_code: G.code });
    if (remote) G = remote;
  } catch {}
  becomeActive(true);
  saveRemote();
  toast('صار التحكم من هذا الجهاز ✓', 'ok');
}

function onPeerState(p) {
  if (!p || !p.hid || p.hid === HID) return;
  if (passive) {
    const first = !peer;
    if (!peer || (p.lease || 0) > (peer.lease || 0) || p.seq >= peer.seq) peer = p;
    if (fullStage) fullStage.apply(peer);
    const ps = $('#pstage');
    if (ps && showPreview) { ps.innerHTML = renderStage(peer); fitPreview(); }
    if (first) renderCtl();
    return;
  }
  // جهازين يتحكمون بنفس الوقت: اللي استلم التحكم آخر واحد يكمل
  if ((p.lease || 0) > lease || ((p.lease || 0) === lease && p.hid > HID)) goPassive(p);
  else broadcast(true);
}

function passiveCtl() {
  if (probing) return '<div class="card center-msg" style="min-height:160px"><div class="spinner"></div><p class="muted">جاري الاتصال...</p></div>';
  return `<div class="card stack" style="text-align:center">
    <div style="font-size:44px">📱</div>
    <h3 style="margin:0">المسابقة مفتوحة للتحكم في جهاز ثاني</h3>
    <p class="muted" style="margin:0">عشان ما تتلخبط الشاشات، جهاز واحد بس يتحكم. هذا الجهاز الحين يعرض فقط، وتقدر تفتح منه الشاشة الكاملة على التلفزيون.</p>
    <button class="btn primary wide" data-a="claim" ${claiming ? 'disabled' : ''}>${claiming ? 'جاري نقل التحكم...' : '🎮 خلّ التحكم من هذا الجهاز'}</button>
  </div>`;
}

// ---------- التراجع ----------
let undoStack = [];
let lastSnap = null;
function snapNow(str) { lastSnap = { s: str || JSON.stringify(G), at: Date.now() }; }
function shiftTimes(g, d) {
  const m = g.match;
  if (!m) return;
  const c = m.cur;
  if (c?.timer && !c.timer.paused && c.timer.end) c.timer.end += d;
  if (c?.zoom?.running) c.zoom.start += d;
  if (c?.openedAt) c.openedAt += d;
  if (m.spin) m.spin.at += d;
}
function undo() {
  const snap = undoStack.pop();
  if (!snap) return toast('ما فيه خطوة ترجع لها', 'bad');
  clearInterval(drawTimer);
  const seq = G.seq;
  const online = G.online;
  G = JSON.parse(snap.s);
  G.seq = seq;
  G.online = online;
  shiftTimes(G, Date.now() - snap.at);
  commit({ noUndo: true });
  toast('↩️ رجعنا خطوة', 'ok');
}

function commit(opts = {}) {
  if (passive) return;
  if (!opts.noUndo && lastSnap) {
    undoStack.push(lastSnap);
    if (undoStack.length > 40) undoStack.shift();
  }
  G.seq++;
  if (fullStage) { fullStage.apply(E.publicState(G)); updateFsAction(); }
  const str = JSON.stringify(G);
  snapNow(str);
  try { localStorage.setItem('qg_game_' + G.code, str); } catch {}
  broadcast(true);
  saveRemote();
  renderCtl();
}

function broadcast(force) {
  if (!room || passive) return;
  const now = Date.now();
  if (!force && now - lastBroadcast < 400) return;
  lastBroadcast = now;
  room.send('st', { ...E.publicState(G), hid: HID, lease });
}

const saveRemote = debounce(async () => {
  try {
    await rpc('qg_game_save', { p_token: token, p_code: G.code, p_title: G.title, p_public: E.publicState(G), p_host: G });
  } catch (e) {
    toast(arabicErr(e), 'bad');
  }
}, 1500);

function onRoom(event, p) {
  if (event === 'st') return onPeerState(p);
  if (event !== 'ev' || !p) return;
  if (p.type === 'handover') {
    if (!passive && p.hid !== HID) {
      goPassive().then(() => room.send('ev', { type: 'released', to: p.hid }));
      toast('انتقل التحكم لجهاز ثاني', 'ok');
    }
    return;
  }
  if (p.type === 'released') {
    if (claiming && p.to === HID) finishClaim();
    return;
  }
  if (passive) return;
  if (p.type === 'who') return broadcast(true);
  if (p.type === 'vote') {
    if (P.vote(G, p.run, p.vid, p.o, p.n)) commit({ noUndo: true });
    return;
  }
  const t = p.team;
  if (t && G.teams.some((x) => x.id === t)) G.online[t] = Date.now();
  let changed = false;
  switch (p.type) {
    case 'hello':
    case 'sync':
      if (p.role === 'display' && p.did) dispSeen[p.did] = Date.now();
      broadcast(false);
      if (!G.match) softCtl();
      if (!$('#ctl .status')) return;
      updateOnline();
      return;
    case 'buzz':
      changed = E.buzz(G, t);
      break;
    case 'answer':
      changed = E.submit(G, t, p.a);
      break;
    case 'bet':
      changed = E.setBet(G, t, p.amount);
      break;
    case 'life':
      changed = E.useLife(G, t, p.kind);
      break;
    case 'pick': {
      const m = G.match;
      if (m && !m.cur && m.stage === 'play' && m.rounds[m.ri] === 'board' && E.turnTeam(m) === t) changed = E.pickCell(G, bank, p.ci, p.ri);
      break;
    }
    case 'spin':
      changed = E.spinWheel(G, t);
      break;
    case 'chstart': {
      const c = G.match?.cur;
      if (c?.kind === 'charades' && c.team === t) changed = E.charadesStart(G);
      break;
    }
    case 'chhit':
      changed = E.charadesHit(G, t, !!p.ok);
      break;
  }
  if (changed) commit();
}

function updateOnline() {
  $$('[data-online]').forEach((el) => {
    const on = Date.now() - (G.online[el.dataset.online] || 0) < 25000;
    el.textContent = on ? '🟢' : '⚪';
  });
}

let lastSpinPhase = '';
function loop() {
  if (!G) return;
  if (passive) {
    if (fullStage) fullStage.tick(onTickSound);
    const ps = $('#pstage');
    if (ps && showPreview) tickTimers(ps, peer ? Date.now() - peer.now : 0);
    return;
  }
  if (!apPaused && E.onTimeout(G)) commit();
  if (G.settings.auto && !apPaused) autopilot();
  const ctl = $('#ctl');
  if (ctl) tickTimers(ctl);
  const ps = $('#pstage');
  if (ps && showPreview) tickTimers(ps);
  if (fullStage) fullStage.tick(onTickSound);
  const sph = G.match ? (spinPhase({ ...E.publicState(G), _off: 0 }) || '') + (G.match.spin ? E.spinDone(G.match) : '') : '';
  if (sph !== lastSpinPhase) { lastSpinPhase = sph; renderCtl(); }
}

// ---------- الوضع التلقائي ----------
let apSig = '';
let apAt = 0;
let apPaused = false;
function apSignature() {
  const m = G.match;
  const c = m?.cur;
  return [G.screen?.kind, G.screen?.i, m?.id, m?.stage, m?.ri, c?.kind, c?.state, c?.q?.id, c?.team, c?.order?.length, m?.speed?.left, m?.zoom?.left, m?.ord?.left, m?.cl?.left, m?.ch?.ti, m?.spin?.at, G.tournament?.drawn, G.history.length].join('|');
}
function autopilot() {
  const sig = apSignature();
  const now = Date.now();
  if (sig !== apSig) { apSig = sig; apAt = now; }
  const el = now - apAt;
  const m = G.match;
  const c = m?.cur;
  const t = G.tournament;
  let did = false;
  const act = (fn) => { fn(); did = true; };
  const sk = G.screen?.kind;
  if (!m) {
    if (sk === 'draw' && t && t.drawn < t.drawOrder.length && el > 1300) act(() => E.drawRevealMore(G, 1));
    else if (sk === 'draw' && t && t.drawn >= t.drawOrder.length && el > 4500) act(() => (G.screen = { kind: t.format === 'league' ? 'standings' : 'bracket' }));
    else if (sk === 'result' && t && el > 7000) act(() => {
      const aw = t.champion && !G.awardsShown && G.settings.autoAwards ? E.computeAwards(G) : [];
      G.screen = aw.length ? { kind: 'awards', i: 0, list: aw } : { kind: t.champion ? 'podium' : t.format === 'league' ? 'standings' : 'bracket' };
    });
    else if (sk === 'awards' && el > 6500) act(() => {
      const s = G.screen;
      if (s.i < s.list.length - 1) G.screen = { ...s, i: s.i + 1 };
      else { G.awardsShown = true; G.screen = { kind: t?.champion ? 'podium' : 'lobby' }; }
    });
    else if (t && !t.champion && (sk === 'bracket' || sk === 'standings') && el > 15000 && E.nextTournamentMatch(G)) act(() => E.startTournamentMatch(G, bank));
  } else if (m.stage === 'intro') {
    if (el > 4500) act(() => E.beginRound(G));
  } else if (m.stage === 'done') {
    if (E.needsTiebreak(m)) { if (el > 3500) act(() => E.startTiebreak(G, bank)); }
    else if (el > 4000) act(() => E.finishMatch(G));
  } else if (m.stage === 'roundEnd' && (!c || c.state === 'reveal')) {
    if (el > 5500) act(() => E.nextRound(G, bank));
  } else if (m.stage === 'play') {
    const r = m.rounds[m.ri];
    if (!c) {
      if (r === 'board' && m.spin && m.spin.res.type === 'lose' && E.spinDone(m) && el > m.spin.dur + 2500) act(() => E.wheelLose(G));
      else if (r === 'speed' && el > 2500) act(() => E.speedShow(G, bank));
      else if (r === 'zoom' && el > 2500) act(() => E.zoomShow(G, bank));
      else if (r === 'order' && el > 2500) act(() => E.orderShow(G, bank));
      else if (r === 'closest' && el > 2500) act(() => E.closestShow(G));
      else if (r === 'charades' && el > 1500) act(() => E.charadesReady(G));
    } else if (c.state === 'surprise' && el > 3500) act(() => E.continueSurprise(G));
    else if (c.state === 'reveal' && c.kind !== 'final' && el > (c.kind === 'charades' || c.kind === 'order' || c.kind === 'closest' ? 7500 : 5000)) act(() => E.nextAfterReveal(G));
    else if (c.kind === 'speed' && c.state === 'buzz' && el > 15000) act(() => E.revealNow(G));
    else if (c.kind === 'charades' && c.state === 'ready' && el > 20000) act(() => E.charadesStart(G));
    else if (c.kind === 'final' && c.state === 'judge' && el > 2500) act(() => E.finalReveal(G));
  }
  if (did) commit();
}

// الإجراء الرئيسي اللي يحتاج إنسان (يظهر على الشاشة الكاملة)
function primaryAction() {
  const t = G.tournament;
  if (G.match) return null;
  if (G.mode === 'quick') return { label: G.history.length ? '▶ مباراة جديدة' : '▶ ابدأ المباراة', run: () => E.startMatch(G, bank, G.teams.map((x) => x.id)) };
  if (!t.drawDone) return { label: '🎲 ابدأ القرعة', run: () => E.doDraw(G) };
  if (t.drawn < t.drawOrder.length) return G.settings.auto ? null : { label: '🎯 اسحب التالي', run: () => E.drawRevealMore(G, 1) };
  if (G.screen?.kind === 'awards') return { label: 'التالي ←', run: () => { const sc = G.screen; if (sc.i < sc.list.length - 1) G.screen = { ...sc, i: sc.i + 1 }; else { G.awardsShown = true; G.screen = t.champion ? { kind: 'podium' } : { kind: 'lobby' }; } } };
  if (t.champion) return G.screen?.kind === 'podium' ? null : { label: '🏆 منصة التتويج', run: () => (G.screen = { kind: 'podium' }) };
  const nx = E.nextTournamentMatch(G);
  return nx ? { label: '▶ ابدأ المباراة التالية', run: () => E.startTournamentMatch(G, bank, nx.id) } : null;
}

// ---------- الشاشة الكاملة على جهاز المقدّم ----------
let fullStage = null;
let lastSecSound = null;
function onTickSound(secs) {
  if (secs === lastSecSound) return;
  lastSecSound = secs;
  if (secs <= 5 && secs > 0) sfx.urgent();
  else if (secs === 0) sfx.timeup();
}
function openFullStage() {
  unlockAudio();
  setSound(G.settings.sounds !== false);
  const wrap = document.createElement('div');
  wrap.className = 'display-root';
  wrap.id = 'fullStage';
  wrap.style.zIndex = '45';
  wrap.innerHTML = `<div class="stage" id="fstage"></div>
    <div class="stage-tools" style="opacity:.35">
      <button class="theme-btn" data-fs="exit" title="رجوع للتحكم">✕</button>
      <button class="theme-btn" data-fs="pause" title="إيقاف مؤقت">${apPaused ? '▶' : '⏸'}</button>
      <button class="theme-btn" data-fs="skip" title="تخطي">⏭</button>
      <button class="theme-btn" data-fs="undo" title="تراجع">↩️</button>
      <button class="theme-btn" data-fs="full" title="ملء الشاشة">⛶</button>
    </div>
    <div id="fsAction" style="position:fixed;bottom:26px;left:50%;transform:translateX(-50%);z-index:46"></div>`;
  document.body.appendChild(wrap);
  applyTheme(G.settings.theme || 'dark');
  const stage = $('#fstage', wrap);
  const fit = () => {
    const sc = Math.min(innerWidth / 1600, innerHeight / 900);
    stage.style.transform = `translate(${(innerWidth - 1600 * sc) / 2}px, ${(innerHeight - 900 * sc) / 2}px) scale(${sc})`;
  };
  fit();
  addEventListener('resize', fit);
  fullStage = createStage(stage);
  fullStage.apply(passive ? peer || E.publicState(G) : E.publicState(G));
  updateFsAction();
  document.documentElement.requestFullscreen?.().catch(() => {});
  wrap.onclick = (e) => {
    const b = e.target.closest('[data-fs]');
    const a = e.target.closest('[data-fsa]');
    if (a && !passive) { const pa = primaryAction(); if (pa) { pa.run(); commit(); } return; }
    if (!b) return;
    const k = b.dataset.fs;
    if (passive && (k === 'pause' || k === 'skip' || k === 'undo')) return;
    if (k === 'undo') return undo();
    if (k === 'exit') {
      fullStage = null;
      wrap.remove();
      applyTheme(getTheme());
      if (document.fullscreenElement) document.exitFullscreen?.();
    } else if (k === 'full') document.documentElement.requestFullscreen?.().catch(() => {});
    else if (k === 'pause') {
      apPaused = !apPaused;
      if (apPaused) E.timerPause(G); else E.timerResume(G);
      b.textContent = apPaused ? '▶' : '⏸';
      commit();
    } else if (k === 'skip') {
      const c = G.match?.cur;
      if (c && c.state === 'reveal') E.nextAfterReveal(G);
      else if (c) E.revealNow(G);
      commit();
    }
  };
}
function updateFsAction() {
  const box = $('#fsAction');
  if (!box) return;
  const pa = passive ? null : primaryAction();
  box.innerHTML = pa ? `<button class="btn primary big" data-fsa style="min-width:320px">${pa.label}</button>` : '';
}

function fitPreview() {
  const pw = $('#pw');
  const ps = $('#pstage');
  if (!pw || !ps) return;
  ps.style.transform = `scale(${pw.clientWidth / 1600})`;
}

const T = (id) => E.teamById(G, id) || { name: '—', color: '#555', icon: '❔' };
const chip = (id) => { const t = T(id); return `<span class="tchip" style="--c:${t.color}"><b>${esc(t.icon)}</b>${esc(t.name)}</span>`; };
const btn = (a, label, cls = '', x = '') => `<button class="btn ${cls}" data-a="${a}" ${x !== '' ? `data-x="${esc(x)}"` : ''}>${label}</button>`;
const hostTimer = (c) => (c?.timer ? `<div class="row" style="align-items:center;gap:12px"><div class="timer" style="width:64px;height:64px" data-timer-end="${c.timer.end ?? ''}" data-timer-left="${c.timer.left ?? ''}" data-timer-dur="${c.timer.dur}" data-paused="${c.timer.paused ? 1 : 0}"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="44"/><circle class="fg" cx="50" cy="50" r="44"/></svg><span style="font-size:24px"></span></div>${c.timer.paused ? btn('resume', '▶️ كمّل', 'small') : btn('pause', '⏸ إيقاف', 'small')}${btn('addTime', '+١٠ ثواني', 'small ghost')}</div>` : '');

function questionHost(c) {
  const q = c.q;
  if (!q) return '';
  let ans = q.answerText;
  return `<div class="muted" style="font-size:13px">${esc(q.catIcon)} ${esc(q.catName)}${c.value ? '، ' + ar(c.value * (c.doubled ? 2 : 1)) + ' نقطة' : ''}${c.doubled ? ' 💥' : ''}</div>
    <div class="q-host">${esc(q.text)}</div>
    ${q.type === 'order' ? `<div class="muted" style="margin-top:6px">المعروض: ${q.items.map(esc).join('، ')}</div>` : ''}
    <div class="ans-host">✅ ${esc(ans)}</div>
    ${q.info ? `<div class="q-info">📖 ${esc(q.info)}</div>` : ''}
    ${c.hideChoices ? '<div class="q-flag">🙈 الخيارات مخفية عن الفرق: يجاوبون بصوتهم</div>' : c.choicesShown ? `<div class="q-flag on">👀 الخيارات ظاهرة: السؤال صار بـ ${ar(c.chPts || 0)}</div>` : ''}`;
}
const showChoicesBtn = (c) => (c.hideChoices ? `<div class="btns" style="margin-top:0">${btn('showChoices', `👀 ما عرفوا؟ اعرض الخيارات (يصير بـ ${ar(E.choicesPrice(G, c))})`, 'full')}</div>` : '');

function renderCtl() {
  const ctl = $('#ctl');
  if (!ctl || !G) return;
  if (passive) { ctl.innerHTML = passiveCtl(); return; }
  const m = G.match;
  let html = '';
  if (!m) html = noMatchCtl();
  else html = matchCtl(m);
  html = clockHtml() + toolsRow() + html;
  ctl.innerHTML = html;
  tickTimers(ctl);
  updateOnline();
  // المعاينة
  const ps = $('#pstage');
  if (ps && showPreview) {
    ps.innerHTML = renderStage(E.publicState(G));
    fitPreview();
  }
}

function findBankQ(id) {
  if (!id || !bank) return null;
  for (const c of bank.categories) {
    const idx = c.questions.findIndex((q) => q.id === id);
    if (idx >= 0) return canEditCat(c) ? { cat: c, idx } : null;
  }
  return null;
}
function toolsRow() {
  const c = G.match?.cur;
  const live = c && c.base && (c.state === 'reveal' || c.revealed) && E.correctable(G).length;
  const row = undoStack.length || live ? `<div class="row ctl-tools" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">${undoStack.length ? btn('undo', '↩️ تراجع', 'small ghost') : ''}${live ? btn('fixRes', '✏️ تعديل النتيجة', 'small ghost') : ''}</div>` : '';
  return pollCtl() + row;
}

// ---------- صندوق الأدوات ----------
function toolsSheet() {
  const c = G.match?.cur;
  const t = G.tournament;
  const hasStats = G.stats && E.computeAwards(G).length;
  const hasWinner = t?.champion || (G.mode === 'quick' && G.history.length);
  const items = [
    ['fixRes', '✏️', 'تصحيح النتيجة', 'اقلب حكم أي فريق والنقاط تتعدل', G.match && E.correctable(G).length],
    ['fixAns', '❓', 'الجواب غلط؟', 'عدّل جواب السؤال الحالي في البنك', c?.q?.id && findBankQ(c.q.id)],
    ['undo', '↩️', 'تراجع خطوة', 'يرجّع آخر حركة', undoStack.length],
    ['polls', '📣', 'الجمهور والشباب', 'أسئلة يصوّت عليها الحضور', true],
    ['check', '🔍', 'فحص الاتصال', 'الشاشة والفرق والصوت', true],
    ['opening', '🎬', 'فقرة الافتتاح', 'عرض البداية والعد التنازلي', !G.match],
    ['awards', '🏅', 'عرض الجوائز', 'أسرع جرس، العقل المدبّر...', !G.match && hasStats],
    ['hall', '🏆', 'لوحة الشرف', 'أبطال بطولاتك السابقة', !G.match],
    ['certs', '📜', 'الشهادات', 'شهادات المراكز الأولى', !G.match && hasWinner],
    ['settings', '⚙️', 'الإعدادات', 'الوقت، الخيارات، الجولات', true],
  ].filter((x) => x[4]);
  sheet(`<h2>🧰 الأدوات</h2><div class="tools-grid">${items.map(([k, i, n, d]) => `<button class="tool" data-tool="${k}"><span class="ti">${i}</span><b>${n}</b><small>${d}</small></button>`).join('')}</div><button class="btn ghost wide" style="margin-top:12px" data-close>إغلاق</button>`, (el, close) => {
    el.onclick = (e) => {
      const b = e.target.closest('[data-tool],[data-close]');
      if (!b) return;
      close();
      const k = b.dataset.tool;
      if (!k) return;
      if (k === 'settings') return settingsSheet();
      if (k === 'check') return checkSheet();
      const fake = document.createElement('button');
      fake.dataset.a = k;
      onCtlClick({ target: fake });
    };
  });
}

// ---------- فحص الاتصال ----------
let softT = null;
function softCtl() {
  if (softT) return;
  softT = setTimeout(() => { softT = null; if (!G.match && !document.querySelector('.sheet input:focus')) renderCtl(); }, 900);
}
const dispSeen = {};
const displaysOn = () => Object.values(dispSeen).filter((t) => Date.now() - t < 40000).length;
function readinessHtml() {
  const nd = displaysOn();
  const teams = G.settings.phones ? G.teams.map((tm) => ({ tm, on: Date.now() - (G.online?.[tm.id] || 0) < 25000 })) : [];
  const off = teams.filter((x) => !x.on).length;
  return `<div class="ready-row ${nd ? 'ok' : 'bad'}"><span>📺</span><div class="grow"><b>شاشة العرض</b><small>${nd ? `${ar(nd)} متصلة` : 'ما فيه شاشة متصلة: افتح رابط الشاشة على التلفزيون'}</small></div><b>${nd ? '✓' : '✗'}</b></div>
    ${G.settings.phones ? `<div class="ready-row ${off ? 'bad' : 'ok'}"><span>📱</span><div class="grow"><b>جوالات الفرق</b><small>${off ? `باقي ${ar(off)} من ${ar(teams.length)} ما دخلوا` : 'كل الفرق متصلة'}</small></div><b>${off ? '✗' : '✓'}</b></div>
    <div class="ready-teams">${teams.map(({ tm, on }) => `<span class="rt ${on ? 'on' : ''}" style="--c:${tm.color}">${esc(tm.icon)} ${esc(tm.name)}</span>`).join('')}</div>` : ''}`;
}
function checkSheet() {
  sheet('', (el, close) => {
    const draw = () => {
      el.innerHTML = `<h2>🔍 فحص الاتصال</h2>${readinessHtml()}
        <div class="btns" style="margin-top:12px">${btn('', '🔊 جرّب الصوت على الشاشة', 'full').replace('data-a=""', 'data-ping')}<button class="btn ghost full" data-links>🔗 الروابط ورموز المسح</button><button class="btn ghost full" data-close>تم</button></div>
        <p class="muted" style="font-size:12px;margin:8px 0 0">إذا ما طلع صوت: اضغط مرة على شاشة التلفزيون عشان المتصفح يسمح بالصوت.</p>`;
    };
    draw();
    const iv = setInterval(() => (el.isConnected ? draw() : clearInterval(iv)), 2000);
    el.onclick = (e) => {
      if (e.target.closest('[data-close]')) { clearInterval(iv); return close(); }
      if (e.target.closest('[data-links]')) { clearInterval(iv); close(); return linksSheet(); }
      if (e.target.closest('[data-ping]')) { if (passive) return; G.ping = Date.now(); commit({ noUndo: true }); toast('🔊 أرسلنا صوت للشاشة', 'ok'); }
    };
  });
}

function pollCtl() {
  if (G.screen?.kind !== 'poll') return '';
  const r = P.runById(G, G.screen.run);
  if (!r) return '';
  const gr = P.POLL_GROUPS[r.group];
  const n = Object.keys(r.votes).length;
  const ans = r.kind === 'predict' ? P.predictAnswer(G, r) : r.correct;
  const st = { open: '🟢 التصويت مفتوح', closed: '🔒 انقفل التصويت', revealed: '📊 النتيجة على الشاشة' }[r.state];
  return `<div class="status" style="border-color:var(--gold)"><h3>${gr.icon} ${gr.name} على الشاشة</h3><div class="q-host" style="font-size:16px">${esc(r.text)}</div><div class="muted" style="margin-top:4px">${st}، ${ar(n)} صوت</div>
    <div class="btns" style="margin-top:10px">${r.state === 'open' ? btn('pollClose', '🔒 اقفل التصويت', 'primary full') : ''}${r.state !== 'revealed' ? btn('pollReveal', '📊 اكشف النتيجة', r.state === 'open' ? 'full' : 'primary full') : ''}${r.state === 'revealed' && r.kind === 'predict' && r.correct == null && ans != null ? btn('pollReveal', '🏁 اكشف مين توقع صح', 'primary full') : ''}${r.state === 'revealed' && r.kind === 'predict' && ans == null ? '<p class="muted" style="font-size:13px;margin:0">بعد ما تخلص المباراة، افتح السؤال من «الجمهور والشباب» واكشف مين توقع صح</p>' : ''}${r.state !== 'open' ? btn('pollReopen', '🔓 افتح التصويت مرة ثانية', 'ghost full') : ''}${btn('pollBack', G.match ? '↩️ رجوع للمباراة' : '↩️ رجوع للشاشة السابقة', 'ghost full')}</div></div>`;
}

// ---------- سؤال الجمهور والشباب ----------
function pollsSheet() {
  let tab = 'aud';
  let editing = null; // null | 'new' | id
  let draft = null;
  sheet('', (el, close) => {
    const draw = () => {
      const list = (G.polls || []).filter((q) => q.group === tab);
      const runsOf = (id) => (G.pollRuns || []).filter((r) => r.pid === id);
      let html = `<h2>📣 الأسئلة الجانبية</h2><p class="muted" style="font-size:13px;margin-top:0">جهّز أسئلتك من الحين، وأطلق أي واحد وقت ما تبي. الحضور يصوّتون بمسح الرمز اللي يطلع على التلفزيون.</p>
        <div class="seg" id="pgTabs">${Object.entries(P.POLL_GROUPS).map(([k, v]) => `<button data-g="${k}" class="${tab === k ? 'on' : ''}">${v.icon} ${v.name}</button>`).join('')}</div>`;
      if (editing) {
        const d = draft;
        html += `<div class="card stack" style="margin-top:12px">
          <div class="seg" id="pkSeg"><button data-k="custom" class="${d.kind === 'custom' ? 'on' : ''}">✍️ سؤال من عندك</button><button data-k="predict" class="${d.kind === 'predict' ? 'on' : ''}">🔮 توقّع الفائز</button></div>
          ${d.kind === 'predict'
            ? `<label class="f">السؤال</label><input type="text" id="pt" value="${esc(d.text)}"><label class="f">الخيارات</label><div class="seg" id="psSeg"><button data-s="match" class="${d.scope !== 'champion' ? 'on' : ''}">فرق المباراة الحالية أو الجاية</button><button data-s="champion" class="${d.scope === 'champion' ? 'on' : ''}">كل الفرق (بطل البطولة)</button></div><p class="muted" style="font-size:13px;margin:0">الخيارات تنحط لحالها وقت ما تطلقه، وبعد المباراة تكشف مين توقع صح</p>`
            : `<label class="f">السؤال</label><input type="text" id="pt" value="${esc(d.text)}" placeholder="مثلاً: مين أكثر واحد بيصرخ اليوم؟">
              <label class="f">الخيارات (اختر الصحيح إذا فيه جواب صحيح)</label>
              ${d.options.map((o, i) => `<div class="choice-edit"><input type="radio" name="pc" value="${i}" ${d.correct === i ? 'checked' : ''}><input type="text" data-po="${i}" value="${esc(o)}" placeholder="الخيار ${ar(i + 1)}">${d.options.length > 2 ? `<button class="btn small ghost" data-prm="${i}">✕</button>` : ''}</div>`).join('')}
              <div class="row" style="gap:8px">${d.options.length < 6 ? '<button class="btn small ghost" id="paddo">➕ خيار</button>' : ''}<label class="row" style="gap:6px;align-items:center;font-size:14px"><input type="radio" name="pc" value="-1" ${d.correct == null ? 'checked' : ''}> بدون جواب صحيح (رأي)</label></div>`}
          <div class="row"><button class="btn primary grow" id="psave">حفظ</button><button class="btn ghost" id="pcancel">إلغاء</button></div></div>`;
      } else {
        html += `<div class="stack" style="margin-top:12px;gap:10px">${list.length ? list.map((q) => {
          const runs = runsOf(q.id);
          const last = runs[runs.length - 1];
          const ans = last && last.kind === 'predict' ? P.predictAnswer(G, last) : null;
          return `<div class="card" style="padding:12px"><div style="font-weight:700">${q.kind === 'predict' ? '🔮 ' : ''}${esc(q.text)}</div>
            <div class="muted" style="font-size:13px;margin:4px 0 8px">${q.kind === 'predict' ? (q.scope === 'champion' ? 'توقّع بطل البطولة' : 'توقّع فائز المباراة') : `${ar(q.options.length)} خيارات${q.correct != null ? '، فيه جواب صحيح' : ''}`}${runs.length ? `، انسأل ${ar(runs.length)} مرة، آخر مرة ${ar(Object.keys(last.votes).length)} صوت` : ''}</div>
            <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small primary" data-plaunch="${q.id}">▶️ ${runs.length ? 'اسأله مرة ثانية' : 'اعرضه الحين'}</button>${last ? `<button class="btn small" data-pshow="${last.run}">${ans != null && last.correct == null ? '🏁 اكشف مين توقع صح' : '📊 آخر نتيجة'}</button>` : ''}<button class="btn small ghost" data-pedit="${q.id}">✏️</button><button class="btn small ghost" data-pdel="${q.id}">🗑</button></div></div>`;
        }).join('') : '<p class="muted" style="text-align:center">ما فيه أسئلة للحين</p>'}</div>
        <button class="btn wide" style="margin-top:12px" id="pnew">➕ سؤال جديد</button>
        <div class="card row" style="margin-top:14px;gap:12px;align-items:center"><div class="qr-mini">${qrSvg(base() + '?v=' + G.code, { size: 132 })}</div><div class="grow" style="min-width:0"><b>رابط التصويت</b><div class="url" style="font-size:12px;word-break:break-all">${esc(base() + '?v=' + G.code)}</div><button class="btn small ghost" data-copy="${esc(base() + '?v=' + G.code)}" style="margin-top:6px">📋 نسخ</button></div></div>
        <button class="btn ghost wide" style="margin-top:12px" id="pclose">إغلاق</button>`;
      }
      el.innerHTML = html;
    };
    const syncDraft = () => {
      if (!draft) return;
      const t = $('#pt', el);
      if (t) draft.text = t.value;
      $$('[data-po]', el).forEach((i) => (draft.options[Number(i.dataset.po)] = i.value));
      const r = $('input[name=pc]:checked', el);
      if (r) draft.correct = Number(r.value) >= 0 ? Number(r.value) : null;
    };
    draw();
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.copy) return copyText(b.dataset.copy);
      if (b.closest('#pgTabs')) { syncDraft(); tab = b.dataset.g; if (draft) draft.group = tab; return draw(); }
      if (b.closest('#pkSeg')) { syncDraft(); draft.kind = b.dataset.k; if (draft.kind === 'predict' && !draft.text) draft.text = 'مين بيفوز؟'; return draw(); }
      if (b.closest('#psSeg')) { syncDraft(); draft.scope = b.dataset.s; draft.text = draft.scope === 'champion' ? 'مين بيكون بطل البطولة؟' : 'مين بيفوز بهالمباراة؟'; return draw(); }
      if (b.id === 'pnew') { editing = 'new'; draft = { group: tab, kind: 'custom', text: '', options: ['', ''], correct: null, scope: 'match' }; return draw(); }
      if (b.dataset.pedit) { const q = G.polls.find((x) => x.id === b.dataset.pedit); editing = q.id; draft = clone(q); if (!draft.options.length) draft.options = ['', '']; return draw(); }
      if (b.id === 'paddo') { syncDraft(); draft.options.push(''); return draw(); }
      if (b.dataset.prm != null) { syncDraft(); const i = Number(b.dataset.prm); draft.options.splice(i, 1); if (draft.correct === i) draft.correct = null; else if (draft.correct > i) draft.correct--; return draw(); }
      if (b.id === 'pcancel') { editing = null; draft = null; return draw(); }
      if (b.id === 'psave') {
        syncDraft();
        draft.text = draft.text.trim();
        if (!draft.text) return toast('اكتب السؤال', 'bad');
        if (draft.kind === 'custom') {
          draft.options = draft.options.map((o) => o.trim());
          if (draft.options.some((o) => !o)) return toast('عبّئ كل الخيارات أو احذف الفاضي', 'bad');
        } else { draft.options = []; draft.correct = null; }
        if (editing === 'new') P.addPoll(G, draft);
        else P.updatePoll(G, editing, { kind: draft.kind, text: draft.text, options: draft.options, correct: draft.correct, scope: draft.scope });
        editing = null;
        draft = null;
        commit({ noUndo: true });
        return draw();
      }
      if (b.dataset.pdel) { if (!confirm('حذف السؤال؟')) return; P.deletePoll(G, b.dataset.pdel); commit({ noUndo: true }); return draw(); }
      if (b.dataset.plaunch) { if (passive) return; P.launchPoll(G, b.dataset.plaunch); close(); return commit(); }
      if (b.dataset.pshow) {
        if (passive) return;
        P.showRun(G, b.dataset.pshow);
        const r = P.runById(G, b.dataset.pshow);
        if (r.kind === 'predict' && P.predictAnswer(G, r) != null) P.setPollState(G, r.run, 'revealed');
        close();
        return commit();
      }
      if (b.id === 'pclose') close();
    };
  });
}

// ---------- لوحة الشرف والشهادات ----------
async function showHall() {
  let list = [];
  try { list = await rpc('qg_game_list', { p_token: token }); } catch { return toast('ما قدرنا نجيب البطولات', 'bad'); }
  const champs = list.filter((g) => g.champ).map((g) => ({ name: g.champ.name, icon: g.champ.icon, color: g.champ.color, title: g.title, date: fmtDate(g.updated_at) }));
  if (G.tournament?.champion && !list.some((g) => g.code === G.code && g.champ)) {
    const c = T(G.tournament.champion);
    champs.unshift({ name: c.name, icon: c.icon, color: c.color, title: G.title, date: fmtDate(new Date().toISOString()) });
  }
  G.screen = { kind: 'hall', list: champs.slice(0, 8) };
  commit();
}
function certSheet() {
  const t = G.tournament;
  const places = t?.podium?.length ? t.podium.slice(0, 3) : G.history.length ? [G.history[G.history.length - 1].winner] : [];
  if (!places.length) return toast('ما فيه فائز للحين', 'bad');
  const medals = ['🥇 المركز الأول', '🥈 المركز الثاني', '🥉 المركز الثالث'];
  sheet(`<h2>📜 شهادات الفائزين</h2><p class="muted" style="font-size:13px;margin-top:0">تنفتح الشهادة في صفحة جديدة، ومنها تطبعها أو تحفظها كملف</p>
    ${places.map((id, i) => `<a class="btn wide" style="margin-bottom:8px" target="_blank" href="${base()}?cert=${G.code}&p=${i + 1}">${medals[i]}: ${esc(T(id).icon)} ${esc(T(id).name)}</a>`).join('')}
    <button class="btn ghost wide" data-close>إغلاق</button>`, (el, close) => { el.onclick = (e) => e.target.closest('[data-close]') && close(); });
}

// ---------- تصحيح النتيجة ----------
function correctionSheet() {
  let open = null;
  sheet('', (el, close) => {
    const draw = () => {
      if (!G.match) return close();
      const list = E.correctable(G);
      if (!list.length) {
        el.innerHTML = '<h2>✏️ تصحيح النتيجة</h2><p class="muted">ما فيه أسئلة انكشفت للحين في هالمباراة.</p><button class="btn ghost wide" data-close>إغلاق</button>';
        return;
      }
      if (open == null || !list.some((x) => x.key === open)) open = list[0].key;
      el.innerHTML = `<h2>✏️ تصحيح النتيجة</h2><p class="muted" style="font-size:13px;margin-top:0">اختر الحكم الصحيح لكل فريق، والنقاط تتعدل لحالها.</p>${list.map((x) => recCard(x, x.key === open)).join('')}<button class="btn ghost wide" style="margin-top:12px" data-close>تم</button>`;
    };
    draw();
    el.onclick = (e) => {
      const b = e.target.closest('[data-close],[data-open],[data-ov],[data-adjr]');
      if (!b) return;
      if (b.hasAttribute('data-close')) return close();
      if (b.dataset.open) { open = b.dataset.open; return draw(); }
      if (passive) return;
      if (b.dataset.ov) {
        const [key, t, v] = b.dataset.ov.split('|');
        if (E.overrideResult(G, key, t, v)) commit();
      } else if (b.dataset.adjr) {
        const [key, t, d] = b.dataset.adjr.split('|');
        if (E.adjustRec(G, key, t, Number(d))) commit();
      }
      draw();
    };
  });
}
function recCard({ key, rec, live }, isOpen) {
  const m = G.match;
  const title = rec.q?.text || (rec.kind === 'charades' ? `مثّلها: ${T(rec.team).name}` : '');
  const head = `<button class="btn ghost wide" style="justify-content:flex-start;text-align:start;white-space:normal" data-open="${key}">${E.ROUND_ICONS[rec.kind] || '❔'} ${live ? '<b>السؤال الحالي:</b> ' : ''}${esc(title.length > 70 ? title.slice(0, 68) + '…' : title)}</button>`;
  if (!isOpen) return `<div style="margin-top:8px">${head}</div>`;
  const teams = rec.kind === 'speed' || rec.kind === 'zoom' ? rec.teams : m.teams;
  const sign = (d) => `<b style="color:${d > 0 ? 'var(--ok)' : d < 0 ? 'var(--bad)' : 'var(--muted)'};min-width:58px;display:inline-block;text-align:center">${d > 0 ? '+' : d < 0 ? '−' : ''}${ar(Math.abs(d))}</b>`;
  const rows = teams.map((t) => {
    const d = E.recDelta(m, rec, t);
    let ctl;
    if (E.verdictKinds(rec)) {
      const v = E.verdictOf(rec, t);
      const opt = (k, lbl) => `<button data-ov="${key}|${t}|${k}" class="${v === k ? 'on' : ''}">${lbl}</button>`;
      ctl = `<div class="seg" style="flex:0 0 auto">${opt('ok', '✅')}${opt('no', '❌')}${rec.kind === 'final' ? '' : opt('none', '⚪')}</div>`;
    } else ctl = `<div class="row" style="gap:6px"><button class="btn small ghost" data-adjr="${key}|${t}|-50">−٥٠</button><button class="btn small ghost" data-adjr="${key}|${t}|50">+٥٠</button></div>`;
    return `<div class="row" style="align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--line)"><div class="grow">${chip(t)}</div>${sign(d)}${ctl}</div>`;
  }).join('');
  return `<div class="card" style="margin-top:8px;padding:12px">${head}${rec.q?.answerText ? `<div class="ans-host" style="margin:8px 0">✅ ${esc(rec.q.answerText)}</div>` : ''}${rows}${E.verdictKinds(rec) ? '<p class="muted" style="font-size:12px;margin:8px 0 0">✅ صح، ❌ خطأ، ⚪ ما جاوب</p>' : '<p class="muted" style="font-size:12px;margin:8px 0 0">عدّل النقاط يدوياً لهذي الجولة</p>'}</div>`;
}

// ---------- تصحيح جواب السؤال في البنك ----------
function fixAnswer() {
  const c = G.match?.cur;
  const f = c?.q?.id && findBankQ(c.q.id);
  if (!f) return toast('هذا السؤال ما ينفع يتعدل من هنا', 'bad');
  const qid = c.q.id;
  qEditor(f.cat, f.idx, {
    title: '❓ تصحيح السؤال',
    saveLabel: 'حفظ التصحيح',
    onSubmit: async (payload) => {
      const nq = { ...payload, id: qid };
      await guarded(() => rpc('qg_q_save', { p_token: token, p_cat: f.cat.id, p_q: nq }));
      f.cat.questions[f.idx] = { ...f.cat.questions[f.idx], ...nq };
      if (!passive && E.refreshQuestion(G, nq)) { commit(); toast('انحفظ التصحيح ✓ والنقاط تعدلت', 'ok'); }
      else toast('انحفظ في البنك ✓ ويتطبق من المرة الجاية', 'ok');
    },
  });
}

function clockHtml() {
  const t = G.tournament;
  if (!t || !t.startedAt || t.champion) return '';
  const used = (Date.now() - t.startedAt) / 60000;
  const plan = G.settings.plan;
  const done = t.matches.filter((x) => x.status === 'done').length;
  const total = t.matches.length || 1;
  const expected = plan?.total ? (plan.total * done) / total : null;
  const late = expected != null && used > expected + 5;
  return `<div class="status" style="padding:12px 16px"><div class="row between"><b>⏱ البطولة: ${fmtMins(used)}${plan?.minutes ? ` من ${fmtMins(plan.minutes)}` : ''}</b><span class="muted" style="font-size:13px">${ar(done)} من ${ar(total)} مباريات</span></div>${late ? '<div style="color:var(--warn);font-size:13px;margin-top:4px">⚠️ متأخرين عن الخطة، تقدر تختصر بزر «إنهاء الجولة»</div>' : ''}</div>`;
}

function noMatchCtl() {
  const t = G.tournament;
  const sc = G.screen?.kind;
  let out = '';
  if (sc === 'awards') {
    const s = G.screen;
    const aw = s.list[s.i];
    out += `<div class="status"><h3>🏅 الجوائز (${ar(s.i + 1)} من ${ar(s.list.length)})</h3>${aw ? `<div>${esc(aw.icon)} <b>${esc(aw.title)}</b>: ${chip(aw.team)}</div><div class="muted" style="font-size:13px">${esc(aw.value)}</div>` : ''}</div><div class="btns">${btn('awardsNext', s.i < s.list.length - 1 ? 'الجائزة التالية ←' : (t?.champion ? '🏆 منصة التتويج' : 'إنهاء'), 'primary big full')}</div>`;
    return out;
  }
  const fresh = !G.history.length && !(t && t.drawDone);
  if (fresh) out += `<div class="status"><h3>🔍 قبل البداية</h3>${readinessHtml()}<div class="row" style="gap:8px;margin-top:10px">${btn('ping', '🔊 جرّب الصوت', 'small ghost')}${btn('opening', '🎬 فقرة الافتتاح', 'small ghost')}</div></div>`;
  if (sc === 'opening') out += `<div class="status"><h3>🎬 الافتتاح شغّال على الشاشة</h3><p class="muted" style="margin:0">ينتهي بعد العد التنازلي، وبعدها ابدأ ${t ? 'القرعة' : 'المباراة'}</p></div>`;
  if (sc === 'result' && G.screen.rec) {
    const rec = G.screen.rec;
    out += `<div class="status"><h3>🏁 انتهت المباراة</h3><div>الفائز: ${chip(rec.winner)}</div></div>`;
  }
  if (G.mode === 'quick') {
    out += `<div class="status"><h3>الفرق</h3><div class="score-adj">${G.teams.map((tm) => `<div class="sa" style="--c:${tm.color}"><span>${esc(tm.icon)}</span><span class="n">${esc(tm.name)}</span>${G.settings.phones ? `<span data-online="${tm.id}"></span>` : ''}</div>`).join('')}</div></div>`;
    out += `<div class="btns">${btn('startQuick', G.history.length ? '▶️ مباراة جديدة' : '▶️ ابدأ المباراة', 'primary big full')}${sc !== 'lobby' ? btn('screen', '🏠 شاشة الانتظار', 'ghost full', 'lobby') : ''}</div>`;
    if (G.history.length) out += `<div class="status"><h3>المباريات السابقة</h3>${G.history.slice().reverse().map((h) => `<div class="muted" style="margin-top:6px">${h.teams.map((id) => `${esc(T(id).name)} ${ar(h.scores[id])}`).join('، ')} — 🏆 ${esc(T(h.winner).name)}</div>`).join('')}</div>`;
    return out;
  }
  // بطولة
  if (!t.drawDone) {
    out += `<div class="status"><h3>🎲 القرعة</h3><p class="muted" style="margin:0">${esc(E.FORMATS[t.format])}، ${ar(G.teams.length)} فرق${t.format === 'groups' ? `، ${ar(t.groupsN)} مجموعات` : ''}</p></div>
      <div class="status"><h3>الفرق</h3><div class="score-adj">${G.teams.map((tm) => `<div class="sa" style="--c:${tm.color}"><span>${esc(tm.icon)}</span><span class="n">${esc(tm.name)}</span>${G.settings.phones ? `<span data-online="${tm.id}"></span>` : ''}</div>`).join('')}</div></div>
      <div class="btns">${btn('draw', '🎲 ابدأ القرعة', 'primary big full')}</div>`;
    return out;
  }
  if (t.drawn < t.drawOrder.length) {
    out += `<div class="status"><h3>🎲 القرعة جارية</h3><p style="margin:0">تم سحب ${ar(t.drawn)} من ${ar(t.drawOrder.length)}</p></div>
      <div class="btns">${btn('drawOne', '🎯 اسحب التالي', 'primary big')}${btn('drawAll', '⏩ اسحب الكل', 'big')}</div>`;
    return out;
  }
  if (t.champion) {
    out += `<div class="status"><h3>🏆 انتهت البطولة</h3><div>البطل: ${chip(t.champion)}</div></div>
      <div class="btns">${btn('screen', '🏆 منصة التتويج', 'primary big full', 'podium')}${btn('screen', t.format === 'league' ? '📊 الترتيب' : '🗺️ الشجرة', 'ghost', t.format === 'league' ? 'standings' : 'bracket')}${btn('screen', '📊 الترتيب', 'ghost', 'standings')}</div>`;
    return out;
  }
  const pend = t.matches.filter((x) => x.status === 'pending' && (x.teams ? x.teams.length > 1 : x.a && x.b));
  const vsHtml = (x) => (x.teams ? `<div class="row" style="flex-wrap:wrap;gap:4px">${x.teams.map(chip).join('')}</div>` : `<div class="row">${chip(x.a)}<span class="vs">ضد</span>${chip(x.b)}</div>`);
  const nxt = pend[0];
  out += `<div class="status"><h3>المباراة القادمة</h3>${nxt ? `${vsHtml(nxt)}<div class="muted" style="margin-top:6px">${esc(E.matchLabel(G, nxt))}${nxt.teams ? `، يتأهل أول ${ar(t.advance)}` : ''}</div>` : '<p class="muted">ما فيه مباراة جاهزة</p>'}</div>
    <div class="btns">${nxt ? btn('startT', '▶️ ابدأ المباراة', 'primary big full', nxt.id) : ''}${btn('screen', t.format === 'league' ? '📊 جدول الدوري' : '🗺️ الشجرة', 'ghost', t.format === 'league' ? 'standings' : 'bracket')}${btn('screen', '📊 الترتيب', 'ghost', 'standings')}</div>`;
  if (pend.length > 1) out += `<div class="status"><h3>مباريات جاهزة أخرى</h3>${pend.slice(1, 8).map((x) => `<div class="row between" style="margin-top:8px">${vsHtml(x)}${btn('startT', 'ابدأ', 'small', x.id)}</div>`).join('')}</div>`;
  return out;
}

function scoresCtl(m) {
  return `<details class="status"><summary style="cursor:pointer;font-weight:800">✏️ تعديل النقاط يدوياً</summary><div class="score-adj" style="margin-top:10px">${m.teams.map((id) => { const t = T(id); return `<div class="sa" style="--c:${t.color}"><span>${esc(t.icon)}</span><span class="n">${esc(t.name)}</span>${btn('adj', '−١٠٠', 'small ghost', id + '|-100')}<span class="s">${ar(m.scores[id])}</span>${btn('adj', '+١٠٠', 'small ghost', id + '|100')}</div>`; }).join('')}</div></details>`;
}

function lifeCtl(m, c) {
  if (c.kind !== 'board' || c.state !== 'answer' || c.surprise === 'all') return '';
  const items = [];
  for (const id of m.teams) for (const k of Object.keys(E.LIFELINES)) if (E.canUseLife(G, id, k)) items.push(btn('life', `${E.LIFELINES[k].icon} ${esc(T(id).name)}: ${E.LIFELINES[k].name}`, 'small ghost', id + '|' + k));
  return items.length ? `<details class="status"><summary style="cursor:pointer;font-weight:800">🧰 وسائل المساعدة (نيابة عن الفريق)</summary><div class="row" style="margin-top:10px">${items.join('')}</div></details>` : '';
}

function subsCtl(m, c) {
  const entries = Object.entries(c.subs || {});
  if (!entries.length) return '';
  return `<div class="subs-list">${entries.map(([id, s]) => {
    let a = s.a;
    if (c.q?.choices && a != null && typeof a !== 'object') a = c.q.choices[Number(a)];
    if (Array.isArray(a) && c.q?.items) a = a.map((i) => c.q.items[i]).join(' ← ');
    return `<div class="sub">${chip(id)}<span class="a">📱 ${esc(a)}</span></div>`;
  }).join('')}</div>`;
}

function matchCtl(m) {
  const r = m.rounds[m.ri];
  const c = m.cur;
  let main = '';
  const head = `<div class="row between"><b style="color:var(--gold2)">${E.ROUND_NAMES[r]}</b><span class="muted" style="font-size:13px">الجولة ${ar(m.ri + 1)} من ${ar(m.rounds.length)}</span></div>`;

  if (m.stage === 'intro') {
    main = `<div class="status">${head}<p>${E.ROUND_DESC[r]}</p></div><div class="btns">${btn('begin', '▶️ ابدأ الجولة', 'primary big full')}${btn('skipRound', 'تخطي الجولة', 'ghost full')}</div>`;
  } else if (m.stage === 'done') {
    const tie = E.needsTiebreak(m);
    main = `<div class="status"><h3>${tie ? '⚖️ تعادل في الصدارة' : '🏁 انتهت الجولات'}</h3>${E.ranking(m).map((id) => `<div class="row between" style="margin-top:6px">${chip(id)}<b>${ar(m.scores[id])}</b></div>`).join('')}</div>
      <div class="btns">${tie ? btn('tiebreak', '⚡ سؤال الحسم', 'primary big full') : ''}${btn('finish', tie ? 'إنهاء بدون حسم' : '🏆 اعرض النتيجة', tie ? 'ghost full' : 'primary big full')}</div>`;
  } else if (m.stage === 'roundEnd' && (!c || c.kind === 'final')) {
    main = `<div class="status">${head}<h3>انتهت الجولة</h3></div><div class="btns">${btn('nextRound', m.ri < m.rounds.length - 1 ? '⏭ الجولة التالية: ' + E.ROUND_NAMES[m.rounds[m.ri + 1]] : '🏁 إنهاء المباراة', 'primary big full')}</div>`;
  } else if (!c && r === 'board') {
    const tt = E.turnTeam(m);
    const wheel = E.S(G).wheel;
    const sp = wheel && m.spin && m.spin.turn === tt ? m.spin : null;
    const spinning = sp && !E.spinDone(m);
    let wheelHtml = '';
    if (wheel && !sp) wheelHtml = `<div class="btns" style="margin:8px 0">${btn('spin', '🎡 دوّر العجلة', 'primary full')}</div><p class="muted" style="font-size:13px;margin:0">${G.settings.phones ? 'أو الفريق يدوّرها من جواله' : ''}</p>`;
    else if (spinning) wheelHtml = '<p>🎡 العجلة تدور...</p>';
    else if (sp) wheelHtml = `<p>🎡 النتيجة: <b>${sp.res.type === 'cat' ? esc(sp.res.icon + ' ' + sp.res.name) : esc(wheelResText(sp.res))}</b></p>${sp.res.type === 'lose' ? `<div class="btns">${btn('wheelLose', 'الدور للفريق التالي ←', 'primary full')}</div>` : ''}`;
    const canPick = !wheel || (sp && !spinning && sp.res.type !== 'lose');
    const onlyCi = sp && sp.res.type === 'cat' ? sp.res.ci : null;
    main = `<div class="status">${head}<div style="margin:8px 0">الدور: ${chip(tt)} <span class="muted" style="font-size:13px">${G.settings.phones ? '(يقدر يختار من جواله)' : ''}</span></div>${wheelHtml}
      ${canPick ? `<div class="host-board" style="grid-template-columns:repeat(${m.board.cols.length},1fr)">${m.board.cols.map((col, ci) => `<div class="hb-col"><div class="hb-head">${esc(col.icon)}<br>${esc(col.name)}</div>${col.cells.map((cell, ri) => `<button class="${cell.used ? 'used' : ''} ${cell.s ? 'sur' : ''} ${onlyCi != null && onlyCi !== ci ? 'dim' : ''}" data-a="pick" data-x="${ci}|${ri}">${ar(cell.v)}</button>`).join('')}</div>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:10px"><span class="muted" style="font-size:13px">غيّر الدور:</span>${m.teams.map((id, i) => (id === tt ? '' : btn('setTurn', esc(T(id).name), 'small ghost', i))).join('')}</div></div>
      <div class="btns">${btn('endRound', 'إنهاء الجولة الحين', 'ghost full')}</div>`;
  } else if (!c && r === 'speed') {
    main = `<div class="status">${head}<p>باقي ${ar(m.speed.left)} أسئلة</p></div><div class="btns">${btn('speedShow', '⚡ اعرض السؤال', 'primary big full')}${btn('endRound', 'إنهاء الجولة', 'ghost full')}</div>`;
  } else if (!c && r === 'zoom') {
    main = `<div class="status">${head}<p>باقي ${ar(m.zoom.left)} صور</p></div><div class="btns">${btn('zoomShow', '🔍 اعرض الصورة', 'primary big full')}${btn('endRound', 'إنهاء الجولة', 'ghost full')}</div>`;
  } else if (!c && r === 'order') {
    main = `<div class="status">${head}<p>باقي ${ar(m.ord.left)} أسئلة</p></div><div class="btns">${btn('orderShow', '🔢 اعرض سؤال الترتيب', 'primary big full')}${btn('endRound', 'إنهاء الجولة', 'ghost full')}</div>`;
  } else if (!c && r === 'closest') {
    main = `<div class="status">${head}<p>باقي ${ar(m.cl.left)} أسئلة</p></div><div class="btns">${btn('closestShow', '🧮 اعرض سؤال الأرقام', 'primary big full')}${btn('endRound', 'إنهاء الجولة', 'ghost full')}</div>`;
  } else if (!c && r === 'charades') {
    const nextT = m.ch.order[m.ch.ti];
    main = `<div class="status">${head}<p>الدور الجاي: ${chip(nextT)}</p></div><div class="btns">${btn('chReady', '🎭 جهّز الفريق', 'primary big full')}${btn('endRound', 'إنهاء الجولة', 'ghost full')}</div>`;
  } else if (c?.kind === 'charades') {
    main = charadesCtl(m, c, head);
  } else if (c?.kind === 'zoom') {
    main = speedCtl(m, c, head);
  } else if (c?.kind === 'order') {
    main = orderCtl(m, c, head);
  } else if (c?.kind === 'closest') {
    main = closestCtl(m, c, head);
  } else if (c?.state === 'surprise') {
    const s = E.SURPRISES[c.surprise];
    main = `<div class="status">${head}<h3>${s.icon} ${s.name}</h3><p>${s.desc}</p><div>الفريق: ${chip(c.queue[0] || E.turnTeam(m))}</div></div><div class="btns">${btn('contSurprise', 'متابعة ←', 'primary big full')}</div>`;
  } else if (c?.kind === 'board') {
    main = boardQCtl(m, c, head);
  } else if (c?.kind === 'speed') {
    main = speedCtl(m, c, head);
  } else if (c?.kind === 'final') {
    main = finalCtl(m, c, head);
  }
  return main + scoresCtl(m) + `<div class="btns">${btn('abandon', '✖ إلغاء المباراة', 'ghost small full')}</div>`;
}

function charadesCtl(m, c, head) {
  if (c.state === 'ready') return `<div class="status">${head}<h3>🎭 دور ${esc(T(c.team).name)}</h3><p class="muted">الفريق يختار الممثل، وياخذ جوال الفريق. يقدرون يبدون من الجوال أو من هنا.</p></div><div class="btns">${btn('chStart', '▶ ابدأ الوقت', 'primary big full')}</div>`;
  if (c.state === 'reveal') return `<div class="status">${head}<h3>${esc(T(c.team).name)}: +${ar(c.got.length * 100)}</h3><div>${c.got.map((w) => `✅ ${esc(w)}`).join('، ') || '—'}</div><div class="muted">${c.skipped.map((w) => `⏭ ${esc(w)}`).join('، ')}</div></div><div class="btns">${btn('next', 'التالي ←', 'primary big full')}</div>`;
  const left = (G.settings.charadesSkips ?? 3) - c.skipped.length;
  return `<div class="status">${head}<div>يمثّل: ${chip(c.team)}</div><div class="ans-host" style="font-size:26px;text-align:center">${esc(c.word)}<div class="muted" style="font-size:13px;font-weight:400">${esc(c.wordCat)}</div></div><div style="margin-top:10px">${hostTimer(c)}</div><p class="muted">صح: ${ar(c.got.length)}</p></div>
    <div class="btns">${btn('chHit', '✓ خمّنوها', 'ok big', '1')}${btn('chHit', `تخطي (${ar(left)})`, 'big', '0')}${btn('revealNow', 'إنهاء دور الفريق', 'ghost full')}</div>`;
}

function closestCtl(m, c, head) {
  const q = c.q;
  const nf = (n) => Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
  if (c.state === 'reveal') {
    const rows = m.teams.map((id) => ({ id, a: c.subs[id]?.a, d: c.subs[id] ? Math.abs(c.subs[id].a - q.answer) : Infinity })).sort((a, b) => a.d - b.d);
    return `<div class="status">${head}<div class="q-host">${esc(q.text)}</div><div class="ans-host">✅ ${esc(q.answerText)}</div>${rows.map((r) => `<div class="row between" style="margin-top:6px">${chip(r.id)}<span>${r.a != null ? nf(r.a) : '—'}</span><b>${(c.winners || []).includes(r.id) ? '+' + ar(c.pts[r.id]) : ''}</b></div>`).join('')}</div><div class="btns">${btn('next', 'التالي ←', 'primary big full')}</div>`;
  }
  return `<div class="status">${head}<div class="q-host">${esc(q.text)}</div><div class="ans-host">✅ ${esc(q.answerText)}</div><div style="margin-top:10px">${hostTimer(c)}</div></div>
    <div class="status"><h3>التخمينات</h3><p class="muted" style="font-size:13px;margin:0 0 6px">الفرق تكتب من جوالاتها، أو اكتب أنت الرقم اللي قالوه</p>${m.teams.map((id) => `<div class="row" style="margin-top:8px;align-items:center;gap:8px"><div class="grow">${chip(id)}</div>${c.subs[id] ? `<b>${nf(c.subs[id].a)}</b>` : '<span class="muted">…</span>'}<input type="text" inputmode="decimal" id="cl_${id}" placeholder="رقم" style="width:96px">${btn('clset', 'سجّل', 'small ghost', id)}</div>`).join('')}</div>
    <div class="btns">${btn('revealNow', 'اكشف الجواب واحسب النقاط', 'primary big full')}</div>`;
}
function orderCtl(m, c, head) {
  const q = c.q;
  if (c.state === 'reveal') {
    const n = q.items.length;
    return `<div class="status">${head}${questionHost(c)}${m.teams.map((id) => `<div class="row between" style="margin-top:6px">${chip(id)}<span>${ar(c.cp[id] || 0)}/${ar(n)}${c.fastest === id ? ' ⚡' : ''}</span><b>+${ar(c.pts[id] || 0)}</b></div>`).join('')}</div><div class="btns">${btn('next', 'التالي ←', 'primary big full')}</div>`;
  }
  return `<div class="status">${head}${questionHost(c)}<div style="margin-top:10px">${hostTimer(c)}</div></div>
    <div class="status"><h3>الفرق</h3>${m.teams.map((id) => `<div class="row between" style="margin-top:8px">${chip(id)}${c.subs[id] ? '<span class="muted">📱 رتّب</span>' : `<span>${btn('ordMark', '✅ صح كامل', 'small ghost', id + '|1')}${btn('ordMark', '❌', 'small ghost', id + '|0')}</span>`}</div>`).join('')}</div>
    <div class="btns">${btn('revealNow', 'إنهاء واحسب النقاط', 'primary big full')}</div>`;
}

function boardQCtl(m, c, head) {
  if (c.state === 'reveal') {
    return `<div class="status">${head}${c.gift ? `<h3>🎁 هدية لـ ${esc(T(c.queue[0]).name)}: +${ar(c.value)}</h3>` : questionHost(c)}<div style="margin-top:10px">${c.won ? `✅ ${chip(c.won.team)} +${ar(c.won.pts)}` : c.surprise === 'all' ? m.teams.map((id) => `${chip(id)} ${c.result[id] ? '✅' : '❌'}`).join(' ') : c.gift ? '' : '❌ ما أحد جاوب صح'}</div>${subsCtl(m, c)}</div>
      <div class="btns">${btn('next', 'التالي ←', 'primary big full')}</div>`;
  }
  if (c.surprise === 'all') {
    return `<div class="status">${head}${questionHost(c)}${hostTimer(c)}</div>
      <div class="status"><h3>📣 إجابات الفرق</h3>${m.teams.map((id) => {
        const s = c.subs[id];
        let a = s ? s.a : null;
        if (a != null && c.q.choices) a = c.q.choices[Number(a)];
        if (Array.isArray(a) && c.q.items) a = a.map((i) => c.q.items[i]).join(' ← ');
        const r = c.result[id];
        return `<div class="row between" style="margin-top:8px">${chip(id)}<span class="grow" style="padding:0 8px">${a != null ? '📱 ' + esc(a) : '<span class="muted">—</span>'}</span>${btn('allJudge', '✅', 'small ' + (r === true ? 'ok' : 'ghost'), id + '|1')}${btn('allJudge', '❌', 'small ' + (r === false ? 'bad' : 'ghost'), id + '|0')}</div>`;
      }).join('')}</div>
      <div class="btns">${btn('finishAll', 'اكشف واحسب النقاط', 'primary big full')}</div>`;
  }
  const active = c.queue[c.ai];
  const q = c.q;
  let judgeBtns = '';
  if ((q.type === 'mc' && !c.hideChoices) || q.type === 'tf') {
    judgeBtns = `<p class="muted" style="margin:4px 0">اضغط الخيار اللي قاله الفريق:</p><div class="host-choices">${q.choices.map((ch, i) => (c.removed.includes(i) ? '' : `<button class="btn ${i === q.correct ? 'is-correct' : ''}" data-a="choose" data-x="${i}">${['أ', 'ب', 'ج', 'د', 'هـ', 'و'][i]}. ${esc(ch)}</button>`)).join('')}</div>`;
  }
  return `<div class="status">${head}<div style="margin-bottom:8px">${c.ai > 0 ? (active === c.stealBy ? '🕵️ سرقة: ' : '↪️ محوّل إلى: ') : 'يجاوب: '}${chip(active)}</div>${questionHost(c)}<div style="margin-top:10px">${hostTimer(c)}</div>${subsCtl(m, c)}</div>
    <div class="btns">${btn('judge', '✅ صح', 'ok big', '1')}${btn('judge', '❌ خطأ', 'bad big', '0')}</div>
    ${showChoicesBtn(c)}
    ${judgeBtns ? `<div class="status">${judgeBtns}</div>` : ''}
    <div class="btns">${btn('revealNow', 'اكشف الإجابة بدون نقاط', 'ghost full')}</div>${lifeCtl(m, c)}`;
}

function speedCtl(m, c, head) {
  const q = c.q;
  if (c.state === 'reveal') {
    return `<div class="status">${head}${questionHost(c)}<div style="margin-top:10px">${c.won ? `✅ ${chip(c.won.team)} ${c.tiebreak ? 'فاز بالحسم' : '+' + ar(c.won.pts)}` : '❌ ما أحد جاوب صح'}</div></div><div class="btns">${btn('next', 'التالي ←', 'primary big full')}</div>`;
  }
  if (c.state === 'buzz') {
    const can = c.teams.filter((id) => !c.locked.includes(id) && !c.order.includes(id));
    return `<div class="status">${head}${c.tiebreak ? '<h3>⚖️ سؤال الحسم</h3>' : ''}${questionHost(c)}<p class="muted">الأزرار مفتوحة. إذا ضغط فريق بدون جوال اختره هنا:</p><div class="row">${can.map((id) => btn('hostBuzz', `⚡ ${esc(T(id).name)}`, 'small', id)).join('')}</div></div>
      ${showChoicesBtn(c)}<div class="btns">${btn('revealNow', 'اكشف الإجابة', 'ghost full')}</div>`;
  }
  let judgeBtns = '';
  if ((q.type === 'mc' && !c.hideChoices) || q.type === 'tf') judgeBtns = `<div class="status"><div class="host-choices">${q.choices.map((ch, i) => `<button class="btn ${i === q.correct ? 'is-correct' : ''}" data-a="choose" data-x="${i}">${['أ', 'ب', 'ج', 'د'][i]}. ${esc(ch)}</button>`).join('')}</div></div>`;
  return `<div class="status">${head}<div style="margin-bottom:8px">أسرع فريق: ${chip(c.active)}</div>${questionHost(c)}<div style="margin-top:10px">${hostTimer(c)}</div>${subsCtl(m, c)}</div>
    <div class="btns">${btn('judge', '✅ صح', 'ok big', '1')}${btn('judge', '❌ خطأ', 'bad big', '0')}</div>${showChoicesBtn(c)}${judgeBtns}`;
}

function finalCtl(m, c, head) {
  if (c.state === 'bet') {
    return `<div class="status">${head}<p>الفئة: <b>${esc(c.q.catIcon)} ${esc(c.q.catName)}</b></p><p class="muted" style="font-size:13px">الفرق تحدد رهانها من الجوال، أو حدده أنت هنا:</p>
      <div class="score-adj">${m.teams.map((id) => { const t = T(id); const b = c.bets[id]; return `<div class="sa" style="--c:${t.color}"><span class="n">${esc(t.name)} <small class="muted">(الحد ${ar(E.maxBet(G, id))})</small></span>${btn('betAdj', '−', 'small ghost', id + '|-100')}<span class="s">${b == null ? '—' : ar(b)}</span>${btn('betAdj', '+', 'small ghost', id + '|100')}${btn('betAdj', 'الكل', 'small ghost', id + '|all')}</div>`; }).join('')}</div></div>
      <div class="status">${questionHost(c)}</div>
      <div class="btns">${btn('finalShow', '📣 اعرض السؤال', 'primary big full')}</div>`;
  }
  if (c.state === 'answer') {
    return `<div class="status">${head}${questionHost(c)}<div style="margin-top:10px">${hostTimer(c)}</div><p class="muted">وصلت ${ar(Object.keys(c.subs).length)} من ${ar(m.teams.length)} إجابات</p>${subsCtl(m, c)}</div>
      <div class="btns">${btn('finalLock', '🔒 أوقف الإجابات وراجع', 'primary big full')}</div>`;
  }
  if (c.state === 'judge') {
    return `<div class="status">${head}${questionHost(c)}</div><div class="status"><h3>احكم على كل فريق</h3>${m.teams.map((id) => {
      const s = c.subs[id];
      let a = s ? s.a : null;
      if (a != null && c.q.choices) a = c.q.choices[Number(a)];
      const r = c.result[id];
      return `<div class="row between" style="margin-top:8px">${chip(id)}<span class="grow" style="padding:0 8px">${a != null ? esc(a) : '<span class="muted">ما جاوب</span>'} <small class="muted">(رهان ${ar(c.bets[id] || 0)})</small></span>${btn('finalJudge', '✅', 'small ' + (r === true ? 'ok' : 'ghost'), id + '|1')}${btn('finalJudge', '❌', 'small ' + (r === false ? 'bad' : 'ghost'), id + '|0')}</div>`;
    }).join('')}</div><div class="btns">${btn('finalReveal', '🎉 اكشف النتائج', 'primary big full')}</div>`;
  }
  return `<div class="status">${head}${questionHost(c)}</div><div class="btns">${btn('nextRound', m.ri < m.rounds.length - 1 ? '⏭ الجولة التالية' : '🏁 إنهاء المباراة', 'primary big full')}</div>`;
}

let drawTimer = null;
function onCtlClick(e) {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a;
  if (a === 'claim') return claimControl();
  if (passive) return;
  const x = b.dataset.x;
  const m = G.match;
  const [x1, x2] = (x || '').split('|');
  if (a === 'undo') return undo();
  if (a === 'polls') return pollsSheet();
  if (a === 'ping') { G.ping = Date.now(); commit({ noUndo: true }); return toast('🔊 أرسلنا صوت للشاشة', 'ok'); }
  if (a === 'pollClose') { P.setPollState(G, G.screen.run, 'closed'); return commit(); }
  if (a === 'pollReveal') { P.setPollState(G, G.screen.run, 'revealed'); return commit(); }
  if (a === 'pollReopen') { P.setPollState(G, G.screen.run, 'open'); return commit(); }
  if (a === 'pollBack') { P.pollBack(G); return commit(); }
  if (a === 'hall') return showHall();
  if (a === 'certs') return certSheet();
  if (a === 'opening') { G.screen = { kind: 'opening', at: Date.now() }; return commit(); }
  if (a === 'awards') {
    const list = E.computeAwards(G);
    if (!list.length) return toast('ما فيه إحصائيات كافية للحين', 'bad');
    G.screen = { kind: 'awards', i: 0, list };
    return commit();
  }
  if (a === 'awardsNext') {
    const sc = G.screen;
    if (sc?.kind !== 'awards') return;
    if (sc.i < sc.list.length - 1) G.screen = { ...sc, i: sc.i + 1 };
    else { G.awardsShown = true; G.screen = G.tournament?.champion ? { kind: 'podium' } : { kind: 'lobby' }; }
    return commit();
  }
  if (a === 'showChoices') { if (E.showChoices(G)) commit(); return; }
  if (a === 'clset') {
    const v = $('#cl_' + b.dataset.x)?.value;
    if (!E.closestSet(G, b.dataset.x, v)) return toast('اكتب رقم صحيح', 'bad');
    return commit();
  }
  if (a === 'closestShow') { if (!E.closestShow(G)) return; return commit(); }
  if (a === 'fixRes') return correctionSheet();
  if (a === 'fixAns') return fixAnswer();
  switch (a) {
    case 'startQuick': E.startMatch(G, bank, G.teams.map((t) => t.id)); break;
    case 'screen': G.screen = { kind: x }; break;
    case 'draw': E.doDraw(G); break;
    case 'drawOne': E.drawRevealMore(G, 1); break;
    case 'drawAll':
      clearInterval(drawTimer);
      drawTimer = setInterval(() => {
        const t = G.tournament;
        if (t.drawn >= t.drawOrder.length) { clearInterval(drawTimer); return; }
        E.drawRevealMore(G, 1);
        commit();
      }, 1100);
      return;
    case 'startT': if (!E.startTournamentMatch(G, bank, x)) toast('ما قدرنا نبدأ المباراة', 'bad'); break;
    case 'begin': E.beginRound(G); break;
    case 'skipRound': E.nextRound(G, bank); break;
    case 'endRound': if (!confirm('إنهاء هذه الجولة؟')) return; E.endRoundEarly(G, bank); break;
    case 'nextRound': E.nextRound(G, bank); break;
    case 'pick': if (!E.pickCell(G, bank, Number(x1), Number(x2))) return toast('ما فيه أسئلة كافية في هذه الفئة', 'bad'); break;
    case 'setTurn': m.turn = Number(x); break;
    case 'contSurprise': E.continueSurprise(G); break;
    case 'judge': E.judge(G, x === '1'); break;
    case 'choose': E.hostChoose(G, Number(x)); break;
    case 'revealNow': E.revealNow(G); break;
    case 'next': E.nextAfterReveal(G); break;
    case 'pause': E.timerPause(G); break;
    case 'resume': E.timerResume(G); break;
    case 'addTime': E.timerAdd(G, 10); break;
    case 'life': E.useLife(G, x1, x2); break;
    case 'allJudge': E.judgeAllTeam(G, x1, x2 === '1'); break;
    case 'finishAll': E.finishAll(G); break;
    case 'speedShow': if (!E.speedShow(G, bank)) return toast('ما فيه أسئلة', 'bad'); break;
    case 'zoomShow': if (!E.zoomShow(G, bank)) return toast('ما فيه صور', 'bad'); break;
    case 'orderShow': if (!E.orderShow(G, bank)) return toast('ما فيه أسئلة ترتيب في الفئات المختارة', 'bad'); break;
    case 'ordMark': E.orderMark(G, x1, x2 === '1'); break;
    case 'chReady': E.charadesReady(G); break;
    case 'chStart': E.charadesStart(G); break;
    case 'chHit': if (!E.charadesHit(G, null, x === '1')) return toast('خلصت مرات التخطي', 'bad'); break;
    case 'spin': E.spinWheel(G, null); break;
    case 'wheelLose': E.wheelLose(G); break;
    case 'hostBuzz': E.buzz(G, x); break;
    case 'betAdj': {
      const cur = m.cur;
      const v = x2 === 'all' ? E.maxBet(G, x1) : (cur.bets[x1] || 0) + Number(x2);
      E.setBet(G, x1, v);
      break;
    }
    case 'finalShow': E.finalShow(G); break;
    case 'finalLock': E.finalLock(G); break;
    case 'finalJudge': E.finalJudge(G, x1, x2 === '1'); break;
    case 'finalReveal': if (Object.values(m.cur.result).length < m.teams.length && !confirm('فيه فرق ما حكمت عليها، تعتبر إجابتها خطأ. متابعة؟')) return; E.finalReveal(G); break;
    case 'tiebreak': E.startTiebreak(G, bank); break;
    case 'finish': E.finishMatch(G); break;
    case 'abandon': if (!confirm('إلغاء المباراة الحالية؟ ما راح تنحسب نتيجتها')) return; E.abandonMatch(G); break;
    case 'adj': E.adjustScore(G, x1, Number(x2)); break;
    default: return;
  }
  commit();
}

// ---------- النوافذ ----------
function linksSheet() {
  const c = G.code;
  const teamLinks = G.teams.map((t) => ({ t, url: links.team(c, t.id) }));
  const allMsg = `${G.title}\n\n📺 شاشة العرض:\n${links.display(c)}\n\n${teamLinks.map(({ t, url }) => `${t.icon} ${t.name}:\n${url}`).join('\n\n')}`;
  const card = (title, url, msg, qr) => `<div class="link-card"><div class="row" style="gap:12px;align-items:center">${qr ? `<div class="qr-mini">${qrSvg(url, { size: 132 })}</div>` : ''}<div class="grow" style="min-width:0"><div class="lt">${title}</div><div class="url">${esc(url)}</div></div></div><div class="row"><button class="btn small ghost grow" data-copy="${esc(url)}">📋 نسخ</button><a class="btn small wa grow" target="_blank" href="https://wa.me/?text=${encodeURIComponent(msg)}">واتساب</a></div></div>`;
  sheet(`<h2>🔗 الروابط</h2>
    ${card('📺 شاشة العرض (التلفزيون)', links.display(c), `${G.title}\nشاشة العرض:\n${links.display(c)}`)}
    ${card('🎙️ المقدّم (لجهاز ثاني)', links.host(c), `رابط المقدّم:\n${links.host(c)}`)}
    <h3 style="margin:18px 0 10px">روابط الفرق — جوال واحد لكل فريق</h3>
    <p class="muted" style="font-size:13px;margin:-4px 0 10px">أو خلهم يمسحون الرمز من شاشة التلفزيون وهي على شاشة الانتظار</p>
    ${teamLinks.map(({ t, url }) => card(`<span style="font-size:22px">${esc(t.icon)}</span> ${esc(t.name)} <span data-online="${t.id}"></span>`, url, `${G.title}\nرابط فريق ${t.icon} ${t.name}:\n${url}`, true)).join('')}
    <a class="btn wa wide" target="_blank" href="https://wa.me/?text=${encodeURIComponent(allMsg)}">إرسال كل الروابط في رسالة وحدة</a>
    <button class="btn ghost wide" style="margin-top:10px" id="closeS">إغلاق</button>`, (el, close) => {
    updateOnline();
    el.onclick = (e) => {
      const cp = e.target.closest('[data-copy]');
      if (cp) copyText(cp.dataset.copy);
      if (e.target.id === 'closeS') close();
    };
  });
}

function settingsSheet() {
  const s = clone(G.settings);
  const tour = !!G.tournament;
  if (tour && !s.stages) s.stages = planTournament({ n: G.teams.length, minutes: 0, games: GAME_KEYS, base: s, nCats: G.categories.length, structure: { format: G.tournament.format, groupsN: G.tournament.groupsN, advance: G.tournament.advance } }).stages;
  let tab = 'group';
  let title = G.title;
  sheet(`<h2>⚙️ الإعدادات</h2><label class="f" style="margin-top:0">اسم المسابقة</label><input type="text" id="gt" value="${esc(title)}">
    ${tour ? '<div class="card" style="margin-top:14px" id="stBox"></div><p class="muted" style="font-size:13px">تغيير الألعاب يطبق من المباراة الجاية</p>' : ''}
    <div id="sb">${settingsForm(s, { tournament: tour })}</div>
    ${tour ? '' : '<p class="muted" style="font-size:13px">تغيير الجولات واللوحة يطبق على المباراة القادمة</p>'}
    <label class="f">الفئات</label><div id="gcats">${catPicker(G.categories, { counts: false })}</div>
    <div class="row" style="margin-top:18px"><button class="btn primary grow" id="saveS">حفظ</button><button class="btn ghost" id="cancelS">إلغاء</button></div>`, (el, close) => {
    bindSettings($('#sb', el), s, { tournament: tour });
    if (tour) {
      const box = $('#stBox', el);
      const draw = () => { box.innerHTML = stageEditor(s.stages, tab); bindStageEditor(box, s.stages, () => tab, (t) => (tab = t), draw); };
      stageEditor.open = true;
      draw();
    }
    $('#gt', el).oninput = (e) => (title = e.target.value);
    let cats = G.categories.slice();
    $$('[data-cat]', el).forEach((cb) => (cb.onchange = () => {
      cats = cb.checked ? [...cats, cb.dataset.cat] : cats.filter((x) => x !== cb.dataset.cat);
      cb.parentElement.classList.toggle('on', cb.checked);
    }));
    $('#cancelS', el).onclick = close;
    $('#saveS', el).onclick = () => {
      if (!cats.length) return toast('اختر فئة وحدة على الأقل', 'bad');
      if (tour) for (const k of ['group', 'ko', 'final']) if (!Object.values(s.stages[k].rounds).some(Boolean)) return toast(`اختر لعبة وحدة على الأقل في ${STAGE_NAMES[k]}`, 'bad');
      G.settings = s;
      if (G.match?.cfg) G.match.cfg.wheelCfg = clone(s.wheelCfg || defaultWheel());
      G.title = title.trim() || G.title;
      G.categories = cats;
      close();
      commit();
      $('.topbar h1').textContent = G.title;
    };
  });
}

function screensSheet() {
  const t = G.tournament;
  const opts = [['lobby', '🏠 شاشة الانتظار']];
  if (G.match) opts.unshift(['match', '🎮 المباراة الحالية']);
  if (t?.drawDone) {
    if (t.format !== 'league') opts.push(['bracket', t.format === 'groups' && !t.koBuilt ? '📊 المجموعات' : '🗺️ شجرة البطولة']);
    opts.push(['standings', '📊 الترتيب']);
    opts.push(['draw', '🎲 نتيجة القرعة']);
    if (t.champion) opts.push(['podium', '🏆 منصة التتويج']);
  }
  if (G.history.length) opts.push(['result', '🏁 نتيجة آخر مباراة']);
  sheet(`<h2>📺 ماذا تعرض الشاشة؟</h2>${opts.map(([k, v]) => `<button class="btn wide ${G.screen?.kind === k ? 'primary' : 'ghost'}" style="margin-bottom:8px" data-k="${k}">${v}</button>`).join('')}
    <label class="switch" style="margin-top:10px"><span>معاينة الشاشة هنا</span><input type="checkbox" id="pv" ${showPreview ? 'checked' : ''}></label>`, (el, close) => {
    $('#pv', el).onchange = (e) => {
      showPreview = e.target.checked;
      localStorage.setItem('qg_preview', showPreview ? '1' : '0');
      $('#previewBox').classList.toggle('hidden', !showPreview);
      renderCtl();
    };
    el.onclick = (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      const k = b.dataset.k;
      G.screen = k === 'result' ? { kind: 'result', rec: G.history[G.history.length - 1] } : { kind: k };
      close();
      commit();
    };
  });
}
