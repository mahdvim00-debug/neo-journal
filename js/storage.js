// IndexedDB + اعتبارسنجی + بکاپ خودکار + بازیابی. لایه‌ای که بعداً با API/Cloud عوض می‌شود.
import { normalizeExits, resolveExitState } from './exits.js';
const DB = 'neoJournalDB', STORE = 'records', VERSION = 1, BACKUP_EVERY = 10, BACKUP_KEEP = 3;
let db, writes = 0;
export function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'key' }); };
    r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => rej(r.error);
  });
}
const tx = (mode, fn) => new Promise((res, rej) => { const q = fn(db.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
export const get = async k => (await tx('readonly', s => s.get(k)))?.value;
export const del = k => tx('readwrite', s => s.delete(k));
export async function put(k, value) {
  await tx('readwrite', s => s.put({ key: k, value }));
  if (k === 'trades' && ++writes % BACKUP_EVERY === 0) autoBackup(value).catch(console.warn);
}
async function autoBackup(trades) {
  const list = (await get('backups')) || [];
  list.unshift({ at: new Date().toISOString(), trades });
  await tx('readwrite', s => s.put({ key: 'backups', value: list.slice(0, BACKUP_KEEP) }));
}
const STR = (v, n = 2000) => typeof v === 'string' ? v.slice(0, n) : v == null ? '' : String(v).slice(0, n);
const N = v => v === '' || v == null ? null : Number.isFinite(+v) ? +v : null;
const ENUM = (v, list, d) => list.includes(v) ? v : d;
const DIR = v => ({ Buy: 'Buy', Long: 'Buy', Sell: 'Sell', Short: 'Sell' })[v] || 'Buy';
const RATING = v => { const n = N(v); return n !== null && n >= 1 && n <= 5 ? Math.round(n) : null; };
const CHECKS = v => Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 40) : [];
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
export function normalizeTrade(t) {
  if (!t || typeof t !== 'object') return null;
  const id = STR(t.id, 80), date = STR(t.date, 32);
  const status = ENUM(t.status, ['open', 'closed'], null);
  if (!id || !date || !status) return null;
  const createdAt = STR(t.createdAt, 40) || STR(t.updatedAt, 40) || new Date().toISOString();
  const updatedAt = STR(t.updatedAt, 40) || createdAt;
  const trade = {
    id, date, symbol: STR(t.symbol, 20).toUpperCase(), direction: DIR(t.direction),
    model: STR(t.model, 40), session: STR(t.session, 40), entry: N(t.entry), stop: N(t.stop), target: N(t.target), risk: N(t.risk),
    margin: N(t.margin), leverage: N(t.leverage), size: N(t.size), liq: N(t.liq),
    exchange: STR(t.exchange, 40), entryType: STR(t.entryType, 40), orderType: STR(t.orderType, 40), timeframe: STR(t.timeframe, 20),
    fee: STR(t.fee, 20), mentalState: STR(t.mentalState, 40), exitMentalState: STR(t.exitMentalState, 40), exitType: STR(t.exitType, 40),
    tracking: STR(t.tracking, 60), mistake: STR(t.mistake, 60), tag: STR(t.tag, 40), rating: RATING(t.rating), screenshot: STR(t.screenshot, 500),
    checklist: CHECKS(t.checklist),
    reason: STR(t.reason, 2000), notes: STR(t.notes, 2000), createdAt, updatedAt
  };
  // خروج پلهای: وضعیت/قیمت/نتیجه با پله‌ها همگام می‌شود (بدون پله = رفتار قبلی)
  const ex = resolveExitState({ ...trade, status, exitPrice: N(t.exitPrice), exitDate: STR(t.exitDate, 32), result: Number.isFinite(+t.result) ? +t.result : 0, exits: t.exits });
  trade.exits = ex.exits;
  trade.status = ex.status;
  trade.exitPrice = ex.exitPrice;
  trade.exitDate = ex.exitDate ? STR(ex.exitDate, 32) : (ex.complete ? localNow() : '');
  trade.result = ex.result;
  return trade;
}
export const isTrade = t => !!normalizeTrade(t);
const migrate = list => (Array.isArray(list) ? list : []).map(normalizeTrade).filter(Boolean);

// Recovery: داده‌ی خراب/ناقض حذف می‌شود و در صورت خالی بودن از آخرین بکاپ بازیابی می‌شود
export async function loadTrades() {
  const raw = await get('trades');
  const list = Array.isArray(raw) ? raw : [];
  const valid = migrate(list);
  if (!valid.length) {
    const b = (await get('backups')) || [];
    const recovered = migrate(b[0]?.trades);
    if (recovered.length) {
      await put('trades', recovered);
      return { trades: recovered, recovered: true, dropped: list.length };
    }
  }
  if (valid.length !== list.length || JSON.stringify(valid) !== JSON.stringify(raw)) await put('trades', valid);
  return { trades: valid, recovered: false, dropped: list.length - valid.length };
}
export async function exportJson(state) {
  const blob = new Blob([JSON.stringify({ version: 5, exportedAt: new Date().toISOString(), ...state }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'neo-journal-backup.json' });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function importJson(file, maxBytes = 50e6) {
  if (file.size > maxBytes) throw new Error('فایل بیش از حد بزرگ است');
  const d = JSON.parse(await file.text());
  if (!Array.isArray(d.trades)) throw new Error('ساختار فایل معتبر نیست');
  return migrate(d.trades);
}
