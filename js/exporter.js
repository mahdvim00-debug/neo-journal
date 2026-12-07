// خروجی Excel (xlsx): شیت‌های Trades، Summary و Variables. کتابخانه فقط هنگام کلیک بارگذاری می‌شود.
import { calc, moneyStats } from './analytics.js';
import { moneyOf, outcomeOf } from './trades.js';
import { summary } from './account.js';
import { getVars, KEYS, LABELS } from './variables.js';
const XLSX_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
let loading;
const load = () => window.XLSX ? Promise.resolve() : (loading ??= new Promise((res, rej) => { const s = Object.assign(document.createElement('script'), { src: XLSX_SRC, onload: res, onerror: () => { loading = null; rej(new Error('بارگذاری کتابخانه‌ی Excel ناموفق بود؛ اینترنت را بررسی کن')); } }); document.head.append(s); }));
const HEAD = ['#', 'Entry Date', 'Exit Date', 'Pair', 'Exchange', 'Direction', 'Strategy', 'Timeframe', 'Mental State', 'Entry', 'Stop Loss', 'Take Profit', 'Exit Price', 'Leverage', 'Margin $', 'Risk $', 'Fee %', 'Result (R)', 'Cumulative R', 'Net PnL $', 'Outcome', 'Exit Type', 'Mistakes', 'Checklist', 'Reason', 'Notes'];
const WIDTHS = [5, 17, 17, 9, 10, 9, 14, 10, 14, 11, 11, 11, 11, 9, 10, 9, 7, 10, 12, 11, 11, 15, 24, 24, 30, 30];
const v = x => x ?? '', d = s => (s || '').replace('T', ' ');
export async function exportXlsx({ trades, settings }) {
  await load(); const X = window.XLSX, sorted = [...trades].sort((a, b) => a.date.localeCompare(b.date)); let cum = 0;
  const rows = sorted.map((t, i) => { const closed = t.status === 'closed'; if (closed) cum += t.result;
    return [i + 1, d(t.date), d(t.exitDate), v(t.symbol), v(t.exchange), t.direction, v(t.model), v(t.timeframe), v(t.mental), v(t.entry), v(t.stop), v(t.target), v(t.exitPrice), v(t.leverage), v(t.margin), v(t.risk), v(t.fee),
      closed ? t.result : '', closed ? Math.round(cum * 100) / 100 : '', v(moneyOf(t)), outcomeOf(t), v(t.tracking), (t.mistakes || []).join('; '), (t.checks || []).join('; '), v(t.reason), v(t.notes)]; });
  const wsT = X.utils.aoa_to_sheet([HEAD, ...rows]); wsT['!cols'] = WIDTHS.map(wch => ({ wch }));
  const done = trades.filter(t => t.status === 'closed'), c = calc(done), m = moneyStats(done), a = summary(settings, trades), r2 = x => Math.round(x * 100) / 100;
  const wsS = X.utils.aoa_to_sheet([['Metric', 'Value'], ['Total trades', trades.length], ['Closed trades', done.length], ['Open trades', trades.length - done.length], ['Winning', done.filter(t => t.result > 0).length], ['Losing', done.filter(t => t.result < 0).length], ['Breakeven', done.filter(t => t.result === 0).length],
    ['Win rate %', r2(c.winRate)], ['Net R', r2(c.net)], ['Average R', r2(c.exp)], ['Avg win R', r2(c.avgWin)], ['Avg loss R', r2(c.avgLoss)], ['Profit factor', c.pf === Infinity ? 'inf' : r2(c.pf)], ['Max drawdown R', r2(c.dd)], ['Net PnL $', r2(m.net)], ['Starting balance $', a.bal], ['Current balance $', r2(a.eq)], ['Leverage', a.lev]]);
  wsS['!cols'] = [{ wch: 22 }, { wch: 14 }];
  const vars = getVars(settings), n = Math.max(...KEYS.map(k => vars[k].length), 1);
  const wsV = X.utils.aoa_to_sheet([KEYS.map(k => LABELS[k]), ...Array.from({ length: n }, (_, i) => KEYS.map(k => vars[k][i] ?? ''))]); wsV['!cols'] = KEYS.map(() => ({ wch: 16 }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, wsT, 'Trades'); X.utils.book_append_sheet(wb, wsS, 'Summary'); X.utils.book_append_sheet(wb, wsV, 'Variables');
  X.writeFile(wb, `neo-journal-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
