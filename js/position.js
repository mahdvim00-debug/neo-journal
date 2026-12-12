// چارت تعاملی Bitunix + چیدن پوزیشن با خطوط قابل کشیدن + پنل اطلاعات کنار چارت
import { esc } from './ui.js';
import { getVars } from './variables.js';
import { LIMITS } from './trades.js';
import { usd } from './account.js';

const BITUNIX = '/api/bitunix/futures/market/kline';
const CG = 'https://api.coingecko.com/api/v3/coins';
const BINANCE = 'https://data-api.binance.vision/api/v3/klines';
const BYBIT = 'https://api.bybit.com/v5/market/kline';

const BITUNIX_TF = {
  '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m',
  '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '8h': '8h', '12h': '12h',
  '1d': '1d', '3d': '3d', '1w': '1w', '1M': '1M'
};
const BINANCE_TF = { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '8h': '8h', '12h': '12h', '1d': '1d', '3d': '3d', '1w': '1w' };
const BYBIT_TF = { '1m': '1', '3m': '3', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '2h': '120', '4h': '240', '6h': '360', '8h': '720', '12h': '720', '1d': 'D', '3d': 'D', '1w': 'W' };
const CG_IDS = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', BNB: 'binancecoin', XRP: 'ripple', AVAX: 'avalanche-2', DOGE: 'dogecoin', ADA: 'cardano', LTC: 'litecoin', VET: 'vechain', HBAR: 'hedera-hashgraph', JUP: 'jupiter-exchange-solana', TRX: 'tron', TON: 'the-open-network', SUI: 'sui', LINK: 'chainlink', DOT: 'polkadot', MATIC: 'matic-network', POL: 'polygon-ecosystem-token', OP: 'optimism', ARB: 'arbitrum', APT: 'aptos', NEAR: 'near', INJ: 'injective-protocol', SEI: 'sei-network', PEPE: 'pepe', SHIB: 'shiba-inu', WIF: 'dogwifcoin', ENA: 'ethena', ONDO: 'ondo-finance', FET: 'fetch-ai' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const cgId = symbol => {
  const m = /^([A-Z0-9]+?)(USDT|USDC|FDUSD)$/.exec(String(symbol).toUpperCase());
  return m ? CG_IDS[m[1]] || null : null;
};

export const pairSymbol = v => {
  let s = String(v || '').trim().toUpperCase();
  if (s.includes(':')) s = s.split(':').pop();
  s = s.replace(/[^A-Z0-9]/g, '');
  if (!s) return 'BTCUSDT';
  const quoted = /(USDT|USDC|FDUSD|USD|BTC|ETH|BNB|EUR|TRY)$/.test(s) && s.length > 4;
  if (!quoted) s += 'USDT';
  return s;
};
export const binanceSymbol = pairSymbol;
export const bitunixInterval = tf => {
  const raw = String(tf || '').trim();
  return BITUNIX_TF[raw] || BITUNIX_TF[raw.toLowerCase()] || '15m';
};

export function boardDefaults(settings = {}) {
  const V = getVars(settings);
  const tfs = V.timeframes.length ? V.timeframes : ['15m'];
  return { symbol: pairSymbol(V.pairs[0] || 'BTCUSDT'), tf: tfs.includes('15m') ? '15m' : tfs[0], pairs: V.pairs, timeframes: tfs };
}

export function computePosition({ entry, stop, target, direction = 'Buy', margin = 0, leverage = 0, balance = 0 }) {
  const e = +entry || 0, s = +stop || 0, t = +target || 0, m = +margin || 0, l = +leverage || 0, b = +balance || 0;
  const dir = direction === 'Sell' ? 'Sell' : 'Buy';
  const sideOk = e > 0 && s > 0 && (dir === 'Buy' ? s < e : s > e);
  const targetSide = e > 0 && t > 0 && (dir === 'Buy' ? t > e : t < e);
  const unit = sideOk ? Math.abs(e - s) : 0;
  const size = e > 0 && m > 0 && l > 0 ? m * l / e : 0;
  const risk = size * unit;
  const reward = size > 0 && targetSide ? Math.abs(t - e) * size : 0;
  const rr = unit > 0 && targetSide ? Math.abs(t - e) / unit : null;
  const riskPct = b > 0 && risk > 0 ? risk / b * 100 : null;
  const liq = e > 0 && l > 0 ? e * (dir === 'Buy' ? 1 - 1 / l + 0.005 : 1 + 1 / l - 0.005) : null;
  return { e, s, t, dir, sideOk, targetSide, unit, size, risk, reward, rr, riskPct, liq, balance: b, ok: sideOk && targetSide && !!rr && rr > 0 };
}

/** رصد مارجین و خروج: ارزش پوزیشن، مارجین نگهداری، نسبت مارجین، فاصله تا لیکوئید و PnL/R خروج (کامل یا پله‌ای) */
export function marginWatch({ entry, stop, target, direction = 'Buy', margin = 0, leverage = 0, last = 0, exit = null, exitPct = 100, mmPct = 0.5, balance = 0 }) {
  const c = computePosition({ entry, stop, target, direction, margin, leverage, balance });
  const m = +margin || 0, l = +leverage || 0, lp = +last || 0, ep = +entry || 0;
  const pct = clamp(Number.isFinite(+exitPct) ? +exitPct : 100, 0, 100), share = pct / 100;
  const notional = c.size > 0 && ep > 0 ? c.size * ep : m * l;
  const mmRate = Math.max(0, +mmPct || 0) / 100;
  const mmAmount = notional * mmRate;
  const pnlFor = (p, size) => size > 0 && +p > 0 ? size * (c.dir === 'Buy' ? +p - ep : ep - +p) : 0;
  const pnlAt = p => pnlFor(p, c.size);
  const pnlNow = pnlAt(lp), equity = m + pnlNow;
  const ratio = mmAmount > 0 ? (equity > 0 ? mmAmount / equity * 100 : Infinity) : null;
  const dist = c.liq > 0 && lp > 0 ? Math.abs(lp - c.liq) / lp * 100 : null;
  const exitPx = +exit > 0 ? +exit : null;
  // خروج پله‌ای: فقط بخشی از سایز بسته می‌شود و بقیه باز می‌ماند
  const closedSize = c.size * share, remainSize = c.size - closedSize;
  const closedMargin = m * share, remainMargin = m - closedMargin;
  const closedNotional = notional * share, remainNotional = notional - closedNotional;
  const mmRemain = remainNotional * mmRate;
  const pnlExit = exitPx ? pnlAt(exitPx) : null;
  const rExit = exitPx && c.risk > 0 ? pnlExit / c.risk : null;
  const realizedPnl = exitPx ? pnlFor(exitPx, closedSize) : null;
  const closedRisk = c.risk * share;
  const realizedR = realizedPnl != null && closedRisk > 0 ? realizedPnl / closedRisk : null;
  const bookedR = realizedPnl != null && c.risk > 0 ? realizedPnl / c.risk : null;
  const remainPnl = pnlFor(lp, remainSize), equityRemain = remainMargin + remainPnl;
  const ratioRemain = remainSize > 0 && mmRemain > 0 ? (equityRemain > 0 ? mmRemain / equityRemain * 100 : Infinity) : null;
  const riskRatio = share < 1 ? ratioRemain : ratio;
  const level = riskRatio == null || dist == null ? 'unknown' : riskRatio >= 100 || dist <= 0.5 ? 'danger' : riskRatio >= 70 || dist <= 2 ? 'warn' : 'safe';
  return { ...c, notional, mmAmount, mmRemain, pnlNow, equity, ratio, ratioRemain, dist, level, exitPx, exitPct: pct,
    closedSize, remainSize, closedMargin, remainMargin, closedNotional, remainNotional,
    pnlExit, rExit, realizedPnl, realizedR, bookedR, remainPnl };
}

const decimals = p => {
  const n = Math.abs(+p || 0);
  if (!(n > 0)) return 2;
  return clamp(2 - Math.floor(Math.log10(n)), 2, 8);
};
const roundPrice = p => +(+p).toFixed(decimals(p));
const px = p => (+p || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: decimals(p) });
const timeLabel = (t, tf) => {
  const d = new Date(+t || Date.now());
  if (/(1d|3d|1w|1M)$/.test(tf)) return `${d.getMonth() + 1}/${d.getDate()}`;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export const parseBitunix = json => (Array.isArray(json?.data) ? json.data : [])
  .map(k => ({ t: +k.time, o: +k.open, h: +k.high, l: +k.low, c: +k.close, v: +(k.baseVol ?? k.quoteVol ?? 0) }))
  .filter(x => x.t > 0 && x.h > 0 && x.l > 0 && x.c > 0)
  .sort((a, b) => a.t - b.t);

function synthetic(symbol) {
  let seed = [...String(symbol)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 11) || 11;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const base = /BTC/.test(symbol) ? 68000 : /ETH/.test(symbol) ? 3400 : 120;
  const step = 15 * 60e3, t0 = Date.now() - 200 * step, out = [];
  let p = base;
  for (let i = 0; i < 200; i++) {
    const o = p;
    p = Math.max(base * 0.25, p + (rnd() - 0.5) * base * 0.009 + Math.sin(i / 19) * base * 0.0007);
    const h = Math.max(o, p) + rnd() * base * 0.002, l = Math.min(o, p) - rnd() * base * 0.002;
    out.push({ t: t0 + i * step, o, h, l, c: p, v: base * (0.3 + rnd()) });
  }
  return out;
}

async function timedFetch(url, outer, ms = 5000) {
  const c = new AbortController();
  const onAbort = () => c.abort();
  outer?.addEventListener('abort', onAbort, { once: true });
  const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { signal: c.signal }); }
  finally { clearTimeout(t); outer?.removeEventListener('abort', onAbort); }
}

