// همگام‌سازی کل ژورنال (یک ردیف JSON برای هر کاربر) با Supabase. آخرین نوشتن برنده است.
import { SUPABASE } from './config.js';
import * as auth from './auth.js';
const META = 'neo.sync', PUSH_MS = 2000;
let cb = null, timer = null, status = { s: 'idle', msg: '' };
const meta = () => { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch { return {}; } };
const setMeta = m => { try { localStorage.setItem(META, JSON.stringify({ ...meta(), ...m })); } catch {} };
const ms = s => Date.parse(s || 0) || 0;
export const init = c => { cb = c; };
export const getStatus = () => ({ ...status, last: meta().lastSync || null });
async function rest(method, path, body, extra = {}) {
  const t = await auth.token(); if (!t) throw new Error('نشست منقضی شده؛ دوباره وارد شو');
  const r = await fetch(`${SUPABASE.url}/rest/v1/${path}`, { method, headers: { apikey: SUPABASE.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...extra }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(r.status === 404 ? 'جدول journal ساخته نشده؛ SQL را اجرا کن' : `خطای همگام‌سازی (${r.status})`);
  return method === 'GET' ? r.json() : null;
}
const pull = async () => (await rest('GET', 'journal?select=data,updated_at'))[0] ?? null; // RLS فقط ردیف خودت را برمی‌گرداند
async function push(blob) {
  const now = new Date().toISOString();
  await rest('POST', 'journal?on_conflict=user_id', { user_id: auth.user().id, data: blob, updated_at: now }, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  setMeta({ lastSync: now, dirty: false }); return now;
}
function merge(a = [], b = []) { const m = new Map(); for (const t of [...a, ...b]) { const o = m.get(t.id); if (!o || ms(t.updatedAt) >= ms(o.updatedAt)) m.set(t.id, t); } return [...m.values()]; }
async function run(fn) { status = { s: 'syncing', msg: '' }; try { const r = await fn(); status = { s: 'ok', msg: '' }; return r; } catch (e) { status = { s: 'error', msg: e.message }; throw e; } }
export function touch() { setMeta({ dirty: true }); if (!auth.user() || !cb) return; clearTimeout(timer); timer = setTimeout(() => run(() => push(cb.getBlob())).catch(() => {}), PUSH_MS); }
export const syncNow = () => run(() => push(cb.getBlob()));
export const reconcile = () => run(async () => {
  if (!auth.user() || !cb) return 'none';
  const cloud = await pull(), local = cb.getBlob(), m = meta(), hasLocal = local.trades.length > 0;
  if (!cloud) { if (hasLocal) await push(local); return 'pushed'; }
  const c = cloud.data || {}, hasCloud = (c.trades || []).length > 0;
  const adopt = async () => { await cb.applyBlob(c); setMeta({ lastSync: cloud.updated_at, dirty: false }); return 'pulled'; };
  if (!m.lastSync) { // اولین همگام‌سازی این دستگاه
    if (!hasLocal) return adopt();
    if (!hasCloud) { await push(local); return 'pushed'; }
    if (await cb.askUseCloud()) return adopt();
    await cb.applyBlob({ ...local, trades: merge(local.trades, c.trades) }); await push(cb.getBlob()); return 'merged';
  }
  if (m.dirty) { await push(local); return 'pushed'; }
  return ms(cloud.updated_at) > ms(m.lastSync) ? adopt() : 'none';
});
