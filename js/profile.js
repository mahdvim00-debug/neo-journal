import { $, toast, show, invalidate } from './ui.js';
import * as auth from './auth.js';
import * as sync from './sync.js';
const SQL = `create table public.journal (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.journal enable row level security;
create policy "own select" on public.journal for select using (auth.uid() = user_id);
create policy "own insert" on public.journal for insert with check (auth.uid() = user_id);
create policy "own update" on public.journal for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own delete" on public.journal for delete using (auth.uid() = user_id);`;
const ST = { idle: '—', syncing: 'در حال همگام‌سازی…', ok: 'همگام', error: 'خطا' };
const done = async msg => { try { await sync.reconcile(); } catch (e) { toast(e.message, 'error'); } invalidate(); await show('auth'); if (msg) toast(msg); };
function setup(root) {
  root.innerHTML = `<div class="card"><h3>راه‌اندازی ورود و همگام‌سازی</h3><p class="muted">برای ورود با حساب و دسترسی از گوشی، به یک بک‌اند نیاز است. مراحل (یک‌بار):</p><ol style="line-height:2"><li>در supabase.com یک پروژه‌ی جدید بساز.</li><li>در Project Settings ← API، مقدار <b>Project URL</b> و کلید <b>Publishable</b> (یا anon) را کپی کن.</li><li>در فایل <code>js/config.js</code> جایگزین کن و دوباره آپلود کن.</li><li>در SQL Editor این کد را اجرا کن:</li></ol><pre>${SQL}</pre><p class="muted">اگر نمی‌خواهی هنگام ثبت‌نام ایمیل تأیید بخواهد: Authentication ← Sign In / Providers ← Email ← خاموش کردن Confirm email.</p></div>`;
}
function form(root) {
  root.innerHTML = `<div class="card form" style="max-width:420px"><h3 class="span3">ورود یا ثبت‌نام</h3><div class="field span3"><label for="aEmail">ایمیل</label><input id="aEmail" type="email" autocomplete="email" dir="ltr"></div><div class="field span3"><label for="aPass">رمز عبور</label><input id="aPass" type="password" autocomplete="current-password" dir="ltr"></div><div class="row span3"><button id="aIn">ورود</button><button id="aUp" class="ghost">ثبت‌نام</button></div><p class="muted span3">بدون ورود هم برنامه کار می‌کند و داده‌ها فقط روی همین دستگاه می‌مانند.</p></div>`;
  const val = () => [$('aEmail').value, $('aPass').value], busy = (b, on) => { $('aIn').disabled = $('aUp').disabled = on; };
  $('aIn').onclick = async () => { busy(0, true); try { await auth.signIn(...val()); await done('وارد شدی'); } catch (e) { toast(e.message, 'error'); busy(0, false); } };
  $('aUp').onclick = async () => { busy(0, true); try { (await auth.signUp(...val())) ? await done('ثبت‌نام انجام شد') : (toast('ایمیل تأیید فرستاده شد؛ بعد از تأیید وارد شو'), busy(0, false)); } catch (e) { toast(e.message, 'error'); busy(0, false); } };
}
function account(root) {
  const s = sync.getStatus();
  root.innerHTML = `<div class="card" style="max-width:520px"><h3>حساب کاربری</h3><p dir="ltr" style="text-align:right"><b>${auth.user().email.replace(/[&<>"']/g, '')}</b></p><p class="muted">وضعیت: ${ST[s.s]}${s.msg ? ' · ' + s.msg.replace(/[<>]/g, '') : ''}<br>آخرین همگام‌سازی: ${s.last ? new Date(s.last).toLocaleString('fa-IR') : 'هنوز انجام نشده'}</p><div class="row"><button id="aSync">همگام‌سازی الان</button><button id="aOut" class="ghost">خروج</button></div></div>`;
  $('aSync').onclick = async () => { try { await sync.syncNow(); toast('همگام شد'); } catch (e) { toast(e.message, 'error'); } await show('auth'); };
  $('aOut').onclick = () => { auth.signOut(); invalidate(); show('auth'); toast('خارج شدی'); };
}
export function renderAuth(root) { !auth.configured() ? setup(root) : auth.user() ? account(root) : form(root); }