const cleanCandles = list => list.filter(x => x.h > 0 && x.l > 0 && x.c > 0);

async function fetchCandles(symbol, tf, signal) {
  const sources = [
    {
      name: 'Bitunix',
      url: `${BITUNIX}?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(bitunixInterval(tf))}&limit=200`,
      parse: parseBitunix
    }
  ];
  const id = cgId(symbol);
  if (id) sources.push({
    name: 'CoinGecko',
    url: `${CG}/${encodeURIComponent(id)}/ohlc?vs_currency=usd&days=${/(1d|3d|1w|1M)$/.test(tf) ? 30 : /^(4h|6h|8h|12h)$/.test(tf) ? 7 : 1}`,
    parse: j => Array.isArray(j) ? j.map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: 0 })) : []
  });
  sources.push({
    name: 'Binance',
    url: `${BINANCE}?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(BINANCE_TF[tf] || '15m')}&limit=200`,
    parse: j => Array.isArray(j) ? j.map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })) : []
  });
  sources.push({
    name: 'Bybit',
    url: `${BYBIT}?category=spot&symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(BYBIT_TF[tf] || '15')}&limit=200`,
    parse: j => (j?.result?.list || []).map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).reverse()
  });
  for (const src of sources) {
    try {
      const r = await timedFetch(src.url, signal);
      if (!r.ok) continue;
      const out = cleanCandles(src.parse(await r.json()));
      if (out.length) return { candles: out, source: src.name };
    } catch { /* منبع بعدی */ }
  }
  throw new Error('همهٔ منابع داده در دسترس نیستند');
}

const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

