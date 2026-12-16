// شهادة الفائز: صفحة جاهزة للطباعة أو الحفظ كملف
import { esc } from './util.js';
import { rpc } from './net.js';

const PLACES = {
  1: { medal: '🥇', title: 'شهادة بطل البطولة', line: 'تُمنح هذه الشهادة لفريق' , tail: 'لفوزه بالمركز الأول' },
  2: { medal: '🥈', title: 'شهادة تقدير', line: 'تُمنح هذه الشهادة لفريق', tail: 'لحصوله على المركز الثاني' },
  3: { medal: '🥉', title: 'شهادة تقدير', line: 'تُمنح هذه الشهادة لفريق', tail: 'لحصوله على المركز الثالث' },
};

export async function certApp(root, code, place) {
  document.documentElement.dataset.theme = 'light';
  let p = null;
  try { p = await rpc('qg_game_public', { p_code: code.toUpperCase() }); } catch {}
  if (!p) { root.innerHTML = '<div class="center-msg"><h2>ما لقينا المسابقة</h2></div>'; return; }
  const t = p.tournament;
  const ids = t?.podium?.length ? t.podium : p.history?.length ? [p.history[p.history.length - 1].winner] : [];
  const id = ids[place - 1];
  const team = p.teams.find((x) => x.id === id);
  if (!team) { root.innerHTML = '<div class="center-msg"><h2>ما فيه فائز في هذا المركز للحين</h2></div>'; return; }
  const pl = PLACES[place] || PLACES[1];
  const date = new Date().toLocaleDateString('ar-BH', { day: 'numeric', month: 'long', year: 'numeric' });
  document.title = `${pl.title} — ${team.name}`;
  root.innerHTML = `<style>
    @page { size: A4 landscape; margin: 0; }
    body { background: #e9e4d8; }
    .cert-wrap { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 20px; }
    .cert { width: 1050px; max-width: 100%; aspect-ratio: 297 / 210; background: #fffdf7; position: relative; box-shadow: 0 20px 60px rgba(0,0,0,.18); color: #2b2418; font-family: 'Noto Kufi Arabic', 'IBM Plex Sans Arabic', sans-serif; overflow: hidden; }
    .cert .fr1 { position: absolute; inset: 18px; border: 3px solid #b8924a; }
    .cert .fr2 { position: absolute; inset: 28px; border: 1px solid #d8bf86; }
    .cert .corner { position: absolute; width: 90px; height: 90px; border: 6px solid #b8924a; }
    .cert .c1 { top: 10px; right: 10px; border-left: none; border-bottom: none; }
    .cert .c2 { top: 10px; left: 10px; border-right: none; border-bottom: none; }
    .cert .c3 { bottom: 10px; right: 10px; border-left: none; border-top: none; }
    .cert .c4 { bottom: 10px; left: 10px; border-right: none; border-top: none; }
    .cert .in { position: absolute; inset: 48px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 6px; }
    .cert .medal { font-size: 78px; line-height: 1; }
    .cert .ct { font-size: 46px; font-weight: 800; color: #8c6a2a; letter-spacing: 1px; }
    .cert .ln { font-size: 22px; color: #6b5d45; margin-top: 10px; }
    .cert .tm { font-size: 60px; font-weight: 800; margin: 6px 0; color: ${esc(team.color)}; }
    .cert .tm span { font-size: 56px; }
    .cert .tail { font-size: 24px; color: #4a3f2e; }
    .cert .tt { font-size: 30px; font-weight: 700; color: #2b2418; }
    .cert .foot { position: absolute; bottom: 64px; left: 90px; right: 90px; display: flex; justify-content: space-between; font-size: 18px; color: #6b5d45; }
    .cert .foot div { border-top: 1px solid #c9b07a; padding-top: 6px; min-width: 200px; text-align: center; }
    .no-print { display: flex; gap: 10px; }
    @media print {
      body { background: #fff; }
      .no-print { display: none !important; }
      .cert-wrap { padding: 0; min-height: auto; }
      .cert { width: 297mm; height: 210mm; max-width: none; aspect-ratio: auto; box-shadow: none; }
    }
  </style>
  <div class="cert-wrap">
    <div class="no-print"><button class="btn primary" id="pr">🖨️ اطبع أو احفظ كملف</button><button class="btn ghost" onclick="history.back()">رجوع</button></div>
    <div class="cert"><div class="fr1"></div><div class="fr2"></div><div class="corner c1"></div><div class="corner c2"></div><div class="corner c3"></div><div class="corner c4"></div>
      <div class="in">
        <div class="medal">${pl.medal}</div>
        <div class="ct">${pl.title}</div>
        <div class="ln">${pl.line}</div>
        <div class="tm"><span>${esc(team.icon)}</span> ${esc(team.name)}</div>
        <div class="tail">${pl.tail} في</div>
        <div class="tt">${esc(p.title)}</div>
      </div>
      <div class="foot"><div>التاريخ: ${esc(date)}</div><div>المنظّم</div></div>
    </div>
  </div>`;
  document.getElementById('pr').onclick = () => window.print();
}
