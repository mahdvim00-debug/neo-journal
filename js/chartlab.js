// صفحه‌ی چارت: فقط ویجت TradingView (تمام‌صفحه). بک‌تست و نقاشی ماندگار در backtest.js است.
import { $ } from './ui.js';
const TV_SRC = 'https://s3.tradingview.com/tv.js', SYMBOL = 'OANDA:NAS100USD', INTERVAL = '15';
let loading;
const loadTV = () => window.TradingView ? Promise.resolve() : (loading ??= new Promise((res, rej) => { const s = Object.assign(document.createElement('script'), { src: TV_SRC, onload: res, onerror: () => { loading = null; rej(new Error('بارگذاری TradingView ناموفق بود؛ اینترنت یا فیلترشکن را بررسی کن')); } }); document.head.append(s); }));
export async function renderChartLab(root) {
  root.innerHTML = '<div class="card chart-wrap tv" id="tvWrap"><div class="skeleton" style="height:100%"></div></div>';
  try {
    await loadTV(); $('tvWrap').innerHTML = '<div id="tvBox" style="height:100%"></div>';
    new window.TradingView.widget({ autosize: true, container_id: 'tvBox', symbol: SYMBOL, interval: INTERVAL, timezone: 'Etc/UTC', theme: document.body.dataset.theme === 'light' ? 'light' : 'dark', style: '1', locale: 'en', allow_symbol_change: true, enable_publishing: false, withdateranges: true, save_image: true, hide_side_toolbar: false, hide_top_toolbar: false });
  } catch (e) { $('tvWrap').innerHTML = `<div class="empty">${e.message}</div>`; }
}
