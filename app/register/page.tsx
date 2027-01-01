'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowRight, ArrowLeft, Check, Building2, User, MapPin, Lock, Phone, Mail,
  Loader2, AlertCircle, CheckCircle2, Smartphone, ShieldCheck, LifeBuoy,
} from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';

type ApiError = { response?: { data?: { message?: string } } };
const errText = (e: unknown, fallback: string) => (e as ApiError).response?.data?.message || fallback;

// Shared look with the login page.
const field = 'block w-full h-12 rounded-lg border border-transparent bg-slate-100 pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:border-[#0D3B6E] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#0D3B6E]/10 disabled:opacity-60';
const label = 'mb-1.5 block text-sm font-medium text-slate-700';
const icon = 'pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500';
const primary = 'w-full h-12 rounded-lg bg-[#0D3B6E] text-sm font-semibold text-white shadow-sm inline-flex items-center justify-center gap-2 transition-colors hover:bg-[#0a2f59] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0D3B6E]/25 disabled:opacity-60 disabled:cursor-not-allowed';
const small = 'h-10 shrink-0 rounded-lg border border-slate-200 px-3.5 text-sm font-semibold text-[#0D3B6E] transition-colors hover:border-[#0D3B6E]/40 disabled:opacity-50 disabled:cursor-not-allowed';
const link = 'font-medium text-[#0D3B6E] hover:text-[#0a2f59] hover:underline underline-offset-2';

