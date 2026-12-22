'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth, type TwoFactorChallenge } from '@/lib/auth';
import api from '@/lib/api';
import {
  Eye, EyeOff, Loader2, ArrowRight, ArrowLeft, KeyRound, Package, ShieldCheck,
  ChevronDown, AlertCircle, CheckCircle2, ShoppingCart, Boxes, Calculator, Users, FolderKanban,
} from 'lucide-react';

type ApiError = { response?: { status?: number; data?: { message?: string; data?: { resend_in?: number } } } };

// What the business gets, shown beside the form on wide screens.
const MODULES = [
  { icon: ShoppingCart, title: 'Sales and point of sale', text: 'Orders, invoices and the till, in every branch.' },
  { icon: Boxes,        title: 'Inventory',               text: 'Stock, batches and purchasing, always current.' },
  { icon: Calculator,   title: 'Accounting',              text: 'Books that keep themselves as you trade.' },
  { icon: Users,        title: 'People',                  text: 'HR, payroll, leave and rotas.' },
  { icon: FolderKanban, title: 'Projects',                text: 'Tasks, timesheets and client sign-off.' },
];

// Emails only: anything in this file is readable by every visitor, so the
// passwords stay out of it.
const DEMO_ACCOUNTS = [
  { label: 'Business Owner', email: 'owner@gems-store.com' },
  { label: 'Sales Staff',    email: 'sales@gthink.com' },
  { label: 'Inventory',      email: 'warehouse@gthink.com' },
  { label: 'Accountant',     email: 'accounts@gthink.com' },
  { label: 'HR Manager',     email: 'hr@gthink.com' },
  { label: 'Procurement',    email: 'procurement@gthink.com' },
];

