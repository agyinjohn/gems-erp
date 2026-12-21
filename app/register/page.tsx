'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Package, ArrowRight, ArrowLeft, Check, Building2, Users, MapPin,
  Lock, Eye, EyeOff, Globe, Phone, Mail, Loader2,
} from 'lucide-react';
import api from '@/lib/api';

export default function RegisterPage() {
  const [mounted, setMounted] = useState(false);
  const [step, setStep]       = useState(1);
  const [error, setError]     = useState('');
  const [showPw, setShowPw]           = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [form, setForm] = useState({
    business_name: '', owner_name: '', address: '',
    email: '', phone: '',
    password: '', confirm_password: '',
  });
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const slug = form.business_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const pwChecks = [
    { label: '8+ characters', ok: form.password.length >= 8 },
    { label: 'Uppercase',     ok: /[A-Z]/.test(form.password) },
    { label: 'Number',        ok: /[0-9]/.test(form.password) },
    { label: 'Special char',  ok: /[^A-Za-z0-9]/.test(form.password) },
  ];
  const pwValid = pwChecks.every(c => c.ok);

  const validateStep1 = () => {
    if (!form.business_name.trim()) { setError('Business name is required.'); return false; }
    if (!form.owner_name.trim())    { setError('Your full name is required.'); return false; }
    if (!form.address.trim())       { setError('Business address is required.'); return false; }
    if (!pwValid)                   { setError('Password does not meet all requirements.'); return false; }
    if (form.password !== form.confirm_password) { setError('Passwords do not match.'); return false; }
    setError(''); return true;
  };

  // ── Phone OTP state ──
  const [otpSent, setOtpSent]               = useState(false);
  const [otpValue, setOtpValue]             = useState('');
  const [otpLoading, setOtpLoading]         = useState(false);
  const [phoneVerified, setPhoneVerified]   = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // ── Email OTP state ──
  const [emailOtpSent, setEmailOtpSent]             = useState(false);
  const [emailOtpValue, setEmailOtpValue]           = useState('');
  const [emailOtpLoading, setEmailOtpLoading]       = useState(false);
  const [emailVerified, setEmailVerified]           = useState(false);
  const [emailResendCooldown, setEmailResendCooldown] = useState(0);

  const phoneDigits = form.phone.replace(/\D/g, '').replace(/^233/, '').replace(/^0/, '');
  const phoneValid  = phoneDigits.length === 9;
  const phoneError  = !!form.phone && !phoneValid;

  const handleSendOtp = async () => {
    if (!phoneValid) { setError('Enter a valid 9-digit number first.'); return; }
    setOtpLoading(true); setError('');
    try {
      await api.post('/tenants/send-otp', { phone: `+233${phoneDigits}` });
      setOtpSent(true); setOtpValue(''); setResendCooldown(60);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to send OTP.');
    } finally { setOtpLoading(false); }
  };

  const handleVerifyOtp = async () => {
    if (!otpValue.trim()) { setError('Please enter the OTP.'); return; }
    setOtpLoading(true); setError('');
    try {
      await api.post('/tenants/verify-otp', { phone: `+233${phoneDigits}`, otp: otpValue.trim() });
      setPhoneVerified(true);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Invalid OTP.');
    } finally { setOtpLoading(false); }
  };

  const handleSendEmailOtp = async () => {
    if (!form.email.trim() || !/\S+@\S+\.\S+/.test(form.email)) {
      setError('Enter a valid email address first.'); return;
    }
    setEmailOtpLoading(true); setError('');
    try {
      await api.post('/tenants/send-email-otp', { email: form.email.toLowerCase().trim() });
      setEmailOtpSent(true); setEmailOtpValue(''); setEmailResendCooldown(60);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to send verification email.');
    } finally { setEmailOtpLoading(false); }
  };

  const handleVerifyEmailOtp = async () => {
    if (!emailOtpValue.trim()) { setError('Please enter the code.'); return; }
    setEmailOtpLoading(true); setError('');
    try {
      await api.post('/tenants/verify-email-otp', { email: form.email.toLowerCase().trim(), otp: emailOtpValue.trim() });
      setEmailVerified(true); setEmailOtpSent(false);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Invalid code.');
    } finally { setEmailOtpLoading(false); }
  };

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 60);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (emailResendCooldown <= 0) return;
    const t = setTimeout(() => setEmailResendCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [emailResendCooldown]);

  return (
    <>
      <style>{`
        .reg-bg {
          min-height: 100dvh;
          position: relative;
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: 2rem 1rem 4rem;
          background-image: url('https://images.unsplash.com/photo-1497366216548-37526070297c?w=1800&q=90&auto=format&fit=crop');
          background-size: cover;
          background-position: center;
          overflow-x: hidden;
        }
        .reg-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.72);
          pointer-events: none;
          z-index: 0;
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
        .glass-input:disabled {
          opacity: 0.5;
          cursor: not-allowed;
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
        .glass-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        .glass-subtle {
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.1);
        }
        .glass-error {
          background: rgba(239,68,68,0.15);
          border: 1px solid rgba(239,68,68,0.35);
          color: #fca5a5;
        }
        .glass-success {
          background: rgba(34,197,94,0.12);
          border: 1px solid rgba(34,197,94,0.3);
          color: #86efac;
        }
        .glass-info {
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.12);
        }
        .glass-verify-card {
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.12);
          transition: all 0.2s;
        }
        .glass-verify-card.verified {
          background: rgba(34,197,94,0.08);
          border-color: rgba(34,197,94,0.3);
        }
        .glass-plan-card {
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.12);
          transition: all 0.2s;
          cursor: pointer;
        }
        .glass-plan-card:hover {
          background: rgba(255,255,255,0.09);
          border-color: rgba(255,255,255,0.25);
        }
        .glass-plan-card.selected {
          background: rgba(255,255,255,0.12);
          border-color: rgba(255,255,255,0.45);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.1);
        }
        .glass-feature-btn {
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.12);
          transition: all 0.15s;
          cursor: pointer;
        }
        .glass-feature-btn:hover {
          background: rgba(255,255,255,0.09);
        }
        .glass-feature-btn.removed {
          background: rgba(239,68,68,0.1);
          border-color: rgba(239,68,68,0.3);
        }
        .divider {
          height: 1px;
          background: rgba(255,255,255,0.1);
        }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .fu  { animation: fadeUp 0.6s cubic-bezier(.22,.68,0,1.15) both; }
        .fu1 { animation-delay: 0.06s; }
        .fu2 { animation-delay: 0.14s; }
        .fu3 { animation-delay: 0.22s; }
        .fu4 { animation-delay: 0.30s; }
        .label-sm {
          display: block;
          font-size: 11px;
          font-weight: 600;
          color: rgba(255,255,255,0.5);
          text-transform: uppercase;
          letter-spacing: 0.08em;
          margin-bottom: 6px;
        }
      `}</style>

      <div className="reg-bg">
        <div className="reg-overlay" />

        {/* Glass card */}
        <div
          className={`glass-card relative z-10 w-full max-w-[480px] rounded-3xl overflow-hidden mt-4 transition-all duration-700 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
        >
          {/* Top shimmer */}
          <div className="h-[2px] w-full" style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)' }} />

          <div className="px-8 pt-8 pb-8">

            {/* Logo */}
            <div className="flex items-center justify-between mb-8 fu fu1">
              <Link href="/" className="flex items-center gap-3">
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
              </Link>
              <Link href="/login" className="text-xs font-semibold text-white/50 hover:text-white/80 transition-colors flex items-center gap-1">
                Sign in <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {/* ── Step indicator ── */}
            {step < 6 && (
              <div className="flex items-center mb-8 fu fu2">
                {(['Business', 'Verify', 'Plan', 'Card', 'Done'] as const).map((label, i) => {
                  const n = i + 1;
                  const done = step > n;
                  const active = step === n;
                  return (
                    <div key={n} className="flex items-center flex-1">
                      <div className="flex flex-col items-center gap-1.5 flex-1">
                        {/* Circle */}
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300"
                          style={{
                            background: done
                              ? 'rgba(255,255,255,0.9)'
                              : active
                              ? 'rgba(255,255,255,0.18)'
                              : 'rgba(255,255,255,0.06)',
                            border: active
                              ? '1px solid rgba(255,255,255,0.6)'
                              : done
                              ? 'none'
                              : '1px solid rgba(255,255,255,0.12)',
                            color: done ? '#000' : active ? '#fff' : 'rgba(255,255,255,0.3)',
                            boxShadow: active ? '0 0 0 3px rgba(255,255,255,0.1)' : 'none',
                          }}
                        >
                          {done ? <Check className="w-3.5 h-3.5" /> : n}
                        </div>
                        {/* Label */}
                        <span
                          className="text-[9px] font-semibold uppercase tracking-wider transition-colors duration-300"
                          style={{ color: active ? 'rgba(255,255,255,0.8)' : done ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.25)' }}
                        >
                          {label}
                        </span>
                      </div>
                      {/* Connector line */}
                      {i < 4 && (
                        <div
                          className="flex-1 h-px mx-1 mb-5 transition-all duration-500"
                          style={{ background: step > n ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.1)' }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* ── STEP 1 — Business info ── */}
            {step === 1 && (
              <div className="fu fu3 space-y-4">
                <div className="mb-1">
                  <h1 className="text-2xl font-bold text-white tracking-tight">Tell us about your business</h1>
                  <p className="text-white/45 text-sm mt-1">This becomes your identity on the platform.</p>
                </div>

                {error && (
                  <div className="glass-error flex items-start gap-3 px-4 py-3 rounded-xl text-sm">
                    <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">!</span>
                    {error}
                  </div>
                )}

                {/* Business name */}
                <div>
                  <label className="label-sm">Business Name *</label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
                    <input
                      className="glass-input w-full h-12 pl-10 pr-4 rounded-xl text-sm"
                      placeholder="e.g. GEMS Electronics"
                      value={form.business_name}
                      onChange={e => set('business_name', e.target.value)}
                      autoFocus
                    />
                  </div>
                  {form.business_name.trim() && (
                    <div className="glass-info flex items-center gap-2 px-3 py-2 rounded-lg mt-2">
                      <Globe className="w-3.5 h-3.5 text-white/40 shrink-0" />
                      <span className="text-xs text-white/50">
                        Store URL: <span className="font-mono text-white/70">/store/{slug}</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Owner name */}
                <div>
                  <label className="label-sm">Your Full Name *</label>
                  <div className="relative">
                    <Users className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
                    <input
                      className="glass-input w-full h-12 pl-10 pr-4 rounded-xl text-sm"
                      placeholder="e.g. Ama Mensah"
                      autoComplete="name"
                      value={form.owner_name}
                      onChange={e => set('owner_name', e.target.value)}
                    />
                  </div>
                  <p className="text-[11px] text-white/30 mt-1.5">You&apos;ll be the business owner on the account.</p>
                </div>

                {/* Address */}
                <div>
                  <label className="label-sm">Business Address *</label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
                    <input
                      className="glass-input w-full h-12 pl-10 pr-4 rounded-xl text-sm"
                      placeholder="Accra, Ghana"
                      value={form.address}
                      onChange={e => set('address', e.target.value)}
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label className="label-sm">Password *</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
                    <input
                      type={showPw ? 'text' : 'password'}
                      className="glass-input w-full h-12 pl-10 pr-12 rounded-xl text-sm"
                      placeholder="Create a strong password"
                      value={form.password}
                      onChange={e => set('password', e.target.value)}
                    />
                    <button type="button" onClick={() => setShowPw(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-white/35 hover:text-white/70 transition-colors">
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {form.password && (
                    <div className="grid grid-cols-2 gap-1.5 mt-2">
                      {pwChecks.map(c => (
                        <div key={c.label}
                          className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg transition-all"
                          style={{
                            background: c.ok ? 'rgba(34,197,94,0.1)' : 'rgba(255,255,255,0.04)',
                            border: `1px solid ${c.ok ? 'rgba(34,197,94,0.25)' : 'rgba(255,255,255,0.08)'}`,
                            color: c.ok ? '#86efac' : 'rgba(255,255,255,0.3)',
                          }}
                        >
                          <div className="w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0"
                            style={{ background: c.ok ? 'rgba(34,197,94,0.6)' : 'rgba(255,255,255,0.1)' }}>
                            {c.ok && <Check className="w-2 h-2 text-white" />}
                          </div>
                          {c.label}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Confirm password */}
                <div>
                  <label className="label-sm">Confirm Password *</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      className="glass-input w-full h-12 pl-10 pr-12 rounded-xl text-sm"
                      style={form.confirm_password && form.password !== form.confirm_password
                        ? { borderColor: 'rgba(239,68,68,0.5)' } : {}}
                      placeholder="Repeat your password"
                      value={form.confirm_password}
                      onChange={e => set('confirm_password', e.target.value)}
                    />
                    <button type="button" onClick={() => setShowConfirm(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-white/35 hover:text-white/70 transition-colors">
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {form.confirm_password && form.password !== form.confirm_password && (
                    <p className="text-xs mt-1.5 flex items-center gap-1" style={{ color: '#fca5a5' }}>
                      <span className="w-3.5 h-3.5 rounded-full bg-red-500 text-white text-[9px] flex items-center justify-center">!</span>
                      Passwords do not match
                    </p>
                  )}
                  {form.confirm_password && form.password === form.confirm_password && pwValid && (
                    <p className="text-xs mt-1.5 flex items-center gap-1" style={{ color: '#86efac' }}>
                      <Check className="w-3.5 h-3.5" /> Passwords match
                    </p>
                  )}
                </div>

                <button
                  onClick={() => { if (validateStep1()) setStep(2); }}
                  className="glass-btn w-full h-12 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 mt-2"
                >
                  Continue <ArrowRight className="w-4 h-4" />
                </button>

                <p className="text-[11px] text-white/30 text-center">
                  By signing up you agree to our{' '}
                  <Link href="/terms" target="_blank" className="text-white/55 hover:text-white transition-colors">Terms</Link>
                  {' '}and{' '}
                  <Link href="/privacy" target="_blank" className="text-white/55 hover:text-white transition-colors">Privacy Policy</Link>
                </p>
              </div>
            )}

          </div>
        </div>

        {/* Copyright */}
        <p className="fixed bottom-4 left-0 right-0 text-center text-[11px] text-white/25 z-10 pointer-events-none">
          © {new Date().getFullYear()} GTHINK Company Limited · GEMS — GTHINK Enterprise Management System
        </p>
      </div>
    </>
  );
}
