// بک‌تست روی چارت: داده (Binance/CSV) + Replay + ابزار نقاشی ماندگار + معامله‌ی آزمایشی
import { $, toast, esc, confirmModal } from './ui.js';
import * as store from './storage.js';
const LWC_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/lightweight-charts/5.0.8/lightweight-charts.standalone.production.js', MAX_BYTES = 30e6, BIN = 'https://data-api.binance.vision';
const TFS = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'], COUNTS = [1000, 3000, 5000, 10000], SPEEDS = [1, 2, 5, 10, 30], HIT_PX = 8, MAX_ROWS = 20, ACCENT = '#8b9cff';
const WHY = { stop: 'استاپ', target: 'حد سود', manual: 'دستی' }, TOOLS = [['h', 'خط افقی'], ['t', 'خط روند'], ['r', 'مستطیل'], ['del', 'حذف']];
let lib, lwc, series, rp = null, timer = null, raf = 0, src = null, draws = [], tool = null, pending = null, pos = null, trades = [];
const loadLib = () => window.LightweightCharts ? Promise.resolve() : (lib ??= new Promise((res, rej) => { const s = Object.assign(document.createElement('script'), { src: LWC_SRC, onload: res, onerror: () => { lib = null; rej(new Error('بارگذاری کتابخانه چارت ناموفق بود')); } }); document.head.append(s); }));
const stop = () => { clearInterval(timer); timer = null; const b = $('rpPlay'); if (b) b.textContent = '▶ پخش'; };
const destroy = () => { stop(); cancelAnimationFrame(raf); lwc?.remove(); lwc = series = rp = pos = null; pending = null; };
// ---------- داده ----------
export function parseCandles(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const sep = [',', ';', '\t'].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0], map = new Map();
  const toTs = a => { if (/^\d{9,13}$/.test(a)) return a.length > 10 ? Math.floor(+a / 1000) : +a; let t = a.replace(/^(\d{4})\.(\d{2})\.(\d{2})/, '$1-$2-$3').replace(' ', 'T'); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) t += 'T00:00:00'; return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(t) ? t : t + 'Z') / 1000; };
  for (const l of lines) {
    let c = l.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    if (/^\d{1,2}:\d{2}/.test(c[1] || '')) c = [c[0] + ' ' + c[1], ...c.slice(2)];
    const t = toTs(c[0]), [o, h, lo, cl] = c.slice(1, 5).map(parseFloat);
    if ([t, o, h, lo, cl].every(Number.isFinite)) map.set(Math.floor(t), { time: Math.floor(t), open: o, high: h, low: lo, close: cl });
  }
  if (map.size < 2) throw new Error('کندل معتبری پیدا نشد (ستون‌ها: time,open,high,low,close)');
  return [...map.values()].sort((a, b) => a.time - b.time);
}
async function fetchBinance(symbol, interval, count) {
  const out = []; let end = Date.now();
  while (out.length < count) {
    const lim = Math.min(1000, count - out.length), r = await fetch(`${BIN}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${lim}&endTime=${end}`);
    if (!r.ok) throw new Error(r.status === 400 ? 'نماد نامعتبر است (مثال: BTCUSDT)' : `خطا در دریافت داده (${r.status})`);
    const k = await r.json(); if (!Array.isArray(k) || !k.length) break; out.unshift(...k); end = k[0][0] - 1; if (k.length < lim) break;
  }
  if (out.length < 2) throw new Error('داده‌ای برای این نماد پیدا نشد');
  return out.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4] }));
}
// ---------- Replay ----------
function setPos(i, full = true) {
  if (full && pos) { pos = null; toast('پوزیشن باز با حرکت به عقب لغو شد'); }
  rp.i = Math.max(1, Math.min(rp.data.length, i));
  full ? series.setData(rp.data.slice(0, rp.i)) : series.update(rp.data[rp.i - 1]);
  $('rpPos').value = rp.i; $('rpInfo').textContent = `${rp.i} / ${rp.data.length} · ${new Date(rp.data[rp.i - 1].time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}
const step = () => { if (rp.i >= rp.data.length) return stop(); setPos(rp.i + 1, false); check(); };
function play() { if (timer) return stop(); if (rp.i >= rp.data.length) return; $('rpPlay').textContent = '⏸ توقف'; timer = setInterval(step, 1000 / +$('rpSpd').value); }
// ---------- معامله‌ی آزمایشی ----------
function openPos(dir) {
  if (!rp) return; if (pos) return toast('یک پوزیشن باز داری؛ اول ببندش', 'error');
  const entry = rp.data[rp.i - 1].close, sl = parseFloat($('btSl').value), tpV = parseFloat($('btTp').value), buy = dir === 'Buy';
  if (!Number.isFinite(sl) || (buy ? sl >= entry : sl <= entry)) return toast(buy ? 'حد ضرر باید زیر قیمت ورود باشد' : 'حد ضرر باید بالای قیمت ورود باشد', 'error');
  const tp = Number.isFinite(tpV) ? tpV : null; if (tp !== null && (buy ? tp <= entry : tp >= entry)) return toast('حد سود در سمت اشتباه است', 'error');
  pos = { dir, entry, stop: sl, target: tp }; toast(`${dir} در ${entry}`);
}
function check() {
  if (!pos) return; const k = rp.data[rp.i - 1], b = pos.dir === 'Buy';
  if (b ? k.low <= pos.stop : k.high >= pos.stop) return closePos(pos.stop, 'stop'); // اگر هر دو در یک کندل خورد، استاپ فرض می‌شود
  if (pos.target !== null && (b ? k.high >= pos.target : k.low <= pos.target)) closePos(pos.target, 'target');
}
function closePos(exit, why) {
  if (!pos) return;
  const r = Math.round(((pos.dir === 'Buy' ? exit - pos.entry : pos.entry - exit) / Math.abs(pos.entry - pos.stop)) * 100) / 100;
  trades.unshift({ id: crypto.randomUUID?.() ?? String(Date.now()), time: rp.data[rp.i - 1].time, key: src.key, dir: pos.dir, entry: pos.entry, exit, r, why });
  pos = null; stop(); store.put('btTrades', trades).catch(() => toast('ذخیره‌ی نتیجه ناموفق بود', 'error')); drawList(); toast(`بسته شد: ${r > 0 ? '+' : ''}${r}R`);
}
function drawList() {
  const n = trades.length, w = trades.filter(t => t.r > 0).length, net = trades.reduce((s, t) => s + t.r, 0), st = (l, v, c = '') => `<div class="card stat"><span>${l}</span><b class="${c}">${v}</b></div>`;
  $('btStats').innerHTML = `<div class="grid">${st('تعداد', n)}${st('درصد برد', n ? (w / n * 100).toFixed(1) + '%' : '—')}${st('خالص (R)', (net > 0 ? '+' : '') + net.toFixed(2) + 'R', net >= 0 ? 'pos' : 'neg')}${st('میانگین (R)', n ? (net / n).toFixed(2) + 'R' : '—')}</div>` +
    (n ? `<div class="card table-wrap"><table><thead><tr><th>زمان</th><th>جهت</th><th>ورود</th><th>خروج</th><th>نتیجه</th><th>علت</th></tr></thead><tbody>${trades.slice(0, MAX_ROWS).map(t => `<tr><td dir="ltr">${new Date(t.time * 1000).toISOString().slice(0, 16).replace('T', ' ')}</td><td>${esc(t.dir)}</td><td dir="ltr">${t.entry}</td><td dir="ltr">${t.exit}</td><td dir="ltr" class="${t.r >= 0 ? 'pos' : 'neg'}">${t.r > 0 ? '+' : ''}${t.r}R</td><td>${WHY[t.why] || ''}</td></tr>`).join('')}</tbody></table></div><button class="danger" id="btClear">پاک کردن نتایج بک‌تست</button>` : '<div class="card empty">هنوز معامله‌ای در بک‌تست ثبت نشده است.</div>');
  const c = $('btClear'); if (c) c.onclick = async () => { if (await confirmModal('همه‌ی نتایج بک‌تست پاک شود؟')) { trades = []; await store.put('btTrades', trades); drawList(); } };
}
// ---------- نقاشی (ماندگار در IndexedDB، به ازای هر دیتاست) ----------
const saveDraws = () => store.put('draw:' + src.key, draws).catch(() => toast('ذخیره‌ی نقاشی ناموفق بود', 'error'));
const scr = () => { const ts = lwc.timeScale(); return { X: t => ts.timeToCoordinate(t), Y: v => series.priceToCoordinate(v) }; };
function dist(d, x, y) {
  const { X, Y } = scr();
  if (d.type === 'h') { const yy = Y(d.p); return yy == null ? Infinity : Math.abs(y - yy); }
  const x1 = X(d.a.t), y1 = Y(d.a.p), x2 = X(d.b.t), y2 = Y(d.b.p); if ([x1, y1, x2, y2].some(v => v == null)) return Infinity;
  if (d.type === 'r') return Math.hypot(Math.max(Math.min(x1, x2) - x, 0, x - Math.max(x1, x2)), Math.max(Math.min(y1, y2) - y, 0, y - Math.max(y1, y2)));
  const dx = x2 - x1, dy = y2 - y1, k = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (x1 + k * dx), y - (y1 + k * dy));
}
function onDraw(e) {
  if (!tool || !series) return;
  const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, p = series.coordinateToPrice(y); if (p == null) return;
  if (tool === 'del') { let bi = -1, bd = HIT_PX; draws.forEach((d, i) => { const v = dist(d, x, y); if (v < bd) { bd = v; bi = i; } }); if (bi >= 0) { draws.splice(bi, 1); saveDraws(); } return; }
  const pt = { t: lwc.timeScale().coordinateToTime(x) ?? rp.data[rp.i - 1].time, p };
  if (tool === 'h') draws.push({ type: 'h', p });
  else if (!pending) { pending = { type: tool, a: pt }; return; }
  else { draws.push({ type: tool, a: pending.a, b: pt }); pending = null; }
  saveDraws();
}
function setTool(t) {
  tool = t === tool ? null : t; pending = null; const ov = $('ov'); if (ov) { ov.style.pointerEvents = tool ? 'auto' : 'none'; ov.style.cursor = tool ? 'crosshair' : 'default'; }
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
}
function redraw() {
  const cv = $('ov'); if (!cv || !series) return;
  const w = cv.clientWidth, h = cv.clientHeight, d = devicePixelRatio || 1; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const c = cv.getContext('2d'), { X, Y } = scr(); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.lineWidth = 1.5; c.strokeStyle = c.fillStyle = ACCENT; c.font = '11px sans-serif';
  const hline = (p, col, label, dash = []) => { const y = Y(p); if (y == null) return; c.save(); c.strokeStyle = c.fillStyle = col; c.setLineDash(dash); c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); c.setLineDash([]); c.fillText(label, 6, y - 4); c.restore(); };
  for (const dr of draws) {
    if (dr.type === 'h') { hline(dr.p, ACCENT, String(dr.p)); continue; }
    const x1 = X(dr.a.t), y1 = Y(dr.a.p), x2 = X(dr.b.t), y2 = Y(dr.b.p); if ([x1, y1, x2, y2].some(v => v == null)) continue;
    if (dr.type === 'r') { c.globalAlpha = .15; c.fillRect(x1, y1, x2 - x1, y2 - y1); c.globalAlpha = 1; c.strokeRect(x1, y1, x2 - x1, y2 - y1); } else { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  }
  if (pending) { const x = X(pending.a.t), y = Y(pending.a.p); if (x != null && y != null) { c.beginPath(); c.arc(x, y, 4, 0, 6.3); c.fill(); } }
  if (pos) { hline(pos.entry, '#cfd8ee', `${pos.dir} ${pos.entry}`); hline(pos.stop, '#ff7188', 'SL', [5, 4]); if (pos.target !== null) hline(pos.target, '#35d6a0', 'TP', [5, 4]); }
}
const loop = () => { if (!lwc) return; if (!$('lwChart')?.offsetParent) stop(); else redraw(); raf = requestAnimationFrame(loop); };
// ---------- بارگذاری داده ----------
async function showData(data, key) {
  await loadLib(); destroy(); src = { key }; draws = (await store.get('draw:' + key)) || []; tool = null;
  const box = $('lwChart'), L = window.LightweightCharts; box.innerHTML = '';
  lwc = L.createChart(box, { autoSize: true, timeScale: { timeVisible: true }, layout: { background: { color: 'transparent' }, textColor: '#9aa9c4' } });
  series = lwc.addSeries(L.CandlestickSeries, {}); box.insertAdjacentHTML('beforeend', '<canvas id="ov" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5"></canvas>'); $('ov').onclick = onDraw;
  rp = { data, i: 1 }; $('rpPos').max = data.length; $('rpBar').hidden = $('toolBar').hidden = false; setTool(null);
  setPos(Math.max(50, Math.floor(data.length * .3))); lwc.timeScale().fitContent(); loop(); toast(`${data.length} کندل بارگذاری شد`);
}
export async function renderBacktest(root) {
  try { trades = (await store.get('btTrades')) || []; } catch { trades = []; }
  root.innerHTML = `<div class="card"><div class="row"><label class="ghost" style="padding:10px 14px;border-radius:12px;cursor:pointer;display:inline-block">بارگذاری CSV<input id="lwFile" type="file" accept=".csv,.txt" hidden></label><span class="muted">یا Binance:</span>
  <input id="binSym" value="BTCUSDT" style="max-width:130px" aria-label="نماد"><select id="binTf" style="max-width:90px">${TFS.map(t => `<option ${t === '15m' ? 'selected' : ''}>${t}</option>`).join('')}</select><select id="binN" style="max-width:110px">${COUNTS.map(n => `<option value="${n}" ${n === 3000 ? 'selected' : ''}>${n} کندل</option>`).join('')}</select><button id="binGo">دریافت</button></div>
  <div class="row" id="rpBar" hidden style="margin-top:12px"><button id="rpBack" class="ghost">◀ گام</button><button id="rpPlay">▶ پخش</button><button id="rpNext" class="ghost">گام ▶</button><select id="rpSpd" style="max-width:90px">${SPEEDS.map(s => `<option value="${s}">${s}x</option>`).join('')}</select><input id="rpPos" type="range" min="1" value="1" style="flex:1;min-width:160px"><span class="muted" id="rpInfo" dir="ltr"></span></div>
  <div class="row" id="toolBar" hidden style="margin-top:12px">${TOOLS.map(([k, l]) => `<button class="ghost" data-tool="${k}">${l}</button>`).join('')}<button class="ghost" id="drClear">پاک کردن نقاشی‌ها</button><span class="muted">|</span><input id="btSl" type="number" step="any" placeholder="حد ضرر" style="max-width:110px"><input id="btTp" type="number" step="any" placeholder="حد سود (اختیاری)" style="max-width:150px"><button id="btBuy">Buy</button><button id="btSell" class="danger">Sell</button><button id="btClose" class="ghost">بستن پوزیشن</button></div></div>
  <div class="card chart-wrap" id="lwChart"><div class="empty">داده بارگذاری کن، بعد با Replay جلو برو، با ابزارها نقاشی بکش و معامله‌ی آزمایشی بزن. نقاشی‌ها برای هر دیتاست ذخیره می‌شوند.</div></div><div id="btStats"></div>`;
  drawList();
  $('lwFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > MAX_BYTES) return toast('حجم فایل بیش از حد مجاز است', 'error'); try { const d = parseCandles(await f.text()); await showData(d, `csv:${f.name}:${d.length}`); } catch (err) { toast(err.message, 'error'); } };
  $('binGo').onclick = async () => {
    const sym = $('binSym').value.trim().toUpperCase(), tf = $('binTf').value; if (!/^[A-Z0-9]{5,20}$/.test(sym)) return toast('نماد نامعتبر است (مثال: BTCUSDT)', 'error');
    const b = $('binGo'); b.disabled = true; b.textContent = 'در حال دریافت…';
    try { await showData(await fetchBinance(sym, tf, +$('binN').value), `bin:${sym}:${tf}`); } catch (err) { toast(err instanceof TypeError ? 'اتصال به Binance برقرار نشد (فیلترشکن یا مسدود بودن مرورگر)' : err.message, 'error'); } finally { b.disabled = false; b.textContent = 'دریافت'; }
  };
  $('rpPlay').onclick = () => rp && play(); $('rpNext').onclick = () => rp && step(); $('rpBack').onclick = () => rp && setPos(rp.i - 1);
  $('rpPos').oninput = e => rp && (stop(), setPos(+e.target.value)); $('rpSpd').onchange = () => { if (timer) { stop(); play(); } };
  $('toolBar').onclick = e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  $('drClear').onclick = async () => { if (draws.length && await confirmModal('همه‌ی نقاشی‌های این دیتاست پاک شود؟')) { draws = []; saveDraws(); } };
  $('btBuy').onclick = () => openPos('Buy'); $('btSell').onclick = () => openPos('Sell'); $('btClose').onclick = () => rp && pos && closePos(rp.data[rp.i - 1].close, 'manual');
}
