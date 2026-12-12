// Bootstrap + state + event delegation (فقط یک listener سراسری)
import * as ui from './ui.js';
import * as store from './storage.js';
import * as T from './trades.js';
import { renderDashboard, renderAnalytics } from './analytics.js';
import { renderAccount } from './account.js';
import { renderChartLab } from './chartlab.js';
import { renderAuth } from './profile.js';
import { renderVariables } from './variables.js';
import { exportTradesExcel } from './excel.js';
import * as sync from './sync.js';
import * as auth from './auth.js';
const { $, toast, show, invalidate, registerPage, confirmModal } = ui;
const state = { trades: [], settings: { account: { balance: 0, leverage: 100 } }, editing: null };
async function persist() { try { await store.put('trades', state.trades); invalidate(); sync.touch(); } catch (e) { console.error(e); toast('ذخیره‌سازی ناموفق بود', 'error'); throw e; } }
async function onSubmit(t) {
  const i = state.trades.findIndex(x => x.id === t.id);
  if (i >= 0) {
    // ویرایش: identified/createdAt رکورد اصلی محفوظ میماند، updatedAt تازه است
    t.createdAt = state.trades[i].createdAt || t.createdAt;
    state.trades[i] = t;
  } else state.trades.push(t);
  try { await persist(); } catch { return; }
  T.clearDraft(); state.editing = null; toast('معامله ذخیره شد'); show('history');
}
registerPage('dashboard', r => renderDashboard(r, state.trades, state.settings));
registerPage('analytics', r => renderAnalytics(r, state.trades));
registerPage('history', r => T.renderHistory(r, state.trades));
registerPage('new', r => T.renderForm(r, state.editing, onSubmit, state.settings));
registerPage('account', r => renderAccount(r, state.settings, state.trades, async acc => { state.settings.account = acc; await store.put('settings', state.settings); sync.touch(); invalidate(); show('account'); toast('حساب ذخیره شد'); }));
registerPage('variables', r => renderVariables(r, state.settings, async vars => { state.settings.variables = vars; await store.put('settings', state.settings); sync.touch(); invalidate(); show('variables'); toast('متغیرها ذخیره شد'); }));
registerPage('chartlab', r => renderChartLab(r, state.trades, state.settings, draft => {
  T.setDraft(draft);
  state.editing = null;
  invalidate();
  show('new');
  toast('پوزیشن به فرم منتقل شد؛ بقیهٔ متغیرها را کامل کن');
}));
registerPage('auth', renderAuth);
sync.init({
  getBlob: () => ({ trades: state.trades, settings: state.settings }),
  applyBlob: async b => { state.trades = (b.trades || []).filter(store.isTrade); state.settings = Object.assign({ account: { balance: 0, leverage: 100 } }, b.settings || {}); await store.put('trades', state.trades); await store.put('settings', state.settings); invalidate(); },
  askUseCloud: () => confirmModal('هم در این دستگاه و هم در حساب تو معامله هست. تأیید = داده‌ی حساب جایگزین شود؛ انصراف = هر دو ادغام شوند.')
});
registerPage('data', () => {});
const actions = {
  theme: () => ui.toggleTheme(),
  export: () => store.exportJson({ trades: state.trades, settings: state.settings }),
  excel: () => { try { exportTradesExcel(state.trades, state.settings); toast('خروجی اکسل ساخته شد'); } catch (e) { console.error(e); toast('خروجی اکسل ناموفق بود', 'error'); } },
  import: () => $('importFile')?.click(),
  wipe: async () => { if (await confirmModal('همه‌ی معاملات برای همیشه حذف شوند؟')) { state.trades = []; try { await persist(); toast('همه‌ی معاملات حذف شد'); show('data'); } catch {} } },
  'reset-form': () => { T.clearDraft(); state.editing = null; invalidate(); show('new'); },
  edit: b => { state.editing = state.trades.find(t => t.id === b.dataset.id); invalidate(); show('new'); },
  delete: async b => { if (await confirmModal('این معامله حذف شود؟')) { state.trades = state.trades.filter(t => t.id !== b.dataset.id); await persist(); toast('حذف شد'); show('history'); } },
  page: b => { T.view.page = +b.dataset.p; T.renderHistory($('history'), state.trades); }
};
document.addEventListener('click', e => {
  const p = e.target.closest('[data-page]'); if (p) { if (p.dataset.page === 'new') { state.editing = null; invalidate(); } return show(p.dataset.page); }
  const a = e.target.closest('[data-act]'); if (a) return actions[a.dataset.act]?.(a);
  const s = e.target.closest('[data-sort]'); if (s) { const k = s.dataset.sort; T.view.dir = T.view.sort === k ? -T.view.dir : -1; T.view.sort = k; T.renderHistory($('history'), state.trades); }
});
document.addEventListener('input', ui.debounce(e => { const v = e.target.dataset?.view; if (v) { T.view[v] = e.target.value; T.view.page = 1; T.renderHistory($('history'), state.trades); } }, 200));
$('importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const list = await store.importJson(f); if (!(await confirmModal(`${list.length} معامله جایگزین داده‌های فعلی شود؟`))) return; state.trades = list; await persist(); toast('بازیابی انجام شد'); show('dashboard'); }
  catch (err) { toast('بازیابی ناموفق: ' + err.message, 'error'); }
};
addEventListener('error', e => console.error(e.error));
addEventListener('unhandledrejection', e => console.error(e.reason));
(async () => {
  ui.initTheme(); ui.buildNav();
  $('dashboard').innerHTML = '<div class="skeleton"></div>';
  try {
    await store.open();
    const r = await store.loadTrades(); state.trades = r.trades;
    if (r.recovered) toast('داده از آخرین بکاپ خودکار بازیابی شد');
    if (r.dropped) toast(`${r.dropped} رکورد خراب نادیده گرفته شد`, 'error');
    state.settings = Object.assign(state.settings, await store.get('settings') || {});
    await store.put('probe', Date.now()); if (!(await store.get('probe'))) throw new Error('probe');
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) { console.error(e); toast('IndexedDB در دسترس نیست', 'error'); }
  show('dashboard');
  if (auth.user()) sync.reconcile().then(r => { if (r === 'pulled' || r === 'merged') { invalidate(); show('dashboard'); toast('داده‌ها از حساب شما همگام شد'); } }).catch(e => { if (!(e instanceof TypeError)) toast(e.message, 'error'); });
})();
