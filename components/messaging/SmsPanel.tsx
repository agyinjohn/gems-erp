'use client';
import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toast, ConfirmDialog } from '@/components/ui';
import {
  MessageSquare, ShoppingCart, RefreshCw, CheckCircle, XCircle, AlertCircle,
  RotateCcw, Save, Ban, Zap, Send, Users, Clock,
} from 'lucide-react';

interface Bundle { label: string; credits: number; price: number; unit_price: number }
interface Template {
  key: string; group: string; label: string; description: string;
  variables: string[];
  body: string; default_body: string;
  enabled: boolean; is_customised: boolean; segments: number;
}
interface Balance {
  credits: number; is_low: boolean; low_balance_at: number;
  enabled: boolean; sender_id: string; sender_id_status: string;
  sender_choice?: 'own' | 'platform'; gateway?: 'gthink' | 'mnotify';
  platform_sender?: string; sending_as?: string; using_fallback?: boolean;
  messages_sent: number; messages_blocked: number;
  bundles: Bundle[];
}
interface Message {
  id: string; to: string; body: string; status: string;
  segments: number; credits_used: number; error?: string;
  template_key?: string; delivery_status?: string; campaign_id?: string;
  createdAt: string;
}

const STATUS_STYLES: Record<string, { badge: string; icon: any; label: string }> = {
  sent:                 { badge: 'bg-green-50 text-green-700',  icon: CheckCircle, label: 'Sent' },
  failed:               { badge: 'bg-red-50 text-red-600',      icon: XCircle,     label: 'Failed' },
  insufficient_credits: { badge: 'bg-amber-50 text-amber-700',  icon: AlertCircle, label: 'No credits' },
  disabled:             { badge: 'bg-gray-100 text-gray-500',   icon: Ban,         label: 'Off' },
};