export function mountPosition(root, settings = {}, onUse = () => {}) {
  document.body.classList.remove('pos-full-open');
  const V = getVars(settings);
  const { symbol: sym0, tf: tf0, pairs, timeframes } = boardDefaults(settings);
  const bal = Math.max(0, +settings.account?.balance || 0);
  const tfs = timeframes.length ? timeframes : ['15m'];
  let savedChart = {};
  try { savedChart = JSON.parse(localStorage.getItem('neo.chartStyle') || '{}') || {}; } catch {}
  const st = {
    symbol: sym0, tf: tfs.includes(tf0) ? tf0 : tfs[0], candles: [], dir: 'Buy',
    entry: null, stop: null, target: null, exit: null, exitPct: 100, margin: bal > 0 ? Math.max(1, Math.round(bal * 0.02)) : 100,
    mm: 0.5, lev: 10, mode: 'entry', loading: false, offline: false, source: '',
    style: ['candles', 'line', 'area'].includes(savedChart.style) ? savedChart.style : 'candles',
    ind: { ema: savedChart.ema !== false, boll: savedChart.boll === true, vol: savedChart.vol !== false },
    hover: null, hoverKey: null, drag: null, pending: null, snap: true,
    view: { span: 0, end: 0 }, flashKey: '', flashAt: -9999
  };
  if (!tfs.includes(st.tf)) st.tf = tfs[0] || '15m';
  const saveChartStyle = () => { try { localStorage.setItem('neo.chartStyle', JSON.stringify({ style: st.style, ...st.ind })); } catch {} };

  const symbols = [...new Set([...pairs.map(pairSymbol), 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'BNBUSDT', 'DOGEUSDT', 'XAUUSDT'])];
  root.innerHTML = `<section class="card pos-card" aria-label="چیدن پوزیشن روی چارت">
    <div class="pos-head">
      <div class="pos-title">
        <div class="pos-kicker"><span class="live-dot"></span><b>Bitunix</b><span class="pos-feed" id="posFeed">در حال اتصال…</span></div>
        <h3>چیدن پوزیشن روی چارت</h3>
        <small class="muted">چارت از دادهٔ فیوچرز Bitunix؛ با کلیک سطح بگذار، خط‌ها را بکش، اسکرول کن تا زوم شود و فضای خالی را بکش تا چارت جابه‌جا شود.</small>
      </div>
      <div class="pos-tools">
        <label class="pos-symbol"><span>نماد</span><input id="posSymbol" list="posSyms" value="${esc(st.symbol)}" aria-label="نماد چارت" autocomplete="off" spellcheck="false"></label>
        <datalist id="posSyms">${symbols.map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist>
        <button class="ghost pos-icon" id="posReload" type="button" title="بارگذاری مجدد">↻</button>
        <button class="ghost pos-icon" id="posFull" type="button" title="تمام‌صفحه" aria-pressed="false">⛶</button>
      </div>
    </div>
    <div class="pos-tfbar" role="group" aria-label="تایم‌فریم">${tfs.map(t => `<button type="button" data-tf="${esc(t)}" class="${t === st.tf ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
    <div class="pos-stylebar" role="group" aria-label="نوع چارت و اندیکاتورها">
      <span class="pos-stylelabel">مدل چارت</span>
      <button type="button" data-ctype="candles" class="${st.style === 'candles' ? 'on' : ''}" title="نمودار شمعی">شمعی</button>
      <button type="button" data-ctype="line" class="${st.style === 'line' ? 'on' : ''}" title="نمودار خطی">خطی</button>
      <button type="button" data-ctype="area" class="${st.style === 'area' ? 'on' : ''}" title="نمودار ناحیه‌ای">ناحیه‌ای</button>
      <i></i>
      <button type="button" data-ind="ema" class="${st.ind.ema ? 'on' : ''}" title="میانگین متحرک ۲۰ و ۵۰">EMA 20/50</button>
      <button type="button" data-ind="boll" class="${st.ind.boll ? 'on' : ''}" title="باند بولینگر ۲۰، ۲">بولینگر</button>
      <button type="button" data-ind="vol" class="${st.ind.vol ? 'on' : ''}" title="پنل حجم معاملات">حجم</button>
    </div>
    <div class="pos-grid">
      <div class="pos-chartbox" id="posChartBox">
        <canvas id="posCanvas" tabindex="0" role="img" aria-label="چارت تعاملی بیتیونیکس برای چیدن پوزیشن"></canvas>
        <div class="pos-modes" role="group" aria-label="سطح فعال">
          <button type="button" data-mode="entry" class="on">ورود</button>
          <button type="button" data-mode="stop">حد ضرر</button>
          <button type="button" data-mode="target">حد سود</button>
          <button type="button" data-mode="exit">خروج</button>
        </div>
        <div class="pos-zoombar" role="group" aria-label="زوم چارت">
          <button type="button" data-zoom="in" title="زوم بیشتر">＋</button>
          <button type="button" data-zoom="fit" title="بازنشاندن">⤢</button>
          <button type="button" data-zoom="out" title="زوم کمتر">－</button>
        </div>
        <div class="pos-loading" id="posLoading"><i></i><span id="posLoadText">در حال گرفتن داده از Bitunix…</span></div>
        <div class="pos-hint" id="posHint">برای شروع، قیمت ورود را روی چارت کلیک کن.</div>
      </div>
      <aside class="pos-side">
        <div class="posdir" role="group" aria-label="جهت">
          <button type="button" data-dir="Buy" class="on">خرید / LONG</button>
          <button type="button" data-dir="Sell">فروش / SHORT</button>
        </div>
        <div class="pos-quickrow">
          <button id="posQuickLong" type="button" title="چیدمان سریع لانگ روی آخرین قیمت">⚡ Long</button>
          <button id="posQuickShort" type="button" title="چیدمان سریع شورت روی آخرین قیمت">⚡ Short</button>
          <button id="posSnap" class="ghost on" type="button" aria-pressed="true" title="چسبیدن خطوط به سقف/کف کندل‌ها">🧲</button>
        </div>
        <div class="pos-steps" id="posSteps" aria-hidden="true">
          <span data-pstep="entry">۱ ورود</span><i></i><span data-pstep="stop">۲ حد ضرر</span><i></i><span data-pstep="target">۳ حد سود</span><i></i><span data-pstep="exit">۴ خروج</span>
        </div>
        <div class="pos-inputs">
          <div class="field"><label for="posEntry">ورود</label><input id="posEntry" type="number" step="any" inputmode="decimal"></div>
          <div class="field"><label for="posStop">حد ضرر</label><input id="posStop" type="number" step="any" inputmode="decimal"></div>
          <div class="field"><label for="posTarget">حد سود</label><input id="posTarget" type="number" step="any" inputmode="decimal"></div>
          <div class="field"><label for="posLev">لوریج (۱:)</label><input id="posLev" type="number" step="1" min="1" max="${LIMITS.MAX_LEV}" value="${st.lev}"></div>
          <div class="field"><label for="posMargin">مارجین (دلار)</label><input id="posMargin" type="number" step="any" min="0" value="${st.margin}"></div>
        </div>
        <div class="pos-stats" id="posStats" aria-live="polite"></div>
        <div class="pos-watch" id="posWatch">
          <button type="button" class="pos-watch-head" id="posWatchToggle" aria-expanded="false" aria-controls="posWatchBody" title="نمایش یا پنهان کردن رصد خروج">
            <b>خروج مارجین</b><span id="posMarginState" class="pos-state">—</span><i class="pos-watch-caret" aria-hidden="true"></i>
          </button>
          <div class="pos-watch-body" id="posWatchBody" hidden>
            <div class="pos-inputs">
              <div class="field"><label for="posExit">قیمت خروج</label><input id="posExit" type="number" step="any" inputmode="decimal"></div>
              <div class="field"><label for="posExitPct">درصد خروج (%)</label><input id="posExitPct" type="number" step="1" min="0" max="100" inputmode="numeric" value="${st.exitPct}"></div>
              <div class="field"><label for="posMM">مارجین نگهداری (%)</label><input id="posMM" type="number" step="0.1" min="0" max="20" value="${st.mm}"></div>
            </div>
            <div class="pos-pctbar" role="group" aria-label="درصد خروج سریع">
              ${[10, 25, 50, 100].map(p => `<button type="button" class="ghost${p === st.exitPct ? ' on' : ''}" data-exitpct="${p}">${p}%</button>`).join('')}
            </div>
            <div class="pos-stats" id="posWatchStats" aria-live="polite"></div>
          </div>
        </div>
        <button id="posSave" class="pos-save" type="button" disabled>ساخت معامله از این پوزیشن</button>
        <div class="pos-actions">
          <button id="posClear" class="ghost" type="button">پاک کردن</button>
          <button id="posFit" class="ghost" type="button">بازنشاندن چارت</button>
        </div>
        <small class="muted">بعد از ساخت، فرم معامله با همین قیمت‌ها پر می‌شود و بقیهٔ متغیرها (استراتژی، حالت ذهنی، سشن و…) را خودت وارد می‌کنی.</small>
      </aside>
    </div>
  </section>`;

  const $id = id => root.querySelector('#' + id);
  const canvas = $id('posCanvas'), ctx = canvas.getContext('2d');
  const chartBox = $id('posChartBox'), card = root.querySelector('.pos-card');
  const inputs = { entry: $id('posEntry'), stop: $id('posStop'), target: $id('posTarget'), lev: $id('posLev'), margin: $id('posMargin'), exit: $id('posExit'), exitPct: $id('posExitPct'), mm: $id('posMM') };
  const exitPctBtns = [...root.querySelectorAll('[data-exitpct]')];
  const stats = $id('posStats'), watchStats = $id('posWatchStats'), marginState = $id('posMarginState'), hint = $id('posHint'), saveBtn = $id('posSave'), feed = $id('posFeed');
  const watchToggle = $id('posWatchToggle'), watchBody = $id('posWatchBody'), watchCard = $id('posWatch');
  const loadBox = $id('posLoading'), loadText = $id('posLoadText');
  const liveEl = root.querySelector('.pos-live'), snapBtn = $id('posSnap'), fullBtn = $id('posFull');
  const modeBtns = [...root.querySelectorAll('[data-mode]')], dirBtns = [...root.querySelectorAll('[data-dir]')], tfBtns = [...root.querySelectorAll('[data-tf]')];
  const styleBtns = [...root.querySelectorAll('[data-ctype]')], indBtns = [...root.querySelectorAll('[data-ind]')];
  let W = 0, H = 0, raf = 0, pulseFrom = 0, seq = 0;

  let palette = null;
  const css = () => {
    if (palette) return palette;
    const c = getComputedStyle(document.body), v = (k, f) => c.getPropertyValue(k).trim() || f;
    palette = {
      accent: v('--accent', '#8b9cff'), green: v('--green', '#35d6a0'), red: v('--red', '#ff7188'),
      muted: v('--muted', '#9aa9c4'), line: v('--line', '#263957'), panel: v('--panel', '#111b30'),
      panel2: v('--panel2', '#17243d'), text: v('--text', '#eef4ff'),
      ema20: '#f0b90b', ema50: '#4cc9f0', boll: '#8b9cff',
      light: document.body.dataset.theme === 'light'
    };
    return palette;
  };
  const resetPalette = () => { palette = null; };
  const isChartVisible = () => {
    if (!card.isConnected) return false;
    if (card.classList.contains('pos-full')) return true;
    const page = card.closest('.page');
    return !page || page.classList.contains('active');
  };

  const measure = () => {
    // اندازهٔ layout را بگیر، نه rect متأثر از transform انیمیشن‌ها
    const w = canvas.clientWidth || chartBox.clientWidth - 2;
    const h = canvas.clientHeight || chartBox.clientHeight - 2;
    W = Math.max(240, w); H = Math.max(220, h);
    // سقف DPR برای جلوگیری از رندر چندبرابری پیکسل‌ها روی نمایشگرهای پرچگال
    const d = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
  };

  const plot = () => {
    const x1 = Math.max(80, W - 78), pw = x1 - 10;
    // فضای خالی سمت راست کندل‌ها برای آینده/جابه‌جایی راحت‌تر خطوط
    const fx = Math.max(40, x1 - clamp(pw * 0.17, 42, 130));
    const axisBottom = Math.max(60, H - 26);
    const hasVol = st.ind.vol && hasVolume();
    const volH = hasVol ? clamp(H * 0.16, 36, 74) : 0;
    const y1 = Math.max(60, axisBottom - (volH ? volH + 8 : 0));
    return { x0: 10, y0: 12, x1, fx, y1, axisBottom, volTop: y1 + 8, volBottom: axisBottom - 2 };
  };
  const timeWidth = (area = plot()) => Math.max(40, area.fx - area.x0);

  const visible = () => {
    const n = st.candles.length;
    if (!n) return { start: 0, end: 0, span: 0 };
    const span = clamp(Math.round(st.view.span || n), Math.min(24, n), n);
    const end = clamp(Math.round(st.view.end || n), span, n);
    return { start: end - span, end, span };
  };

  const last = (vis = visible()) => {
    const i = Math.max(0, Math.min(st.candles.length - 1, vis.end - 1));
    return st.candles[i] ? st.candles[i].c : 0;
  };

  const priceRange = (vis = visible()) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = vis.start; i < vis.end; i++) {
      const k = st.candles[i]; if (!k) continue;
      if (k.l < lo) lo = k.l; if (k.h > hi) hi = k.h;
    }
    for (const v of [st.entry, st.stop, st.target, st.exit]) if (+v > 0) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1 };
    if (hi - lo < hi * 1e-8) { const d = Math.max(hi * 0.004, 1e-8); lo -= d; hi += d; }
    const pad = (hi - lo) * 0.075;
    return { lo: lo - pad, hi: hi + pad };
  };

  const priceY = (p, r = priceRange(), area = plot()) => area.y0 + (r.hi - p) / (r.hi - r.lo) * (area.y1 - area.y0);
  const yPrice = (y, r = priceRange(), area = plot()) => r.hi - (y - area.y0) / (area.y1 - area.y0) * (r.hi - r.lo);

  const niceStep = raw => {
    const n = Math.abs(+raw || 0);
    if (!(n > 0)) return 1;
    const exp = Math.floor(Math.log10(n)), f = n / 10 ** exp;
    const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nf * 10 ** exp;
  };
  const niceTicks = (lo, hi, count = 6) => {
    const step = niceStep((hi - lo) / Math.max(3, count)), out = [];
    for (let v = Math.ceil(lo / step) * step, i = 0; v <= hi + step * .001 && i < 12; v += step, i++) out.push(v);
    return { ticks: out.length >= 2 ? out : [lo, hi], step };
  };
  const tickText = (v, step) => {
    const d = clamp(decimals(step), 2, 8);
    return (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  const volumeText = v => {
    const n = Math.abs(+v || 0);
    return n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(2) + 'K' : n.toFixed(2);
  };
  const emaSeries = (values, period) => {
    const out = new Array(values.length).fill(NaN), k = 2 / (period + 1);
    let prev = 0;
    for (let i = 0; i < values.length; i++) {
      const v = +values[i] || 0;
      prev = i === 0 ? v : v * k + prev * (1 - k);
      if (i >= period - 1) out[i] = prev;
    }
    return out;
  };
  const bollSeries = (values, period = 20, mult = 2) => {
    const out = new Array(values.length).fill(null);
    let sum = 0, sq = 0;
    for (let i = 0; i < values.length; i++) {
      const v = +values[i] || 0;
      sum += v; sq += v * v;
      if (i >= period) { const old = +values[i - period] || 0; sum -= old; sq -= old * old; }
      if (i >= period - 1) {
        const mid = sum / period, sd = Math.sqrt(Math.max(0, sq / period - mid * mid));
        out[i] = { mid, upper: mid + mult * sd, lower: mid - mult * sd };
      }
    }
    return out;
  };

  let seriesRef = null, seriesCache = null, volumeRef = null, volumeFlag = false;
  const chartSeries = () => {
    if (seriesRef === st.candles && seriesCache) return seriesCache;
    const closes = st.candles.map(k => k.c);
    seriesRef = st.candles;
    seriesCache = { ema20: emaSeries(closes, 20), ema50: emaSeries(closes, 50), boll: bollSeries(closes, 20, 2) };
    return seriesCache;
  };
  const hasVolume = () => {
    if (volumeRef !== st.candles) { volumeRef = st.candles; volumeFlag = st.candles.some(k => k.v > 0); }
    return volumeFlag;
  };

  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
    }
  };
  const pill = (x, y, text, bg, fg = '#07111f', font = 'bold 11px Tahoma, Segoe UI, sans-serif') => {
    ctx.font = font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
    const w = ctx.measureText(text).width + 14, h = 20;
    roundRect(x, y, w, h, 6); ctx.fillStyle = bg; ctx.fill();
    ctx.fillStyle = fg; ctx.fillText(text, x + 7, y + h / 2 + 0.5);
    return { w, h };
  };

  let drawErr = 0;
  function draw() {
    if (!canvas.isConnected || !isChartVisible()) return;
    try {
    const C = css(), area = plot(), vis = visible(), range = priceRange(vis);
    ctx.clearRect(0, 0, W, H);
    ctx.direction = 'ltr';
    if (!st.candles.length) {
      ctx.fillStyle = C.muted; ctx.font = '13px Tahoma, Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(st.loading ? 'در حال گرفتن داده از Bitunix…' : 'داده‌ای برای نمایش نیست', W / 2, H / 2);
      return;
    }
    const pw = area.x1 - area.x0, ph = area.y1 - area.y0;
    const step = timeWidth(area) / vis.span;
    const bodyW = clamp(step * 0.66, 1.5, 14);
    const ago = performance.now() - pulseFrom;
    const pulse = ago < 520 ? 1 - Math.max(0, ago) / 520 : 0;
    const grid = niceTicks(range.lo, range.hi, 6);
    const series = chartSeries();
    const ema20 = st.ind.ema ? series.ema20 : null;
    const ema50 = st.ind.ema ? series.ema50 : null;
    const boll = st.ind.boll ? series.boll : null;
    const xAt = i => area.x0 + ((i - vis.start) + 0.5) * step;

    // پس‌زمینه چارت
    const bg = ctx.createLinearGradient(0, area.y0, 0, area.axisBottom);
    bg.addColorStop(0, C.light ? '#ffffff' : '#111c33');
    bg.addColorStop(1, C.light ? '#edf3ff' : '#0c1426');
    ctx.fillStyle = bg; ctx.fillRect(area.x0, area.y0, pw, area.axisBottom - area.y0);
    // محور قیمت
    ctx.fillStyle = C.panel2; ctx.globalAlpha = C.light ? .52 : .42;
    ctx.fillRect(area.x1, 0, W - area.x1, H);
    ctx.fillRect(0, area.axisBottom, W, H - area.axisBottom);
    ctx.globalAlpha = 1;
    // فضای آینده سمت راست آخرین کندل
    ctx.fillStyle = C.light ? 'rgba(82,111,229,.045)' : 'rgba(139,156,255,.055)';
    ctx.fillRect(area.fx, area.y0, area.x1 - area.fx, ph);

    // واترمارک
    ctx.save();
    ctx.fillStyle = C.text; ctx.globalAlpha = C.light ? .045 : .04; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${clamp(W * 0.05, 20, 46)}px Tahoma, Segoe UI, sans-serif`;
    ctx.fillText(st.offline ? 'OFFLINE' : st.symbol, W * 0.46, area.y0 + ph * 0.45);
    ctx.restore();

    // شبکه افقی + قیمت تمیز
    ctx.font = '11px Tahoma, Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    grid.ticks.forEach(v => {
      const y = priceY(v, range, area);
      if (y < area.y0 - 1 || y > area.y1 + 1) return;
      ctx.strokeStyle = C.line; ctx.globalAlpha = C.light ? .55 : .28; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(area.x0, y); ctx.lineTo(area.x1, y); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = C.muted;
      ctx.fillText(tickText(v, grid.step), area.x1 + 7, y);
    });

    // شبکه عمودی + زمان
    const timeCols = clamp(Math.floor(pw / 92), 2, 6);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i <= timeCols; i++) {
      const idx = vis.start + Math.round((vis.span - 1) * i / timeCols);
      const x = xAt(idx);
      ctx.strokeStyle = C.line; ctx.globalAlpha = C.light ? .42 : .18; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, area.y0); ctx.lineTo(x, area.y1); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = C.muted;
      const k = st.candles[idx]; if (k) ctx.fillText(timeLabel(k.t, st.tf), x, area.axisBottom + 13);
    }

    // پنل حجم
    if (st.ind.vol) {
      let maxV = 0;
      for (let i = vis.start; i < vis.end; i++) { const k = st.candles[i]; if (k && k.v > maxV) maxV = k.v; }
      ctx.strokeStyle = C.line; ctx.globalAlpha = C.light ? .5 : .35;
      ctx.beginPath(); ctx.moveTo(area.x0, area.y1 + 1); ctx.lineTo(area.x1, area.y1 + 1); ctx.stroke();
      ctx.globalAlpha = 1;
      if (maxV > 0) {
        for (let i = vis.start; i < vis.end; i++) {
          const k = st.candles[i]; if (!k || !(k.v > 0)) continue;
          const x = xAt(i);
          const h = Math.max(1, k.v / maxV * (area.volBottom - area.volTop));
          ctx.fillStyle = k.c >= k.o ? C.green : C.red; ctx.globalAlpha = C.light ? .32 : .28;
          ctx.fillRect(x - bodyW / 2, area.volBottom - h, bodyW, h);
        }
        ctx.globalAlpha = .85; ctx.fillStyle = C.muted; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.font = '10px Tahoma, Segoe UI, sans-serif'; ctx.fillText('Vol ' + volumeText(maxV), area.x0 + 4, area.volTop - 1);
      }
    }
    ctx.globalAlpha = 1;

    // باند بولینگر
    if (boll) {
      ctx.save();
      ctx.beginPath(); let started = false;
      for (let i = vis.start; i < vis.end; i++) {
        const b = boll[i]; if (!b) continue; const x = xAt(i), y = priceY(b.upper, range, area);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      for (let i = vis.end - 1; i >= vis.start; i--) {
        const b = boll[i]; if (!b) continue; ctx.lineTo(xAt(i), priceY(b.lower, range, area));
      }
      if (started) { ctx.closePath(); ctx.fillStyle = C.boll; ctx.globalAlpha = C.light ? .08 : .11; ctx.fill(); }
      ctx.restore();
      const strokeBand = key => {
        ctx.save(); ctx.strokeStyle = C.boll; ctx.globalAlpha = key === 'mid' ? .35 : .28; ctx.lineWidth = key === 'mid' ? 1 : 1;
        if (key !== 'mid') ctx.setLineDash([4, 4]); ctx.beginPath(); let on = false;
        for (let i = vis.start; i < vis.end; i++) { const b = boll[i]; if (!b) continue; const x = xAt(i), y = priceY(b[key], range, area); if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y); }
        if (on) ctx.stroke(); ctx.restore();
      };
      strokeBand('upper'); strokeBand('lower'); strokeBand('mid');
    }

    // نمودار خطی/ناحیه‌ای
    if (st.style !== 'candles') {
      if (st.style === 'area') {
        ctx.save(); ctx.beginPath(); let on = false, firstX = 0, lastX = 0;
        for (let i = vis.start; i < vis.end; i++) { const k = st.candles[i]; if (!k) continue; const x = xAt(i), y = priceY(k.c, range, area); if (!on) { ctx.moveTo(x, y); on = true; firstX = x; } else ctx.lineTo(x, y); lastX = x; }
        if (on) {
          ctx.lineTo(lastX, area.y1); ctx.lineTo(firstX, area.y1); ctx.closePath();
          const g = ctx.createLinearGradient(0, area.y0, 0, area.y1);
          g.addColorStop(0, C.accent + (C.light ? '33' : '44')); g.addColorStop(1, C.accent + '00');
          ctx.fillStyle = g; ctx.fill();
        }
        ctx.restore();
      }
      ctx.save(); ctx.strokeStyle = C.accent; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); let on = false;
      for (let i = vis.start; i < vis.end; i++) { const k = st.candles[i]; if (!k) continue; const x = xAt(i), y = priceY(k.c, range, area); if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y); }
      ctx.stroke(); ctx.restore();
    } else {
      // کندل‌ها
      for (let i = vis.start; i < vis.end; i++) {
        const k = st.candles[i]; if (!k) continue;
        const x = xAt(i), up = k.c >= k.o, color = up ? C.green : C.red;
        const yO = priceY(k.o, range, area), yC = priceY(k.c, range, area);
        const yH = priceY(k.h, range, area), yL = priceY(k.l, range, area);
        ctx.strokeStyle = color; ctx.globalAlpha = .95; ctx.lineWidth = Math.max(1, Math.min(1.6, bodyW * 0.18));
        ctx.beginPath(); ctx.moveTo(x, yH); ctx.lineTo(x, yL); ctx.stroke();
        const top = Math.min(yO, yC), h = Math.max(1.2, Math.abs(yC - yO));
        ctx.fillStyle = color; ctx.globalAlpha = C.light ? .92 : .88;
        ctx.fillRect(x - bodyW / 2, top, bodyW, h);
        if (!up) { ctx.strokeStyle = color; ctx.globalAlpha = .95; ctx.lineWidth = 1; ctx.strokeRect(x - bodyW / 2, top, bodyW, h); }
      }
      ctx.globalAlpha = 1;
    }

    // EMA
    const drawLine = (series, color, width, dash) => {
      ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = .95; if (dash) ctx.setLineDash(dash);
      ctx.beginPath(); let on = false;
      for (let i = vis.start; i < vis.end; i++) { const v = series[i]; if (!Number.isFinite(v)) continue; const x = xAt(i), y = priceY(v, range, area); if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y); }
      if (on) ctx.stroke(); ctx.restore();
    };
    if (ema20) drawLine(ema20, C.ema20, 1.35);
    if (ema50) drawLine(ema50, C.ema50, 1.35);

    // لجند اندیکاتورها
    const legend = [];
    if (ema20) legend.push(['EMA20', C.ema20]);
    if (ema50) legend.push(['EMA50', C.ema50]);
    if (boll) legend.push(['BOLL(20,2)', C.boll]);
    if (legend.length) {
      ctx.save(); ctx.font = 'bold 10px Tahoma, Segoe UI, sans-serif'; ctx.direction = 'ltr';
      const widths = legend.map(([text]) => ctx.measureText(text).width + 18);
      const total = widths.reduce((a, b) => a + b, 0) + (legend.length - 1) * 6;
      let lx = area.x1 - 8 - total, ly = area.y0 + 6;
      if (total <= pw - 24) {
        ctx.globalAlpha = C.light ? .9 : .82; ctx.fillStyle = C.panel; ctx.strokeStyle = C.line; ctx.lineWidth = 1;
        roundRect(lx - 5, ly - 2, total + 10, 18, 5); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        legend.forEach(([text, color], i) => {
          ctx.fillStyle = color; ctx.fillRect(lx, ly + 6, 10, 2.4);
          ctx.fillText(text, lx + 13, ly + 7);
          lx += widths[i] + 6;
        });
      }
      ctx.restore();
    }

    // ناحیه ریسک/ریوارد
    const zone = (a, b, color) => {
      if (!(a > 0) || !(b > 0)) return;
      const ya = priceY(a, range, area), yb = priceY(b, range, area);
      const top = Math.max(area.y0, Math.min(ya, yb)), bottom = Math.min(area.y1, Math.max(ya, yb));
      if (bottom <= top) return;
      const g = ctx.createLinearGradient(0, top, 0, bottom);
      g.addColorStop(0, color + '08'); g.addColorStop(.5, color + '24'); g.addColorStop(1, color + '08');
      ctx.save(); ctx.globalAlpha = .7; ctx.fillStyle = g; ctx.fillRect(area.x0, top, pw, bottom - top); ctx.restore();
    };
    zone(st.entry, st.stop, C.red);
    zone(st.entry, st.target, C.green);

    // خطوط پوزیشن
    const level = (key, value, color, label) => {
      if (!(+value > 0)) return;
      const y = priceY(value, range, area);
      if (!Number.isFinite(y)) return;
      const active = st.hoverKey === key || st.drag === key;
      const glow = st.flashKey === key && performance.now() - st.flashAt < 500;
      ctx.save();
      if (active || glow) { ctx.shadowColor = color; ctx.shadowBlur = active ? 18 : 24; }
      ctx.strokeStyle = color; ctx.lineWidth = active ? 2.4 : 1.7; ctx.globalAlpha = active ? 1 : .92;
      ctx.setLineDash([8, 5]);
      ctx.beginPath(); ctx.moveTo(area.x0, y); ctx.lineTo(area.x1, y); ctx.stroke();
      ctx.setLineDash([]); ctx.restore();
      const pct = st.entry > 0 && key !== 'entry' ? ((+value - st.entry) / st.entry * 100) : null;
      const qty = key === 'exit' && st.exitPct < 100 ? ` · ${(+st.exitPct).toFixed(0)}%` : '';
      const text = `${label}${qty} ${px(value)}${pct == null ? '' : `  ${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`}`;
      ctx.font = 'bold 11px Tahoma, Segoe UI, sans-serif';
      const tw = ctx.measureText(text).width + 14;
      const bx = area.x0 + 6, by = clamp(y - 10, area.y0 + 1, area.y1 - 21);
      roundRect(bx, by, tw, 20, 6); ctx.fillStyle = color; ctx.fill();
      ctx.fillStyle = '#07111f'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
      ctx.fillText(text, bx + 7, by + 10.5);
      const hx = area.x1 - 14, rad = active ? 15 : 12;
      ctx.beginPath(); ctx.arc(hx, y, rad, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
      ctx.lineWidth = 2.2; ctx.strokeStyle = C.panel; ctx.stroke();
      ctx.strokeStyle = '#07111f'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(hx - 5, y - 3); ctx.lineTo(hx + 5, y - 3); ctx.moveTo(hx - 5, y + 3); ctx.lineTo(hx + 5, y + 3); ctx.stroke();
    };
    level('stop', st.stop, C.red, 'SL');
    level('target', st.target, C.green, 'TP');
    level('exit', st.exit, C.ema20, 'EXIT');
    level('entry', st.entry, C.accent, 'ENTRY');

    // خط لیکوئیدیشن تقریبی (بدون دستگیره؛ فقط اگر در محدودهٔ دید باشد)
    const lq = compute().liq;
    if (lq > 0) {
      const y = priceY(lq, range, area);
      if (y >= area.y0 && y <= area.y1) {
        ctx.save();
        ctx.strokeStyle = '#ffb86b'; ctx.globalAlpha = .82; ctx.lineWidth = 1.4; ctx.setLineDash([2, 5]);
        ctx.beginPath(); ctx.moveTo(area.x0, y); ctx.lineTo(area.x1, y); ctx.stroke(); ctx.setLineDash([]);
        const text = `LIQ ${px(lq)}`;
        ctx.font = 'bold 10px Tahoma, Segoe UI, sans-serif';
        const tw = ctx.measureText(text).width + 14;
        const by = clamp(y - 9, area.y0 + 1, area.y1 - 19);
        roundRect(area.x0 + 6, by, tw, 18, 5); ctx.fillStyle = '#ffb86b'; ctx.fill();
        ctx.fillStyle = '#07111f'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
        ctx.fillText(text, area.x0 + 13, by + 9);
        ctx.restore();
      }
    }

    // قیمت آخر
    const lp = last(vis);
    if (lp > 0) {
      const k = st.candles[vis.end - 1] || st.candles[st.candles.length - 1];
      const up = k && k.c >= k.o, y = priceY(lp, range, area), color = up ? C.green : C.red;
      ctx.strokeStyle = color; ctx.globalAlpha = .85; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(area.x0, y); ctx.lineTo(area.x1, y); ctx.stroke(); ctx.setLineDash([]);
      const text = px(lp);
      ctx.font = 'bold 11px Tahoma, Segoe UI, sans-serif';
      const tw = ctx.measureText(text).width + 12;
      ctx.globalAlpha = 1; ctx.fillStyle = color;
      roundRect(area.x1 + 2, y - 9, tw, 18, 5); ctx.fill();
      ctx.fillStyle = '#07111f'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
      ctx.fillText(text, area.x1 + 8, y + .5);
      if (pulse > 0) {
        ctx.beginPath(); ctx.arc(area.fx, y, 3.5 + 12 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.globalAlpha = .16 * pulse; ctx.fill();
        ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(area.fx, y, 3.2, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
      }
    }

    // کراس‌هیر + اطلاعات کندل
    if (st.hover && st.hover.x >= area.x0 && st.hover.x <= area.x1 && st.hover.y >= area.y0 && st.hover.y <= area.axisBottom) {
      const { x, y } = st.hover;
      const inPrice = y >= area.y0 && y <= area.y1;
      ctx.strokeStyle = C.muted; ctx.globalAlpha = .45; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, area.y0); ctx.lineTo(x, area.axisBottom); ctx.stroke();
      if (inPrice) { ctx.beginPath(); ctx.moveTo(area.x0, y); ctx.lineTo(area.x1, y); ctx.stroke(); }
      ctx.setLineDash([]);
      if (inPrice) {
        const priceText = tickText(yPrice(y, range, area), grid.step);
        const tw = (ctx.font = '11px Tahoma, Segoe UI, sans-serif', ctx.measureText(priceText).width + 12);
        ctx.globalAlpha = 1; ctx.fillStyle = C.panel; ctx.strokeStyle = C.line; ctx.lineWidth = 1;
        roundRect(area.x1 + 2, y - 10, tw, 20, 5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = C.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
        ctx.fillText(priceText, area.x1 + 8, y + .5);
      }

      const idx = clamp(vis.start + Math.floor((x - area.x0) / step), vis.start, vis.end - 1);
      const k = st.candles[idx];
      if (k) {
        const t = timeLabel(k.t, st.tf), ttw = (ctx.font = '11px Tahoma, Segoe UI, sans-serif', ctx.measureText(t).width + 12);
        const tx = clamp(x - ttw / 2, area.x0, area.x1 - ttw);
        ctx.globalAlpha = 1; ctx.fillStyle = C.accent; ctx.strokeStyle = C.accent;
        roundRect(tx, area.axisBottom + 3, ttw, 18, 5); ctx.fill();
        ctx.fillStyle = '#07111f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(t, tx + ttw / 2, area.axisBottom + 12);

        const chg = k.o ? (k.c - k.o) / k.o * 100 : 0;
        const bw = Math.min(250, pw - 16), bh = 50, bx = area.x0 + 8, by = area.y0 + 8;
        ctx.globalAlpha = C.light ? .96 : .92; ctx.fillStyle = C.panel; ctx.strokeStyle = C.line; ctx.lineWidth = 1;
        roundRect(bx, by, bw, bh, 8); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
        ctx.font = 'bold 10px Tahoma, Segoe UI, sans-serif'; ctx.fillStyle = C.muted;
        ctx.fillText(`${st.symbol}  ·  ${st.tf}  ·  ${st.source || 'Bitunix'}`, bx + 9, by + 12);
        ctx.font = '10px Tahoma, Segoe UI, sans-serif'; ctx.fillStyle = C.text;
        ctx.fillText(`O ${px(k.o)}  H ${px(k.h)}  L ${px(k.l)}  C ${px(k.c)}`, bx + 9, by + 29);
        if (k.v > 0) { ctx.fillStyle = C.muted; ctx.fillText(`Vol ${volumeText(k.v)}`, bx + 9, by + 42); }
        ctx.fillStyle = chg >= 0 ? C.green : C.red; ctx.textAlign = 'right';
        ctx.font = 'bold 11px Tahoma, Segoe UI, sans-serif';
        ctx.fillText(`${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`, bx + bw - 9, by + 29);
      }
    }

    // حباب کشیدن سطح
    if (st.drag && st.hover && +st[st.drag] > 0) {
      const color = st.drag === 'stop' ? C.red : st.drag === 'target' ? C.green : st.drag === 'exit' ? C.ema20 : C.accent;
      const label = st.drag === 'stop' ? 'SL' : st.drag === 'target' ? 'TP' : st.drag === 'exit' ? 'EXIT' : 'ENTRY';
      const pct = st.entry > 0 && st.drag !== 'entry' ? (st[st.drag] - st.entry) / st.entry * 100 : null;
      const qty = st.drag === 'exit' && st.exitPct < 100 ? ` · ${(+st.exitPct).toFixed(0)}%` : '';
      const text = `${label}${qty} ${px(st[st.drag])}${pct == null ? '' : `  ${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`}`;
      ctx.font = 'bold 11px Tahoma, Segoe UI, sans-serif';
      const tw = ctx.measureText(text).width + 16;
      const bx = clamp(st.hover.x + 14, area.x0 + 4, Math.max(area.x0 + 4, area.x1 - tw - 4));
      const by = clamp(st.hover.y - 34, area.y0 + 4, area.y1 - 24);
      roundRect(bx, by, tw, 22, 7); ctx.fillStyle = color; ctx.fill();
      ctx.fillStyle = '#07111f'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
      ctx.fillText(text, bx + 8, by + 11.5);
    }
    } catch (err) {
      if (!drawErr) { drawErr = 1; console.error(err); }
    }
  }

  // رندر هم‌زمان‌شده: چند تغییر در یک فریم فقط یک بار draw می‌شود.
  // انیمیشن کوتاه فقط تا زمانی که پالس/فلش دیده می‌شود ادامه دارد (نه ۸۲۰ms ثابت).
  let animUntil = 0;
  const frame = () => {
    raf = 0;
    draw();
    if (performance.now() < animUntil) raf = requestAnimationFrame(frame);
  };
  const requestDraw = () => {
    if (!raf && canvas.isConnected) raf = requestAnimationFrame(frame);
  };
  const kick = (ms = 0) => {
    const now = performance.now();
    // پالس آخرین قیمت فقط به تغییر واقعی قیمت/داده مربوط است، نه به hover/زوم ساده
    if (ms > 0) pulseFrom = now;
    animUntil = Math.max(animUntil, now + ms);
    requestDraw();
  };
  const flash = key => { st.flashKey = key; st.flashAt = performance.now(); };

  const readNumbers = () => {
    st.entry = +inputs.entry.value > 0 ? +inputs.entry.value : null;
    st.stop = +inputs.stop.value > 0 ? +inputs.stop.value : null;
    st.target = +inputs.target.value > 0 ? +inputs.target.value : null;
    st.exit = +inputs.exit.value > 0 ? +inputs.exit.value : null;
    st.exitPct = inputs.exitPct.value === '' ? 100 : clamp(+inputs.exitPct.value || 0, 0, 100);
    st.margin = Math.max(0, +inputs.margin.value || 0);
    st.mm = clamp(+inputs.mm.value || 0.5, 0, 20);
    st.lev = Math.min(LIMITS.MAX_LEV, Math.max(1, +inputs.lev.value || 1));
  };
  const writeNumbers = () => {
    const set = (el, v) => { if (document.activeElement !== el) el.value = v == null ? '' : String(+v); };
    set(inputs.entry, st.entry); set(inputs.stop, st.stop); set(inputs.target, st.target); set(inputs.exit, st.exit);
    if (document.activeElement !== inputs.exitPct) inputs.exitPct.value = String(st.exitPct ?? 100);
    exitPctBtns.forEach(b => b.classList.toggle('on', +b.dataset.exitpct === +st.exitPct));
    if (document.activeElement !== inputs.margin) inputs.margin.value = String(st.margin || '');
    if (document.activeElement !== inputs.mm) inputs.mm.value = String(st.mm ?? 0.5);
    if (document.activeElement !== inputs.lev) inputs.lev.value = String(st.lev || '');
  };

  const compute = () => computePosition({ entry: st.entry, stop: st.stop, target: st.target, direction: st.dir, margin: st.margin, leverage: st.lev, balance: bal });

  const watchRow = (l, v, cls = '') => `<div class="posrow"><span>${l}</span><b class="${cls}">${v}</b></div>`;
  const stateText = { safe: ['سالم', 'pos'], warn: ['هشدار', 'warn'], danger: ['خطر', 'neg'], unknown: ['—', ''] };
  function renderWatch(lp) {
    const w = marginWatch({ entry: st.entry, stop: st.stop, target: st.target, direction: st.dir, margin: st.margin, leverage: st.lev, last: lp, exit: st.exit, exitPct: st.exitPct, mmPct: st.mm, balance: bal });
    const tone = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';
    const signed = v => (v > 0 ? '+' : '') + usd(v);
    const [label, cls] = stateText[w.level] || stateText.unknown;
    const partial = w.exitPct < 100;
    const rows = [
      ['مارجین نگهداری', w.mmAmount > 0 ? usd(w.mmAmount) : '—'],
      [partial ? 'نسبت مارجین (کل)' : 'نسبت مارجین', w.ratio == null ? '—' : w.ratio === Infinity ? '∞' : w.ratio.toFixed(2) + '%', w.ratio >= 100 ? 'neg' : w.ratio >= 70 ? 'warn' : ''],
      ['فاصله تا لیکوئید', w.dist == null ? '—' : w.dist.toFixed(2) + '%', w.dist != null && w.dist <= 2 ? 'neg' : ''],
      ['PnL فعلی', w.size > 0 ? signed(w.pnlNow) : '—', tone(w.pnlNow)]
    ];
    if (w.exitPx) {
      rows.push([partial ? 'PnL خروج (بسته‌شده)' : 'PnL خروج', w.size > 0 ? signed(w.realizedPnl) : '—', tone(w.realizedPnl)]);
      rows.push(['R خروج', w.realizedR == null ? '—' : (w.realizedR > 0 ? '+' : '') + w.realizedR.toFixed(2) + 'R', tone(w.realizedR)]);
    }
    if (partial) {
      rows.push(['بسته‌شده', w.size > 0 ? `${w.exitPct.toFixed(0)}% · ${w.closedSize.toFixed(4)}` : w.exitPct.toFixed(0) + '%']);
      rows.push(['مارجین آزادشده', w.closedMargin > 0 ? usd(w.closedMargin) : '—']);
      rows.push(['مارجین باقی‌مانده', w.remainMargin > 0 ? usd(w.remainMargin) : '—']);
      rows.push(['مارجین نگهداری باقی', w.mmRemain > 0 ? usd(w.mmRemain) : '—']);
      rows.push(['نسبت مارجین باقی', w.ratioRemain == null ? '—' : w.ratioRemain === Infinity ? '∞' : w.ratioRemain.toFixed(2) + '%', w.ratioRemain >= 100 ? 'neg' : w.ratioRemain >= 70 ? 'warn' : '']);
      rows.push(['PnL باقی‌مانده', w.remainSize > 0 ? signed(w.remainPnl) : '—', tone(w.remainPnl)]);
      rows.push(['R از کل ریسک', w.bookedR == null ? '—' : (w.bookedR > 0 ? '+' : '') + w.bookedR.toFixed(2) + 'R', tone(w.bookedR)]);
    }
    const sig = rows.map(r => r.join(':')).join('|') + '|' + label;
    if (watchStats.dataset.sig !== sig) {
      watchStats.dataset.sig = sig;
      watchStats.innerHTML = rows.map(([l, v, c]) => watchRow(l, v, c)).join('');
    }
    if (marginState.dataset.sig !== label) {
      marginState.dataset.sig = label;
      marginState.textContent = label;
      marginState.className = 'pos-state ' + cls;
    }
  }

  function renderStats() {
    const c = compute();
    const lp = last();
    const row = (l, v, cls = '') => `<div class="posrow"><span>${l}</span><b class="${cls}">${v}</b></div>`;
    const html = row('آخرین قیمت', lp ? px(lp) : '—')
      + row('جهت', c.dir === 'Buy' ? 'LONG' : 'SHORT', c.dir === 'Buy' ? 'pos' : 'neg')
      + row('ریسک', c.risk > 0 ? usd(c.risk) : '—', 'neg')
      + row('ریسک از حساب', c.riskPct == null ? '—' : c.riskPct.toFixed(2) + '%')
      + row('سود در حد سود', c.reward > 0 ? usd(c.reward) : '—', 'pos')
      + row('R:R معامله', c.rr == null ? '—' : '1 : ' + c.rr.toFixed(2), 'hl')
      + row('سایز پوزیشن', c.size > 0 ? c.size.toFixed(6) : '—')
      + row('لیکوئیدیشن', c.liq == null ? '—' : px(c.liq));
    const sig = html.replace(/<[^>]+>/g, '|');
    if (stats.dataset.sig !== sig) {
      stats.dataset.sig = sig;
      stats.innerHTML = html;
      const now = performance.now();
      if (!st.drag && !st.pending && now - (stats._bumpedAt || 0) > 500) {
        stats._bumpedAt = now;
        stats.classList.remove('bump'); void stats.offsetWidth; stats.classList.add('bump');
      }
    }
    saveBtn.disabled = !c.ok;
    saveBtn.title = c.ok ? 'قیمت‌ها را به فرم معامله منتقل کن' : 'ورود، حد ضرر و حد سود را در سمت درست کامل کن';
    modeBtns.forEach(b => {
      const k = b.dataset.mode;
      b.classList.toggle('on', k === st.mode);
      b.classList.toggle('done', +st[k] > 0);
    });
    tfBtns.forEach(b => b.classList.toggle('on', b.dataset.tf === st.tf));
    dirBtns.forEach(b => b.classList.toggle('on', b.dataset.dir === st.dir));
    styleBtns.forEach(b => b.classList.toggle('on', b.dataset.ctype === st.style));
    indBtns.forEach(b => b.classList.toggle('on', !!st.ind[b.dataset.ind]));
    root.querySelectorAll('[data-pstep]').forEach(el => {
      const k = el.dataset.pstep;
      el.classList.toggle('done', +st[k] > 0);
      el.classList.toggle('on', st.mode === k && !(+st[k] > 0));
    });
    hint.textContent = st.loading
      ? 'در حال گرفتن داده از Bitunix…'
      : st.offline
        ? 'دادهٔ زنده در دسترس نیست؛ آخرین داده حفظ شده و قیمت دستی هم فعال است.'
        : !st.entry ? 'برای شروع، قیمت ورود را روی چارت کلیک کن.'
          : !st.stop ? 'حالا حد ضرر را بگذار (خرید: پایین‌تر از ورود، فروش: بالاتر).'
            : !c.sideOk ? 'حد ضرر سمت اشتباه است؛ آن را بکش یا جهت را عوض کن.'
              : !st.target ? 'حالا حد سود را بگذار تا R:R حساب شود.'
                : !c.ok ? 'حد سود سمت اشتباه است؛ آن را در جهت معامله بکش.'
                  : !st.exit ? 'قیمت خروج اختیاری است؛ برای رصد مارجین و R خروج آن را هم بگذار.'
                    : 'آماده است؛ خط‌ها را بکش یا «ساخت معامله» را بزن. اسکرول = زوم، کشیدن فضای خالی = جابه‌جایی.';
    hint.classList.toggle('offline', st.offline);
    feed.textContent = st.loading && !st.candles.length ? 'در حال اتصال…' : st.offline ? 'نمایشی' : (st.source || 'Bitunix');
    if (liveEl) liveEl.title = st.offline ? 'دادهٔ نمایشی' : 'منبع داده: ' + (st.source || 'Bitunix');
    liveEl?.classList.toggle('offline', st.offline);
    loadBox?.classList.toggle('on', st.loading && !st.candles.length);
    if (loadText) loadText.textContent = st.loading ? 'در حال گرفتن داده از Bitunix…' : 'آماده';
    snapBtn?.classList.toggle('on', st.snap);
    snapBtn?.setAttribute('aria-pressed', String(st.snap));
    renderWatch(lp);
  }

  let statsRaf = 0;
  const queueStats = () => {
    if (statsRaf) return;
    statsRaf = requestAnimationFrame(() => { statsRaf = 0; renderStats(); });
  };

  const refresh = (redraw = true) => { if (redraw) kick(520); writeNumbers(); renderStats(); };
  const nextMode = () => {
    const c = compute();
    if (!(+st.entry > 0) || !c.sideOk) { st.mode = 'stop'; return; }
    if (!(+st.target > 0) || !c.targetSide) { st.mode = 'target'; return; }
    if (!(+st.exit > 0)) { st.mode = 'exit'; return; }
    st.mode = 'exit';
  };

  const snapPrice = v => {
    if (!st.snap || !st.candles.length) return roundPrice(v);
    const area = plot(), range = priceRange(), vis = visible();
    const targetY = priceY(v, range, area);
    let best = v, bd = 11;
    for (let i = vis.start; i < vis.end; i++) {
      const k = st.candles[i]; if (!k) continue;
      for (const p of [k.h, k.l, k.c, k.o]) {
        const d = Math.abs(priceY(p, range, area) - targetY);
        if (d < bd) { bd = d; best = p; }
      }
    }
    return roundPrice(best);
  };

  const placeLevel = (key, y) => {
    const v = snapPrice(yPrice(y));
    if (!(v > 0)) return;
    st[key] = v; flash(key); nextMode(); refresh();
  };

  const hitLevel = y => {
    const area = plot(), range = priceRange(); let best = null, bd = 24;
    for (const [k, v] of [['entry', st.entry], ['stop', st.stop], ['target', st.target], ['exit', st.exit]]) {
      if (!(+v > 0)) continue;
      const d = Math.abs(priceY(v, range, area) - y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };

  const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const inside = (x, y) => { const a = plot(); return x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1; };

  const setDefaults = () => {
    const lp = last();
    if (!(lp > 0)) return;
    const vis = visible(), n = Math.min(14, vis.span);
    let atr = 0;
    for (let i = vis.end - n; i < vis.end; i++) { const k = st.candles[i]; if (k) atr += k.h - k.l; }
    atr = atr > 0 ? atr / n : lp * 0.006;
    const dist = Math.max(atr * 1.35, lp * 0.003);
    const sign = st.dir === 'Buy' ? 1 : -1;
    st.entry = roundPrice(lp);
    st.stop = roundPrice(lp - sign * dist);
    st.target = roundPrice(lp + sign * dist * 2);
    st.exit = null;
    st.exitPct = 100;
    st.mode = 'entry';
  };

  const quickSetup = (dir = st.dir) => {
    st.dir = dir === 'Sell' ? 'Sell' : 'Buy';
    setDefaults(); flash('entry'); refresh();
  };

  /** زوم حول یک نقطه از چارت */
  const zoom = factor => {
    const n = st.candles.length; if (!n) return;
    const vis = visible(), center = vis.start + vis.span / 2;
    const span = clamp(Math.round(vis.span * factor), Math.min(24, n), n);
    st.view.span = span;
    st.view.end = clamp(Math.round(center + span / 2), span, n);
    kick();
  };
  const fit = () => { const n = st.candles.length; if (!n) return; st.view.span = n; st.view.end = n; kick(); };

  canvas.addEventListener('pointerdown', e => {
    const { x, y } = local(e);
    if (!inside(x, y)) return;
    st.hover = { x, y };
    const hit = hitLevel(y);
    if (hit) {
      st.drag = hit; st.hoverKey = hit; flash(hit);
      canvas.dataset.cursor = 'ns-resize';
    } else {
      st.pending = { x, y, end: st.view.end, span: st.view.span || visible().span, moved: false };
      canvas.dataset.cursor = 'grabbing';
    }
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    requestDraw();
  });

  canvas.addEventListener('pointermove', e => {
    const { x, y } = local(e);
    st.hover = { x, y };
    if (st.drag) {
      const a = plot();
      const v = snapPrice(yPrice(clamp(y, a.y0, a.y1), priceRange(), a));
      if (v > 0) { st[st.drag] = v; flash(st.drag); writeNumbers(); queueStats(); }
      requestDraw(); return;
    }
    if (st.pending) {
      const dx = x - st.pending.x;
      if (Math.abs(dx) > 6) st.pending.moved = true;
      if (st.pending.moved) {
        const area = plot(), n = st.candles.length;
        const end = clamp(st.pending.end - Math.round(dx / timeWidth(area) * st.pending.span), st.pending.span, n);
        st.view.end = end; st.view.span = st.pending.span;
        canvas.dataset.cursor = 'grabbing';
      }
      requestDraw(); return;
    }
    const hit = hitLevel(y);
    st.hoverKey = hit;
    canvas.dataset.cursor = hit ? 'ns-resize' : 'crosshair';
    requestDraw();
  });

  const endPointer = () => {
    if (st.drag) {
      flash(st.drag); st.drag = null;
      canvas.dataset.cursor = 'crosshair'; refresh();
      return;
    }
    if (st.pending) {
      const pending = st.pending; st.pending = null;
      canvas.dataset.cursor = 'crosshair';
      if (!pending.moved && inside(pending.x, pending.y)) placeLevel(st.mode, pending.y);
      else { renderStats(); kick(); }
    }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', () => { st.drag = null; st.pending = null; refresh(); });
  canvas.addEventListener('pointerleave', () => { if (!st.drag && !st.pending) { st.hover = null; st.hoverKey = null; kick(); } });
  canvas.addEventListener('dblclick', fit);

  canvas.addEventListener('wheel', e => {
    const n = st.candles.length; if (!n) return;
    e.preventDefault();
    const area = plot(), { x } = local(e), vis = visible();
    const fx = x >= area.x0 && x <= area.x1 ? clamp((x - area.x0) / timeWidth(area), 0, 1) : 0.5;
    const anchor = vis.start + fx * vis.span;
    const span = clamp(Math.round(vis.span * (e.deltaY > 0 ? 1.18 : .84)), Math.min(24, n), n);
    st.view.span = span;
    st.view.end = clamp(Math.round(anchor + (1 - fx) * span), span, n);
    kick();
  }, { passive: false });

  canvas.addEventListener('keydown', e => {
    if (e.key === 'f' || e.key === 'F') { fit(); e.preventDefault(); return; }
    if (e.key === '+' || e.key === '=') { zoom(.8); e.preventDefault(); return; }
    if (e.key === '-') { zoom(1.25); e.preventDefault(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const n = st.candles.length, vis = visible();
      if (!n) return;
      const delta = e.key === 'ArrowLeft' ? -5 : 5;
      st.view.end = clamp(st.view.end + delta, vis.span, n); kick(); e.preventDefault(); return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const k = st.mode;
      if (!(+st[k] > 0)) return;
      const r = priceRange(), step = (r.hi - r.lo) / 180;
      st[k] = roundPrice(st[k] + (e.key === 'ArrowUp' ? step : -step));
      flash(k); refresh(); e.preventDefault();
    }
  });

  const toggleFull = () => {
    const on = card.classList.toggle('pos-full');
    document.body.classList.toggle('pos-full-open', on);
    fullBtn.setAttribute('aria-pressed', String(on));
    setTimeout(() => { measure(); draw(); }, 60);
    setTimeout(() => { measure(); draw(); }, 420);
  };

  $id('posReload').addEventListener('click', () => reload());
  $id('posFit').addEventListener('click', fit);
  fullBtn.addEventListener('click', toggleFull);
  snapBtn.addEventListener('click', () => { st.snap = !st.snap; renderStats(); });
  $id('posQuickLong').addEventListener('click', () => quickSetup('Buy'));
  $id('posQuickShort').addEventListener('click', () => quickSetup('Sell'));
  modeBtns.forEach(b => b.addEventListener('click', () => { st.mode = b.dataset.mode; flash(st.mode); refresh(); }));
  dirBtns.forEach(b => b.addEventListener('click', () => {
    const dir = b.dataset.dir;
    if (dir === st.dir) return;
    st.dir = dir;
    if (st.entry > 0) {
      const e = st.entry;
      if (st.stop > 0 && (dir === 'Buy' ? st.stop > e : st.stop < e)) st.stop = roundPrice(2 * e - st.stop);
      if (st.target > 0 && (dir === 'Buy' ? st.target < e : st.target > e)) st.target = roundPrice(2 * e - st.target);
    }
    flash('entry'); refresh();
  }));
  tfBtns.forEach(b => b.addEventListener('click', () => { if (b.dataset.tf === st.tf) return; st.tf = b.dataset.tf; reload(true); }));
  styleBtns.forEach(b => b.addEventListener('click', () => {
    if (st.style === b.dataset.ctype) return;
    st.style = b.dataset.ctype; saveChartStyle(); kick(); renderStats();
  }));
  indBtns.forEach(b => b.addEventListener('click', () => {
    st.ind[b.dataset.ind] = !st.ind[b.dataset.ind]; saveChartStyle(); kick(); renderStats();
  }));
  root.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.zoom === 'fit') fit(); else zoom(b.dataset.zoom === 'in' ? .8 : 1.25);
  }));

  inputs.entry.addEventListener('input', () => { readNumbers(); flash('entry'); kick(520); queueStats(); });
  inputs.stop.addEventListener('input', () => { readNumbers(); flash('stop'); kick(520); queueStats(); });
  inputs.target.addEventListener('input', () => { readNumbers(); flash('target'); kick(520); queueStats(); });
  inputs.exit.addEventListener('input', () => { readNumbers(); flash('exit'); kick(520); queueStats(); });
  inputs.exitPct.addEventListener('input', () => { readNumbers(); writeNumbers(); kick(); queueStats(); });
  exitPctBtns.forEach(b => b.addEventListener('click', () => { inputs.exitPct.value = b.dataset.exitpct; readNumbers(); writeNumbers(); kick(); queueStats(); }));
  inputs.mm.addEventListener('input', () => { readNumbers(); queueStats(); });
  inputs.margin.addEventListener('input', () => { if (+inputs.margin.value < 0) inputs.margin.value = '0'; readNumbers(); queueStats(); });
  inputs.lev.addEventListener('input', () => {
    if (+inputs.lev.value > LIMITS.MAX_LEV) inputs.lev.value = String(LIMITS.MAX_LEV);
    if (+inputs.lev.value < 1 && inputs.lev.value !== '') inputs.lev.value = '1';
    readNumbers(); queueStats();
  });

  $id('posClear').addEventListener('click', () => { st.entry = st.stop = st.target = st.exit = null; st.exitPct = 100; st.mode = 'entry'; refresh(); });
  $id('posSymbol').addEventListener('change', () => reload(false));
  $id('posSymbol').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); reload(false); } });

  // پنل خروج/مارجین به‌صورت پیش‌فرض جمع است و با کلیک روی عنوان باز/بسته می‌شود
  const setWatchOpen = open => {
    watchBody.hidden = !open;
    watchToggle.setAttribute('aria-expanded', String(open));
    watchCard.classList.toggle('open', open);
  };
  watchToggle.addEventListener('click', () => setWatchOpen(watchBody.hidden));
  if (st.exit > 0 || +st.exitPct < 100) setWatchOpen(true);

  saveBtn.addEventListener('click', () => {
    const c = compute();
    if (!c.ok) return;
    const exits = st.exit > 0 && st.exitPct > 0 ? [{ pct: Math.round(st.exitPct * 100) / 100, price: +(+st.exit).toFixed(decimals(st.exit)), date: nowLocal() }] : [];
    onUse({
      date: nowLocal(), status: 'open', symbol: st.symbol, direction: c.dir,
      entry: +c.e.toFixed(decimals(c.e)), stop: +c.s.toFixed(decimals(c.s)), target: +c.t.toFixed(decimals(c.t)),
      margin: st.margin, leverage: st.lev,
      risk: +c.risk.toFixed(2), size: +c.size.toFixed(8), liq: c.liq == null ? '' : +c.liq.toFixed(8),
      timeframe: st.tf, exchange: V.exchanges[0] || 'bitunix', fee: V.fees[0] || '', exits
    });
  });

  async function load({ resetLevels = false, quiet = false, notify = true } = {}) {
    const my = ++seq;
    const oldN = st.candles.length;
    const wasEnd = !st.view.span || st.view.end >= oldN - 1;
    if (!quiet) { st.loading = true; renderStats(); draw(); }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 22000);
    try {
      const res = await fetchCandles(st.symbol, st.tf, ctrl.signal);
      if (my !== seq) return;
      const prevLast = last();
      st.candles = res.candles; st.source = res.source; st.offline = false;
      const nextLast = last();
      if (nextLast > 0 && nextLast !== prevLast) pulseFrom = performance.now();
    } catch {
      if (my !== seq) return;
      if (!st.candles.length) { st.candles = synthetic(st.symbol); st.source = ''; st.offline = true; }
      else st.offline = true;
    } finally { clearTimeout(timer); }
    if (my !== seq) return;
    st.loading = false;
    lastLoadAt = Date.now();
    const n = st.candles.length;
    if (n) {
      if (!st.view.span || resetLevels) {
        st.view.span = Math.min(n, 120); st.view.end = n;
      } else {
        st.view.span = clamp(Math.min(st.view.span, n), Math.min(24, n), n);
        st.view.end = wasEnd ? n : clamp(st.view.end, st.view.span, n);
      }
      if (resetLevels) setDefaults();
    }
    measure(); writeNumbers(); renderStats(); kick(520);
    if (notify) { /* صفحه با همین چارت کار می‌کند */ }
  }

  const reload = (keepLevels = true) => {
    st.symbol = pairSymbol($id('posSymbol').value);
    $id('posSymbol').value = st.symbol;
    st.candles = []; st.mode = 'entry';
    if (!keepLevels) { st.entry = st.stop = st.target = st.exit = null; st.exitPct = 100; }
    st.view.span = 0; st.view.end = 0; st.offline = false; st.source = '';
    st.loading = true; renderStats(); draw();
    load({ resetLevels: !keepLevels });
  };

  const ro = new ResizeObserver(() => {
    if (!canvas.isConnected) return ro.disconnect();
    if (!isChartVisible()) return;
    measure(); requestDraw();
  });
  ro.observe(chartBox);
  let lastLoadAt = Date.now();
  const STALE_MS = 12000;
  const maybeRefresh = (force = false) => {
    if (!isChartVisible()) return;
    measure(); requestDraw();
    if (force || Date.now() - lastLoadAt > STALE_MS) load({ quiet: true, resetLevels: false, notify: false });
  };

  const onTheme = () => {
    if (!card.isConnected) return window.removeEventListener('neo:theme', onTheme);
    resetPalette(); kick();
  };
  window.addEventListener('neo:theme', onTheme);
  const onKey = e => {
    if (!card.isConnected) return document.removeEventListener('keydown', onKey);
    if (e.key === 'Escape' && card.classList.contains('pos-full')) toggleFull();
  };
  document.addEventListener('keydown', onKey);
  const onPage = e => { if (e.detail?.page === 'chartlab') requestAnimationFrame(() => maybeRefresh()); };
  window.addEventListener('neo:page', onPage);
  const onVis = () => { if (!document.hidden) maybeRefresh(); };
  document.addEventListener('visibilitychange', onVis);

  const poll = setInterval(() => {
    if (!canvas.isConnected) { clearInterval(poll); return; }
    if (document.hidden || !isChartVisible() || st.drag || st.pending) return;
    maybeRefresh();
  }, 15000);

  // پاک‌سازی شنونده‌ها/تایمرها وقتی کارت چارت با رندر دوبارهٔ صفحه از DOM حذف می‌شود
  const mo = new MutationObserver(() => {
    if (card.isConnected) return;
    mo.disconnect();
    clearInterval(poll);
    ro.disconnect();
    window.removeEventListener('neo:theme', onTheme);
    window.removeEventListener('neo:page', onPage);
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('keydown', onKey);
  });
  mo.observe(root, { childList: true });

  requestAnimationFrame(() => { measure(); load({ resetLevels: true }); });
  measure(); renderStats(); draw();
  const api = { reload, fit, zoom, quick: quickSetup, state: st };
  root._pos = api;
  return api;
}