export default function RegisterPage() {
  const { login } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [error, setError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [form, setForm] = useState({
    business_name: '', owner_name: '', address: '', email: '', phone: '', password: '', confirm_password: '',
  });
  const set = (k: keyof typeof form, v: string) => { setForm(f => ({ ...f, [k]: v })); setError(''); };

  const pwChecks = [
    { label: '8+ characters', ok: form.password.length >= 8 },
    { label: 'An uppercase letter', ok: /[A-Z]/.test(form.password) },
    { label: 'A number', ok: /[0-9]/.test(form.password) },
    { label: 'A symbol', ok: /[^A-Za-z0-9]/.test(form.password) },
  ];
  const pwValid = pwChecks.every(c => c.ok);
  const mismatch = !!form.confirm_password && form.password !== form.confirm_password;

  // Phone: accepts 024…, 24… or +233 24…
  const phoneDigits = form.phone.replace(/\D/g, '').replace(/^233/, '').replace(/^0/, '');
  const phoneValid = phoneDigits.length === 9;
  const emailValid = /\S+@\S+\.\S+/.test(form.email.trim());

  const [phone, setPhone] = useState({ sent: false, code: '', busy: false, ok: false, wait: 0 });
  const [mail, setMail] = useState({ sent: false, code: '', busy: false, ok: false, wait: 0 });
  const [creating, setCreating] = useState(false);
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    if (phone.wait <= 0) return;
    const t = setTimeout(() => setPhone(p => ({ ...p, wait: p.wait - 1 })), 1000);
    return () => clearTimeout(t);
  }, [phone.wait]);
  useEffect(() => {
    if (mail.wait <= 0) return;
    const t = setTimeout(() => setMail(m => ({ ...m, wait: m.wait - 1 })), 1000);
    return () => clearTimeout(t);
  }, [mail.wait]);

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.business_name.trim()) return setError('Enter your business name.');
    if (!form.owner_name.trim()) return setError('Enter your full name.');
    if (!form.address.trim()) return setError('Enter your business address.');
    if (!pwValid) return setError('Your password does not meet all the rules yet.');
    if (form.password !== form.confirm_password) return setError('The two passwords do not match.');
    setError(''); setStep(2);
  };

  const sendPhone = async () => {
    if (!phoneValid) return setError('Enter a valid Ghana phone number, e.g. 024 123 4567.');
    setPhone(p => ({ ...p, busy: true })); setError('');
    try {
      await api.post('/tenants/send-otp', { phone: `+233${phoneDigits}` });
      setPhone(p => ({ ...p, sent: true, code: '', wait: 60 }));
    } catch (e) { setError(errText(e, 'Could not send the code.')); }
    finally { setPhone(p => ({ ...p, busy: false })); }
  };
  const checkPhone = async () => {
    if (!phone.code.trim()) return setError('Enter the code we sent to your phone.');
    setPhone(p => ({ ...p, busy: true })); setError('');
    try {
      await api.post('/tenants/verify-otp', { phone: `+233${phoneDigits}`, otp: phone.code.trim() });
      setPhone(p => ({ ...p, ok: true }));
    } catch (e) { setError(errText(e, 'That code is not right.')); }
    finally { setPhone(p => ({ ...p, busy: false })); }
  };
  const sendMail = async () => {
    if (!emailValid) return setError('Enter a valid email address.');
    setMail(m => ({ ...m, busy: true })); setError('');
    try {
      await api.post('/tenants/send-email-otp', { email: form.email.toLowerCase().trim() });
      setMail(m => ({ ...m, sent: true, code: '', wait: 60 }));
    } catch (e) { setError(errText(e, 'Could not send the code.')); }
    finally { setMail(m => ({ ...m, busy: false })); }
  };
  const checkMail = async () => {
    if (!mail.code.trim()) return setError('Enter the code we sent to your email.');
    setMail(m => ({ ...m, busy: true })); setError('');
    try {
      await api.post('/tenants/verify-email-otp', { email: form.email.toLowerCase().trim(), otp: mail.code.trim() });
      setMail(m => ({ ...m, ok: true }));
    } catch (e) { setError(errText(e, 'That code is not right.')); }
    finally { setMail(m => ({ ...m, busy: false })); }
  };

  const create = async () => {
    if (!phone.ok || !mail.ok) return setError('Verify your phone and email first.');
    setCreating(true); setError('');
    try {
      // If the account was made but signing in failed, a retry must not create it again.
      if (!registered) {
        await api.post('/tenants/register', {
          business_name: form.business_name.trim(), owner_name: form.owner_name.trim(),
          email: form.email.toLowerCase().trim(), password: form.password,
          phone: `+233${phoneDigits}`, address: form.address.trim(),
        });
        setRegistered(true);
      }
      await login(form.email.toLowerCase().trim(), form.password);
    } catch (e) {
      setError(errText(e, registered ? 'Your account is ready, but signing in failed. Try again, or sign in from the login page.' : 'Could not create your account. Please try again.'));
      setCreating(false);
    }
  };

  // 3 = the account is being created and the owner signed in.
  const at = creating ? 3 : step;
  const steps = [
    { n: 1, title: 'Your business', text: 'Name, owner and a password' },
    { n: 2, title: 'Verify', text: 'A code to your phone and email' },
    { n: 3, title: 'Start using GEMS', text: 'Your workspace opens' },
  ];

  const phoneRow = (
    <div>
      <label htmlFor="phone" className={label}>Phone number</label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Phone className={icon} aria-hidden />
          <input id="phone" type="tel" inputMode="tel" className={field} placeholder="024 123 4567" autoComplete="tel" disabled={phone.ok}
            value={form.phone} onChange={e => { set('phone', e.target.value); setPhone(p => ({ ...p, sent: false, code: '' })); }} />
        </div>
        {phone.ok
          ? <span className="inline-flex h-12 items-center gap-1 px-1 text-sm font-semibold text-green-700"><CheckCircle2 className="h-4 w-4" aria-hidden />Verified</span>
          : <button type="button" className={`${small} h-12`} onClick={sendPhone} disabled={phone.busy || phone.wait > 0}>{phone.wait > 0 ? `Resend in ${phone.wait}s` : phone.sent ? 'Resend' : 'Send code'}</button>}
      </div>
      {phone.sent && !phone.ok && (
        <div className="mt-2 flex gap-2">
          <div className="relative flex-1">
            <Smartphone className={icon} aria-hidden />
            <input aria-label="Code sent to your phone" inputMode="numeric" className={field} placeholder="Code from the SMS" value={phone.code} onChange={e => setPhone(p => ({ ...p, code: e.target.value }))} />
          </div>
          <button type="button" className={`${small} h-12`} onClick={checkPhone} disabled={phone.busy}>{phone.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : 'Verify'}</button>
        </div>
      )}
      <p className="mt-1.5 text-xs text-slate-500">A Ghana number. We text you a 6-digit code.</p>
    </div>
  );

  const mailRow = (
    <div>
      <label htmlFor="email" className={label}>Email address</label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Mail className={icon} aria-hidden />
          <input id="email" type="email" className={field} placeholder="name@company.com" autoComplete="email" disabled={mail.ok}
            value={form.email} onChange={e => { set('email', e.target.value); setMail(m => ({ ...m, sent: false, code: '' })); }} />
        </div>
        {mail.ok
          ? <span className="inline-flex h-12 items-center gap-1 px-1 text-sm font-semibold text-green-700"><CheckCircle2 className="h-4 w-4" aria-hidden />Verified</span>
          : <button type="button" className={`${small} h-12`} onClick={sendMail} disabled={mail.busy || mail.wait > 0}>{mail.wait > 0 ? `Resend in ${mail.wait}s` : mail.sent ? 'Resend' : 'Send code'}</button>}
      </div>
      {mail.sent && !mail.ok && (
        <div className="mt-2 flex gap-2">
          <div className="relative flex-1">
            <Mail className={icon} aria-hidden />
            <input aria-label="Code sent to your email" inputMode="numeric" className={field} placeholder="Code from the email" value={mail.code} onChange={e => setMail(m => ({ ...m, code: e.target.value }))} />
          </div>
          <button type="button" className={`${small} h-12`} onClick={checkMail} disabled={mail.busy}>{mail.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : 'Verify'}</button>
        </div>
      )}
      <p className="mt-1.5 text-xs text-slate-500">You will sign in with this email.</p>
    </div>
  );

  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-[380px_1fr]">
      {/* ── Steps column ── */}
      <aside className="bg-gradient-to-b from-[#134a85] to-[#0D3B6E] px-6 py-5 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:px-10 lg:py-10">
        <Link href="/" aria-label="GEMS home" className="inline-flex w-fit flex-col leading-tight">
          <span className="text-xl font-bold tracking-tight">GEMS</span>
          <span className="text-[11px] text-blue-100/80">GTHINK Enterprise Management System</span>
        </Link>

        <ol className="mt-5 flex gap-4 text-sm lg:mt-16 lg:flex-col lg:gap-0" aria-label="Sign-up steps">
          {steps.map((st, i) => {
            const done = at > st.n, now = at === st.n;
            return (
              <li key={st.n} className="relative flex items-center gap-2 lg:items-start lg:gap-4 lg:pb-9">
                {i < steps.length - 1 && <span aria-hidden className={`absolute left-[15px] top-9 hidden h-[calc(100%-2.75rem)] w-px lg:block ${done ? 'bg-white/70' : 'bg-white/20'}`} />}
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-white text-[#0D3B6E]' : now ? 'bg-white/15 text-white ring-2 ring-white' : 'bg-white/10 text-white/60'}`}
                  aria-current={now ? 'step' : undefined}>
                  {done ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden /> : st.n}
                </span>
                <span className="lg:pt-1">
                  <span className={`block font-semibold ${now || done ? 'text-white' : 'text-blue-100/70'} ${now ? '' : 'hidden sm:block'}`}>{st.title}</span>
                  <span className="hidden text-xs text-blue-100/80 lg:block">{st.text}</span>
                </span>
              </li>
            );
          })}
        </ol>

        <div className="mt-auto hidden space-y-4 text-sm text-blue-100 lg:block">
          <p className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-white/80" aria-hidden />
            <span>You become the owner of the account. Add your staff and give them their own sign-ins afterwards.</span>
          </p>
          <p className="flex items-start gap-2.5">
            <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-white/80" aria-hidden />
            <span>Need help? <Link href="/contact" className="font-semibold text-white underline-offset-2 hover:underline">Contact us</Link>.</span>
          </p>
        </div>
      </aside>

      {/* ── Form ── */}
      <main className="flex min-h-[calc(100dvh-9rem)] flex-col px-6 py-6 sm:px-10 lg:min-h-dvh lg:px-16 lg:py-10">
        <p className="text-right text-sm text-slate-500">
          Already have an account? <Link href="/login" className="font-semibold text-[#0D3B6E] hover:underline">Sign in</Link>
        </p>

        <div className="mx-auto my-auto w-full max-w-[640px] py-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0D3B6E]/70">Step {Math.min(at, 2)} of 2</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            {step === 1 ? 'Create your business account' : 'Verify your phone and email'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            {step === 1 ? 'Tell us about your business and choose a password. You can change these later in Settings.' : 'We send a short code to each. It keeps your account safe and lets us reach you about it.'}
          </p>

          {error && (
            <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-lg bg-red-50 px-3.5 py-3 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}
            </div>
          )}

          {step === 1 && (
            <form onSubmit={next} className="mt-8" noValidate>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="business_name" className={label}>Business name</label>
                  <div className="relative">
                    <Building2 className={icon} aria-hidden />
                    <input id="business_name" className={field} placeholder="e.g. Mensah Electronics" value={form.business_name} onChange={e => set('business_name', e.target.value)} autoFocus />
                  </div>
                </div>
                <div>
                  <label htmlFor="owner_name" className={label}>Your full name</label>
                  <div className="relative">
                    <User className={icon} aria-hidden />
                    <input id="owner_name" className={field} placeholder="e.g. Ama Mensah" autoComplete="name" value={form.owner_name} onChange={e => set('owner_name', e.target.value)} />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="address" className={label}>Business address</label>
                  <div className="relative">
                    <MapPin className={icon} aria-hidden />
                    <input id="address" className={field} placeholder="e.g. 12 Oxford Street, Osu, Accra" autoComplete="street-address" value={form.address} onChange={e => set('address', e.target.value)} />
                  </div>
                </div>
                <div>
                  <label htmlFor="password" className={label}>Password</label>
                  <div className="relative">
                    <Lock className={icon} aria-hidden />
                    <input id="password" type={showPw ? 'text' : 'password'} className={`${field} pr-16`} placeholder="Create a strong password" autoComplete="new-password" value={form.password} onChange={e => set('password', e.target.value)} />
                    <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[#0D3B6E]" aria-label={showPw ? 'Hide password' : 'Show password'}>
                      {showPw ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="confirm_password" className={label}>Confirm password</label>
                  <div className="relative">
                    <Lock className={icon} aria-hidden />
                    <input id="confirm_password" type={showPw ? 'text' : 'password'} className={`${field} ${mismatch ? 'border-red-300 bg-red-50/50' : ''}`} placeholder="Type it again" autoComplete="new-password" value={form.confirm_password} onChange={e => set('confirm_password', e.target.value)} />
                  </div>
                  {mismatch && <p className="mt-1.5 text-xs text-red-700">The passwords do not match.</p>}
                </div>
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs" aria-label="Password rules">
                {pwChecks.map(c => (
                  <li key={c.label} className={`flex items-center gap-1.5 ${c.ok ? 'text-green-700' : 'text-slate-500'}`}>
                    {c.ok ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <span className="h-3.5 w-3.5 rounded-full border border-slate-300" aria-hidden />}
                    {c.label}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex justify-end border-t border-slate-100 pt-6">
                <button type="submit" className={`${primary} sm:w-auto sm:px-8`}>Continue <ArrowRight className="h-4 w-4" aria-hidden /></button>
              </div>
            </form>
          )}

          {step === 2 && (
            <div className="mt-8">
              <div className="grid gap-5 sm:grid-cols-2">
                {phoneRow}
                {mailRow}
              </div>
              <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" onClick={() => { setStep(1); setError(''); }} className="inline-flex items-center justify-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
                  <ArrowLeft className="h-4 w-4" aria-hidden /> Back
                </button>
                <button type="button" className={`${primary} sm:w-auto sm:px-8`} onClick={create} disabled={creating || !phone.ok || !mail.ok}>
                  {creating ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Creating your account…</> : 'Create account'}
                </button>
              </div>
              <p className="mt-4 text-xs text-slate-500 sm:text-right">
                By creating an account you agree to our <Link href="/terms" target="_blank" className={link}>Terms</Link> and <Link href="/privacy" target="_blank" className={link}>Privacy Policy</Link>.
              </p>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-gray-500">
          © {new Date().getFullYear()} GTHINK Company Limited ·{' '}
          <Link href="/privacy" className="hover:text-[#0D3B6E]">Privacy</Link> ·{' '}
          <Link href="/terms" className="hover:text-[#0D3B6E]">Terms</Link> ·{' '}
          <Link href="/contact" className="hover:text-[#0D3B6E]">Help</Link>
        </p>
      </main>
    </div>
  );
}
