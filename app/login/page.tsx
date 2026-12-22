'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth, type TwoFactorChallenge } from '@/lib/auth';
import api from '@/lib/api';
import {
  Eye, EyeOff, Loader2, ArrowRight, ArrowLeft, KeyRound, Package,
  ChevronDown, AlertCircle, CheckCircle2,
} from 'lucide-react';

type ApiError = { response?: { status?: number; data?: { message?: string; data?: { resend_in?: number } } } };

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

  // Soft filled fields: grey at rest, white with a navy ring when in use.
  const field = 'block w-full h-12 rounded-xl border border-transparent bg-slate-100 px-4 text-[15px] text-slate-900 placeholder:text-slate-500 transition-colors hover:bg-slate-200/70 focus:border-[#0D3B6E] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#0D3B6E]/10';
  const primary = 'w-full h-12 rounded-xl bg-[#0D3B6E] text-[15px] font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors hover:bg-[#0a2f59] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0D3B6E]/25 disabled:opacity-60 disabled:cursor-not-allowed';
  const link = 'font-medium text-[#0D3B6E] hover:text-[#0a2f59] hover:underline underline-offset-2';

  return (
    <div className="flex min-h-dvh flex-col bg-white px-5">
      <main className="flex flex-1 items-center justify-center py-12">
        <div className="w-full max-w-[380px]">

          <div className="text-center">
            <Link href="/" aria-label="GEMS home" className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0D3B6E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0D3B6E]/25">
              <Package className="h-7 w-7 text-white" aria-hidden />
            </Link>
            <h1 className="mt-6 text-[26px] font-bold tracking-tight text-slate-900">
              {challenge ? 'Enter your code' : 'Welcome back'}
            </h1>
            <p className="mt-1.5 text-[15px] text-slate-500">
              {challenge ? 'One more step to keep your account safe' : 'Sign in to your GEMS workspace'}
            </p>
          </div>

          {error && (
            <div role="alert" className="mt-7 flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
              <span>{error}</span>
            </div>
          )}

          {/* Second step: the code */}
          {challenge && (
            <form onSubmit={handleCode} className="mt-7 space-y-3.5">
              <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                <span>{codeHint}</span>
              </div>
              {info && !error && (
                <div role="status" className="flex items-start gap-2.5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                  <span>{info}</span>
                </div>
              )}
              <label htmlFor="code" className="sr-only">
                {useRecovery ? 'Recovery code' : challenge.method === 'totp' ? 'Authentication code' : `Code from your ${sentBy}`}
              </label>
              <input
                id="code"
                autoFocus
                required
                inputMode={useRecovery ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                maxLength={useRecovery ? 12 : 6}
                placeholder={useRecovery ? 'XXXXX-XXXXX' : '6-digit code'}
                value={code}
                onChange={e => setCode(useRecovery ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, '').slice(0, 6))}
                className={`${field} text-center text-lg font-semibold tracking-[0.35em] tabular-nums placeholder:text-[15px] placeholder:font-normal placeholder:tracking-normal`}
              />
              <button type="submit" disabled={loading || code.trim().length < (useRecovery ? 10 : 6)} className={primary}>
                {loading ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking…</> : 'Verify and sign in'}
              </button>
              {challenge.method !== 'totp' && !useRecovery && (
                <p className="pt-1 text-center text-sm text-slate-500">
                  Didn&apos;t get it?{' '}
                  <button type="button" onClick={resend} disabled={cooldown > 0}
                    className={`${link} disabled:cursor-default disabled:text-slate-400 disabled:no-underline`}>
                    {cooldown > 0 ? `Send again in ${cooldown}s` : 'Send a new code'}
                  </button>
                </p>
              )}
              <div className="flex items-center justify-between pt-3 text-sm">
                <button type="button" onClick={backToPassword} className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-900">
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
            <form onSubmit={handleSubmit} className="mt-9 space-y-3.5">
              <label htmlFor="email" className="sr-only">Email address</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                autoFocus
                placeholder="Email address"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className={field}
              />
              <div className="relative">
                <label htmlFor="password" className="sr-only">Password</label>
                <input
                  id="password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  placeholder="Password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className={`${field} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B6E]/30"
                >
                  {showPw ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                </button>
              </div>
              <div className="flex justify-end">
                <Link href="/forgot-password" className={`text-sm ${link}`}>Forgot password?</Link>
              </div>
              <button type="submit" disabled={loading} className={primary}>
                {loading ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Signing in…</> : 'Sign in'}
              </button>
            </form>
          )}

          {/* Demo accounts — only when the platform admin turns them on */}
          {demoEnabled && !challenge && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowDemo(v => !v)}
                aria-expanded={showDemo}
                className="mx-auto flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
              >
                Try a demo account
                <ChevronDown className={`h-4 w-4 transition-transform ${showDemo ? 'rotate-180' : ''}`} aria-hidden />
              </button>
              {showDemo && (
                <ul className="mt-3 overflow-hidden rounded-xl bg-slate-50">
                  {DEMO_ACCOUNTS.map(acc => (
                    <li key={acc.email}>
                      <button
                        type="button"
                        onClick={() => { setEmail(acc.email); setPassword(''); setShowDemo(false); setError(''); document.getElementById('password')?.focus(); }}
                        className="group flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-100"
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
            <>
              <div className="my-7 flex items-center gap-3 text-xs text-slate-400">
                <span className="h-px flex-1 bg-slate-200" aria-hidden />
                New to GEMS?
                <span className="h-px flex-1 bg-slate-200" aria-hidden />
              </div>
              <Link
                href="/register"
                className="flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 text-[15px] font-semibold text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0D3B6E]/15"
              >
                Create an account
              </Link>
            </>
          )}

          <p className="mt-12 text-center text-xs text-slate-400">
            © {new Date().getFullYear()} GTHINK Company Limited ·{' '}
            <Link href="/privacy" className="hover:text-slate-700">Privacy</Link> ·{' '}
            <Link href="/terms" className="hover:text-slate-700">Terms</Link> ·{' '}
            <Link href="/contact" className="hover:text-slate-700">Help</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
