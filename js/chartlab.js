// چارت Bitunix + چیدن پوزیشن + R:R کل حساب
import { $ } from './ui.js';
import { calc } from './analytics.js';
import { summary, usd } from './account.js';
import { mountPosition } from './position.js';

const panel = (trades = [], settings = {}) => {
  const done = trades.filter(t => t.status === 'closed'), c = calc(done), a = summary(settings, trades);
  const rr = c.gl > 0 ? c.gp / c.gl : c.gp > 0 ? Infinity : null;
  const metric = (l, v, cls = '', sub = '') => `<div class="metric ${cls}"><span>${l}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const row = (l, v, cls = '') => `<div class="crow"><span>${l}</span><b class="${cls}">${v}</b></div>`;
  return `<div class="account-head">
      <div><h3>R:R کل حساب</h3><small class="muted">تمام معاملات بسته‌شده، بر حسب R</small></div>
      <span class="src-chip"><i class="live-dot"></i> Bitunix</span>
    </div>
    <div class="metric-grid">
      ${metric('R:R حساب', rr === null ? '—' : rr === Infinity ? '∞' : '1 : ' + rr.toFixed(2), 'hl')}
      ${metric('خالص', (c.net > 0 ? '+' : '') + c.net.toFixed(2) + 'R', c.net >= 0 ? 'pos' : 'neg')}
      ${metric('درصد برد', done.length ? c.winRate.toFixed(1) + '%' : '—')}
      ${metric('Expectancy', c.exp.toFixed(2) + 'R')}
    </div>
    <details class="account-details">
      <summary>جزئیات بیشتر</summary>
      ${row('سود ناخالص (R)', '+' + c.gp.toFixed(2), 'pos')}
      ${row('زیان ناخالص (R)', '-' + c.gl.toFixed(2), 'neg')}
      ${row('معاملات بسته', String(done.length))}
      ${row('موجودی + سود', a.bal ? usd(a.eq) : '—')}
      ${row('قدرت خرید', a.bal ? usd(a.bp) : '—')}
      <small class="muted">R:R حساب = مجموع سودها ÷ مجموع زیان‌ها بر اساس تمام معاملات بسته.</small>
    </details>`;
};

export function renderChartLab(root, trades = [], settings = {}, onUse = () => {}) {
  root.innerHTML = `<div class="chartlab"><div id="posBoard"></div><aside class="card calc chart-account" id="rrPanel">${panel(trades, settings)}</aside></div>`;
  const api = mountPosition($('posBoard'), settings, onUse);
  root._pos = api;
  return api;
}
