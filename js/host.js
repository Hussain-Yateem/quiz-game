// تطبيق المقدّم: الدخول، بنك الأسئلة، إنشاء المسابقات، ولوحة التحكم
import { $, $$, esc, ar, uid, clone, debounce, toast, copyText, arabicErr, TEAM_COLORS, TEAM_ICONS, CAT_ICONS, shuffle } from './util.js';
import { rpc, joinRoom } from './net.js';
import { defaultBank } from './questions.js';
import * as E from './engine.js';
import { renderStage, tickTimers, viewKey } from './render.js';

const LS_TOKEN = 'qg_token';
const LS_USER = 'qg_user';
let token = localStorage.getItem(LS_TOKEN);
let root;

const base = () => location.origin + location.pathname;
const links = {
  display: (c) => `${base()}?d=${c}`,
  team: (c, id) => `${base()}?t=${c}&k=${id}`,
  host: (c) => `${base()}?h=${c}`,
};

export async function hostApp(el, params) {
  root = el;
  if (!token) return homeView(params);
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
    const m = arabicErr(e);
    toast(m, 'bad');
    if (String(e?.message).includes('auth')) setTimeout(logout, 1500);
    throw e;
  }
}

// ======================= الصفحة الرئيسية والدخول =======================
function homeView(params) {
  root.innerHTML = `
  <div class="app">
    <div class="hero"><div class="logo">🏆</div><h1>تحدي الفرق</h1><p>مسابقات جماعية بين الفرق</p></div>
    <div class="card stack" style="margin-top:20px">
      <h2 style="margin:0">دخول برمز المسابقة</h2>
      <p class="muted" style="margin:0">للمشاركين وشاشة العرض</p>
      <input type="text" id="joinCode" placeholder="مثال: ABC123" dir="ltr" style="text-transform:uppercase;text-align:center;font-size:22px;letter-spacing:4px" maxlength="8">
      <button class="btn primary wide" id="joinBtn">دخول</button>
      <div id="joinOut"></div>
    </div>
    <div class="card stack" style="margin-top:16px">
      <h2 style="margin:0">للمقدّم</h2>
      <div class="seg" id="authSeg"><button class="on" data-m="login">تسجيل الدخول</button><button data-m="reg">حساب جديد</button></div>
      <label class="f">اسم المستخدم</label><input type="text" id="u" autocomplete="username" dir="ltr" value="${esc(localStorage.getItem(LS_USER) || '')}">
      <label class="f">كلمة السر</label><input type="password" id="pw" autocomplete="current-password" dir="ltr">
      <div id="pw2wrap" class="hidden"><label class="f">أعد كلمة السر</label><input type="password" id="pw2" dir="ltr"></div>
      <button class="btn primary wide" id="authBtn">دخول</button>
    </div>
  </div>`;
  let mode = 'login';
  $('#authSeg').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    mode = b.dataset.m;
    $$('#authSeg button').forEach((x) => x.classList.toggle('on', x === b));
    $('#pw2wrap').classList.toggle('hidden', mode !== 'reg');
    $('#authBtn').textContent = mode === 'reg' ? 'إنشاء الحساب' : 'دخول';
  };
  $('#authBtn').onclick = async () => {
    const u = $('#u').value.trim();
    const p = $('#pw').value;
    if (mode === 'reg' && p !== $('#pw2').value) return toast('كلمتا السر غير متطابقتين', 'bad');
    $('#authBtn').disabled = true;
    try {
      token = await rpc(mode === 'reg' ? 'qg_register' : 'qg_login', { p_user: u, p_pass: p });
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
async function loadBank() {
  if (bank) return bank;
  bank = await guarded(() => rpc('qg_bank_get', { p_token: token }));
  if (!bank || !bank.categories) {
    bank = defaultBank();
    await rpc('qg_bank_save', { p_token: token, p_bank: bank });
  }
  return bank;
}
const saveBank = debounce(async () => {
  try {
    await rpc('qg_bank_save', { p_token: token, p_bank: bank });
  } catch (e) {
    toast(arabicErr(e), 'bad');
  }
}, 800);

function shell(title, inner, { back = null, right = '' } = {}) {
  root.innerHTML = `
  <div class="topbar"><div class="in">${back ? `<button class="btn small ghost" id="backBtn">→</button>` : '<span style="font-size:24px">🏆</span>'}<h1>${title}</h1>${right}</div></div>
  <div class="app" id="page">${inner}</div>`;
  if (back) $('#backBtn').onclick = back;
}

async function dashboard(tab = 'games') {
  shell('تحدي الفرق', `<div class="tabs seg"><button data-t="games" class="${tab === 'games' ? 'on' : ''}">🎮 مسابقاتي</button><button data-t="bank" class="${tab === 'bank' ? 'on' : ''}">📚 بنك الأسئلة</button></div><div id="tabBody"><div class="spinner"></div></div>`, {
    right: `<span class="muted" style="font-size:13px">${esc(localStorage.getItem(LS_USER) || '')}</span><button class="btn small ghost" id="logoutBtn">خروج</button>`,
  });
  $('#logoutBtn').onclick = () => confirm('تسجيل الخروج؟') && logout();
  $('.tabs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) dashboard(b.dataset.t);
  };
  if (tab === 'games') gamesTab();
  else bankTab();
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
    <button class="btn primary wide big" id="newBtn">➕ مسابقة جديدة</button>
    <div style="margin-top:16px">${list.length ? '' : '<p class="muted" style="text-align:center">ما عندك مسابقات للحين</p>'}
    ${list
      .map(
        (g) => `<div class="list-item" data-code="${g.code}"><div class="li-icon">${g.mode === 'tournament' ? '🏆' : '⚡'}</div><div class="li-main"><div class="li-title">${esc(g.title || 'بدون اسم')}</div><div class="li-sub"><span dir="ltr">${g.code}</span>، ${g.mode === 'tournament' ? 'بطولة' : 'مباراة سريعة'}، ${new Date(g.updated_at).toLocaleDateString('ar-BH')}</div></div><button class="btn small ghost" data-del="${g.code}">🗑</button></div>`,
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

// ======================= بنك الأسئلة =======================
const TYPE_NAMES = { mc: 'اختيار من متعدد', tf: 'صح أو خطأ', open: 'إجابة مفتوحة', order: 'ترتيب' };
const D_NAMES = { 1: 'سهل', 2: 'متوسط', 3: 'صعب' };

async function bankTab() {
  const body = $('#tabBody');
  try {
    await loadBank();
  } catch {
    return;
  }
  const total = bank.categories.reduce((s, c) => s + c.questions.length, 0);
  body.innerHTML = `
    <div class="row between"><div class="muted">${ar(bank.categories.length)} فئات، ${ar(total)} سؤال</div><button class="btn small primary" id="addCat">➕ فئة جديدة</button></div>
    <div style="margin-top:12px">${bank.categories
      .map((c) => `<div class="list-item" data-cat="${c.id}"><div class="li-icon" style="background:${c.color}">${esc(c.icon)}</div><div class="li-main"><div class="li-title">${esc(c.name)}</div><div class="li-sub">${ar(c.questions.length)} سؤال، ${[1, 2, 3].map((d) => `${D_NAMES[d]} ${ar(c.questions.filter((q) => (q.d || 2) === d).length)}`).join('، ')}</div></div><span>←</span></div>`)
      .join('')}</div>
    <div class="card stack" style="margin-top:20px">
      <div class="row"><button class="btn small ghost grow" id="expBtn">⬇️ تصدير ملف</button><button class="btn small ghost grow" id="impBtn">⬆️ استيراد ملف</button></div>
      <button class="btn small ghost" id="resetBtn">↺ إضافة الأسئلة الجاهزة الناقصة</button>
      <input type="file" id="impFile" accept=".json,application/json" class="hidden">
    </div>`;
  $('#addCat').onclick = () => {
    const c = { id: uid('c'), name: 'فئة جديدة', icon: '📚', color: TEAM_COLORS[bank.categories.length % TEAM_COLORS.length], questions: [] };
    bank.categories.push(c);
    saveBank();
    catEditor(c.id);
  };
  body.querySelectorAll('[data-cat]').forEach((el) => (el.onclick = () => catEditor(el.dataset.cat)));
  $('#expBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(bank, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'question-bank.json';
    a.click();
  };
  $('#impBtn').onclick = () => $('#impFile').click();
  $('#impFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.categories)) throw new Error('bad');
      const replace = confirm('استبدال البنك الحالي بالملف؟\n(موافق = استبدال، إلغاء = دمج مع الحالي)');
      if (replace) bank = data;
      else for (const c of data.categories) bank.categories.push({ ...c, id: uid('c') });
      saveBank.flush();
      toast('تم الاستيراد ✓', 'ok');
      bankTab();
    } catch {
      toast('الملف غير صالح', 'bad');
    }
  };
  $('#resetBtn').onclick = () => {
    const def = defaultBank();
    let added = 0;
    for (const dc of def.categories) {
      let c = bank.categories.find((x) => x.id === dc.id);
      if (!c) {
        bank.categories.push(dc);
        added += dc.questions.length;
        continue;
      }
      const texts = new Set(c.questions.map((q) => q.text));
      for (const q of dc.questions) if (!texts.has(q.text)) { c.questions.push({ ...q, id: uid('q') }); added++; }
    }
    saveBank.flush();
    toast(`تمت إضافة ${ar(added)} سؤال`, 'ok');
    bankTab();
  };
}

function catEditor(cid) {
  const c = bank.categories.find((x) => x.id === cid);
  if (!c) return dashboard('bank');
  shell(esc(c.name), `
    <div class="card stack">
      <label class="f">اسم الفئة</label><input type="text" id="cn" value="${esc(c.name)}">
      <label class="f">الأيقونة</label><div class="row" id="ci">${CAT_ICONS.map((i) => `<button class="btn small ${i === c.icon ? 'primary' : 'ghost'}" data-i="${i}">${i}</button>`).join('')}</div>
      <label class="f">اللون</label><div class="colors" id="cc">${TEAM_COLORS.map((col) => `<button style="background:${col}" class="${col === c.color ? 'on' : ''}" data-c="${col}"></button>`).join('')}</div>
    </div>
    <div class="row between" style="margin:18px 0 10px"><h3 style="margin:0">الأسئلة (${ar(c.questions.length)})</h3><button class="btn small primary" id="addQ">➕ سؤال</button></div>
    <div id="qlist">${c.questions.map((q, i) => `<div class="qe-item" data-q="${i}"><div class="qt">${esc(q.text)}</div><div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end"><span class="badge d${q.d || 2}">${D_NAMES[q.d || 2]}</span><span class="badge">${TYPE_NAMES[q.type]}</span></div></div>`).join('')}</div>
    <button class="btn bad wide" style="margin-top:24px" id="delCat">حذف الفئة</button>`, { back: () => dashboard('bank') });
  $('#cn').oninput = (e) => {
    c.name = e.target.value;
    saveBank();
  };
  $('#ci').onclick = (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    c.icon = b.dataset.i;
    saveBank();
    $$('#ci button').forEach((x) => (x.className = 'btn small ' + (x === b ? 'primary' : 'ghost')));
  };
  $('#cc').onclick = (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    c.color = b.dataset.c;
    saveBank();
    $$('#cc button').forEach((x) => x.classList.toggle('on', x === b));
  };
  $('#addQ').onclick = () => qEditor(c, null);
  $('#qlist').onclick = (e) => {
    const it = e.target.closest('[data-q]');
    if (it) qEditor(c, Number(it.dataset.q));
  };
  $('#delCat').onclick = () => {
    if (!confirm(`حذف فئة «${c.name}» وكل أسئلتها؟`)) return;
    bank.categories = bank.categories.filter((x) => x !== c);
    saveBank.flush();
    dashboard('bank');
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

function qEditor(cat, idx) {
  const isNew = idx == null;
  const q = isNew ? { id: uid('q'), type: 'mc', text: '', choices: ['', '', '', ''], answer: 0, d: 2 } : clone(cat.questions[idx]);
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
    el.innerHTML = `<h2>${isNew ? 'سؤال جديد' : 'تعديل السؤال'}</h2>
      <label class="f">نوع السؤال</label><div class="seg" id="typeSeg">${Object.entries(TYPE_NAMES).map(([k, v]) => `<button data-t="${k}" class="${q.type === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <label class="f">نص السؤال</label><textarea id="qt">${esc(q.text)}</textarea>
      <label class="f">الصعوبة</label><div class="seg" id="dSeg">${[1, 2, 3].map((d) => `<button data-d="${d}" class="${(q.d || 2) === d ? 'on' : ''}">${D_NAMES[d]}</button>`).join('')}</div>
      <div id="tbody">${body()}</div>
      <label class="f">رابط صورة (اختياري)</label><input type="url" id="qimg" dir="ltr" value="${esc(q.image || '')}" placeholder="https://...">
      <div class="row" style="margin-top:18px"><button class="btn primary grow" id="saveQ">حفظ</button>${isNew ? '' : '<button class="btn bad" id="delQ">حذف</button>'}<button class="btn ghost" id="cancelQ">إلغاء</button></div>`;
    const sync = () => {
      q.text = $('#qt', el).value.trim();
      q.image = $('#qimg', el).value.trim() || undefined;
      $$('[data-ch]', el).forEach((i) => (q.choices[i.dataset.ch] = i.value));
      $$('[data-it]', el).forEach((i) => (q.items[i.dataset.it] = i.value));
      const r = $('input[name=corr]:checked', el);
      if (r) q.answer = Number(r.value);
      if ($('#openAns', el)) q.answer = $('#openAns', el).value.trim();
      if ($('#lab0', el)) q.labels = [$('#lab0', el).value, $('#lab1', el).value];
    };
    el.onclick = (e) => {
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
      } else if (t.id === 'addCh') {
        sync();
        q.choices.push('');
        draw(el, close);
      } else if (t.dataset.rm != null) {
        sync();
        q.choices.splice(Number(t.dataset.rm), 1);
        if (q.answer >= q.choices.length) q.answer = 0;
        draw(el, close);
      } else if (t.id === 'addIt') {
        sync();
        q.items.push('');
        draw(el, close);
      } else if (t.dataset.rmi != null) {
        sync();
        q.items.splice(Number(t.dataset.rmi), 1);
        draw(el, close);
      } else if (t.id === 'saveQ') {
        sync();
        if (!q.text) return toast('اكتب نص السؤال', 'bad');
        if (q.type === 'mc' && q.choices.some((x) => !x.trim())) return toast('عبّئ كل الخيارات أو احذف الفاضي', 'bad');
        if (q.type === 'order' && q.items.some((x) => !x.trim())) return toast('عبّئ كل العناصر', 'bad');
        if (q.type === 'open' && !q.answer) return toast('اكتب الإجابة الصحيحة', 'bad');
        if (q.type !== 'mc') delete q.choices;
        if (q.type !== 'order') { delete q.items; delete q.labels; }
        if (isNew) cat.questions.push(q);
        else cat.questions[idx] = q;
        saveBank();
        close();
        catEditor(cat.id);
      } else if (t.id === 'delQ') {
        if (!confirm('حذف السؤال؟')) return;
        cat.questions.splice(idx, 1);
        saveBank();
        close();
        catEditor(cat.id);
      } else if (t.id === 'cancelQ') close();
    };
  };
  sheet('', draw);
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
    format: 'knockout',
    groupsN: 2,
    advance: 2,
    teams: [0, 1].map((i) => ({ id: 't' + i, name: 'الفريق ' + ['الأول', 'الثاني'][i], color: TEAM_COLORS[i], icon: TEAM_ICONS[i] })),
    cats: bank.categories.slice(0, 6).map((c) => c.id),
    s: E.defaultSettings(),
  };
  const render = () => {
    const maxT = st.mode === 'quick' ? 6 : 32;
    const minT = st.mode === 'quick' ? 2 : 3;
    $('#page').innerHTML = `
    <div class="card stack">
      <label class="f" style="margin-top:0">اسم المسابقة</label><input type="text" id="title" value="${esc(st.title)}" placeholder="مثال: تحدي العائلة">
      <label class="f">النوع</label><div class="seg" id="modeSeg"><button data-m="quick" class="${st.mode === 'quick' ? 'on' : ''}">⚡ مباراة سريعة</button><button data-m="tournament" class="${st.mode === 'tournament' ? 'on' : ''}">🏆 بطولة</button></div>
      ${st.mode === 'tournament' ? `
        <label class="f">نظام البطولة</label><div class="seg" id="fmtSeg">${Object.entries(E.FORMATS).map(([k, v]) => `<button data-f="${k}" class="${st.format === k ? 'on' : ''}">${v}</button>`).join('')}</div>
        ${st.format === 'groups' ? `<div class="grid2"><div><label class="f">عدد المجموعات</label><select id="gN">${[2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}" ${st.groupsN === n ? 'selected' : ''}>${ar(n)}</option>`).join('')}</select></div><div><label class="f">المتأهلون من كل مجموعة</label><select id="adv">${[1, 2].map((n) => `<option value="${n}" ${st.advance === n ? 'selected' : ''}>${ar(n)}</option>`).join('')}</select></div></div>` : ''}
        <p class="muted" style="margin:6px 0 0;font-size:14px">كل مباراة في البطولة تكون بين فريقين</p>` : ''}
    </div>
    <div class="card" style="margin-top:14px">
      <div class="row between"><h3 style="margin:0">الفرق (${ar(st.teams.length)})</h3><button class="btn small primary" id="addT" ${st.teams.length >= maxT ? 'disabled' : ''}>➕ فريق</button></div>
      <p class="muted" style="font-size:13px;margin:6px 0 12px">اضغط على الرمز لتغييره</p>
      <div id="teams">${st.teams.map((t, i) => `<div class="team-row"><button class="ib" style="background:${t.color}" data-ic="${i}">${t.icon}</button><input type="text" data-tn="${i}" value="${esc(t.name)}">${st.teams.length > minT ? `<button class="x" data-rt="${i}">✕</button>` : ''}</div>`).join('')}</div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="row between"><h3 style="margin:0">الفئات</h3><span class="muted" style="font-size:13px">اللوحة تعرض ${ar(st.s.boardCats)} فئات كحد أقصى</span></div>
      <div class="cat-pick" style="margin-top:12px">${bank.categories.map((c) => `<label class="${st.cats.includes(c.id) ? 'on' : ''}"><input type="checkbox" data-cat="${c.id}" ${st.cats.includes(c.id) ? 'checked' : ''}>${esc(c.icon)} ${esc(c.name)}<small>${ar(c.questions.length)}</small></label>`).join('')}</div>
    </div>
    <div class="card" style="margin-top:14px" id="setBox">${settingsForm(st.s)}</div>
    <button class="btn primary wide big" style="margin-top:18px" id="create">إنشاء المسابقة ✨</button>`;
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
    $('#fmtSeg') && ($('#fmtSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.format = b.dataset.f; render(); } });
    $('#gN') && ($('#gN').onchange = (e) => (st.groupsN = Number(e.target.value)));
    $('#adv') && ($('#adv').onchange = (e) => (st.advance = Number(e.target.value)));
    $('#addT').onclick = () => { addTeam(); render(); };
    $('#teams').oninput = (e) => { const i = e.target.dataset.tn; if (i != null) st.teams[i].name = e.target.value; };
    $('#teams').onclick = (e) => {
      const rt = e.target.closest('[data-rt]');
      if (rt) { st.teams.splice(Number(rt.dataset.rt), 1); render(); return; }
      const ic = e.target.closest('[data-ic]');
      if (ic) iconPicker(st.teams[ic.dataset.ic], render);
    };
    $$('[data-cat]').forEach((cb) => (cb.onchange = () => {
      const id = cb.dataset.cat;
      st.cats = cb.checked ? [...st.cats, id] : st.cats.filter((x) => x !== id);
      cb.parentElement.classList.toggle('on', cb.checked);
    }));
    bindSettings($('#setBox'), st.s);
    $('#create').onclick = create;
  };
  const addTeam = () => {
    const i = st.teams.length;
    const used = new Set(st.teams.map((t) => t.icon));
    st.teams.push({ id: uid('t'), name: 'فريق ' + ar(i + 1), color: TEAM_COLORS[i % TEAM_COLORS.length], icon: TEAM_ICONS.find((x) => !used.has(x)) || '⭐' });
  };
  const create = async () => {
    if (!st.title.trim()) st.title = st.mode === 'tournament' ? 'بطولة التحدي' : 'تحدي الفرق';
    if (st.teams.some((t) => !t.name.trim())) return toast('اكتب اسم كل فريق', 'bad');
    if (new Set(st.teams.map((t) => t.name.trim())).size !== st.teams.length) return toast('أسماء الفرق لازم تكون مختلفة', 'bad');
    if (!st.cats.length) return toast('اختر فئة وحدة على الأقل', 'bad');
    if (!Object.values(st.s.rounds).some(Boolean)) return toast('اختر جولة وحدة على الأقل', 'bad');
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

function settingsForm(s) {
  const num = (k, label, opts) => `<div><label class="f">${label}</label><select data-s="${k}">${opts.map((o) => `<option value="${o}" ${s[k] === o ? 'selected' : ''}>${ar(o)}</option>`).join('')}</select></div>`;
  const sw = (path, label) => {
    const v = path.split('.').reduce((o, k) => o[k], s);
    return `<label class="switch"><span>${label}</span><input type="checkbox" data-sw="${path}" ${v ? 'checked' : ''}></label>`;
  };
  return `<h3 style="margin:0 0 6px">الجولات</h3>
    ${sw('rounds.board', '🟦 لوحة الفئات')}${sw('rounds.speed', '⚡ جولة السرعة')}${sw('rounds.final', '💰 الرهان الأخير')}
    <div class="grid2">${num('boardRows', 'أسئلة كل فئة في اللوحة', [3, 4, 5])}${num('boardCats', 'عدد الفئات في اللوحة', [2, 3, 4, 5, 6])}${num('speedCount', 'عدد أسئلة السرعة', [3, 5, 7, 10])}${num('speedPoints', 'نقاط سؤال السرعة', [100, 200, 300, 500])}</div>
    <h3 style="margin:20px 0 6px">الوقت والتحويل</h3>
    <div class="grid2">${num('answerTime', 'وقت الإجابة (ثانية)', [10, 15, 20, 30, 45, 60, 90])}${num('passTime', 'وقت الفريق المحوَّل له', [10, 15, 20, 30, 45])}${num('speedTime', 'وقت الإجابة في السرعة', [5, 10, 15, 20])}${num('finalTime', 'وقت الرهان الأخير', [30, 45, 60, 90])}</div>
    <label class="f">إذا أخطأ الفريق أو انتهى وقته</label>
    <div class="seg" data-seg="passMode"><button data-v="all" class="${s.passMode === 'all' ? 'on' : ''}">يدور على الكل</button><button data-v="one" class="${s.passMode === 'one' ? 'on' : ''}">لفريق واحد</button><button data-v="none" class="${s.passMode === 'none' ? 'on' : ''}">بدون تحويل</button></div>
    <label class="f">نقاط السؤال المحوَّل</label>
    <div class="seg" data-seg="passRatio"><button data-v="1" class="${s.passRatio === 1 ? 'on' : ''}">كاملة</button><button data-v="0.5" class="${s.passRatio === 0.5 ? 'on' : ''}">النصف</button></div>
    <h3 style="margin:20px 0 6px">وسائل المساعدة</h3>
    ${sw('lifelines.fifty', '✂️ حذف إجابتين')}${sw('lifelines.steal', '🕵️ سرقة السؤال')}${sw('lifelines.double', '💥 مضاعفة النقاط')}
    <h3 style="margin:20px 0 6px">خيارات أخرى</h3>
    ${sw('surprises', '🎁 بطاقات مفاجأة في اللوحة')}${sw('wrongPenalty', '➖ خصم نقاط على الإجابة الخطأ')}${sw('showAnswer', '✅ إظهار الإجابة الصحيحة بعد كل سؤال')}${sw('phones', '📱 الفرق تجاوب من جوالاتها')}${sw('sounds', '🔊 المؤثرات الصوتية')}`;
}

function bindSettings(box, s) {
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
    s[k] = k === 'passRatio' ? Number(b.dataset.v) : b.dataset.v;
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  }));
}

// ======================= لوحة التحكم أثناء اللعب =======================
let G = null; // حالة المسابقة
let room = null;
let connected = false;
let showPreview = localStorage.getItem('qg_preview') !== '0';
let lastBroadcast = 0;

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
    if (connected) broadcast(true);
  });
  root.innerHTML = `
  <div class="topbar"><div class="in"><button class="btn small ghost" id="backBtn">→</button><span class="conn" id="connDot"></span><h1>${esc(G.title)}</h1><span class="code" dir="ltr">${code}</span></div></div>
  <div class="app">
    <div class="row" style="margin-bottom:12px">
      <button class="btn small ghost grow" id="linksBtn">🔗 الروابط</button>
      <button class="btn small ghost grow" id="screensBtn">📺 الشاشة</button>
      <button class="btn small ghost grow" id="setBtn">⚙️ الإعدادات</button>
    </div>
    <div id="previewBox" class="${showPreview ? '' : 'hidden'}" style="margin-bottom:12px"><div class="preview-wrap" id="pw"><div class="stage no-anim" id="pstage"></div></div></div>
    <div id="ctl" class="ctl"></div>
  </div>`;
  $('#backBtn').onclick = () => go('');
  $('#linksBtn').onclick = linksSheet;
  $('#setBtn').onclick = settingsSheet;
  $('#screensBtn').onclick = screensSheet;
  $('#ctl').addEventListener('click', onCtlClick);
  window.addEventListener('resize', fitPreview);
  setInterval(loop, 250);
  setInterval(() => broadcast(true), 4000);
  window.addEventListener('beforeunload', () => saveRemote.flush());
  renderCtl();
  if (openLinks) linksSheet();
}

function commit() {
  G.seq++;
  try { localStorage.setItem('qg_game_' + G.code, JSON.stringify(G)); } catch {}
  broadcast(true);
  saveRemote();
  renderCtl();
}

function broadcast(force) {
  if (!room) return;
  const now = Date.now();
  if (!force && now - lastBroadcast < 400) return;
  lastBroadcast = now;
  room.send('st', E.publicState(G));
}

const saveRemote = debounce(async () => {
  try {
    await rpc('qg_game_save', { p_token: token, p_code: G.code, p_title: G.title, p_public: E.publicState(G), p_host: G });
  } catch (e) {
    toast(arabicErr(e), 'bad');
  }
}, 1500);

function onRoom(event, p) {
  if (event !== 'ev' || !p) return;
  const t = p.team;
  if (t && G.teams.some((x) => x.id === t)) G.online[t] = Date.now();
  let changed = false;
  switch (p.type) {
    case 'hello':
    case 'sync':
      broadcast(false);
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
  }
  if (changed) commit();
}

function updateOnline() {
  $$('[data-online]').forEach((el) => {
    const on = Date.now() - (G.online[el.dataset.online] || 0) < 25000;
    el.textContent = on ? '🟢' : '⚪';
  });
}

function loop() {
  if (!G) return;
  if (E.onTimeout(G)) commit();
  const ctl = $('#ctl');
  if (ctl) tickTimers(ctl);
  const ps = $('#pstage');
  if (ps && showPreview) tickTimers(ps);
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
    <div class="ans-host">✅ ${esc(ans)}</div>`;
}

function renderCtl() {
  const ctl = $('#ctl');
  if (!ctl || !G) return;
  const m = G.match;
  let html = '';
  if (!m) html = noMatchCtl();
  else html = matchCtl(m);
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

function noMatchCtl() {
  const t = G.tournament;
  const sc = G.screen?.kind;
  let out = '';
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
  const pend = t.matches.filter((x) => x.status === 'pending' && x.a && x.b);
  const nxt = pend[0];
  out += `<div class="status"><h3>المباراة القادمة</h3>${nxt ? `<div class="row">${chip(nxt.a)}<span class="vs">ضد</span>${chip(nxt.b)}</div><div class="muted" style="margin-top:6px">${esc(E.matchLabel(G, nxt))}</div>` : '<p class="muted">ما فيه مباراة جاهزة</p>'}</div>
    <div class="btns">${nxt ? btn('startT', '▶️ ابدأ المباراة', 'primary big full', nxt.id) : ''}${btn('screen', t.format === 'league' ? '📊 جدول الدوري' : '🗺️ الشجرة', 'ghost', t.format === 'league' ? 'standings' : 'bracket')}${btn('screen', '📊 الترتيب', 'ghost', 'standings')}</div>`;
  if (pend.length > 1) out += `<div class="status"><h3>مباريات جاهزة أخرى</h3>${pend.slice(1, 8).map((x) => `<div class="row between" style="margin-top:8px"><div class="row">${chip(x.a)}<span class="vs">ضد</span>${chip(x.b)}</div>${btn('startT', 'ابدأ', 'small', x.id)}</div>`).join('')}</div>`;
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
    main = `<div class="status">${head}<div style="margin:8px 0">الدور: ${chip(tt)} <span class="muted" style="font-size:13px">${G.settings.phones ? '(يقدر يختار من جواله)' : ''}</span></div>
      <div class="host-board" style="grid-template-columns:repeat(${m.board.cols.length},1fr)">${m.board.cols.map((col, ci) => `<div class="hb-col"><div class="hb-head">${esc(col.icon)}<br>${esc(col.name)}</div>${col.cells.map((cell, ri) => `<button class="${cell.used ? 'used' : ''} ${cell.s ? 'sur' : ''}" data-a="pick" data-x="${ci}|${ri}">${ar(cell.v)}</button>`).join('')}</div>`).join('')}</div>
      <div class="row" style="margin-top:10px"><span class="muted" style="font-size:13px">غيّر الدور:</span>${m.teams.map((id, i) => (id === tt ? '' : btn('setTurn', esc(T(id).name), 'small ghost', i))).join('')}</div></div>
      <div class="btns">${btn('endRound', 'إنهاء الجولة الحين', 'ghost full')}</div>`;
  } else if (!c && r === 'speed') {
    main = `<div class="status">${head}<p>باقي ${ar(m.speed.left)} أسئلة</p></div><div class="btns">${btn('speedShow', '⚡ اعرض السؤال', 'primary big full')}${btn('endRound', 'إنهاء الجولة', 'ghost full')}</div>`;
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
  if (q.type === 'mc' || q.type === 'tf') {
    judgeBtns = `<p class="muted" style="margin:4px 0">اضغط الخيار اللي قاله الفريق:</p><div class="host-choices">${q.choices.map((ch, i) => (c.removed.includes(i) ? '' : `<button class="btn ${i === q.correct ? 'is-correct' : ''}" data-a="choose" data-x="${i}">${['أ', 'ب', 'ج', 'د', 'هـ', 'و'][i]}. ${esc(ch)}</button>`)).join('')}</div>`;
  }
  return `<div class="status">${head}<div style="margin-bottom:8px">${c.ai > 0 ? (active === c.stealBy ? '🕵️ سرقة: ' : '↪️ محوّل إلى: ') : 'يجاوب: '}${chip(active)}</div>${questionHost(c)}<div style="margin-top:10px">${hostTimer(c)}</div>${subsCtl(m, c)}</div>
    ${judgeBtns ? `<div class="status">${judgeBtns}</div>` : ''}
    <div class="btns">${btn('judge', '✅ صح', 'ok big', '1')}${btn('judge', '❌ خطأ', 'bad big', '0')}${btn('revealNow', 'اكشف الإجابة بدون نقاط', 'ghost full')}</div>${lifeCtl(m, c)}`;
}

function speedCtl(m, c, head) {
  const q = c.q;
  if (c.state === 'reveal') {
    return `<div class="status">${head}${questionHost(c)}<div style="margin-top:10px">${c.won ? `✅ ${chip(c.won.team)} ${c.tiebreak ? 'فاز بالحسم' : '+' + ar(c.won.pts)}` : '❌ ما أحد جاوب صح'}</div></div><div class="btns">${btn('next', 'التالي ←', 'primary big full')}</div>`;
  }
  if (c.state === 'buzz') {
    const can = c.teams.filter((id) => !c.locked.includes(id) && !c.order.includes(id));
    return `<div class="status">${head}${c.tiebreak ? '<h3>⚖️ سؤال الحسم</h3>' : ''}${questionHost(c)}<p class="muted">الأزرار مفتوحة. إذا ضغط فريق بدون جوال اختره هنا:</p><div class="row">${can.map((id) => btn('hostBuzz', `⚡ ${esc(T(id).name)}`, 'small', id)).join('')}</div></div>
      <div class="btns">${btn('revealNow', 'اكشف الإجابة', 'ghost full')}</div>`;
  }
  let judgeBtns = '';
  if (q.type === 'mc' || q.type === 'tf') judgeBtns = `<div class="status"><div class="host-choices">${q.choices.map((ch, i) => `<button class="btn ${i === q.correct ? 'is-correct' : ''}" data-a="choose" data-x="${i}">${['أ', 'ب', 'ج', 'د'][i]}. ${esc(ch)}</button>`).join('')}</div></div>`;
  return `<div class="status">${head}<div style="margin-bottom:8px">أسرع فريق: ${chip(c.active)}</div>${questionHost(c)}<div style="margin-top:10px">${hostTimer(c)}</div>${subsCtl(m, c)}</div>${judgeBtns}
    <div class="btns">${btn('judge', '✅ صح', 'ok big', '1')}${btn('judge', '❌ خطأ', 'bad big', '0')}</div>`;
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
  const x = b.dataset.x;
  const m = G.match;
  const [x1, x2] = (x || '').split('|');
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
  const card = (title, url, msg) => `<div class="link-card"><div class="lt">${title}</div><div class="url">${esc(url)}</div><div class="row"><button class="btn small ghost grow" data-copy="${esc(url)}">📋 نسخ</button><a class="btn small wa grow" target="_blank" href="https://wa.me/?text=${encodeURIComponent(msg)}">واتساب</a></div></div>`;
  sheet(`<h2>🔗 الروابط</h2>
    ${card('📺 شاشة العرض (التلفزيون)', links.display(c), `${G.title}\nشاشة العرض:\n${links.display(c)}`)}
    ${card('🎙️ المقدّم (لجهاز ثاني)', links.host(c), `رابط المقدّم:\n${links.host(c)}`)}
    <h3 style="margin:18px 0 10px">روابط الفرق — جوال واحد لكل فريق</h3>
    ${teamLinks.map(({ t, url }) => card(`<span style="font-size:22px">${esc(t.icon)}</span> ${esc(t.name)} <span data-online="${t.id}"></span>`, url, `${G.title}\nرابط فريق ${t.icon} ${t.name}:\n${url}`)).join('')}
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
  let title = G.title;
  sheet(`<h2>⚙️ الإعدادات</h2><label class="f" style="margin-top:0">اسم المسابقة</label><input type="text" id="gt" value="${esc(title)}"><div id="sb">${settingsForm(s)}</div>
    <p class="muted" style="font-size:13px">تغيير الجولات واللوحة يطبق على المباراة القادمة</p>
    <label class="f">الفئات</label><div class="cat-pick" id="gcats">${bank.categories.map((c) => `<label class="${G.categories.includes(c.id) ? 'on' : ''}"><input type="checkbox" data-cat="${c.id}" ${G.categories.includes(c.id) ? 'checked' : ''}>${esc(c.icon)} ${esc(c.name)}</label>`).join('')}</div>
    <div class="row" style="margin-top:18px"><button class="btn primary grow" id="saveS">حفظ</button><button class="btn ghost" id="cancelS">إلغاء</button></div>`, (el, close) => {
    bindSettings($('#sb', el), s);
    $('#gt', el).oninput = (e) => (title = e.target.value);
    let cats = G.categories.slice();
    $$('[data-cat]', el).forEach((cb) => (cb.onchange = () => {
      cats = cb.checked ? [...cats, cb.dataset.cat] : cats.filter((x) => x !== cb.dataset.cat);
      cb.parentElement.classList.toggle('on', cb.checked);
    }));
    $('#cancelS', el).onclick = close;
    $('#saveS', el).onclick = () => {
      if (!cats.length) return toast('اختر فئة وحدة على الأقل', 'bad');
      G.settings = s;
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
