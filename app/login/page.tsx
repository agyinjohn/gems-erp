'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth, type TwoFactorChallenge } from '@/lib/auth';
import api from '@/lib/api';
import {
  Mail, Lock, Eye, EyeOff, Loader2, ArrowRight, ArrowLeft, KeyRound,
  Package, Shield, Sparkles, CheckCircle2, ChevronRight,
} from 'lucide-react';

const DEMO_ACCOUNTS = [
  { label: 'Business Owner', email: 'owner@gems-store.com', password: 'Admin@1234' },
  { label: 'Sales Staff',    email: 'sales@gthink.com',        password: 'Staff@1234' },
  { label: 'Inventory',      email: 'warehouse@gthink.com',    password: 'Staff@1234' },
  { label: 'Accountant',     email: 'accounts@gthink.com',     password: 'Staff@1234' },
  { label: 'HR Manager',     email: 'hr@gthink.com',           password: 'Staff@1234' },
  { label: 'Procurement',    email: 'procurement@gthink.com',  password: 'Staff@1234' },
];

export default function LoginPage() {
  const { login, verifyTwoFactor } = useAuth();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [mounted, setMounted]   = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  // Second step, once the password is accepted on a two-factor account.
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [code, setCode]               = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [info, setInfo]               = useState('');
  const [cooldown, setCooldown]       = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 60);
    // The api client's base URL already ends in /api.
    api.get('/auth/login-config')
      .then(r => setDemoEnabled(r.data?.data?.show_demo_accounts ?? false))
      .catch(() => {});
    return () => clearTimeout(t);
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
    } catch (err: any) {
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
    } catch (err: any) {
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
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not send a new code.');
      if (err.response?.data?.data?.resend_in) setCooldown(err.response.data.data.resend_in);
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

  return (
    <>
      <style>{`
        .login-bg {
          min-height: 100dvh;
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 2rem 1rem;
          background-image: url('https://images.unsplash.com/photo-1497366216548-37526070297c?w=1800&q=90&auto=format&fit=crop');
          background-size: cover;
          background-position: center;
          overflow: hidden;
        }
        .login-overlay {
          position: absolute;
          inset: 0;
          background: rgba(0,0,0,0.72);
          pointer-events: none;
        }
        .glass-card {
          background: rgba(255,255,255,0.08);
          backdrop-filter: blur(32px) saturate(180%);
          -webkit-backdrop-filter: blur(32px) saturate(180%);
          border: 1px solid rgba(255,255,255,0.15);
          box-shadow:
            0 8px 64px rgba(0,0,0,0.55),
            0 2px 12px rgba(0,0,0,0.3),
            inset 0 1px 0 rgba(255,255,255,0.14);
        }
        .glass-input {
          background: rgba(255,255,255,0.08);
          border: 1px solid rgba(255,255,255,0.15);
          color: #fff;
          transition: all 0.2s;
        }
        .glass-input::placeholder { color: rgba(255,255,255,0.32); }
        .glass-input:focus {
          outline: none;
          background: rgba(255,255,255,0.13);
          border-color: rgba(255,255,255,0.45);
          box-shadow: 0 0 0 3px rgba(255,255,255,0.08);
        }
        .glass-btn {
          background: rgba(255,255,255,0.15);
          border: 1px solid rgba(255,255,255,0.25);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.15);
          transition: all 0.2s;
        }
        .glass-btn:hover:not(:disabled) {
          background: rgba(255,255,255,0.22);
          transform: translateY(-1px);
        }
        .glass-btn:active:not(:disabled) { transform: scale(0.99); }
        .glass-demo {
          background: rgba(255,255,255,0.05);
          border: 1px dashed rgba(255,255,255,0.18);
          transition: all 0.2s;
        }
        .glass-demo:hover {
          background: rgba(255,255,255,0.09);
          border-color: rgba(255,255,255,0.35);
        }
        .glass-demo-list {
          background: rgba(0,0,0,0.2);
          border: 1px solid rgba(255,255,255,0.1);
          backdrop-filter: blur(12px);
        }
        .glass-demo-row { transition: background 0.15s; }
        .glass-demo-row:hover { background: rgba(255,255,255,0.07); }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .fu  { animation: fadeUp 0.6s cubic-bezier(.22,.68,0,1.15) both; }
        .fu1 { animation-delay: 0.06s; }
        .fu2 { animation-delay: 0.14s; }
        .fu3 { animation-delay: 0.22s; }
        .fu4 { animation-delay: 0.30s; }
      `}</style>

      <div className="login-bg">
        {/* Overlay */}
        <div className="login-overlay" />

        {/* Glass card */}
        <div
          className={`glass-card relative z-10 w-full max-w-[430px] rounded-3xl overflow-hidden transition-all duration-700 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
        >
          {/* Top shimmer line */}
          <div className="h-[2px] w-full" style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)' }} />

          <div className="px-8 pt-8 pb-8">

            {/* Logo */}
            <div className="flex items-center gap-3 mb-8 fu fu1">
              <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)' }}>
                <Package className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-bold text-white text-xl leading-none tracking-tight">GEMS</div>
                <div className="text-[10px] text-white/40 font-medium tracking-widest uppercase mt-0.5">
                  GTHINK Enterprise Management
                </div>
              </div>
            </div>

            {/* Heading */}
            <div className="mb-7 fu fu2">
              <h1 className="text-2xl font-bold text-white tracking-tight">{challenge ? 'Check your code' : 'Welcome back'}</h1>
              <p className="text-white/45 text-sm mt-1 leading-relaxed">
                {challenge ? 'One more step to keep your account safe.' : 'Sign in to access your business workspace.'}
              </p>
            </div>

            {/* Error */}
            {error && (
              <div role="alert" className="flex items-start gap-3 px-4 py-3 rounded-xl mb-5 text-sm"
                style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.35)', color: '#fca5a5' }}>
                <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">!</span>
                <span>{error}</span>
              </div>
            )}

            {/* Second step: the code */}
            {challenge && (
              <form onSubmit={handleCode} className="space-y-4">
                <div className="flex items-start gap-3 px-4 py-3 rounded-xl text-sm text-white/75"
                  style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)' }}>
                  <KeyRound className="w-4 h-4 mt-0.5 shrink-0 text-white/60" />
                  <span>{codeHint}</span>
                </div>
                {info && !error && (
                  <div role="status" className="px-4 py-2.5 rounded-xl text-sm"
                    style={{ background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.35)', color: '#a7f3d0' }}>
                    {info}
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="code" className="block text-[11px] font-semibold text-white/50 uppercase tracking-wider">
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
                    className="glass-input w-full h-12 px-4 rounded-xl text-center text-xl font-bold tracking-[0.3em] placeholder:tracking-normal"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || code.trim().length < (useRecovery ? 10 : 6)}
                  className="glass-btn w-full h-12 rounded-xl disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-sm flex items-center justify-center gap-2"
                >
                  {loading
                    ? <><Loader2 className="w-4 h-4 animate-spin" /> Checking…</>
                    : <>Verify and sign in <ArrowRight className="w-4 h-4" /></>
                  }
                </button>
                {challenge.method !== 'totp' && !useRecovery && (
                  <p className="text-center text-xs text-white/40">
                    Didn&apos;t get it?{' '}
                    <button type="button" onClick={resend} disabled={cooldown > 0}
                      className="font-semibold text-white/75 hover:text-white disabled:text-white/30 transition-colors">
                      {cooldown > 0 ? `Send again in ${cooldown}s` : 'Send a new code'}
                    </button>
                  </p>
                )}
                <div className="flex items-center justify-between text-xs">
                  <button type="button" onClick={backToPassword} className="inline-flex items-center gap-1 text-white/45 hover:text-white/80 transition-colors">
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </button>
                  <button type="button" onClick={() => { setUseRecovery(v => !v); setCode(''); setError(''); }}
                    className="font-semibold text-white/60 hover:text-white transition-colors">
                    {useRecovery
                      ? (challenge.method === 'totp' ? 'Use my authenticator app' : `Use the code from my ${sentBy}`)
                      : 'Use a recovery code instead'}
                  </button>
                </div>
              </form>
            )}

            {/* Form */}
            {!challenge && (
            <form onSubmit={handleSubmit} className="space-y-4 fu fu3">

              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-[11px] font-semibold text-white/50 uppercase tracking-wider">
                  Email address
                </label>
                <div className="relative group">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 group-focus-within:text-white/70 transition-colors pointer-events-none" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    autoFocus
                    placeholder="name@company.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="glass-input w-full h-12 pl-10 pr-4 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="password" className="block text-[11px] font-semibold text-white/50 uppercase tracking-wider">
                    Password
                  </label>
                  <Link href="/forgot-password" className="text-xs font-semibold text-white/50 hover:text-white/80 transition-colors">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative group">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 group-focus-within:text-white/70 transition-colors pointer-events-none" />
                  <input
                    id="password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    placeholder="••••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="glass-input w-full h-12 pl-10 pr-12 rounded-xl text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(v => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg text-white/35 hover:text-white/70 transition-colors"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="glass-btn w-full h-12 rounded-xl disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-sm flex items-center justify-center gap-2 mt-1"
              >
                {loading
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Authenticating…</>
                  : <>Sign in to dashboard <ArrowRight className="w-4 h-4" /></>
                }
              </button>
            </form>
            )}

            {/* Demo accounts — only shown when platform admin enables it */}
            {demoEnabled && !challenge && (
            <div className="fu fu4">
              {/* Divider */}
              <div className="flex items-center gap-3 my-5">
                <div className="flex-1 h-px" style={{ background: 'rgba(255,255,255,0.1)' }} />
                <span className="text-xs text-white/30">or</span>
                <div className="flex-1 h-px" style={{ background: 'rgba(255,255,255,0.1)' }} />
              </div>

              <button
                type="button"
                onClick={() => setShowDemo(v => !v)}
                className="glass-demo w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-left"
              >
                <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white/60"
                  style={{ background: 'rgba(255,255,255,0.08)' }}>
                  <Sparkles className="w-4 h-4" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-white/80">Try a demo account</span>
                  <span className="block text-xs text-white/35 mt-0.5">Auto-fill credentials by role</span>
                </span>
                <ChevronRight className={`w-4 h-4 text-white/30 shrink-0 transition-transform duration-200 ${showDemo ? 'rotate-90' : ''}`} />
              </button>

              {showDemo && (
                <div className="glass-demo-list mt-2 rounded-xl divide-y overflow-hidden" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                  {DEMO_ACCOUNTS.map(acc => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => { setEmail(acc.email); setPassword(acc.password); setShowDemo(false); setError(''); }}
                      className="glass-demo-row w-full flex items-center gap-3 px-4 py-3 text-left group"
                      style={{ borderColor: 'rgba(255,255,255,0.06)' }}
                    >
                      <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full shrink-0 bg-white/10 text-white/70">
                        {acc.label}
                      </span>
                      <span className="text-xs text-white/35 truncate flex-1">{acc.email}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-white/20 group-hover:text-white/60 shrink-0 transition-colors" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            )}
            <div className="mt-6 pt-5 space-y-3" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div className="flex items-center justify-center gap-6 text-xs text-white/30">
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-white/30" /> SSL secured
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-white/30" /> 14-day free trial
                </span>
              </div>
              <p className="text-center text-sm text-white/35">
                Don&apos;t have an account?{' '}
                <Link href="/register" className="font-semibold text-white/70 hover:text-white transition-colors">
                  Create one free
                </Link>
              </p>
            </div>
          </div>
        </div>

        {/* Copyright */}
        <p className="absolute bottom-4 left-0 right-0 text-center text-[11px] text-white/25 z-10 pointer-events-none">
          © {new Date().getFullYear()} GTHINK Company Limited · GEMS — GTHINK Enterprise Management System
        </p>
      </div>
    </>
  );
}
