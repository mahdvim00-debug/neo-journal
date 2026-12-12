import { esc, debounce, toast } from './ui.js';
import { getVars } from './variables.js';
import { normalizeExits, exitsSummary, resolveExitState, MAX_EXITS } from './exits.js';
export { normalizeExits, exitsSummary, lastExit, MAX_EXITS } from './exits.js';
export const LIMITS = { TEXT: 2000, SYMBOL: 20, PAGE_SIZE: 10, DRAFT_MS: 600, MAX_LEV: 3000, DEFAULT_LEV: 100 };
const DRAFT_KEY = 'neo.draft';
export const num = v => Number.isFinite(+v) ? +v : 0;
export const outcomeOf = t => t.status === 'open' ? 'Open' : t.result > 0 ? 'Win' : t.result < 0 ? 'Loss' : 'Breakeven';
// سود/زیان دلاری: معاملهٔ بسته‌شده یا بخش محقق‌شدهٔ یک معاملهٔ نیمه‌بسته (خروج پلهای)
export const moneyOf = t => {
  const risk = num(t?.risk);
  if (!(risk > 0)) return null;
  if (t.status === 'closed') return num(t.result) * risk;
  const ex = exitsSummary(t);
  return ex.exits.length && ex.valid ? ex.r * risk : null;
};
export const fmt = v => (v > 0 ? '+' : '') + num(v).toFixed(2);
export function calcR({ entry, stop, exitPrice, direction }) {
  const risk = direction === 'Buy' ? entry - stop : stop - entry;
  if (!(risk > 0) || !Number.isFinite(exitPrice)) return null;
  return Math.round(((direction === 'Buy' ? exitPrice - entry : entry - exitPrice) / risk) * 100) / 100;
}
const str = (v, n = LIMITS.TEXT) => String(v ?? '').trim().slice(0, n);
const numOrNull = v => (v === '' || v == null || !Number.isFinite(+v)) ? null : +v;
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const checkListOf = v => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/\r?\n|,/)).map(x => str(x, 80)).filter(Boolean))].slice(0, 40);

export function sanitize(f, id, prev = null) {
  const now = new Date().toISOString();
  const createdAt = str(prev?.createdAt || f.createdAt, 40) || now;
  const r = { id, date: str(f.date, 16), symbol: str(f.symbol, LIMITS.SYMBOL).toUpperCase(), direction: f.direction === 'Sell' ? 'Sell' : 'Buy',
    model: str(f.model, 40), session: str(f.session, 40), entry: numOrNull(f.entry), stop: numOrNull(f.stop), target: numOrNull(f.target), risk: numOrNull(f.risk),
    margin: numOrNull(f.margin), leverage: numOrNull(f.leverage), size: numOrNull(f.size), liq: numOrNull(f.liq),
    exchange: str(f.exchange, 40), entryType: str(f.entryType, 40), orderType: str(f.orderType, 40), timeframe: str(f.timeframe, 20),
    fee: str(f.fee, 20), mentalState: str(f.mentalState, 40), exitMentalState: str(f.exitMentalState, 40), exitType: str(f.exitType, 40),
    tracking: str(f.tracking, 60), mistake: str(f.mistake, 60), tag: str(f.tag, 40), rating: numOrNull(f.rating), screenshot: str(f.screenshot, 500),
    checklist: checkListOf(f.checklist),
    reason: str(f.reason), notes: str(f.notes), createdAt, updatedAt: now };
  if (!(r.risk > 0) && r.margin > 0 && r.leverage > 0 && r.entry > 0 && r.stop > 0) {
    const size = r.margin * r.leverage / r.entry;
    r.risk = Math.round(Math.abs(r.entry - r.stop) * size * 1e8) / 1e8;
    if (!(r.size > 0)) r.size = Math.round(size * 1e8) / 1e8;
  }
  // خروج پلهای: وضعیت/قیمت/نتیجه از پله‌ها بازمحاسبه می‌شود (بدون پله = رفتار قبلی)
  const ex = resolveExitState({ ...r, status: f.status === 'closed' ? 'closed' : 'open', exitPrice: f.exitPrice, exitDate: f.exitDate, result: f.result, exits: f.exits });
  r.exits = ex.exits;
  r.status = ex.status;
  r.exitPrice = ex.exitPrice;
  r.exitDate = ex.exitDate ? str(ex.exitDate, 16) : (ex.complete ? localNow() : '');
  r.result = ex.result;
  return r;
}

