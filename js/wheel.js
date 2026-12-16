// عجلة الحظ: الخانات قابلة للتعديل من الإعدادات
import { ar } from './util.js';

export const WHEEL_TYPES = {
  free: { name: 'اختيار حر', icon: '🎯', color: '#d6b26e', desc: 'يختارون أي سؤال' },
  x2: { name: 'نقاط مضاعفة', icon: '💥', color: '#e9b949', desc: 'السؤال الجاي نقاطه ×٢' },
  lose: { name: 'خسارة الدور', icon: '💨', color: '#7a7a86', desc: 'الدور ينتقل للفريق التالي' },
  bonus: { name: 'هدية نقاط', icon: '🎁', color: '#3fb27f', desc: 'ياخذون نقاط ويختارون أي سؤال' },
  minus: { name: 'خصم نقاط', icon: '🔻', color: '#e5484d', desc: 'تنخصم منهم نقاط ويختارون أي سؤال' },
  task: { name: 'تحدي', icon: '🎤', color: '#8e4ec6', desc: 'مهمة تكتبها أنت، وبعدها يختارون أي سؤال' },
};

export function defaultWheel() {
  return {
    cats: true,
    items: [
      { id: 'free', type: 'free', name: 'اختيار حر', icon: '🎯', color: '#d6b26e', n: 1 },
      { id: 'x2', type: 'x2', name: 'نقاط مضاعفة', icon: '💥', color: '#e9b949', n: 1 },
      { id: 'lose', type: 'lose', name: 'خسارة الدور', icon: '💨', color: '#7a7a86', n: 1 },
      { id: 'bonus', type: 'bonus', name: 'هدية ١٠٠', icon: '🎁', color: '#3fb27f', n: 0, pts: 100 },
      { id: 'minus', type: 'minus', name: 'خصم ١٠٠', icon: '🔻', color: '#e5484d', n: 0, pts: 100 },
    ],
  };
}

// يبني خانات العجلة من فئات اللوحة والإعدادات، والخانات المكررة تتوزع بدل ما تتلاصق
export function wheelSegsFrom(board, cfg) {
  cfg = cfg || defaultWheel();
  const cats = cfg.cats === false || !board ? [] : board.cols.map((c, ci) => ({ type: 'cat', ci, name: c.name, icon: c.icon, color: c.color })).filter((s) => board.cols[s.ci].cells.some((x) => !x.used));
  const sp = [];
  const items = (cfg.items || []).filter((it) => (it.n || 0) > 0);
  const maxN = Math.max(0, ...items.map((it) => it.n));
  for (let k = 0; k < maxN; k++) for (const it of items) if (k < it.n) sp.push({ type: it.type, name: it.name || WHEEL_TYPES[it.type]?.name || '', icon: it.icon || '🎯', color: it.color || '#888', pts: it.pts || 0 });
  if (!cats.length && !sp.length) return [{ type: 'free', name: 'اختيار حر', icon: '🎯', color: '#d6b26e' }];
  if (!cats.length) return sp;
  if (!sp.length) return cats;
  // توزيع الخانات الخاصة بين خانات الفئات
  const out = [];
  const total = cats.length + sp.length;
  let ci = 0;
  let si = 0;
  for (let i = 0; i < total; i++) {
    const wantSp = Math.floor(((i + 1) * sp.length) / total) > si;
    if ((wantSp && si < sp.length) || ci >= cats.length) out.push(sp[si++]);
    else out.push(cats[ci++]);
  }
  return out;
}

export function wheelResText(res) {
  if (!res) return '';
  if (res.type === 'cat') return `${res.icon} ${res.name}`;
  if (res.type === 'free') return '🎯 اختيار حر';
  if (res.type === 'x2') return '💥 السؤال الجاي نقاطه مضاعفة';
  if (res.type === 'lose') return '💨 خسارة الدور';
  if (res.type === 'bonus') return `🎁 +${ar(res.pts)} نقطة واختيار حر`;
  if (res.type === 'minus') return `🔻 −${ar(res.pts)} نقطة واختيار حر`;
  return `${res.icon} ${res.name}`;
}
