// خروج پلهای: نرمال‌سازی پله‌ها و محاسبهٔ درصد بسته‌شده / R محقق‌شده.
// این ماژول عمداً به DOM/IndexedDB وابسته نیست تا هم فرم، هم ذخیره‌سازی و هم اکسل از یک منطق استفاده کنند.

export const MAX_EXITS = 20;
const num = v => Number.isFinite(+v) ? +v : 0;
const str = (v, n) => v == null ? '' : String(v).trim().slice(0, n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round2 = v => Math.round(v * 100) / 100;

/** پله‌ها را پاک‌سازی می‌کند: درصد مثبت، قیمت معتبر، مجموع حداکثر ۱۰۰٪ و حداکثر MAX_EXITS پله. */
export function normalizeExits(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  let total = 0;
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const pct = round2(clamp(num(raw.pct), 0, 100));
    const price = Number.isFinite(+raw.price) && +raw.price > 0 ? +raw.price : null;
    if (!(pct > 0) || price === null) continue;
    const take = Math.min(pct, 100 - total);
    if (!(take > 0)) break;
    total += take;
    out.push({ pct: take, price, date: str(raw.date, 16), note: str(raw.note, 80) });
    if (out.length >= MAX_EXITS) break;
  }
  return out;
}

/** R یک پله در قیمت مشخص، بر پایهٔ ریسک کل پوزیشن (مثبت = سود). */
export function exitR(trade, price) {
  const entry = +trade?.entry, stop = +trade?.stop, p = +price;
  if (!(entry > 0) || !(stop > 0) || !(p > 0)) return null;
  const risk = trade?.direction === 'Sell' ? stop - entry : entry - stop;
  if (!(risk > 0)) return null;
  return round2((trade?.direction === 'Sell' ? entry - p : p - entry) / risk);
}

/**
 * خلاصهٔ پله‌ها: درصد بسته‌شده، درصد باقی‌مانده، R محقق‌شده (وزن‌دار نسبت به ریسک کل)
 * و اینکه آیا مجموع پله‌ها به ۱۰۰٪ رسیده است.
 */
export function exitsSummary(trade) {
  const exits = normalizeExits(trade?.exits);
  let r = 0, pct = 0, valid = exits.length > 0;
  for (const e of exits) {
    const one = exitR(trade, e.price);
    if (one === null) { valid = false; continue; }
    r += one * e.pct / 100;
    pct += e.pct;
  }
  return {
    exits,
    pct: round2(pct),
    remain: round2(Math.max(0, 100 - pct)),
    r: round2(r),
    complete: pct >= 100 - 1e-9,
    valid: valid
  };
}

/** آخرین پله (برای تاریخ خروج و قیمت نهایی). */
export const lastExit = value => {
  const list = normalizeExits(value);
  return list.length ? list[list.length - 1] : null;
};

/**
 * وضعیت نهایی معامله را با توجه به پله‌ها تعیین می‌کند.
 * - مجموع ۱۰۰٪: بسته‌شده، قیمت/تاریخ خروج از آخرین پله، result = R محقق‌شده
 * - مجموع کمتر از ۱۰۰٪: باز (نیمه‌بسته) با result = R محقق‌شدهٔ همان بخش
 * - بدون پله: رفتار قبلی (بر اساس status ورودی) دست‌نخورده می‌ماند
 */
export function resolveExitState(trade = {}) {
  const s = exitsSummary(trade);
  const has = s.exits.length > 0;
  const complete = has && s.complete && s.valid;
  const last = has ? s.exits[s.exits.length - 1] : null;
  const status = has ? (complete ? 'closed' : 'open') : (trade.status === 'closed' ? 'closed' : 'open');
  let exitPrice = null, exitDate = '', result = 0;
  if (status === 'closed') {
    exitPrice = Number.isFinite(+trade.exitPrice) && +trade.exitPrice > 0 ? +trade.exitPrice : null;
    exitDate = str(trade.exitDate, 16);
    result = Number.isFinite(+trade.result) ? +trade.result : 0;
  }
  if (has && s.valid) {
    result = s.r;
    if (complete) {
      exitPrice = last.price;
      if (!exitDate) exitDate = last.date || '';
    }
  }
  return { ...s, has, status, exitPrice, exitDate, result };
}
