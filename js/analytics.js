import { esc } from './ui.js';
import { num, fmt, moneyOf } from './trades.js';
import { usd } from './account.js';
import { lastExit } from './exits.js';
export function calc(list) {
  const wins = list.filter(t => t.result > 0), loss = list.filter(t => t.result < 0);
  const net = list.reduce((s, t) => s + num(t.result), 0), gp = wins.reduce((s, t) => s + t.result, 0), gl = Math.abs(loss.reduce((s, t) => s + t.result, 0));
  let cur = 0, peak = 0, dd = 0;
  [...list].sort((a, b) => a.date.localeCompare(b.date)).forEach(t => { cur += t.result; peak = Math.max(peak, cur); dd = Math.max(dd, peak - cur); });
  return { n: list.length, net, gp, gl, winRate: list.length ? wins.length / list.length * 100 : 0, pf: gl ? gp / gl : gp ? Infinity : 0, rr: gl ? gp / gl : gp ? Infinity : 0, exp: list.length ? net / list.length : 0, avgWin: wins.length ? gp / wins.length : 0, avgLoss: loss.length ? -gl / loss.length : 0, dd };
}
export function moneyStats(list) {
  const v = list.map(moneyOf).filter(x => x !== null);
  return { n: v.length, net: v.reduce((a, b) => a + b, 0) };
}
export const group = (list, key) => Object.entries(list.reduce((m, t) => ((m[t[key] || 'نامشخص'] ??= []).push(t), m), Object.create(null)))
  .map(([k, v]) => ({ k, ...calc(v) })).sort((a, b) => b.net - a.net);