export function validate(t) {
  const e = {};
  if (!t.date) e.date = 'تاریخ لازم است';
  if (!t.symbol) e.symbol = 'نماد لازم است';
  if (t.entry === null || t.entry <= 0) e.entry = 'قیمت ورود معتبر نیست';
  if (t.stop === null || t.stop <= 0) e.stop = 'حد ضرر لازم است';
  else if (t.direction === 'Buy' ? t.stop >= t.entry : t.stop <= t.entry) e.stop = 'حد ضرر باید سمت درستی از ورود باشد';
  if (t.target !== null && t.target > 0) {
    if (t.direction === 'Buy' ? t.target <= t.entry : t.target >= t.entry) e.target = 'حد سود باید سمت درستی از ورود باشد';
  }
  if (t.margin !== null && t.margin < 0) e.margin = 'مارجین معتبر نیست';
  if (t.leverage !== null && (t.leverage < 1 || t.leverage > LIMITS.MAX_LEV)) e.leverage = `لوریج باید بین ۱ تا ${LIMITS.MAX_LEV} باشد`;
  if (t.rating !== null && (t.rating < 1 || t.rating > 5)) e.rating = 'امتیاز باید بین ۱ تا ۵ باشد';
  if (t.status === 'closed') {
    if (t.exitPrice === null) e.exitPrice = 'قیمت خروج لازم است';
    if (!t.exitDate) e.exitDate = 'زمان خروج لازم است';
    else if (t.date && t.exitDate < t.date) e.exitDate = 'زمان خروج نمی‌تواند قبل از ورود باشد';
  }
  return e;
}

export const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const saveDraft = (() => {
  let timer, latest;
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (latest !== undefined) {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(latest)); } catch {}
      latest = undefined;
    }
  };
  const fn = data => {
    latest = data;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, LIMITS.DRAFT_MS);
  };
  fn.flush = flush;
  fn.cancel = () => { if (timer) clearTimeout(timer); timer = null; latest = undefined; };
  return fn;
})();

let _flushInstalled = false;
const _installFlush = () => {
  if (_flushInstalled) return; _flushInstalled = true;
  window.addEventListener('beforeunload', () => saveDraft.flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft.flush(); });
};

export const setDraft = obj => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(obj)); } catch {} };
export const clearDraft = () => { saveDraft.cancel(); try { localStorage.removeItem(DRAFT_KEY); } catch {} };
export const loadDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch { return null; } };

const FIELDS = [['date','تاریخ و ساعت','datetime-local'],['status','وضعیت','select:open,closed'],['symbol','نماد','list'],['direction','جهت','select:Buy,Sell'],
 ['exchange','صرافی','select'],['entryType','نوع ورود','select'],['model','استراتژی','select'],['timeframe','تایم‌فریم','select'],
 ['orderType','نوع سفارش','select'],['fee','نرخ کارمزد','select'],['session','سشن','select'],['mentalState','حالت ذهنی (ورود)','select'],
 ['rating','امتیاز (۱ تا ۵)','number'],['entry','قیمت ورود','number'],['stop','حد ضرر','number'],['target','حد سود','number'],
 ['margin','مارجین (دلار)','number'],['leverage','لوریج (۱:)','number'],['risk','ریسک (دلار)','number'],['exitDate','زمان خروج','datetime-local'],
 ['exitPrice','قیمت خروج','number'],['result','نتیجه (R)','number'],['exitType','نوع خروج','select'],['exitMentalState','حالت ذهنی (خروج)','select'],
 ['tracking','ترکینگ','select'],['mistake','اشتباه','select'],['tag','تگ','text'],['screenshot','اسکرین‌شات (لینک)','text']];