const cedis = (n: number) => `GHS ${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${on ? 'bg-[#0D3B6E]' : 'bg-gray-300'}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return isToday ? `Today ${time}` : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
}

/**
 * Text messages: what they cost, what they say, and what went out.
 *
 * Was the whole /sms page. It is now one of two channels on Messaging, because
 * a business does not think in terms of "the SMS page" and "the email page" —
 * it thinks about telling a customer something, and picks how.
 */
export default function SmsPanel() {
  const { user } = useAuth();
  const isOwner = user?.role === 'business_owner' || user?.role === 'platform_admin';

  const [balance, setBalance] = useState<Balance | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<number | null>(null);
  const [expandedMsg, setExpandedMsg] = useState<string | null>(null);

  const [edited, setEdited] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; danger?: boolean; run: () => void } | null>(null);

  // Compose — single recipient
  const [composeTo, setComposeTo] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeSending, setComposeSending] = useState(false);

  // Campaign — multiple recipients
  const [campaignRecipients, setCampaignRecipients] = useState('');
  const [campaignBody, setCampaignBody] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [campaignSending, setCampaignSending] = useState(false);
  const [campaignResult, setCampaignResult] = useState<{ sent: number; failed: number; total: number } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [b, t, m] = await Promise.all([
        api.get('/sms/balance'),
        api.get('/sms/templates'),
        api.get('/sms/messages'),
      ]);
      setBalance(b.data.data);
      setTemplates(t.data.data || []);
      setMessages(m.data.data || []);
      setEdited({});
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not load SMS');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Sender name: the business's own (once approved) or the platform's.
  const [senderDraft, setSenderDraft] = useState<string | null>(null);
  const [senderSaving, setSenderSaving] = useState(false);
  const saveSender = async (body: { sender_id?: string; sender_choice?: 'own' | 'platform' }) => {
    setSenderSaving(true);
    try {
      const r = await api.put('/sms/settings', body);
      setBalance(b => (b ? { ...b, ...r.data.data } : b));
      setSenderDraft(null);
      if (body.sender_id !== undefined) toast.success(body.sender_id ? 'Sender name sent for approval' : 'Sender name removed');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not save');
    } finally { setSenderSaving(false); }
  };

  const buy = async (bundle: Bundle) => {
    setBuying(bundle.credits);
    try {
      const r = await api.post('/sms/purchase', { credits: bundle.credits });
      const d = r.data.data;
      if (!d.paystack_public_key) throw new Error('Paystack is not configured.');
      const run = () => {
        const handler = (window as any).PaystackPop.setup({
          key: d.paystack_public_key,
          email: d.email,
          amount: Math.round(d.amount * 100),
          currency: 'GHS',
          ref: d.reference,
          onClose: () => setBuying(null),
          callback: (response: { reference: string }) => {
            api.post('/sms/purchase/verify', { reference: response.reference, purchase_id: d.purchase_id })
              .then((v) => { toast.success(v.data.message || 'Credits added'); return load(); })
              .catch((e: any) => toast.error(e.response?.data?.message || 'Could not confirm the purchase'))
              .finally(() => setBuying(null));
          },
        });
        handler.openIframe();
      };
      if ((window as any).PaystackPop) run();
      else {
        const script = document.createElement('script');
        script.src = 'https://js.paystack.co/v1/inline.js';
        script.onload = run;
        script.onerror = () => { toast.error('Could not load Paystack'); setBuying(null); };
        document.body.appendChild(script);
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || e.message || 'Could not start the purchase');
      setBuying(null);
    }
  };

  const saveTemplate = async (t: Template) => {
    const body = edited[t.key] ?? t.body;
    setSavingKey(t.key);
    try {
      await api.put(`/sms/templates/${t.key}`, { body });
      toast.success('Message saved');
      await load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not save');
    } finally { setSavingKey(null); }
  };

  const toggleTemplate = async (t: Template) => {
    setTemplates(prev => prev.map(x => x.key === t.key ? { ...x, enabled: !x.enabled } : x));
    try {
      await api.put(`/sms/templates/${t.key}`, { enabled: !t.enabled });
    } catch (e: any) {
      setTemplates(prev => prev.map(x => x.key === t.key ? { ...x, enabled: t.enabled } : x));
      toast.error(e.response?.data?.message || 'Could not update');
    }
  };

  const resetTemplate = (t: Template) => {
    setConfirm({
      title: 'Restore the default message?',
      message: `"${t.label}" will go back to the wording GEMS ships with. Your version will be lost.`,
      danger: true,
      run: async () => {
        try {
          await api.post(`/sms/templates/${t.key}/reset`);
          toast.success('Default restored');
          await load();
        } catch (e: any) {
          toast.error(e.response?.data?.message || 'Could not reset');
        }
      },
    });
  };

  const segmentsOf = (text: string) => {
    if (!text.length) return 0;
    // eslint-disable-next-line no-control-regex
    const gsm = /^[@£$¥èéùìòÇ\n\rØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\\[~\]|€]*$/.test(text);
    if (gsm) return text.length <= 160 ? 1 : Math.ceil(text.length / 153);
    return text.length <= 70 ? 1 : Math.ceil(text.length / 67);
  };

  const bestValueIdx = (balance?.bundles || []).reduce((best, b, i, arr) =>
    b.unit_price < arr[best].unit_price ? i : best, 0);

  const sendOne = async () => {
    if (!composeTo.trim() || !composeBody.trim()) return;
    setComposeSending(true);
    try {
      await api.post('/sms/send', { to: composeTo.trim(), body: composeBody.trim() });
      toast.success('Message sent');
      setComposeTo('');
      setComposeBody('');
      await load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not send');
    } finally { setComposeSending(false); }
  };

  const sendBulk = async () => {
    const numbers = campaignRecipients.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
    if (!numbers.length || !campaignBody.trim()) return;
    setCampaignSending(true);
    setCampaignResult(null);
    try {
      const r = await api.post('/sms/campaign', {
        recipients: numbers,
        body: campaignBody.trim(),
        name: campaignName.trim() || undefined,
      });
      setCampaignResult(r.data.data);
      toast.success(`Campaign sent: ${r.data.data.sent} delivered, ${r.data.data.failed} failed`);
      setCampaignRecipients('');
      setCampaignBody('');
      setCampaignName('');
      await load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not send campaign');
    } finally { setCampaignSending(false); }
  };

  const SENDER_STATUS_STYLE: Record<string, string> = {
    none:     'bg-gray-100 text-gray-500',
    pending:  'bg-amber-50 text-amber-700',
    approved: 'bg-green-50 text-green-700',
    rejected: 'bg-red-50 text-red-600',
  };
  const SENDER_STATUS_LABEL: Record<string, string> = {
    none:     'Not set',
    pending:  'Pending approval',
    approved: 'Approved',
    rejected: 'Rejected',
  };

  return (
    <>
      <div className="space-y-5">
        <div className="flex justify-end">
          <button type="button" onClick={load} className="btn-secondary" disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {/* ── Balance + Top-up ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

          {/* Credits card */}
          <div className="card flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
                <MessageSquare className="w-5 h-5 text-[#0D3B6E]" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">SMS credits</p>
                <p className="text-3xl font-extrabold text-gray-900 leading-none mt-0.5">
                  {loading && !balance ? '—' : (balance?.credits ?? 0).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="flex gap-4 text-sm">
              <div>
                <p className="text-xs text-gray-400">Sent</p>
                <p className="font-semibold text-gray-700">{(balance?.messages_sent ?? 0).toLocaleString()}</p>
              </div>
              {(balance?.messages_blocked ?? 0) > 0 && (
                <div>
                  <p className="text-xs text-gray-400">Blocked</p>
                  <p className="font-semibold text-amber-600">{balance?.messages_blocked}</p>
                </div>
              )}
              {balance?.sender_id && (
                <div>
                  <p className="text-xs text-gray-400">Sender ID</p>
                  <div className="flex items-center gap-1.5">
                    <p className="font-semibold text-gray-700">{balance.sender_id}</p>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${SENDER_STATUS_STYLE[balance.sender_id_status || 'none']}`}>
                      {SENDER_STATUS_LABEL[balance.sender_id_status || 'none']}
                    </span>
                  </div>
                  {balance.sender_id_status === 'pending' && (
                    <p className="text-xs text-amber-600 mt-0.5">Messages use the platform sender ID until approved.</p>
                  )}
                  {balance.sender_id_status === 'rejected' && (
                    <p className="text-xs text-red-600 mt-0.5">Update your sender ID — this one was rejected.</p>
                  )}
                </div>
              )}
            </div>

            {balance?.is_low && (
              <div className="flex items-start gap-2 bg-amber-50 text-amber-800 rounded-lg px-3 py-2.5 text-xs">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>Running low — customers stop getting messages at zero.</span>
              </div>
            )}
          </div>

          {/* Top-up */}
          <div className="lg:col-span-2 card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-gray-900">Top up</h2>
                <p className="text-xs text-gray-400 mt-0.5">Credits never expire.</p>
              </div>
              {!isOwner && <p className="text-xs text-gray-400">Only a business owner can buy credits.</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(balance?.bundles || []).map((b, i) => (
                <div key={b.credits} className={`relative rounded-xl border p-4 flex flex-col transition-colors ${i === bestValueIdx ? 'border-[#0D3B6E] bg-[#0D3B6E]/[0.03]' : 'border-gray-200 hover:border-gray-300'}`}>
                  {i === bestValueIdx && (
                    <span className="absolute -top-2.5 left-3 inline-flex items-center gap-1 bg-[#0D3B6E] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                      <Zap className="w-2.5 h-2.5" /> Best value
                    </span>
                  )}
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0D3B6E]">{b.label}</p>
                  <p className="text-2xl font-extrabold text-gray-900 mt-1">{b.credits.toLocaleString()}</p>
                  <p className="text-xs text-gray-400 mb-3">messages · {cedis(b.unit_price)} each</p>
                  <p className="font-bold text-gray-900 mb-3 mt-auto">{cedis(b.price)}</p>
                  <button
                    type="button"
                    className={`w-full justify-center ${i === bestValueIdx ? 'btn-primary' : 'btn-secondary'}`}
                    disabled={!isOwner || buying !== null}
                    onClick={() => buy(b)}
                  >
                    <ShoppingCart className="w-4 h-4" />
                    {buying === b.credits ? 'Opening…' : 'Buy'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Sender name ── */}
        {balance && (() => {
          const platformName = balance.platform_sender || 'GEMS';
          const own = balance.sender_id;
          const status = balance.sender_id_status || 'none';
          const choice = balance.sender_choice || 'own';
          const draft = senderDraft ?? own;
          const option = (value: 'own' | 'platform', title: string, sub: string) => (
            <label className={`flex-1 min-w-[14rem] flex items-start gap-3 rounded-xl px-4 py-3 ring-1 cursor-pointer ${choice === value ? 'ring-[#0D3B6E] bg-blue-50/40' : 'ring-gray-200 hover:bg-gray-50'} ${!isOwner ? 'cursor-not-allowed opacity-70' : ''}`}>
              <input type="radio" name="sender_choice" className="mt-1 accent-[#0D3B6E]" checked={choice === value}
                disabled={!isOwner || senderSaving} onChange={() => saveSender({ sender_choice: value })} />
              <span>
                <span className="block text-sm font-semibold text-gray-800">{title}</span>
                <span className="block text-xs text-gray-500 mt-0.5">{sub}</span>
              </span>
            </label>
          );
          return (
            <div className="card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-gray-900">Sender name</h3>
                  <p className="text-sm text-gray-500 mt-0.5">The name customers see your texts come from.</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-gray-400">Texts go out as</p>
                  <p className="font-semibold text-gray-900">{balance.sending_as || platformName}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                {option('own', own ? `Your sender name: ${own}` : 'Your own sender name',
                  !own ? 'Request a name below. Until it is approved, texts use the ' + platformName + ' name.'
                    : status === 'approved' ? 'Approved and ready to use.'
                    : status === 'rejected' ? `Not approved, so texts use the ${platformName} name. Request a different one below.`
                    : `Waiting for approval. Until then, texts use the ${platformName} name.`)}
                {option('platform', `${platformName} sender name`, `Always send under the ${platformName} name, even if yours is approved.`)}
              </div>

              <div className="flex flex-wrap items-end gap-2 max-w-md">
                <div className="flex-1 min-w-[10rem]">
                  <label className="form-label" htmlFor="sender-name">Your sender name</label>
                  <input id="sender-name" className="form-input" maxLength={11} placeholder="e.g. KOFISTORES"
                    value={draft} disabled={!isOwner} onChange={e => setSenderDraft(e.target.value)} />
                </div>
                <button type="button" className="btn-primary" disabled={!isOwner || senderSaving || draft.trim() === own}
                  onClick={() => saveSender({ sender_id: draft.trim() })}>
                  {senderSaving ? 'Saving…' : own && !draft.trim() ? 'Remove' : 'Request'}
                </button>
              </div>
              <p className="text-xs text-gray-400 -mt-2">
                3 to 11 letters, numbers or spaces. A new name is checked and approved by GEMS before it is used.
                {!isOwner && ' Only a business owner can change this.'}
              </p>
            </div>
          );
        })()}

        {/* ── Compose — single recipient ── */}
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <Send className="w-4 h-4 text-[#0D3B6E]" />
            <h2 className="font-bold text-gray-900">Send a message</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="form-label">Recipient phone</label>
              <input
                className="form-input font-mono"
                placeholder="024XXXXXXX"
                value={composeTo}
                onChange={e => setComposeTo(e.target.value)}
                disabled={!isOwner}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="form-label">Message</label>
              <div className="flex gap-2">
                <textarea
                  rows={1}
                  className="form-input flex-1 resize-none"
                  placeholder="Type your message…"
                  value={composeBody}
                  onChange={e => setComposeBody(e.target.value)}
                  disabled={!isOwner}
                />
                <button
                  type="button"
                  className="btn-primary flex-shrink-0 self-end"
                  disabled={!isOwner || composeSending || !composeTo.trim() || !composeBody.trim()}
                  onClick={sendOne}
                >
                  <Send className="w-4 h-4" />
                  {composeSending ? 'Sending…' : 'Send'}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {composeBody.length} chars · {segmentsOf(composeBody)} credit{segmentsOf(composeBody) === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          {!isOwner && <p className="text-xs text-gray-400 mt-2">Only a business owner can send messages.</p>}
        </div>

        {/* ── Campaign — bulk send ── */}
        <div className="card">
          <div className="flex items-center gap-2 mb-1">
            <Users className="w-4 h-4 text-[#0D3B6E]" />
            <h2 className="font-bold text-gray-900">Broadcast</h2>
          </div>
          <p className="text-sm text-gray-500 mb-4">Send one message to many customers at once. Max 500 per broadcast.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Campaign name (optional)</label>
              <input
                className="form-input"
                placeholder="e.g. Weekend promo"
                value={campaignName}
                onChange={e => setCampaignName(e.target.value)}
                disabled={!isOwner}
              />
            </div>
            <div className="sm:row-span-2">
              <label className="form-label">Message</label>
              <textarea
                rows={5}
                className="form-input resize-none h-full"
                placeholder="Type your broadcast message…"
                value={campaignBody}
                onChange={e => setCampaignBody(e.target.value)}
                disabled={!isOwner}
              />
              <p className="text-xs text-gray-400 mt-1">
                {campaignBody.length} chars · {segmentsOf(campaignBody)} credit{segmentsOf(campaignBody) === 1 ? '' : 's'} per recipient
              </p>
            </div>
            <div>
              <label className="form-label">Recipients (one per line or comma-separated)</label>
              <textarea
                rows={4}
                className="form-input font-mono text-xs resize-none"
                placeholder={`024XXXXXXX\n055XXXXXXX\n…`}
                value={campaignRecipients}
                onChange={e => setCampaignRecipients(e.target.value)}
                disabled={!isOwner}
              />
              <p className="text-xs text-gray-400 mt-1">
                {campaignRecipients.split(/[\n,]+/).filter(s => s.trim()).length} recipients ·{' '}
                {campaignRecipients.split(/[\n,]+/).filter(s => s.trim()).length * segmentsOf(campaignBody)} credits total
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 mt-4">
            <button
              type="button"
              className="btn-primary"
              disabled={!isOwner || campaignSending || !campaignRecipients.trim() || !campaignBody.trim()}
              onClick={sendBulk}
            >
              <Users className="w-4 h-4" />
              {campaignSending ? 'Sending…' : 'Send broadcast'}
            </button>
            {campaignResult && (
              <span className="text-sm text-gray-600">
                <span className="text-green-600 font-semibold">{campaignResult.sent} sent</span>
                {campaignResult.failed > 0 && <span className="text-red-500 font-semibold ml-2">{campaignResult.failed} failed</span>}
                <span className="text-gray-400 ml-2">of {campaignResult.total}</span>
              </span>
            )}
          </div>
        </div>

        {/* ── Templates ── */}
        <div className="card">
          <div className="mb-5">
            <h2 className="font-bold text-gray-900">Messages</h2>
            <p className="text-sm text-gray-500 mt-0.5">
              Edit what customers receive, or switch a message off entirely.
            </p>
          </div>

          <div className="space-y-3">
            {templates.map((t, ti) => {
              const value = edited[t.key] ?? t.body;
              const dirty = edited[t.key] !== undefined && edited[t.key] !== t.body;
              const segs = segmentsOf(value);
              const startsGroup = ti === 0 || templates[ti - 1].group !== t.group;
              return (
                <div key={t.key}>
                  {startsGroup && (
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2 mt-4 first:mt-0">
                      {t.group === 'Projects' ? 'Project clients' : t.group}
                    </p>
                  )}
                  <div className={`rounded-xl border p-4 transition-opacity ${t.enabled ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50 opacity-60'}`}>
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-gray-800 text-sm">{t.label}</p>
                          {t.is_customised && (
                            <span className="text-[10px] bg-blue-50 text-[#0D3B6E] font-semibold px-2 py-0.5 rounded-full">Edited</span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400 mt-0.5">{t.description}</p>
                      </div>
                      <Toggle on={t.enabled} onChange={() => isOwner && toggleTemplate(t)} disabled={!isOwner} />
                    </div>

                    <textarea
                      className="form-input font-mono text-xs leading-relaxed"
                      rows={3}
                      value={value}
                      disabled={!isOwner}
                      onChange={e => setEdited(p => ({ ...p, [t.key]: e.target.value }))}
                    />

                    <div className="flex items-center justify-between gap-3 mt-2 flex-wrap">
                      <div className="flex items-center gap-3 flex-wrap">
                        <p className="text-xs text-gray-400">
                          {value.length} chars · <span className="font-medium text-gray-600">{segs} credit{segs === 1 ? '' : 's'}</span>
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {t.variables.map(v => (
                            <code key={v} className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">{v}</code>
                          ))}
                        </div>
                      </div>
                      {isOwner && (
                        <div className="flex items-center gap-2">
                          {t.is_customised && (
                            <button type="button" className="btn-ghost text-xs" onClick={() => resetTemplate(t)}>
                              <RotateCcw className="w-3.5 h-3.5" /> Restore default
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-secondary text-xs"
                            disabled={!dirty || savingKey === t.key}
                            onClick={() => saveTemplate(t)}
                          >
                            <Save className="w-3.5 h-3.5" /> {savingKey === t.key ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── History ── */}
        <div className="card">
          <h2 className="font-bold text-gray-900 mb-4">Recent messages</h2>
          {messages.length === 0 ? (
            <p className="text-sm text-gray-400">Nothing sent yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="w-full text-sm min-w-[600px]">
                <thead>
                  <tr className="table-header text-left">
                    <th className="px-4 py-2.5">When</th>
                    <th className="px-4 py-2.5">To</th>
                    <th className="px-4 py-2.5">Message</th>
                    <th className="px-4 py-2.5 text-right">Credits</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Delivery</th>
                  </tr>
                </thead>
                <tbody>
                  {messages.map(m => {
                    const s = STATUS_STYLES[m.status] || STATUS_STYLES.failed;
                    const Icon = s.icon;
                    const expanded = expandedMsg === m.id;
                    return (
                      <tr key={m.id} className="border-t border-gray-100 hover:bg-gray-50 cursor-pointer" onClick={() => setExpandedMsg(expanded ? null : m.id)}>
                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-xs">{fmtDate(m.createdAt)}</td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap font-mono text-xs">{m.to}</td>
                        <td className="px-4 py-3 text-gray-500 max-w-[300px]">
                          {expanded
                            ? <span className="text-xs whitespace-pre-wrap">{m.body}</span>
                            : <span className="text-xs truncate block">{m.body}</span>
                          }
                        </td>
                        <td className="px-4 py-3 text-right text-gray-600 text-xs">{m.credits_used}</td>
                        <td className="px-4 py-3">
                          <span className={`badge ${s.badge} inline-flex items-center gap-1`}>
                            <Icon className="w-3 h-3" /> {s.label}
                          </span>
                          {m.error && <p className="text-xs text-gray-400 mt-1">{m.error}</p>}
                        </td>
                        <td className="px-4 py-3">
                          {m.delivery_status === 'delivered' && (
                            <span className="badge bg-green-50 text-green-700 inline-flex items-center gap-1">
                              <CheckCircle className="w-3 h-3" /> Delivered
                            </span>
                          )}
                          {m.delivery_status === 'failed' && (
                            <span className="badge bg-red-50 text-red-600 inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" /> Undelivered
                            </span>
                          )}
                          {m.delivery_status === 'pending' && (
                            <span className="badge bg-gray-100 text-gray-500 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> Pending
                            </span>
                          )}
                          {!m.delivery_status && <span className="text-xs text-gray-300">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <ConfirmDialog
          open={!!confirm}
          onClose={() => setConfirm(null)}
          onConfirm={() => { confirm?.run(); setConfirm(null); }}
          title={confirm?.title || ''}
          message={confirm?.message || ''}
          danger={confirm?.danger}
        />
      </div>
    </>
  );
}
