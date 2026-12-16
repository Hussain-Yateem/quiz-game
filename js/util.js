export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export function ar(n) {
  return String(n).replace(/[0-9]/g, (d) => AR_DIGITS[d]);
}
export function toLatinDigits(s) {
  return String(s).replace(/[٠-٩]/g, (d) => AR_DIGITS.indexOf(d));
}

export function uid(prefix = '') {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return prefix + [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 9);
}

export function rand(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function debounce(fn, ms) {
  let t;
  const d = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
  d.flush = (...args) => {
    clearTimeout(t);
    return fn(...args);
  };
  return d;
}

let toastTimer;
export function toast(msg, kind = '') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ''), 2600);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('تم النسخ ✓', 'ok');
  } catch {
    prompt('انسخ الرابط:', text);
  }
}

export const TEAM_COLORS = ['#e5484d', '#0090ff', '#30a46c', '#ffb224', '#8e4ec6', '#f76b15', '#12a594', '#d6409f', '#3e63dd', '#ad7f58', '#7c8a2b', '#5b5bd6'];
export const TEAM_ICONS = ['🦅', '🐪', '🦁', '🐎', '⚓', '🌴', '🔥', '⭐', '🐬', '🦈', '🐺', '🦊', '🐯', '🏹', '🚀', '💎', '🌙', '⚡', '🛡️', '👑'];

export const CAT_ICONS = ['📚', '🇧🇭', '⚔️', '📰', '🌍', '⚽', '🔬', '🏺', '🧩', '🎬', '🎵', '🍽️', '🕌', '💡', '🏛️', '🚗', '🐾', '💰', '🎨', '🧠'];

export function arabicErr(e) {
  const m = String(e?.message || e || '');
  if (m.includes('bad_login')) return 'اسم المستخدم أو كلمة السر غير صحيحة';
  if (m.includes('user_taken')) return 'اسم المستخدم مستخدم من قبل، اختر اسماً آخر';
  if (m.includes('bad_user')) return 'اسم المستخدم لازم يكون من ٣ إلى ٤٠ حرفاً';
  if (m.includes('bad_pass')) return 'كلمة السر لازم تكون ٦ أحرف أو أكثر';
  if (m.includes('suspended')) return 'حسابك موقوف، تواصل مع مدير اللعبة';
  if (m.includes('bad_name')) return 'اكتب اسم من حرفين أو أكثر';
  if (m.includes('forbidden')) return 'ما عندك صلاحية لهذا الإجراء';
  if (m.includes('bad_target')) return 'اختر فئة عامة صحيحة';
  if (m.includes('bad_question')) return 'السؤال ناقص أو غير صالح';
  if (m.includes('too_many')) return 'وصلت للحد الأقصى المسموح';
  if (m.includes('auth')) return 'انتهت الجلسة، سجّل الدخول من جديد';
  if (m.includes('not_found')) return 'المسابقة غير موجودة';
  if (m.includes('too_big')) return 'حجم البيانات كبير جداً';
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'تعذّر الاتصال، تأكد من الإنترنت';
  return 'صار خطأ: ' + m;
}
