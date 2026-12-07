import { esc, debounce, toast } from './ui.js';
import { getVars } from './variables.js';
export const LIMITS = { TEXT: 2000, SYMBOL: 20, PAGE_SIZE: 10, DRAFT_MS: 600, MAX_LEV: 3000, DEFAULT_LEV: 100 };
const DRAFT_KEY = 'neo.draft';
export const num = v => Number.isFinite(+v) ? +v : 0;
export const outcomeOf = t => t.status === 'open' ? 'Open' : t.result > 0 ? 'Win' : t.result < 0 ? 'Loss' : 'Breakeven';
export const moneyOf = t => t.status !== 'open' && t.risk > 0 ? t.result * t.risk : null;
export const fmt = v => (v > 0 ? '+' : '') + num(v).toFixed(2);
export function calcR({ entry, stop, exitPrice, direction }) {
  const risk = direction === 'Buy' ? entry - stop : stop - entry;
  if (!(risk > 0) || !Number.isFinite(exitPrice)) return null;
  return Math.round(((direction === 'Buy' ? exitPrice - entry : entry - exitPrice) / risk) * 100) / 100;
}
const str = (v, n = LIMITS.TEXT) => String(v ?? '').trim().slice(0, n);
const numOrNull = v => (v === '' || v == null || !Number.isFinite(+v)) ? null : +v;
const checkListOf = v => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/\r?\n|,/)).map(x => str(x, 80)).filter(Boolean))].slice(0, 40);
export function sanitize(f, id, prev = null) {
  const closed = f.status === 'closed', now = new Date().toISOString();
  const createdAt = str(prev?.createdAt || f.createdAt, 40) || now;
  return { id, date: str(f.date, 16), symbol: str(f.symbol, LIMITS.SYMBOL).toUpperCase(), direction: f.direction === 'Sell' ? 'Sell' : 'Buy',
    model: str(f.model, 40), session: str(f.session, 40), entry: numOrNull(f.entry), stop: numOrNull(f.stop), target: numOrNull(f.target), risk: numOrNull(f.risk),
    margin: numOrNull(f.margin), leverage: numOrNull(f.leverage), size: numOrNull(f.size), liq: numOrNull(f.liq),
    exchange: str(f.exchange, 40), entryType: str(f.entryType, 40), orderType: str(f.orderType, 40), timeframe: str(f.timeframe, 20),
    fee: str(f.fee, 20), mentalState: str(f.mentalState, 40), exitMentalState: str(f.exitMentalState, 40), exitType: str(f.exitType, 40),
    tracking: str(f.tracking, 60), mistake: str(f.mistake, 60), tag: str(f.tag, 40), rating: numOrNull(f.rating), screenshot: str(f.screenshot, 500),
    checklist: checkListOf(f.checklist),
    status: closed ? 'closed' : 'open', exitPrice: closed ? numOrNull(f.exitPrice) : null, exitDate: closed ? str(f.exitDate, 16) : '', result: closed ? num(f.result) : 0,
    reason: str(f.reason), notes: str(f.notes), createdAt, updatedAt: now };
}
export function validate(t) {
  const e = {};
  if (!t.date) e.date = 'تاریخ لازم است';
  if (!t.symbol) e.symbol = 'نماد لازم است';
  if (t.entry === null || t.entry <= 0) e.entry = 'قیمت ورود معتبر نیست';
  if (t.stop === null || t.stop <= 0) e.stop = 'حد ضرر لازم است';
  else if (t.direction === 'Buy' ? t.stop >= t.entry : t.stop <= t.entry) e.stop = 'حد ضرر باید سمت درستی از ورود باشد';
  if (t.margin !== null && t.margin < 0) e.margin = 'مارجین معتبر نیست';
  if (t.leverage !== null && (t.leverage < 1 || t.leverage > LIMITS.MAX_LEV)) e.leverage = `لوریج باید بین ۱ تا ${LIMITS.MAX_LEV} باشد`;
  if (t.rating !== null && (t.rating < 1 || t.rating > 5)) e.rating = 'امتیاز باید بین ۱ تا ۵ باشد';
  if (t.status === 'closed') {
    if (t.exitPrice === null) e.exitPrice = 'قیمت خروج لازم است';
    if (!t.exitDate) e.exitDate = 'زمان خروج لازم است';
    else if (t.date && t.exitDate < t.date) e.exitDate = 'زمان خروج نمیتواند قبل از ورود باشد';
  }
  return e;
}
export const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const saveDraft = debounce(data => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch {} }, LIMITS.DRAFT_MS);
export const setDraft = obj => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(obj)); } catch {} };
export const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch {} };
export const loadDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch { return null; } };
const FIELDS = [['date','تاریخ و ساعت','datetime-local'],['status','وضعیت','select:open,closed'],['symbol','نماد','list'],['direction','جهت','select:Buy,Sell'],
 ['exchange','صرافی','select'],['entryType','نوع ورود','select'],['model','استراتژی','select'],['timeframe','تایم‌فریم','select'],
 ['orderType','نوع سفارش','select'],['fee','نرخ کارمزد','select'],['session','سشن','select'],['mentalState','حالت ذهنی (ورود)','select'],
 ['rating','امتیاز (۱ تا ۵)','number'],['entry','قیمت ورود','number'],['stop','حد ضرر','number'],['target','حد سود','number'],
 ['margin','مارجین (دلار)','number'],['leverage','لوریج (۱:)','number'],['risk','ریسک (دلار)','number'],['exitDate','زمان خروج','datetime-local'],
 ['exitPrice','قیمت خروج','number'],['result','نتیجه (R)','number'],['exitType','نوع خروج','select'],['exitMentalState','حالت ذهنی (خروج)','select'],
 ['tracking','ترکینگ','select'],['mistake','اشتباه','select'],['tag','تگ','text'],['screenshot','اسکرین‌شات (لینک)','text']];