export default function LoginPage() {
  const { login, verifyTwoFactor } = useAuth();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  // Second step, once the password is accepted on a two-factor account.
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [code, setCode]               = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [info, setInfo]               = useState('');
  const [cooldown, setCooldown]       = useState(0);

  useEffect(() => {
    // The api client's base URL already ends in /api.
    api.get('/auth/login-config')
      .then(r => setDemoEnabled(r.data?.data?.show_demo_accounts ?? false))
      .catch(() => {});
  }, []);

  // Count down until another text/email code may be asked for.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const r = await login(email, password);
      if (r.challenge) {
        setChallenge(r.challenge); setCode(''); setUseRecovery(false); setInfo('');
        setCooldown(r.challenge.method === 'totp' ? 0 : r.challenge.resendIn || 30);
        if (r.challenge.sendFailed) setError(r.challenge.message || 'We could not send your code. Try again shortly, or use a recovery code.');
      }
    } catch (e) {
      const err = e as ApiError;
      setError(err.response?.data?.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    setError('');
    setLoading(true);
    try {
      await verifyTwoFactor(challenge.token, useRecovery ? { recovery_code: code.trim() } : { code: code.trim() });
    } catch (e) {
      const err = e as ApiError;
      const msg = err.response?.data?.message || 'That code did not work. Please try again.';
      setError(msg);
      // The pass lasts five minutes; once it has lapsed, start over.
      if (err.response?.status === 401 && /sign-in has expired|sign in again/i.test(msg)) setChallenge(null);
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (!challenge || cooldown > 0) return;
    setError(''); setInfo('');
    try {
      const r = await api.post('/auth/2fa/resend', { challenge_token: challenge.token });
      setInfo(r.data.message || 'A new code is on its way.');
      setCooldown(r.data.data?.resend_in || 30);
      setCode('');
    } catch (e) {
      const err = e as ApiError;
      setError(err.response?.data?.message || 'Could not send a new code.');
      const wait = err.response?.data?.data?.resend_in;
      if (wait) setCooldown(wait);
      if (err.response?.status === 401) setChallenge(null);
    }
  };

  const backToPassword = () => { setChallenge(null); setCode(''); setError(''); setInfo(''); };

  const sentBy = challenge?.method === 'sms' ? 'text message' : 'email';
  const codeHint = useRecovery
    ? 'Enter one of the recovery codes you saved when you turned on two-factor sign-in.'
    : challenge?.method === 'totp'
      ? 'Open your authenticator app and enter the 6-digit code for GEMS.'
      : `We sent a 6-digit code by ${sentBy} to ${challenge?.destination || 'you'}. It expires in 10 minutes.`;

  const input = 'block w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors focus:border-[#0D3B6E] focus:outline-none focus:ring-2 focus:ring-[#0D3B6E]/20';
  const label = 'block text-sm font-medium text-slate-700';
  const primary = 'w-full h-11 rounded-lg bg-[#0D3B6E] text-white text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition-colors hover:bg-[#0a2f59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B6E] focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed';
  const link = 'font-semibold text-[#0D3B6E] hover:text-[#0a2f59] hover:underline underline-offset-2';

  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">

      {/* ── The form ── */}
      <div className="flex min-h-dvh flex-col px-5 sm:px-10">
        <header className="flex h-20 items-center">
          <Link href="/" className="inline-flex items-center gap-2.5" aria-label="GEMS home">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D3B6E]">
              <Package className="h-5 w-5 text-white" aria-hidden />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-slate-900">GEMS</span>
              <span className="block text-[11px] text-slate-500">GTHINK Enterprise Management</span>
            </span>
          </Link>
        </header>

        <main className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-sm">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {challenge ? 'Enter your code' : 'Sign in to your account'}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {challenge ? 'One more step to keep your account safe.' : 'Welcome back. Enter your details to continue.'}
            </p>

            {error && (
              <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            {/* Second step: the code */}
            {challenge && (
              <form onSubmit={handleCode} className="mt-6 space-y-5">
                <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-700">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                  <span>{codeHint}</span>
                </div>
                {info && !error && (
                  <div role="status" className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                    <span>{info}</span>
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="code" className={label}>
                    {useRecovery ? 'Recovery code' : challenge.method === 'totp' ? 'Authentication code' : `Code from your ${sentBy}`}
                  </label>
                  <input
                    id="code"
                    autoFocus
                    required
                    inputMode={useRecovery ? 'text' : 'numeric'}
                    autoComplete="one-time-code"
                    maxLength={useRecovery ? 12 : 6}
                    placeholder={useRecovery ? 'XXXXX-XXXXX' : '000000'}
                    value={code}
                    onChange={e => setCode(useRecovery ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className={`${input} h-12 text-center text-lg font-semibold tracking-[0.3em] placeholder:tracking-normal tabular-nums`}
                  />
                </div>
                <button type="submit" disabled={loading || code.trim().length < (useRecovery ? 10 : 6)} className={primary}>
                  {loading ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking…</> : 'Verify and sign in'}
                </button>
                {challenge.method !== 'totp' && !useRecovery && (
                  <p className="text-center text-sm text-slate-600">
                    Didn&apos;t get it?{' '}
                    <button type="button" onClick={resend} disabled={cooldown > 0}
                      className={`${link} disabled:cursor-default disabled:text-slate-400 disabled:no-underline`}>
                      {cooldown > 0 ? `Send again in ${cooldown}s` : 'Send a new code'}
                    </button>
                  </p>
                )}
                <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm">
                  <button type="button" onClick={backToPassword} className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900">
                    <ArrowLeft className="h-4 w-4" aria-hidden /> Back
                  </button>
                  <button type="button" onClick={() => { setUseRecovery(v => !v); setCode(''); setError(''); }} className={link}>
                    {useRecovery
                      ? (challenge.method === 'totp' ? 'Use my authenticator app' : `Use the code from my ${sentBy}`)
                      : 'Use a recovery code'}
                  </button>
                </div>
              </form>
            )}

            {/* First step: email and password */}
            {!challenge && (
              <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="email" className={label}>Email address</label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    autoFocus
                    placeholder="name@company.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className={input}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="password" className={label}>Password</label>
                    <Link href="/forgot-password" className={`text-sm ${link}`}>Forgot password?</Link>
                  </div>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      placeholder="Enter your password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className={`${input} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(v => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B6E]/30"
                    >
                      {showPw ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={loading} className={primary}>
                  {loading ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Signing in…</> : 'Sign in'}
                </button>
              </form>
            )}

            {/* Demo accounts — only when the platform admin turns them on */}
            {demoEnabled && !challenge && (
              <div className="mt-6 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowDemo(v => !v)}
                  aria-expanded={showDemo}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left text-sm"
                >
                  <span>
                    <span className="block font-medium text-slate-800">Try a demo account</span>
                    <span className="block text-xs text-slate-500 mt-0.5">Fills in the email for the role you pick</span>
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${showDemo ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {showDemo && (
                  <ul className="divide-y divide-slate-100 border-t border-slate-200">
                    {DEMO_ACCOUNTS.map(acc => (
                      <li key={acc.email}>
                        <button
                          type="button"
                          onClick={() => { setEmail(acc.email); setPassword(''); setShowDemo(false); setError(''); document.getElementById('password')?.focus(); }}
                          className="group flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50"
                        >
                          <span className="w-28 shrink-0 text-sm font-medium text-slate-800">{acc.label}</span>
                          <span className="flex-1 truncate text-xs text-slate-500">{acc.email}</span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-[#0D3B6E]" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {!challenge && (
              <p className="mt-8 text-center text-sm text-slate-600">
                New to GEMS?{' '}
                <Link href="/register" className={link}>Create an account</Link>
              </p>
            )}
          </div>
        </main>

        <footer className="flex flex-col gap-2 border-t border-slate-100 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} GTHINK Company Limited</span>
          <span className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-slate-800">Privacy</Link>
            <Link href="/terms" className="hover:text-slate-800">Terms</Link>
            <Link href="/contact" className="hover:text-slate-800">Help</Link>
          </span>
        </footer>
      </div>

      {/* ── Beside it, on wide screens: what GEMS is ── */}
      <aside className="hidden lg:flex flex-col justify-between bg-[#0D3B6E] px-12 py-12 xl:px-16 text-white">
        <div />
        <div className="max-w-lg">
          <h2 className="text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Your whole business, in one workspace.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-blue-100">
            Sales, stock, money, people and projects share one set of records, so every team works from the same numbers.
          </p>
          <ul className="mt-10 space-y-5">
            {MODULES.map(m => (
              <li key={m.title} className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <m.icon className="h-5 w-5 text-white" aria-hidden />
                </span>
                <span>
                  <span className="block font-semibold">{m.title}</span>
                  <span className="block text-sm text-blue-100/90 mt-0.5">{m.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="flex items-center gap-2 text-sm text-blue-100/80">
          <ShieldCheck className="h-4 w-4" aria-hidden />
          Encrypted connection, and two-factor sign-in available on every account.
        </p>
      </aside>
    </div>
  );
}
