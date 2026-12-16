// تأثيرات: احتفال، عد الأرقام، المظهر
import { ar } from './util.js';

export function confetti(n = 140) {
  let cv = document.getElementById('confetti');
  if (!cv) {
    cv = document.createElement('canvas');
    cv.id = 'confetti';
    document.body.appendChild(cv);
  }
  const ctx = cv.getContext('2d');
  const W = (cv.width = innerWidth);
  const H = (cv.height = innerHeight);
  const colors = ['#d6b26e', '#f0d9a8', '#ffffff', '#4cc38a', '#ea6d6f', '#5b9bf8'];
  const parts = Array.from({ length: n }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3,
    y: H * 0.35,
    vx: (Math.random() - 0.5) * 16,
    vy: -Math.random() * 16 - 6,
    r: Math.random() * 6 + 4,
    rot: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.3,
    c: colors[(Math.random() * colors.length) | 0],
  }));
  let frame = 0;
  const step = () => {
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.vy += 0.45;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      ctx.globalAlpha = Math.max(0, 1 - frame / 150);
      ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      ctx.restore();
    }
    if (++frame < 150) requestAnimationFrame(step);
    else ctx.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(step);
}

export function countUp(el, from, to, ms = 900) {
  const t0 = performance.now();
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    el.textContent = ar(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  el.classList.remove('bump', 'drop');
  void el.offsetWidth;
  el.classList.add(to >= from ? 'bump' : 'drop');
}

// المظهر: يحفظ اختيار الجهاز
export function getTheme() {
  const t = localStorage.getItem('qg_theme');
  if (t === 'dark' || t === 'light') return t;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
export function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#f6f3ec' : '#0b0b0e');
}
export function toggleTheme() {
  const t = getTheme() === 'dark' ? 'light' : 'dark';
  localStorage.setItem('qg_theme', t);
  applyTheme(t);
  return t;
}
export const themeIcon = () => (getTheme() === 'dark' ? '☀️' : '🌙');