const optionsOf = V => ({
  symbol: V.pairs,
  exchange: ['', ...V.exchanges],
  entryType: ['', ...V.entryTypes],
  model: ['', ...V.strategies],
  timeframe: ['', ...V.timeframes],
  orderType: ['', ...V.orderTypes],
  fee: ['', ...V.fees],
  session: ['', ...V.sessions],
  mentalState: ['', ...V.mentalStates],
  exitType: ['', ...V.exitTypes],
  exitMentalState: ['', ...V.mentalStates],
  tracking: ['', ...V.trackings],
  mistake: ['', ...V.mistakes],
});

const fieldHtml = ([n, l, t], options) => {
  if (t === 'select' || t.startsWith('select:')) {
    const list = t.startsWith('select:') ? t.slice(7).split(',') : (options[n] || []);
    return `<div class="field"><label for="f_${n}">${l}</label><select id="f_${n}" name="${n}">${list.map(o => `<option value="${esc(o)}">${esc(o) || '—'}</option>`).join('')}</select><span class="err" data-err="${n}"></span></div>`;
  }
  if (t === 'list') {
    const list = options[n] || [];
    return `<div class="field"><label for="f_${n}">${l}</label><input id="f_${n}" name="${n}" type="text" list="dl_${n}" autocomplete="off"><datalist id="dl_${n}">${list.map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist><span class="err" data-err="${n}"></span></div>`;
  }
  return `<div class="field"><label for="f_${n}">${l}</label><input id="f_${n}" name="${n}" type="${t}"${t === 'number' ? ' step="any"' : ''}><span class="err" data-err="${n}"></span></div>`;
};

