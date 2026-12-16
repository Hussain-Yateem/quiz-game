// مؤثرات صوتية مولّدة بدون ملفات
let ctx = null;
let enabled = true;

export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch {}
}
export function setSound(on) { enabled = !!on; }

function tone(freq, dur, { type = 'sine', vol = 0.18, delay = 0, slide = 0 } = {}) {
  if (!ctx || !enabled) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export const sfx = {
  tick() { tone(880, 0.06, { type: 'square', vol: 0.05 }); },
  urgent() { tone(1200, 0.08, { type: 'square', vol: 0.08 }); },
  buzz() { tone(330, 0.35, { type: 'sawtooth', vol: 0.15 }); tone(220, 0.35, { type: 'sawtooth', vol: 0.1 }); },
  correct() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, { type: 'triangle', delay: i * 0.09 })); },
  wrong() { tone(220, 0.25, { type: 'sawtooth', vol: 0.15 }); tone(160, 0.4, { type: 'sawtooth', vol: 0.15, delay: 0.2 }); },
  reveal() { tone(440, 0.12, { type: 'triangle' }); tone(660, 0.2, { type: 'triangle', delay: 0.1 }); },
  pick() { tone(600, 0.08, { type: 'triangle', slide: 300 }); },
  surprise() { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.12, { type: 'square', vol: 0.08, delay: i * 0.06 })); },
  timeup() { tone(300, 0.6, { type: 'square', vol: 0.12, slide: -150 }); },
  draw() { tone(700, 0.1, { type: 'triangle', slide: 400 }); },
  spin() {
    let t = 0;
    for (let i = 0; i < 34; i++) {
      t += 0.04 + (i / 34) ** 2.2 * 0.32;
      if (t > 4.9) break;
      tone(900 - i * 8, 0.04, { type: 'square', vol: 0.05, delay: t });
    }
    tone(660, 0.3, { type: 'triangle', delay: 5.05 });
  },
  fanfare() {
    const n = [523, 523, 523, 659, 784, 659, 784, 1047];
    const d = [0, 0.15, 0.3, 0.45, 0.75, 0.95, 1.1, 1.3];
    n.forEach((f, i) => tone(f, i === n.length - 1 ? 0.8 : 0.18, { type: 'triangle', vol: 0.2, delay: d[i] }));
  },
};
