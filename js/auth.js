// احراز هویت با REST API ساپابیس (بدون کتابخانه‌ی خارجی). نشست در localStorage نگه‌داری می‌شود.
import { SUPABASE } from './config.js';
const KEY = 'neo.session', SKEW_S = 60, MIN_PASS = 6, EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const configured = () => /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE.url) && SUPABASE.key.length > 20;
let session = null; try { session = JSON.parse(localStorage.getItem(KEY)); } catch {}
const save = s => { session = s; try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch {} };
const friendly = (j, st) => { const m = j.msg || j.error_description || j.message || '';
  return /invalid login/i.test(m) ? 'ایمیل یا رمز عبور اشتباه است' : /already registered/i.test(m) ? 'این ایمیل قبلاً ثبت‌نام کرده است' : /not confirmed/i.test(m) ? 'ابتدا ایمیل خود را تأیید کن' : /password/i.test(m) ? `رمز عبور باید حداقل ${MIN_PASS} کاراکتر باشد` : /rate limit/i.test(m) ? 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کن' : m || `خطا (${st})`; };
async function call(path, body, token) {
  const r = await fetch(SUPABASE.url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE.key, ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(friendly(j, r.status)); return j;
}
const toSession = j => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (j.expires_in || 3600), user: { id: j.user.id, email: j.user.email } });
function check(email, password) { if (!EMAIL_RE.test(email)) throw new Error('ایمیل معتبر نیست'); if (password.length < MIN_PASS) throw new Error(`رمز عبور باید حداقل ${MIN_PASS} کاراکتر باشد`); }
export async function signUp(email, password) { email = email.trim(); check(email, password); const j = await call('/auth/v1/signup', { email, password }); if (j.access_token) { save(toSession(j)); return true; } return false; }
export async function signIn(email, password) { email = email.trim(); check(email, password); save(toSession(await call('/auth/v1/token?grant_type=password', { email, password }))); }
export function signOut() { const t = session?.access_token; save(null); if (t) call('/auth/v1/logout', {}, t).catch(() => {}); }
export const user = () => session?.user ?? null;
export async function token() {
  if (!session) return null;
  if (session.expires_at - SKEW_S > Date.now() / 1000) return session.access_token;
  try { save(toSession(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }))); return session.access_token; }
  catch (e) { if (!(e instanceof TypeError)) save(null); return null; } // قطع اینترنت باعث خروج نمی‌شود
}