export function renderForm(root, trade, onSubmit, settings = {}) {
  _installFlush();
  const V = getVars(settings);
  const options = optionsOf(V);
  const data = trade || loadDraft() || { date: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16), status: 'open', leverage: LIMITS.DEFAULT_LEV };
  const savedChecks = checkListOf(data.checklist);
  const checkItems = [...new Set([...V.checkItems, ...savedChecks])];
  const checkHtml = checkItems.length ? `<fieldset class="entry-checklist span3"><legend>چک‌لیست ورود</legend><div class="checklist-grid">${checkItems.map(item => `<label class="check-item"><input type="checkbox" data-check value="${esc(item)}"><span>${esc(item)}</span></label>`).join('')}</div><div class="checklist-foot"><span class="muted" data-check-count></span><span class="checklist-actions"><button type="button" class="ghost" data-check-all>همه</button><button type="button" class="ghost" data-check-none>هیچ‌کدام</button></span></div></fieldset>` : '';
  const exitHtml = `<fieldset class="exit-section span3"><legend>خروج پلهای (اختیاری)</legend><div class="muted exit-hint">اگر بخشی از معامله را در قیمت‌های مختلف بسته‌ای، هر پله را اینجا ثبت کن. درصدها نسبت به حجم اولیه‌اند؛ مجموع ۱۰۰٪ معامله را می‌بندد و کمتر از آن، معامله را باز (نیمه‌بسته) نگه می‌دارد.</div><div class="exit-rows" data-exit-rows></div><div class="exit-foot"><button type="button" class="ghost" data-exit-add>+ افزودن خروج</button><span class="exit-summary" data-exit-summary></span></div></fieldset>`;
  root.innerHTML = `<form class="card form" novalidate>${FIELDS.map(f => fieldHtml(f, options)).join('')}${checkHtml}${exitHtml}<input type="hidden" name="size"><input type="hidden" name="liq"><div class="field span3"><label>دلیل ورود</label><textarea name="reason" maxlength="${LIMITS.TEXT}"></textarea></div><div class="field span3"><label>درس‌ها</label><textarea name="notes" maxlength="${LIMITS.TEXT}"></textarea></div><div class="card span3 calc" id="rrBox"></div><div class="row span3"><button>${trade ? 'ذخیره تغییرات' : 'ذخیره معامله'}</button><button type="button" class="ghost" data-act="reset-form">پاک کردن</button></div></form>`;
  const form = root.querySelector('form'), box = root.querySelector('#rrBox');
  const exitRows = root.querySelector('[data-exit-rows]'), exitSummaryEl = root.querySelector('[data-exit-summary]');
  const exitRowHtml = (e = {}) => `<div class="exit-row" data-exit-row><label>درصد (%)<input type="number" step="any" min="0" max="100" inputmode="decimal" data-exit-pct value="${e.pct ?? ''}"></label><label>قیمت خروج<input type="number" step="any" min="0" inputmode="decimal" data-exit-price value="${e.price ?? ''}"></label><label>زمان خروج<input type="datetime-local" data-exit-date value="${esc(e.date || '')}"></label><button type="button" class="ghost" data-exit-del title="حذف این پله" aria-label="حذف این پله">×</button></div>`;
  const drawExits = list => { exitRows.innerHTML = (Array.isArray(list) && list.length ? list : [{}]).map(exitRowHtml).join(''); };
  const readExits = () => [...exitRows.querySelectorAll('[data-exit-row]')].map(row => ({ pct: +row.querySelector('[data-exit-pct]').value, price: +row.querySelector('[data-exit-price]').value, date: row.querySelector('[data-exit-date]').value })).filter(x => x.pct > 0 && x.price > 0);
  const exitTradeData = () => ({ entry: +form.entry.value, stop: +form.stop.value, direction: form.direction.value, exits: readExits() });
  for (const [k, v] of Object.entries(data)) {
    const el = form.elements[k]; if (!el || v == null || v === '') continue;
    const s = String(v);
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === s)) el.add(new Option(s, s));
    el.value = s;
  }
  drawExits(normalizeExits(data.exits));
  const checkInputs = [...form.querySelectorAll('[data-check]')];
  const readChecks = () => checkInputs.filter(el => el.checked).map(el => el.value);
  const checked = new Set(savedChecks);
  checkInputs.forEach(el => { el.checked = checked.has(el.value); });
  const updateCheckCount = () => {
    const n = readChecks().length;
    const out = form.querySelector('[data-check-count]');
    if (out) out.textContent = `${n} از ${checkInputs.length} مورد انتخاب شده`;
    form.querySelectorAll('.check-item').forEach(el => el.classList.toggle('on', el.querySelector('input')?.checked));
  };
  const formData = () => { const out = Object.fromEntries(new FormData(form)); out.checklist = readChecks(); out.exits = readExits(); return out; };
  if (!form.leverage.value) form.leverage.value = LIMITS.DEFAULT_LEV;
  const sync = () => { const c = form.status.value === 'closed'; ['exitDate','exitPrice','result'].forEach(n => form.elements[n].closest('.field').hidden = !c); };
  const updateCalc = () => {
    const entry = +form.entry.value, stop = +form.stop.value, target = +form.target.value;
    const margin = +form.margin.value, lev = Math.min(+form.leverage.value || LIMITS.DEFAULT_LEV, LIMITS.MAX_LEV), dir = form.direction.value;
    const okStop = entry > 0 && stop > 0 && (dir === 'Buy' ? stop < entry : stop > entry);
    const size = entry > 0 && margin > 0 ? margin * lev / entry : 0;
    const risk = okStop ? Math.abs(entry - stop) * size : 0;
    const reward = okStop && target > 0 ? Math.abs(target - entry) * size : 0;
    const rr = risk > 0 ? reward / risk : null;
    const balance = Math.max(0, +settings.account?.balance || 0);
    const riskPct = balance > 0 && risk > 0 ? risk / balance * 100 : null;
    const liq = entry > 0 && lev > 0 ? entry * (dir === 'Buy' ? 1 - 1 / lev + 0.005 : 1 + 1 / lev - 0.005) : 0;
    form.risk.readOnly = margin > 0;
    if (margin > 0) form.risk.value = risk ? risk.toFixed(2) : '';
    form.querySelector('[name="size"]').value = size ? size.toFixed(6) : '';
    form.querySelector('[name="liq"]').value = liq ? liq.toFixed(6) : '';
    const n = (v, d = 2) => v == null ? '—' : (+v).toLocaleString('en-US', { maximumFractionDigits: d });
    box.innerHTML = `<div><span class="muted">سایز پوزیشن</span><b>${n(size, 4)}</b></div><div><span class="muted">ریسک (دلار)</span><b class="neg">${n(margin > 0 ? risk : null)}</b></div><div><span class="muted">ریوارد (دلار)</span><b class="pos">${n(margin > 0 ? reward : null)}</b></div><div><span class="muted">R:R معامله</span><b class="hl">${rr == null ? '—' : '1 : ' + rr.toFixed(2)}</b></div><div><span class="muted">ریسک از حساب</span><b>${riskPct == null ? '—' : riskPct.toFixed(2) + '%'}</b></div><div><span class="muted">قیمت لیکوئیدیشن</span><b>${n(liq)}</b></div>`;
  };
  const updateExitSummary = () => {
    const exits = readExits();
    form.result.readOnly = exits.length > 0;
    if (!exits.length) { exitSummaryEl.innerHTML = '<span class="muted">هنوز خروجی ثبت نشده است</span>'; return; }
    const s = exitsSummary(exitTradeData()), risk = +form.risk.value || 0, tone = s.r > 0 ? 'pos' : s.r < 0 ? 'neg' : '';
    const money = risk > 0 && s.valid ? `${s.r * risk > 0 ? '+' : ''}${(s.r * risk).toFixed(2)}$` : '';
    exitSummaryEl.innerHTML = `<span>بسته‌شده <b>${s.pct.toFixed(2)}%</b></span><span>باقی‌مانده <b>${s.remain.toFixed(2)}%</b></span><span>R محقق‌شده <b class="${tone}">${fmt(s.r)}R</b></span>${money ? `<span class="${tone}" dir="ltr">${money}</span>` : ''}${s.valid ? '' : '<span class="neg">قیمت ورود/حد ضرر را کامل کن</span>'}`;
  };
  const applyExitStatus = () => {
    const exits = readExits();
    if (!exits.length) return;
    const s = exitsSummary(exitTradeData());
    if (!s.valid) return;
    const want = s.complete ? 'closed' : 'open';
    if (form.status.value !== want) form.status.value = want;
    if (s.complete) {
      const last = s.exits[s.exits.length - 1];
      if (!form.exitPrice.value) form.exitPrice.value = last.price;
      if (!form.exitDate.value) form.exitDate.value = last.date || new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    }
  };
  const autoR = () => {
    const exits = readExits();
    if (exits.length) { const s = exitsSummary(exitTradeData()); if (s.valid) form.result.value = s.r; return; }
    if (form.status.value !== 'closed' || form.result.dataset.manual) return; const r = calcR({ entry: +form.entry.value, stop: +form.stop.value, exitPrice: parseFloat(form.exitPrice.value), direction: form.direction.value }); if (r !== null) form.result.value = r;
  };
  form.addEventListener('input', e => {
    if (e.target.name === 'result') form.result.dataset.manual = e.target.value ? '1' : '';
    updateCheckCount(); applyExitStatus(); sync(); updateCalc(); autoR(); updateExitSummary();
    if (!trade) saveDraft(formData());
  });
  form.addEventListener('click', e => {
    if (e.target.closest('[data-exit-add]')) {
      if (exitRows.querySelectorAll('[data-exit-row]').length >= MAX_EXITS) { toast(`حداکثر ${MAX_EXITS} پلهٔ خروج مجاز است`, 'error'); return; }
      exitRows.insertAdjacentHTML('beforeend', exitRowHtml());
      updateExitSummary();
      if (!trade) saveDraft(formData());
      return;
    }
    if (e.target.closest('[data-exit-del]')) {
      e.target.closest('[data-exit-row]')?.remove();
      if (!exitRows.querySelector('[data-exit-row]')) drawExits([]);
      applyExitStatus(); sync(); updateCalc(); autoR(); updateExitSummary();
      if (!trade) saveDraft(formData());
      return;
    }
    const act = e.target.closest('[data-check-all],[data-check-none]');
    if (!act) return;
    const on = act.dataset.checkAll !== undefined;
    checkInputs.forEach(el => { el.checked = on; });
    updateCheckCount();
    if (!trade) saveDraft(formData());
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    form.querySelectorAll('[data-err]').forEach(s => s.textContent = '');
    form.querySelectorAll('.bad').forEach(x => x.classList.remove('bad'));
    const t = sanitize(formData(), trade?.id || newId(), trade), errs = validate(t);
    if (Object.keys(errs).length) {
      for (const [k, m] of Object.entries(errs)) {
        const el = form.querySelector(`[data-err=${k}]`); if (el) el.textContent = m;
        if (form.elements[k]) form.elements[k].classList.add('bad');
      }
      toast('فرم را بررسی کن', 'error'); return;
    }
    if (t.exits?.length && t.status === 'open') toast('خروج‌ها ذخیره شد؛ معامله باز (نیمه‌بسته) است');
    onSubmit(t);
  });
  applyExitStatus(); sync(); updateCheckCount(); updateCalc(); autoR(); updateExitSummary();
}

