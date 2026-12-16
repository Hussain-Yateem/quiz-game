// اللعب الفردي: بدون حساب، أسئلة سريعة بنقاط وسلسلة
import { $, $$, esc, ar, shuffle, toast } from './util.js';
import { rpc } from './net.js';
import { sfx, unlockAudio } from './sound.js';
import { confetti, toggleTheme, themeIcon } from './fx.js';

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const D_NAMES = { 0: 'مختلط', 1: 'سهل', 2: 'متوسط', 3: 'صعب' };
const Q_TIME = 20;

export async function soloApp(root) {
  root.innerHTML = '<div class="center-msg"><div class="spinner"></div></div>';
  let bank;
  try {
    bank = await rpc('qg_public_bank', {});
  } catch (e) {
    root.innerHTML = '<div class="center-msg"><h2>تعذّر تحميل الأسئلة</h2><button class="btn primary" onclick="location.reload()">إعادة المحاولة</button></div>';
    return;
  }
  const cats = bank.categories.filter((c) => c.questions.length);
  const saved = JSON.parse(localStorage.getItem('qg_solo') || '{}');
  const st = { cats: saved.cats?.filter((id) => cats.some((c) => c.id === id)) || cats.map((c) => c.id), count: saved.count || 10, d: saved.d ?? 0 };

  const shell = (inner) => {
    root.innerHTML = `<div class="topbar"><div class="in"><a class="btn small ghost" href="${location.pathname}">→</a><h1>🧠 العب لوحدك</h1><button class="theme-btn" id="themeBtn">${themeIcon()}</button></div></div><div class="solo" id="solo">${inner}</div>`;
    $('#themeBtn').onclick = () => { toggleTheme(); $('#themeBtn').textContent = themeIcon(); };
  };

  const setup = () => {
    const best = Number(localStorage.getItem('qg_solo_best') || 0);
    shell(`
      <div class="hero" style="padding-top:20px"><div class="logo">🧠</div><h1>تحدّى نفسك</h1><p>جاوب بسرعة، وكل إجابة صحيحة متتالية تضاعف نقاطك</p>${best ? `<p style="margin-top:8px">أفضل نتيجة لك: <b style="color:var(--gold)">${ar(best)}</b></p>` : ''}</div>
      <div class="card stack">
        <div class="row between"><h3 style="margin:0">الفئات</h3><button class="btn small ghost" id="allCats">الكل</button></div>
        <div class="cat-pick">${cats.map((c) => `<label class="${st.cats.includes(c.id) ? 'on' : ''}"><input type="checkbox" data-cat="${c.id}" ${st.cats.includes(c.id) ? 'checked' : ''}>${esc(c.icon)} ${esc(c.name)}</label>`).join('')}</div>
        <label class="f">عدد الأسئلة</label>
        <div class="seg" id="cntSeg">${[10, 15, 20].map((n) => `<button data-n="${n}" class="${st.count === n ? 'on' : ''}">${ar(n)}</button>`).join('')}</div>
        <label class="f">الصعوبة</label>
        <div class="seg" id="dSeg">${[0, 1, 2, 3].map((d) => `<button data-d="${d}" class="${st.d === d ? 'on' : ''}">${D_NAMES[d]}</button>`).join('')}</div>
      </div>
      <button class="btn primary wide big" style="margin-top:18px" id="go">ابدأ ✨</button>`);
    $$('[data-cat]').forEach((cb) => (cb.onchange = () => {
      st.cats = cb.checked ? [...st.cats, cb.dataset.cat] : st.cats.filter((x) => x !== cb.dataset.cat);
      cb.parentElement.classList.toggle('on', cb.checked);
    }));
    $('#allCats').onclick = () => { st.cats = cats.map((c) => c.id); setup(); };
    $('#cntSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.count = Number(b.dataset.n); $$('#cntSeg button').forEach((x) => x.classList.toggle('on', x === b)); } };
    $('#dSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.d = Number(b.dataset.d); $$('#dSeg button').forEach((x) => x.classList.toggle('on', x === b)); } };
    $('#go').onclick = () => {
      if (!st.cats.length) return toast('اختر فئة وحدة على الأقل', 'bad');
      localStorage.setItem('qg_solo', JSON.stringify(st));
      unlockAudio();
      play();
    };
  };

  const prep = (q, cat) => {
    const o = { ...q, catName: cat.name, catIcon: cat.icon };
    if (q.type === 'mc') {
      const ord = shuffle(q.choices.map((_, i) => i));
      o.choices = ord.map((i) => q.choices[i]);
      o.correct = ord.indexOf(q.answer ?? 0);
    } else if (q.type === 'tf') {
      o.choices = ['صح', 'خطأ'];
      o.correct = q.answer ? 0 : 1;
    } else if (q.type === 'order') {
      let perm = shuffle(q.items.map((_, i) => i));
      if (perm.every((v, i) => v === i)) perm = perm.slice(1).concat(perm[0]);
      o.items = perm.map((i) => q.items[i]);
      o.correctOrder = q.items.map((_, k) => perm.indexOf(k));
      o.labels = q.labels || ['الأقدم', 'الأحدث'];
    }
    return o;
  };

  const play = () => {
    let pool = [];
    for (const c of cats) if (st.cats.includes(c.id)) for (const q of c.questions) if (!st.d || (q.d || 2) === st.d) pool.push([q, c]);
    if (pool.length < 3) for (const c of cats) if (st.cats.includes(c.id)) for (const q of c.questions) pool.push([q, c]);
    const qs = shuffle(pool).slice(0, st.count).map(([q, c]) => prep(q, c));
    const S = { i: 0, score: 0, streak: 0, best: 0, correct: 0, times: [] };
    let timer = null;
    let t0 = 0;
    let orderSel = [];

    const show = () => {
      clearInterval(timer);
      const q = qs[S.i];
      orderSel = [];
      const body = () => {
        if (q.type === 'order') {
          return `<p class="muted" style="margin:0 0 8px">اضغط العناصر بالترتيب: من ${esc(q.labels[0])} إلى ${esc(q.labels[1])}</p><div class="order-pick" id="ord">${q.items.map((it, i) => `<button class="op" data-ord="${i}"><span class="num"></span>${esc(it)}</button>`).join('')}</div><button class="btn primary wide" id="ordGo" disabled>تأكيد</button>`;
        }
        return `<div class="t-choices">${q.choices.map((ch, i) => `<button class="btn" data-a="${i}"><span class="L">${LETTERS[i]}</span>${esc(ch)}</button>`).join('')}</div>`;
      };
      shell(`<div class="solo-top"><span class="muted">${ar(S.i + 1)}/${ar(qs.length)}</span><div class="progress"><i style="width:${(S.i / qs.length) * 100}%"></i></div><span class="sc-solo" id="sc">${ar(S.score)}</span></div>
        <div class="row between"><span class="muted">${esc(q.catIcon)} ${esc(q.catName)}</span>${S.streak >= 2 ? `<span class="streak">🔥 ${ar(S.streak)} متتالية</span>` : ''}</div>
        <div class="solo-q">${esc(q.text)}</div>
        <div class="solo-timer"><i id="tbar"></i></div>
        <div id="ans">${body()}</div>`);
      t0 = Date.now();
      const bar = $('#tbar');
      timer = setInterval(() => {
        const left = Math.max(0, Q_TIME * 1000 - (Date.now() - t0));
        bar.style.transform = `scaleX(${left / (Q_TIME * 1000)})`;
        bar.style.background = left < 5000 ? 'var(--bad)' : '';
        if (left <= 0) answer(null);
      }, 100);
      $('#ans').onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.a != null) answer(Number(b.dataset.a), b);
        else if (b.dataset.ord != null) {
          const i = Number(b.dataset.ord);
          orderSel = orderSel.includes(i) ? orderSel.filter((x) => x !== i) : [...orderSel, i];
          $$('#ord .op').forEach((x) => {
            const pos = orderSel.indexOf(Number(x.dataset.ord));
            x.classList.toggle('sel', pos >= 0);
            x.querySelector('.num').textContent = pos >= 0 ? ar(pos + 1) : '';
          });
          $('#ordGo').disabled = orderSel.length !== q.items.length;
        } else if (b.id === 'ordGo') answer(orderSel.slice());
      };
    };

    const answer = (a, btnEl) => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
      const q = qs[S.i];
      const secs = (Date.now() - t0) / 1000;
      const ok = a == null ? false : q.type === 'order' ? a.every((v, i) => v === q.correctOrder[i]) : a === q.correct;
      $$('#ans button').forEach((b) => (b.disabled = true));
      if (q.type !== 'order') {
        const btns = $$('#ans [data-a]');
        btns[q.correct]?.classList.add('right');
        if (!ok && btnEl) btnEl.classList.add('wrong');
      } else if (!ok) {
        toast('الترتيب الصحيح: ' + q.correctOrder.map((i) => q.items[i]).join(' ← '), 'bad');
      }
      if (ok) {
        S.streak++;
        S.best = Math.max(S.best, S.streak);
        S.correct++;
        const speed = Math.round((Math.max(0, Q_TIME - secs) / Q_TIME) * 50);
        const mult = S.streak >= 5 ? 2 : S.streak >= 3 ? 1.5 : 1;
        const pts = Math.round((100 + speed) * mult);
        S.score += pts;
        const f = document.createElement('div');
        f.className = 'float-pts';
        f.textContent = '+' + ar(pts) + (mult > 1 ? ` ×${ar(mult)}` : '');
        document.body.appendChild(f);
        setTimeout(() => f.remove(), 1200);
        $('#sc').textContent = ar(S.score);
        sfx.correct();
        navigator.vibrate?.(30);
      } else {
        S.streak = 0;
        sfx.wrong();
        navigator.vibrate?.([60, 40, 60]);
      }
      S.times.push(secs);
      setTimeout(() => {
        S.i++;
        if (S.i < qs.length) show();
        else end();
      }, q.type === 'order' && !ok ? 2600 : 1400);
    };

    const end = () => {
      const acc = Math.round((S.correct / qs.length) * 100);
      const prevBest = Number(localStorage.getItem('qg_solo_best') || 0);
      const newBest = S.score > prevBest;
      if (newBest) localStorage.setItem('qg_solo_best', String(S.score));
      const avg = S.times.reduce((a, b) => a + b, 0) / S.times.length;
      const msg = acc >= 90 ? 'أسطوري! 🏆' : acc >= 70 ? 'ممتاز! 👏' : acc >= 50 ? 'حلو! كمّل 💪' : 'تقدر أحسن، جرب مرة ثانية';
      shell(`<div class="card" style="text-align:center;margin-top:10px">
        <h2 style="margin:6px 0">${msg}</h2>
        <div class="result-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" stroke="var(--line)"/><circle cx="50" cy="50" r="44" stroke="var(--gold)" stroke-dasharray="276.5" stroke-dashoffset="${276.5 * (1 - acc / 100)}" style="transition:stroke-dashoffset 1.2s"/></svg><div class="rv">${ar(acc)}٪</div></div>
        <div class="stats-grid" style="margin-top:14px">
          <div class="stat"><div class="sn">${ar(S.score)}</div><div class="sl">النقاط${newBest ? ' 🎉 رقم قياسي!' : ''}</div></div>
          <div class="stat"><div class="sn">${ar(S.correct)}/${ar(qs.length)}</div><div class="sl">إجابات صحيحة</div></div>
          <div class="stat"><div class="sn">🔥 ${ar(S.best)}</div><div class="sl">أطول سلسلة</div></div>
          <div class="stat"><div class="sn">${ar(avg.toFixed(1))}</div><div class="sl">متوسط الثواني</div></div>
        </div>
        <button class="btn primary wide big" style="margin-top:18px" id="again">العب مرة ثانية</button>
        <button class="btn ghost wide" style="margin-top:10px" id="change">غيّر الفئات</button>
      </div>`);
      if (acc >= 70 || newBest) { confetti(160); sfx.fanfare(); }
      $('#again').onclick = play;
      $('#change').onclick = setup;
    };
    show();
  };
  setup();
}
