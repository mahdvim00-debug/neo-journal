// خروجی XLSX بدون وابستگی خارجی: ZIP + XML خام (سازگار با Excel/LibreOffice)
import { num, outcomeOf } from './trades.js';
import { getVars, KEYS, LABELS } from './variables.js';
import { calc, moneyStats } from './analytics.js';
import { summary } from './account.js';
import { exitsSummary, exitR, lastExit } from './exits.js';

const enc = new TextEncoder();
const xmlEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const le16 = n => [n & 0xFF, (n >>> 8) & 0xFF];
const le32 = n => [n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF];

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = bytes => { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

function zip(files) {
  const chunks = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, size = data.length, crc = crc32(data);
    const local = new Uint8Array([...le32(0x04034b50), ...le16(20), ...le16(0), ...le16(0), ...le16(0), ...le16(0), ...le32(crc), ...le32(size), ...le32(size), ...le16(name.length), ...le16(0), ...name]);
    chunks.push(local, data);
    central.push(new Uint8Array([...le32(0x02014b50), ...le16(20), ...le16(20), ...le16(0), ...le16(0), ...le16(0), ...le16(0), ...le32(crc), ...le32(size), ...le32(size), ...le16(name.length), ...le16(0), ...le16(0), ...le16(0), ...le16(0), ...le32(0), ...le32(offset), ...name]));
    offset += local.length + size;
  }
  const cdStart = offset;
  let cdSize = 0;
  for (const c of central) { chunks.push(c); cdSize += c.length; }
  chunks.push(new Uint8Array([...le32(0x06054b50), ...le16(0), ...le16(0), ...le16(central.length), ...le16(central.length), ...le32(cdSize), ...le32(cdStart), ...le16(0)]));
  return new Blob(chunks, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const cellXml = (ref, value) => {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(value)}</t></is></c>`;
};

function sheetXml(rows) {
  const body = rows.map((row, ri) => `<row r="${ri + 1}">${row.map((v, ci) => cellXml(colName(ci + 1) + (ri + 1), v)).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

const safeSheetName = name => String(name || 'Sheet').replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet';

export function buildWorkbook(sheets) {
  const names = sheets.map(s => safeSheetName(s.name));
  const files = [];
  const add = (name, text) => files.push({ name, data: enc.encode(text) });

  add('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  add('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  add('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  add('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`);
  sheets.forEach((s, i) => add(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)));

  return zip(files);
}

const HEADERS = ['#', 'Tag', 'W/L', 'Date', 'Day', 'Exchange', 'Entry Type', 'Symbol', 'Strategy', 'Side', 'Entry Price', 'Position Margin', 'Leverage', 'Order Value', 'Qty', 'Order Type', 'Time Frame', 'Entry Fee Rate', 'Entry Mental State', 'Stop Loss Price', 'Take Profit Price', 'Planned SL %', 'Planned Return (R)', 'Exit Date', 'Actual Exit Price', 'Exit Type', 'Exit Mental State', 'Actual Return (R)', 'Gross Profit/Loss', 'Position Fees', 'Net Profit/Loss', 'Trade Gain %', 'Rating', 'Tracking', 'Mistake', 'Screenshot', 'Reason', 'Notes', 'Entry Checklist'];

const feePct = v => { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };

export function tradeRows(trades, settings = {}) {
  const V = getVars(settings);
  const rows = [HEADERS];
  [...trades].sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).forEach((t, i) => {
    const entry = num(t.entry), stop = num(t.stop), target = num(t.target);
    const margin = num(t.margin), lev = num(t.leverage);
    const orderValue = margin * lev;
    const qty = entry > 0 ? orderValue / entry : 0;
    const closed = t.status === 'closed';
    const ex = exitsSummary(t), hasExit = closed || ex.exits.length > 0;
    const priceRisk = entry > 0 && stop > 0 && (t.direction === 'Sell' ? stop - entry > 0 : entry - stop > 0) ? Math.abs(entry - stop) * qty : 0;
    const risk = num(t.risk) || priceRisk;
    const gross = hasExit ? num(t.result) * risk : 0;
    const rate = feePct(t.fee ?? V.fees[0]);
    const fees = orderValue * rate / 100 * (hasExit ? 2 : 1);
    const net = gross - fees;
    const slPct = entry > 0 && stop > 0 ? Math.abs(entry - stop) / entry * 100 : '';
    const rr = entry > 0 && stop > 0 && target > 0 && Math.abs(entry - stop) > 0 ? Math.abs(target - entry) / Math.abs(entry - stop) : '';
    const day = t.date ? new Date(t.date).toLocaleDateString('en-US', { weekday: 'long' }) : '';
    const exitDate = closed ? String(t.exitDate || '').replace('T', ' ') : (ex.exits.length ? String(lastExit(ex.exits)?.date || '').replace('T', ' ') : '');
    const exitPrice = closed ? num(t.exitPrice) : (ex.exits.length ? ex.exits[ex.exits.length - 1].price : '');
    rows.push([
      i + 1, t.tag || '', outcomeOf(t), String(t.date || '').replace('T', ' '), day, t.exchange || '', t.entryType || '', t.symbol || '', t.model || '', t.direction === 'Sell' ? 'SHORT' : 'LONG',
      entry, margin, lev, orderValue, qty, t.orderType || '', t.session || '', t.fee || V.fees[0] || '', t.mentalState || '',
      stop, target, slPct, rr, exitDate, exitPrice, t.exitType || (hasExit ? (num(t.result) > 0 ? 'TP' : num(t.result) < 0 ? 'SL' : 'BE') : ''), t.exitMentalState || '',
      hasExit ? num(t.result) : '', gross, fees, net, margin > 0 ? net / margin * 100 : '', t.rating ?? '', t.tracking || '', t.mistake || '', t.screenshot || '', t.reason || '', t.notes || '', Array.isArray(t.checklist) ? t.checklist.join(' | ') : (t.checklist || '')
    ]);
  });
  return rows;
}

export function summaryRows(trades, settings = {}) {
  const done = trades.filter(t => t.status === 'closed'), c = calc(done), m = moneyStats(trades), a = summary(settings, trades);
  const r2 = x => Math.round(x * 100) / 100;
  const rr = c.gl > 0 ? r2(c.gp / c.gl) : c.gp > 0 ? 'inf' : '—';
  return [
    ['Metric', 'Value'],
    ['Starting Balance $', a.bal], ['Current Balance $', r2(a.eq)], ['Buying Power $', r2(a.bp)], ['Leverage', a.lev],
    ['Total Trades', trades.length], ['Closed Trades', done.length], ['Open Trades', trades.length - done.length],
    ['Winning Trades', done.filter(t => t.result > 0).length], ['Losing Trades', done.filter(t => t.result < 0).length], ['Breakeven Trades', done.filter(t => t.result === 0).length],
    ['Win Rate %', r2(c.winRate)], ['Net R', r2(c.net)], ['Gross Profit R', r2(c.gp)], ['Gross Loss R', r2(c.gl)], ['Account R:R', rr], ['Profit Factor', c.pf === Infinity ? 'inf' : r2(c.pf)],
    ['Average R', r2(c.exp)], ['Avg Win R', r2(c.avgWin)], ['Avg Loss R', r2(c.avgLoss)], ['Max Drawdown R', r2(c.dd)], ['Net PnL $', r2(m.net)]
  ];
}

export function exitsRows(trades = []) {
  const rows = [['Trade ID', 'Symbol', 'Direction', 'Entry', 'Stop', 'Exit #', 'Pct %', 'Exit Price', 'Exit Date', 'R', 'PnL $', 'Note']];
  [...trades].sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).forEach(t => {
    const s = exitsSummary(t), risk = num(t.risk);
    s.exits.forEach((e, i) => {
      const r = exitR(t, e.price);
      rows.push([t.id || '', t.symbol || '', t.direction === 'Sell' ? 'SHORT' : 'LONG', num(t.entry), num(t.stop), i + 1, e.pct, e.price, String(e.date || '').replace('T', ' '), r == null ? '' : r, r == null || !(risk > 0) ? '' : Math.round(r * risk * e.pct) / 100, e.note || '']);
    });
  });
  return rows;
}

export function variablesRows(settings = {}) {
  const V = getVars(settings);
  const max = Math.max(...KEYS.map(k => V[k].length));
  return [
    KEYS.map(k => LABELS[k]),
    ...Array.from({ length: max }, (_, i) => KEYS.map(k => V[k][i] || ''))
  ];
}

export function exportTradesExcel(trades, settings = {}) {
  const blob = buildWorkbook([
    { name: 'Trade Log', rows: tradeRows(trades, settings) },
    { name: 'Partial Exits', rows: exitsRows(trades) },
    { name: 'Summary', rows: summaryRows(trades, settings) },
    { name: 'Variables', rows: variablesRows(settings) }
  ]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `neo-journal-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
