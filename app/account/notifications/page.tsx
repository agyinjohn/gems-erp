'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Mail, MessageSquare, Lock, Smartphone, Sunrise, Loader, ArrowLeft } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { toast } from '@/components/ui';
import api from '@/lib/api';
import { categoryOf } from '@/lib/notifications';

type Channel = 'in_app' | 'email' | 'sms';
interface EventSetting {
  key: string; label: string; hint: string; category: string;
  channels: Record<Channel, boolean>;
  locked: Channel[];
  paid_by: 'gems' | 'business';
}
interface Settings {
  events: EventSetting[];
  email: string;
  phone: string;
  phone_on_file: string;
  daily_summary: boolean;
  is_owner: boolean;
  staff_sms_alerts: boolean;
}

const CHANNELS: { key: Channel; label: string; icon: typeof Bell }[] = [
  { key: 'in_app', label: 'In app', icon: Bell },
  { key: 'email', label: 'Email', icon: Mail },
  { key: 'sms', label: 'Text', icon: MessageSquare },
];
const ORDER = ['team', 'sales', 'stock', 'procurement', 'hr', 'work', 'projects', 'finance', 'billing', 'security'];
const card = 'bg-white rounded-xl border border-gray-100 shadow-sm';

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors disabled:cursor-not-allowed ${on ? 'bg-[#0D3B6E]' : 'bg-gray-200'} ${disabled ? 'opacity-60' : ''}`}>
      <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  );
}

export default function NotificationSettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [phone, setPhone] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);

  useEffect(() => {
    api.get('/notifications/settings')
      .then(r => { setS(r.data.data); setPhone(r.data.data.phone || ''); })
      .catch(() => toast.error('Could not load your notification settings'));
  }, []);

  // Each switch saves on its own; on failure the screen goes back to what is stored.
  const save = async (body: Record<string, unknown>, optimistic: (x: Settings) => Settings) => {
    if (!s) return;
    const before = s;
    setS(optimistic(s));
    try {
      const r = await api.put('/notifications/settings', body);
      setS(r.data.data);
    } catch (e: unknown) {
      setS(before);
      toast.error((e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not save');
    }
  };

  const toggle = (ev: EventSetting, c: Channel, on: boolean) =>
    save({ prefs: { [ev.key]: { [c]: on } } }, x => ({
      ...x, events: x.events.map(e => e.key === ev.key ? { ...e, channels: { ...e.channels, [c]: on } } : e),
    }));

  const savePhone = async () => {
    setSavingPhone(true);
    try {
      const r = await api.put('/notifications/settings', { phone });
      setS(r.data.data); setPhone(r.data.data.phone || '');
      toast.success(phone ? 'Phone number saved' : 'Phone number removed');
    } catch (e: unknown) {
      toast.error((e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not save');
    } finally { setSavingPhone(false); }
  };

  if (!s) {
    return (
      <AppLayout title="Notification settings" subtitle="Choose what reaches you, and how">
        <div className="py-24 flex justify-center"><Loader className="w-5 h-5 text-gray-300 animate-spin" /></div>
      </AppLayout>
    );
  }

  const groups = ORDER.map(cat => ({ cat, events: s.events.filter(e => e.category === cat) })).filter(g => g.events.length);
  const textsWanted = s.events.some(e => e.channels.sms);
  const textPhone = s.phone || s.phone_on_file;
  const businessTextsWanted = s.events.some(e => e.channels.sms && e.paid_by === 'business');

  return (
    <AppLayout title="Notification settings" subtitle="Choose what reaches you, and how">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">

        {/* ── Events ── */}
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <Link href="/notifications" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800">
            <ArrowLeft className="w-4 h-4" /> Back to notifications
          </Link>
          {textsWanted && !textPhone && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              You chose some texts but there is no phone number to send them to. Add one under <b>Where we reach you</b>.
            </div>
          )}
          {groups.map(({ cat, events }) => {
            const c = categoryOf(cat); const Icon = c.icon;
            return (
              <section key={cat} className={card}>
                <div className="flex items-center gap-3 px-5 py-3.5 border-b border-gray-100">
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${c.tone}`}><Icon className="w-4 h-4" /></span>
                  <h2 className="font-bold text-gray-900 flex-1">{c.label}</h2>
                  <div className="hidden sm:flex gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    {CHANNELS.map(ch => <span key={ch.key} className="w-14 text-center">{ch.label}</span>)}
                  </div>
                </div>
                {events.map(ev => (
                  <div key={ev.key} className="flex flex-col sm:flex-row sm:items-center gap-3 px-5 py-4 border-b border-gray-50 last:border-0">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-800">{ev.label}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{ev.hint}</p>
                      {ev.paid_by === 'gems' && <p className="text-[11px] text-gray-400 mt-1">Texts for these are free; GEMS pays for them.</p>}
                    </div>
                    <div className="flex gap-2">
                      {CHANNELS.map(ch => {
                        const locked = ev.locked.includes(ch.key);
                        return (
                          <div key={ch.key} className="w-14 flex flex-col items-center gap-1" title={locked ? 'Always on' : undefined}>
                            <span className="sm:hidden text-[10px] font-semibold uppercase text-gray-400">{ch.label}</span>
                            <div className="relative">
                              <Switch on={ev.channels[ch.key]} disabled={locked}
                                label={`${ev.label}: ${ch.label}`} onChange={v => toggle(ev, ch.key, v)} />
                              {locked && <Lock className="absolute -right-1.5 -top-1.5 w-3 h-3 text-gray-400 bg-white rounded-full" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </section>
            );
          })}
        </div>

        {/* ── Side ── */}
        <div className="space-y-4 min-w-0">
          <section className={`${card} p-5`}>
            <h2 className="font-bold text-gray-900">Where we reach you</h2>
            <div className="mt-4 space-y-4">
              <div>
                <p className="text-xs font-semibold text-gray-500 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> Email</p>
                <p className="text-sm text-gray-800 mt-1 break-all">{s.email}</p>
                <p className="text-xs text-gray-400 mt-0.5">Sent from the GEMS address.</p>
              </div>
              <div>
                <label htmlFor="phone" className="text-xs font-semibold text-gray-500 flex items-center gap-1.5"><Smartphone className="w-3.5 h-3.5" /> Phone for texts</label>
                <div className="flex gap-2 mt-1">
                  <input id="phone" value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel"
                    placeholder={s.phone_on_file || '024 000 0000'}
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D3B6E]/20" />
                  <button onClick={savePhone} disabled={savingPhone || phone === (s.phone || '')}
                    className="h-10 px-4 rounded-lg bg-[#0D3B6E] text-white text-sm font-semibold disabled:opacity-40">
                    {savingPhone ? 'Saving…' : 'Save'}
                  </button>
                </div>
                <p className="text-xs text-gray-400 mt-1">
                  {s.phone ? 'Texts go to this number.'
                    : s.phone_on_file ? `Leave empty to use ${s.phone_on_file} from your staff record.`
                    : 'Needed for texts.'}
                </p>
              </div>
            </div>
          </section>

          <section className={`${card} p-5`}>
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Sunrise className="w-4 h-4" /></span>
              <div className="flex-1 min-w-0">
                <h2 className="font-bold text-gray-900">Morning summary</h2>
                <p className="text-xs text-gray-500 mt-0.5">An email at 7am with yesterday&apos;s sales and what is waiting on you.</p>
              </div>
              <Switch on={s.daily_summary} label="Morning summary email"
                onChange={v => save({ daily_summary: v }, x => ({ ...x, daily_summary: v }))} />
            </div>
          </section>

          {s.is_owner && (
            <section className={`${card} p-5`}>
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center flex-shrink-0"><MessageSquare className="w-4 h-4" /></span>
                <div className="flex-1 min-w-0">
                  <h2 className="font-bold text-gray-900">Staff text alerts</h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Let staff get notifications by text. Each text uses your business&apos;s SMS credits. Turning this off stops them for everyone.
                  </p>
                </div>
                <Switch on={s.staff_sms_alerts} label="Allow staff text alerts"
                  onChange={v => save({ staff_sms_alerts: v }, x => ({ ...x, staff_sms_alerts: v }))} />
              </div>
            </section>
          )}
          {!s.staff_sms_alerts && businessTextsWanted && (
            <p className="text-xs text-amber-700 px-1">
              {s.is_owner ? 'Staff texts are off' : 'The business owner has turned off staff texts'}, so only billing and account security texts will be sent.
            </p>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
