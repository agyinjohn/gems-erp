'use client';
import { useState } from 'react';
import { Mail, MessageCircle, MessageSquare, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { sendSiteMessage, type SiteContact } from '@/lib/siteContact';

type Channel = 'email' | 'sms' | 'whatsapp';

const CHANNELS = [
  { type: 'email', icon: Mail, label: 'Email', color: 'text-purple-600 bg-purple-50 border-purple-200' },
  { type: 'sms', icon: MessageCircle, label: 'SMS', color: 'text-green-600 bg-green-50 border-green-200' },
  { type: 'whatsapp', icon: MessageSquare, label: 'WhatsApp', color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Send us a message", shared by the home page and the contact page.
 * Email and SMS go through GEMS to the support email and phone the platform
 * admin set; WhatsApp opens a chat with the support phone. SMS and WhatsApp are
 * offered only when a support phone is set.
 */
export default function ContactForm({ contact, className = '' }: { contact: SiteContact; className?: string }) {
  const [picked, setChannel] = useState<Channel>('email');
  const [form, setForm] = useState({ name: '', contact: '', subject: '', message: '', website: '' });
  const [state, setState] = useState<{ status: 'idle' | 'sending' | 'sent' | 'error'; text?: string }>({ status: 'idle' });
  const set = (k: keyof typeof form, v: string) => { setForm((f) => ({ ...f, [k]: v })); if (state.status !== 'sending') setState({ status: 'idle' }); };

  const channels = contact.phone ? CHANNELS : CHANNELS.filter((c) => c.type === 'email');
  const channel: Channel = contact.phone ? picked : 'email';
  const tooLong = channel === 'sms' && form.message.length > 160;

  const send = async () => {
    const name = form.name.trim(); const reply = form.contact.trim(); const message = form.message.trim();
    if (!name || !reply || !message) return setState({ status: 'error', text: 'Please fill in your name, how to reach you and your message.' });
    if (channel === 'email' && !EMAIL_RE.test(reply)) return setState({ status: 'error', text: 'That email address does not look right.' });
    if (tooLong) return setState({ status: 'error', text: 'A text message can be at most 160 characters.' });

    if (channel === 'whatsapp') {
      window.open(`https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(`Hi, I'm ${name}. ${message}`)}`, '_blank', 'noopener');
      return;
    }
    setState({ status: 'sending' });
    const error = await sendSiteMessage({
      name, message, channel, website: form.website,
      ...(channel === 'email' ? { email: reply, subject: form.subject.trim() } : { phone: reply }),
    });
    if (error) return setState({ status: 'error', text: error });
    setForm((f) => ({ ...f, subject: '', message: '' }));
    setState({ status: 'sent', text: channel === 'sms' ? 'Thanks — your message was sent. We will text or call you back.' : 'Thanks — your message was sent. We will reply by email.' });
  };

  return (
    <div className={className}>
      <h3 className="font-bold text-gray-900 mb-5">Send us a message</h3>

      {channels.length > 1 && (
        <div className="grid grid-cols-3 gap-2 mb-5">
          {channels.map(({ type, icon: Icon, label, color }) => (
            <button key={type} type="button" onClick={() => { setChannel(type); setState({ status: 'idle' }); }}
              aria-pressed={channel === type}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all ${channel === type ? color + ' border-current' : 'border-gray-200 text-gray-400 hover:border-gray-300'}`}>
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      )}

      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); send(); }} noValidate>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="form-label" htmlFor="contact-name">Name *</label>
            <input id="contact-name" className="form-input" placeholder="Your name" autoComplete="name" maxLength={100}
              value={form.name} onChange={(e) => set('name', e.target.value)} />
          </div>
          <div>
            <label className="form-label" htmlFor="contact-reply">{channel === 'email' ? 'Email *' : 'Phone *'}</label>
            <input id="contact-reply" className="form-input" maxLength={channel === 'email' ? 200 : 30}
              type={channel === 'email' ? 'email' : 'tel'} autoComplete={channel === 'email' ? 'email' : 'tel'}
              placeholder={channel === 'email' ? 'you@company.com' : '+233 XX XXX XXXX'}
              value={form.contact} onChange={(e) => set('contact', e.target.value)} />
          </div>
        </div>

        {channel === 'email' && (
          <div>
            <label className="form-label" htmlFor="contact-subject">Subject</label>
            <input id="contact-subject" className="form-input" placeholder="e.g. Question about a feature" maxLength={150}
              value={form.subject} onChange={(e) => set('subject', e.target.value)} />
          </div>
        )}

        {/* People never see this box; bots fill it in and their message is dropped. */}
        <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
          <label htmlFor="contact-website">Website</label>
          <input id="contact-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set('website', e.target.value)} />
        </div>

        <div>
          <label className="form-label" htmlFor="contact-message">Message *</label>
          <textarea id="contact-message" className="form-input" rows={4} maxLength={3000}
            placeholder={channel === 'email' ? 'Write your message here…' : channel === 'sms' ? 'Keep it short — 160 characters max' : 'Write your WhatsApp message…'}
            value={form.message} onChange={(e) => set('message', e.target.value)} />
          {channel === 'sms' && (
            <p className={`text-xs mt-1 text-right ${tooLong ? 'text-red-500' : 'text-gray-400'}`}>{form.message.length}/160</p>
          )}
        </div>

        {(state.status === 'sent' || state.status === 'error') && (
          <div role="status" className={`flex items-start gap-2 text-sm rounded-xl px-3 py-2.5 ${state.status === 'sent' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
            {state.status === 'sent' ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
            <span>{state.text}</span>
          </div>
        )}

        <button type="submit" disabled={state.status === 'sending'}
          className="w-full bg-[#0D3B6E] hover:bg-[#1A5294] disabled:opacity-70 text-white font-bold h-12 rounded-xl transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-200">
          {state.status === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" />
            : channel === 'email' ? <Mail className="w-4 h-4" /> : channel === 'sms' ? <MessageCircle className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
          {state.status === 'sending' ? 'Sending…' : `Send via ${channel === 'email' ? 'Email' : channel === 'sms' ? 'SMS' : 'WhatsApp'}`}
        </button>
      </form>
    </div>
  );
}
