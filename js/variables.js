// متغیرهای قابل ویرایش (الهام‌گرفته از فایل اکسل کاربر)
export const DEFAULTS = {
  pairs: ['btc', 'eth', 'sol', 'bnb', 'xrp', 'avax', 'aster', 'vet', 'ltc', 'jup', 'hbar'],
  exchanges: ['bitunix'],
  fees: ['0.02 %', '0.06 %'],
  years: ['2026'],
  mentalStates: ['calm', 'focused', 'patient', 'hestiant', 'fearful', 'fomop', 'distracted', 'angry', 'tired', 'revange trading', 'uni'],
  strategies: ['All', 'reaction', '1 tuoch', '2 or 3 touch', 'aggregate', 'liq sweep', 'market trend'],
  mistakes: ['early entry', 'late entry', 'fomo entry', 'no conframtion', 'fomo closed'],
  trackings: ['tp', 'sl', 'closed by myself'],
  checkItems: ['btc', 'btc.d', 'usdt.d', 'volume', 'rsi', 'total.s', 'euro se', 'ny se'],
  timeframes: ['15m', '1h', '4h'],
  sessions: ['New York', 'London', 'Asia', 'Other'],
  entryTypes: ['Trade', 'Margin In/Out'],
  orderTypes: ['Market', 'Limit'],
  exitTypes: ['TP', 'SL', 'BE', 'Manual', 'Fomo']
};

export const LABELS = {
  pairs: 'نمادها (Pairs)',
  exchanges: 'صرافی‌ها (Exchanges)',
  fees: 'نرخ کارمزد (Fees %)',
  years: 'سال‌ها (Years)',
  mentalStates: 'حالت‌های ذهنی (Mental States)',
  strategies: 'استراتژی‌ها (Strategies)',
  mistakes: 'اشتباهات (Mistakes)',
  trackings: 'ترکینگ‌ها (Trackings)',
  checkItems: 'آیتم‌های چک‌لیست (Check Items)',
  timeframes: 'تایم‌فریم‌ها (Time Frames)',
  sessions: 'سشن‌ها (Sessions)',
  entryTypes: 'نوع ورود (Entry Types)',
  orderTypes: 'نوع سفارش (Order Types)',
  exitTypes: 'نوع خروج (Exit Types)'
};

export const KEYS = Object.keys(DEFAULTS);

const clean = list => [...new Set(list.map(x => String(x).trim()).filter(Boolean))];

export function getVars(settings) {
  const saved = settings?.variables || {};
  return Object.fromEntries(KEYS.map(k => [k, Array.isArray(saved[k]) && saved[k].length ? clean(saved[k]) : DEFAULTS[k]]));
}

export function renderVariables(root, settings, onSave) {
  const v = getVars(settings);
  root.innerHTML = `<div class="card"><h3>متغیرها</h3><p class="muted">هر مقدار در یک خط. این لیست‌ها در فرم ثبت معامله به‌صورت منو نمایش داده می‌شوند.</p><div class="vars">${KEYS.map(k => `<div class="field"><label for="var_${k}">${LABELS[k]}</label><textarea id="var_${k}" data-var="${k}" rows="6">${v[k].map(x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))).join('\n')}</textarea></div>`).join('')}</div><div class="row"><button id="varSave">ذخیرهٔ متغیرها</button><button class="ghost" id="varReset" type="button">بازگردانی پیش‌فرض</button></div></div>`;
  root.querySelector('#varSave').onclick = () => {
    const out = {};
    for (const k of KEYS) out[k] = clean(root.querySelector(`[data-var="${k}"]`).value.split(/\r?\n|,/));
    onSave(out);
  };
  root.querySelector('#varReset').onclick = () => {
    for (const k of KEYS) root.querySelector(`[data-var="${k}"]`).value = DEFAULTS[k].join('\n');
  };
}