const stat = (l, v, cls = '', dir = '') => `<div class="card stat"><span>${l}</span><b${dir ? ` dir="${dir}"` : ''} class="${cls}">${v}</b></div>`;
const signedUsd = v => (v > 0 ? '+' : '') + usd(v);
const pctText = v => (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const exitStamp = t => String(lastExit(t?.exits)?.date || t?.exitDate || t?.date || '');
function equityCurve(trades, startBalance) {
  const realized = trades
    .filter(t => moneyOf(t) !== null)
    .sort((a, b) => exitStamp(a).localeCompare(exitStamp(b)));
  let eq = startBalance, peak = startBalance, maxDd = 0;
  const points = [{ i: 0, eq, label: 'شروع' }];
  realized.forEach((t, i) => {
    eq += moneyOf(t);
    peak = Math.max(peak, eq);
    maxDd = Math.max(maxDd, peak - eq);
    points.push({ i: i + 1, eq, label: exitStamp(t).slice(0, 10) || `#${i + 1}` });
  });
  return { points, end: eq, maxDd, count: realized.length };
}
function equityChart(points, startBalance) {
  const W = 720, H = 240, pad = { t: 16, r: 16, b: 28, l: 56 };
  const vals = points.map(p => p.eq);
  let lo = Math.min(startBalance, ...vals), hi = Math.max(startBalance, ...vals);
  if (!(hi > lo)) { hi = lo + 1; lo = lo - 1; }
  const span = hi - lo; lo -= span * 0.08; hi += span * 0.08;
  const x = i => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (points.length - 1)) * (W - pad.l - pad.r));
  const y = v => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
  const baseY = y(startBalance);
  const coords = points.map((p, i) => ({ x: x(i), y: y(p.eq), eq: p.eq, label: p.label }));
  const line = coords.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L${coords[coords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${coords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`;
  const up = coords[coords.length - 1].eq >= startBalance;
  const color = up ? 'var(--green)' : 'var(--red)';
  const gridVals = [lo, startBalance, hi];
  const grid = gridVals.map(v => {
    const yy = y(v);
    const isBase = Math.abs(v - startBalance) < 1e-9;
    return `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" class="${isBase ? 'eq-base' : 'eq-grid'}"></line><text x="${pad.l - 8}" y="${(yy + 4).toFixed(1)}" class="eq-label">${esc(usd(v))}</text>`;
  }).join('');
  const dots = coords.length <= 30 ? coords.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.5" class="eq-dot"></circle>`).join('') : '';
  const last = coords[coords.length - 1];
  const firstLabel = esc(points[0].label);
  const lastLabel = esc(points[points.length - 1].label);
  return `<div class="eq-chart-wrap"><svg class="eq-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="نمودار رشد حساب">
    ${grid}
    <path d="${area}" class="${up ? 'eq-area-up' : 'eq-area-down'}"></path>
    <path d="${line}" class="eq-line" stroke="${color}"></path>
    ${dots}
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4" fill="${color}"></circle>
    <text x="${pad.l}" y="${H - 6}" class="eq-label eq-x">${firstLabel}</text>
    <text x="${W - pad.r}" y="${H - 6}" class="eq-label eq-x eq-x-end">${lastLabel}</text>
  </svg></div>`;
}
export function renderDashboard(root, trades, settings = {}) {
  const done = trades.filter(t => t.status === 'closed'), c = calc(done), m = moneyStats(trades);
  const start = Math.max(0, num(settings?.account?.balance));
  const hasStart = start > 0;
  const curve = equityCurve(trades, start);
  const growth = curve.end - start;
  const growthPct = hasStart ? (growth / start * 100) : null;
  const growthCls = growth >= 0 ? 'pos' : 'neg';
  const missingRisk = done.length - done.filter(t => moneyOf(t) !== null).length;
  const accountCard = `<div class="card eq-card">
    <div class="row between wrap gap8">
      <div><h3>حساب و رشد سرمایه</h3><p class="muted">موجودی فعلی بر اساس موجودی اولیه + سود/زیان دلاری معاملات بسته‌شده و بخش محقق‌شدهٔ خروج‌های پله‌ای محاسبه می‌شود.</p></div>
      ${hasStart ? '' : '<button class="ghost" data-page="account">تنظیم موجودی اولیه</button>'}
    </div>
    <div class="grid eq-stats">
      ${stat('موجودی اولیه', hasStart ? usd(start) : '—', '', 'ltr')}
      ${stat('موجودی فعلی', hasStart ? usd(curve.end) : '—', hasStart ? growthCls : '', 'ltr')}
      ${stat('رشد / ضرر کلی', hasStart ? signedUsd(growth) : signedUsd(m.net), growthCls, 'ltr')}
      ${stat('درصد رشد', growthPct == null ? '—' : pctText(growthPct), growthCls)}
    </div>
    ${equityChart(curve.points, start)}
    <div class="eq-meta muted">
      <span>معاملات دلاری محاسبه‌شده: <b dir="ltr">${curve.count}</b></span>
      <span>بیشترین افت سرمایه: <b dir="ltr" class="${curve.maxDd > 0 ? 'neg' : ''}">${usd(curve.maxDd)}</b></span>
      ${missingRisk > 0 ? `<span>${missingRisk} معامله بدون ریسک دلاری در نمودار لحاظ نشد.</span>` : ''}
    </div>
  </div>`;
  root.innerHTML = `<div class="grid">${stat('خالص (R)', fmt(c.net) + 'R', c.net >= 0 ? 'pos' : 'neg')}${stat('درصد برد', done.length ? c.winRate.toFixed(1) + '%' : '—')}${stat('معاملات بسته', done.length)}${stat('Profit Factor', c.pf === Infinity ? '∞' : done.length ? c.pf.toFixed(2) : '—')}</div>
  ${accountCard}
  <div class="card"><span class="muted">سود/زیان پولی</span> <b dir="ltr">${m.n ? (m.net > 0 ? '+' : '') + m.net.toFixed(2) : '—'}</b></div>
  <div class="card"><h3>معاملات اخیر</h3>${trades.length ? [...trades].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(t => `<div class="row between py6"><span>${esc(t.symbol)} ${esc(t.direction)}</span><b dir="ltr">${t.status === 'open' ? (moneyOf(t) === null ? 'باز' : `نیمه‌بسته ${fmt(t.result)}R`) : fmt(t.result) + 'R'}</b></div>`).join('') : '<div class="empty">هنوز معامله‌ای ثبت نشده است.</div>'}</div>`;
}
export function renderAnalytics(root, trades) {
  const done = trades.filter(t => t.status === 'closed'), c = calc(done);
  if (!done.length) { root.innerHTML = '<div class="card empty">برای دیدن تحلیل، حداقل یک معامله بسته‌شده لازم است.</div>'; return; }
  const bars = arr => arr.map(x => `<div class="row between"><b>${esc(x.k)}</b><span dir="ltr" class="${x.net >= 0 ? 'pos' : 'neg'}">${fmt(x.net)}R · ${x.winRate.toFixed(0)}% · ${x.n}</span></div>`).join('');
  root.innerHTML = `<div class="grid">${stat('میانگین برد', fmt(c.avgWin) + 'R')}${stat('میانگین باخت', fmt(c.avgLoss) + 'R')}${stat('Expectancy', fmt(c.exp) + 'R')}${stat('بیشترین افت', c.dd.toFixed(2) + 'R')}</div><div class="card"><h3>بر اساس سشن</h3>${bars(group(done, 'session'))}</div><div class="card"><h3>بر اساس مدل</h3>${bars(group(done, 'model'))}</div>`;
}