const optionsOf = V => ({ symbol: V.pairs, exchange: V.exchanges, entryType: V.entryTypes, model: V.strategies, timeframe: V.timeframes,
  orderType: V.orderTypes, fee: V.fees, session: V.sessions, mentalState: V.mentalStates, exitType: ['', ...V.exitTypes],
  exitMentalState: ['', ...V.mentalStates], tracking: ['', ...V.trackings], mistake: ['', ...V.mistakes] });
const fieldHtml = ([n, l, t], options) => {
  if (t === 'select' || t.startsWith('select:')) {
    const list = t.startsWith('select:') ? t.slice(7).split(',') : (options[n] || []);
    return `<div class="field"><label for="f_${n}">${l}</label><select id="f_${n}" name="${n}">${list.map(o => `<option value="${esc(o)}">${esc(o) || '—'}</option>`).join('')}</select><span class="err" data-err="${n}"></span></div>`;
  }
  if (t === 'list') { const list = options[n] || []; return `<div class="field"><label for="f_${n}">${l}</label><input id="f_${n}" name="${n}" type="text" list="dl_${n}" autocomplete="off"><datalist id="dl_${n}">${list.map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist><span class="err" data-err="${n}"></span></div>`; }
  return `<div class="field"><label for="f_${n}">${l}</label><input id="f_${n}" name="${n}" type="${t}"${t === 'number' ? ' step="any"' : ''}><span class="err" data-err="${n}"></span></div>`;
};
export function renderForm(root, trade, onSubmit, settings = {}) {
  const V = getVars(settings);
  const options = optionsOf(V);
  const data = trade || loadDraft() || { date: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16), status: 'open', leverage: LIMITS.DEFAULT_LEV };
  const savedChecks = checkListOf(data.checklist);
  const checkItems = [...new Set([...V.checkItems, ...savedChecks])];
  const checkHtml = checkItems.length ? `<fieldset class="entry-checklist span3"><legend>چک‌لیست ورود</legend><div class="checklist-grid">${checkItems.map(item => `<label class="check-item"><input type="checkbox" data-check value="${esc(item)}"><span>${esc(item)}</span></label>`).join('')}</div><div class="checklist-foot"><span class="muted" data-check-count></span><span class="checklist-actions"><button type="button" class="ghost" data-check-all>همه</button><button type="button" class="ghost" data-check-none>هیچ‌کدام</button></span></div></fieldset>` : '';
  root.innerHTML = `<form class="card form" novalidate>${FIELDS.map(f => fieldHtml(f, options)).join('')}${checkHtml}<input type="hidden" name="size"><input type="hidden" name="liq"><div class="field span3"><label>دلیل ورود</label><textarea name="reason" maxlength="${LIMITS.TEXT}"></textarea></div><div class="field span3"><label>درس‌ها</label><textarea name="notes" maxlength="${LIMITS.TEXT}"></textarea></div><div class="card span3 calc" id="rrBox"></div><div class="row span3"><button>${trade ? 'ذخیره تغییرات' : 'ذخیره معامله'}</button><button type="button" class="ghost" data-act="reset-form">پاک کردن</button></div></form>`;
  const form = root.querySelector('form'), box = root.querySelector('#rrBox');
  for (const [k, v] of Object.entries(data)) {
    const el = form.elements[k]; if (!el || v == null || v === '') continue;
    const s = String(v);
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === s)) el.add(new Option(s, s));
    el.value = s;
  }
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
  const formData = () => { const out = Object.fromEntries(new FormData(form)); out.checklist = readChecks(); return out; };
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
  const autoR = () => { if (form.status.value !== 'closed' || form.result.dataset.manual) return; const r = calcR({ entry: +form.entry.value, stop: +form.stop.value, exitPrice: parseFloat(form.exitPrice.value), direction: form.direction.value }); if (r !== null) form.result.value = r; };
  form.addEventListener('input', e => {
    if (e.target.name === 'result') form.result.dataset.manual = e.target.value ? '1' : '';
    updateCheckCount(); sync(); updateCalc(); autoR();
    if (!trade) saveDraft(formData());
  });
  form.addEventListener('click', e => {
    const act = e.target.closest('[data-check-all],[data-check-none]');
    if (!act) return;
    const on = act.dataset.checkAll !== undefined;
    checkInputs.forEach(el => { el.checked = on; });
    updateCheckCount();
    if (!trade) saveDraft(formData());
  });
  form.addEventListener('submit', e => { e.preventDefault(); form.querySelectorAll('[data-err]').forEach(s => s.textContent = ''); form.querySelectorAll('.bad').forEach(x => x.classList.remove('bad'));
    const t = sanitize(formData(), trade?.id || newId(), trade), errs = validate(t);
    if (Object.keys(errs).length) { for (const [k, m] of Object.entries(errs)) { form.querySelector(`[data-err=${k}]`).textContent = m; form.elements[k].classList.add('bad'); } toast('فرم را بررسی کن', 'error'); return; }
    onSubmit(t); });
  sync(); updateCheckCount(); updateCalc();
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
  root.querySelector('#hBody').innerHTML = !all.length ? `<div class="card empty">هنوز معامله‌ای ثبت نشده است.<br><button data-page="new" class="mt10">ثبت اولین معامله</button></div>` : !total ? '<div class="card empty">معامله‌ای با این فیلتر پیدا نشد.</div>' :
  `<div class="card table-wrap"><table><thead><tr>${[['date','تاریخ'],['symbol','نماد'],['direction','جهت'],['result','نتیجه']].map(([k,l]) => `<th data-sort="${k}">${l}${view.sort === k ? (view.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}<th>وضعیت</th><th></th></tr></thead><tbody>${rows.map(t => `<tr><td>${esc(t.date.replace('T', ' '))}</td><td>${esc(t.symbol)}</td><td>${esc(t.direction)}</td><td dir="ltr" class="${t.result >= 0 ? 'pos' : 'neg'}">${t.status === 'open' ? '—' : fmt(t.result) + 'R'}</td><td>${outcomeOf(t)}</td><td><button class="ghost" data-act="edit" data-id="${esc(t.id)}">${t.status === 'open' ? 'ثبت خروج' : 'ویرایش'}</button> <button class="danger" data-act="delete" data-id="${esc(t.id)}">حذف</button></td></tr>`).join('')}</tbody></table></div><div class="row center"><button class="ghost" data-act="page" data-p="${view.page - 1}" ${view.page <= 1 ? 'disabled' : ''}>قبلی</button><span class="muted">${view.page} / ${pages} · ${total} معامله</span><button class="ghost" data-act="page" data-p="${view.page + 1}" ${view.page >= pages ? 'disabled' : ''}>بعدی</button></div>`;
}