export const view = { q: '', outcome: '', sort: 'date', dir: -1, page: 1 };
export function queryTrades(all) {
  const q = view.q.toLowerCase();
  const list = all.filter(t => (!q || t.symbol.toLowerCase().includes(q)) && (!view.outcome || outcomeOf(t) === view.outcome));
  list.sort((a, b) => (a[view.sort] > b[view.sort] ? 1 : a[view.sort] < b[view.sort] ? -1 : 0) * view.dir);
  const pages = Math.max(1, Math.ceil(list.length / LIMITS.PAGE_SIZE)); view.page = Math.min(view.page, pages);
  return { rows: list.slice((view.page - 1) * LIMITS.PAGE_SIZE, view.page * LIMITS.PAGE_SIZE), total: list.length, pages };
}
export function renderHistory(root, all) {
  if (!root.firstElementChild) root.innerHTML = `<div class="card"><div class="row"><input data-view="q" placeholder="جست‌وجوی نماد" class="w200"><select data-view="outcome" class="w160"><option value="">همه</option><option>Win</option><option>Loss</option><option>Breakeven</option><option>Open</option></select></div></div><div id="hBody"></div>`;
  const { rows, total, pages } = queryTrades(all);
  const rowHtml = t => {
    const ex = normalizeExits(t.exits), partial = t.status === 'open' && ex.length > 0;
    const title = ex.map(e => `${e.pct}% @ ${e.price}${e.date ? ' · ' + String(e.date).replace('T', ' ') : ''}`).join('\n');
    const status = t.status === 'open' ? (partial ? 'نیمه‌بسته' : 'Open') : outcomeOf(t);
    const result = t.status === 'open' && !partial ? '—' : fmt(t.result) + 'R';
    const badge = partial ? ` <span class="muted">${exitsSummary(t).pct.toFixed(0)}%</span>` : '';
    return `<tr><td>${esc(t.date.replace('T', ' '))}</td><td>${esc(t.symbol)}</td><td>${esc(t.direction)}</td><td dir="ltr" class="${t.result >= 0 ? 'pos' : 'neg'}">${result}</td><td${title ? ` title="${esc(title)}"` : ''}>${status}${badge}</td><td><button class="ghost" data-act="edit" data-id="${esc(t.id)}">${t.status === 'open' ? 'ثبت خروج' : 'ویرایش'}</button> <button class="danger" data-act="delete" data-id="${esc(t.id)}">حذف</button></td></tr>`;
  };
  root.querySelector('#hBody').innerHTML = !all.length ? `<div class="card empty">هنوز معامله‌ای ثبت نشده است.<br><button data-page="new" class="mt10">ثبت اولین معامله</button></div>` : !total ? '<div class="card empty">معامله‌ای با این فیلتر پیدا نشد.</div>' :
  `<div class="card table-wrap"><table><thead><tr>${[['date','تاریخ'],['symbol','نماد'],['direction','جهت'],['result','نتیجه']].map(([k,l]) => `<th data-sort="${k}">${l}${view.sort === k ? (view.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}<th>وضعیت</th><th></th></tr></thead><tbody>${rows.map(rowHtml).join('')}</tbody></table></div><div class="row center"><button class="ghost" data-act="page" data-p="${view.page - 1}" ${view.page <= 1 ? 'disabled' : ''}>قبلی</button><span class="muted">${view.page} / ${pages} · ${total} معامله</span><button class="ghost" data-act="page" data-p="${view.page + 1}" ${view.page >= pages ? 'disabled' : ''}>بعدی</button></div>`;
}
