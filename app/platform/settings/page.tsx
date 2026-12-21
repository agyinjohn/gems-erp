'use client';
import { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Spinner, toast } from '@/components/ui';
import { Save, Info, Eye, EyeOff } from 'lucide-react';
import api from '@/lib/api';

const PLAN_COLORS: Record<string, string> = {
  starter:    'bg-blue-50 text-blue-700',
  pro:        'bg-purple-50 text-purple-700',
  enterprise: 'bg-orange-50 text-orange-700',
};

const TABS = [
  { key: 'plans',     label: 'Subscription Plans' },
  { key: 'billing',   label: 'Billing Policy' },
  { key: 'gateway',   label: 'Payment Gateway' },
  { key: 'sms',       label: 'SMS & Messaging' },
  { key: 'identity',  label: 'Platform Identity' },
  { key: 'alerts',    label: 'Alerts' },
  { key: 'features',  label: 'Feature Flags' },
];

const MODULES = ['pos', 'crm', 'accounting', 'hr', 'procurement', 'reports', 'storefront'] as const;
type Module = typeof MODULES[number];

const DEFAULT_FLAGS = {
  starter:    { pos: true, crm: false, accounting: false, hr: false, procurement: false, reports: false, storefront: true },
  pro:        { pos: true, crm: true,  accounting: true,  hr: true,  procurement: true,  reports: true,  storefront: true },
  enterprise: { pos: true, crm: true,  accounting: true,  hr: true,  procurement: true,  reports: true,  storefront: true },
};

export default function PlatformSettingsPage() {
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [tab, setTab]           = useState('plans');
  // Links such as the sender-name notification open a given tab.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (wanted) setTab(wanted);
  }, []);

  // Sender names businesses have asked to send under
  type SenderRequest = { tenant_id: string; business_name: string; sender_id: string; status: string; choice: string };
  const [senderRequests, setSenderRequests] = useState<SenderRequest[] | null>(null);
  const [deciding, setDeciding] = useState('');
  const loadSenderRequests = () => api.get('/platform/sms/sender-ids')
    .then(r => setSenderRequests(r.data.data))
    .catch(() => setSenderRequests([]));
  useEffect(() => { if (tab === 'sms' && senderRequests === null) loadSenderRequests(); }, [tab, senderRequests]);
  const decideSender = async (r: SenderRequest, status: 'approved' | 'rejected') => {
    setDeciding(r.tenant_id + status);
    try {
      await api.patch(`/platform/tenants/${r.tenant_id}/sms/sender-id`, { status });
      toast.success(`${r.sender_id} ${status === 'approved' ? 'approved' : 'declined'}`);
      await loadSenderRequests();
    } catch (e: unknown) {
      toast.error((e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not save');
    } finally { setDeciding(''); }
  };
  const [showSecret, setShowSecret] = useState(false);

  // Plans
  const [plans, setPlans] = useState([
    { key: 'starter',    label: 'Starter',    price: 29,  max_branches: 1,   max_users: 5   },
    { key: 'pro',        label: 'Pro',        price: 79,  max_branches: 5,   max_users: 20  },
    { key: 'enterprise', label: 'Enterprise', price: 199, max_branches: 999, max_users: 999 },
  ]);

  // Billing policy
  const [trialDays, setTrialDays]           = useState(14);
  const [graceDays, setGraceDays]           = useState(7);
  const [currency, setCurrency]             = useState('GHS');
  const [autoRenew, setAutoRenew]           = useState(true);

  // Platform identity
  const [platformName, setPlatformName]     = useState('GEMS');
  const [supportEmail, setSupportEmail]     = useState('support@gthink.com');
  const [supportPhone, setSupportPhone]     = useState('');
  const [platformLogo, setPlatformLogo]     = useState('');

  // Payment gateway
  const [paystackPublic, setPaystackPublic] = useState('');
  const [paystackSecret, setPaystackSecret] = useState('');
  const [webhookUrl, setWebhookUrl]         = useState('');
  const [vtCode, setVtCode]                 = useState('');
  const [vtWhatsapp, setVtWhatsapp]         = useState('');

  // Alerts
  const [trialWarnDays, setTrialWarnDays]   = useState(3);
  const [expiryAlertDays, setExpiryAlertDays] = useState(7);

  // Audit retention
  const [auditRetention, setAuditRetention] = useState(90);
  const [marketplaceCommissionPct, setMarketplaceCommissionPct] = useState(5);
  const [smsSenderId, setSmsSenderId] = useState('GEMS');
  const [mnotifyKey, setMnotifyKey] = useState('');
  const [gthinkKey, setGthinkKey] = useState('');
  const [providerBalance, setProviderBalance] = useState<any>(null);
  const [smsBundles, setSmsBundles] = useState<{ label: string; credits: number; price: number }[]>([
    { label: 'Starter',  credits: 100,  price: 15 },
    { label: 'Business', credits: 500,  price: 65 },
    { label: 'Bulk',     credits: 2000, price: 230 },
  ]);

  // Feature flags
  const [flags, setFlags] = useState<typeof DEFAULT_FLAGS>(DEFAULT_FLAGS);

  useEffect(() => {
    api.get('/platform/settings')
      .then(r => {
        const s = r.data.data;
        setTrialDays(s.trial_days ?? 14);
        setGraceDays(s.grace_days ?? 7);
        setCurrency(s.currency ?? 'GHS');
        setAutoRenew(s.auto_renew_default ?? true);
        setPlatformName(s.platform_name ?? 'GEMS');
        setSupportEmail(s.support_email ?? 'support@gthink.com');
        setSupportPhone(s.support_phone ?? '');
        setPlatformLogo(s.platform_logo ?? '');
        setPaystackPublic(s.paystack_public_key ?? '');
        setPaystackSecret(s.paystack_secret_key ?? '');
        setWebhookUrl(s.paystack_webhook_url ?? '');
        setVtCode(s.paystack_virtual_terminal_code ?? '');
        setVtWhatsapp(s.paystack_terminal_whatsapp ?? '');
        setTrialWarnDays(s.trial_warning_days ?? 3);
        setExpiryAlertDays(s.expiry_alert_days ?? 7);
        setAuditRetention(s.audit_retention_days ?? 90);
        setMarketplaceCommissionPct(s.marketplace_commission_pct ?? 5);
        setSmsSenderId(s.sms_sender_id ?? 'GEMS');
        setMnotifyKey(s.mnotify_api_key ?? '');
        setGthinkKey(s.gthink_api_key ?? '');
        if (Array.isArray(s.sms_bundles) && s.sms_bundles.length) setSmsBundles(s.sms_bundles);
        if (s.feature_flags) setFlags(s.feature_flags);
        if (s.plans) {
          setPlans(prev => prev.map(p => ({
            ...p,
            price:        s.plans[p.key]?.price        ?? p.price,
            max_branches: s.plans[p.key]?.max_branches ?? p.max_branches,
            max_users:    s.plans[p.key]?.max_users    ?? p.max_users,
          })));
        }
      })
      .catch(() => toast.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []);

  const updatePlan = (key: string, field: string, value: number) =>
    setPlans(prev => prev.map(p => p.key === key ? { ...p, [field]: value } : p));

  const toggleFlag = (plan: keyof typeof DEFAULT_FLAGS, mod: Module) =>
    setFlags(prev => ({ ...prev, [plan]: { ...prev[plan], [mod]: !prev[plan][mod] } }));

  const save = async () => {
    setSaving(true);
    try {
      const plansPayload = Object.fromEntries(
        plans.map(p => [p.key, { price: p.price, max_branches: p.max_branches, max_users: p.max_users }])
      );
      await api.put('/platform/settings', {
        trial_days: trialDays, grace_days: graceDays, currency, auto_renew_default: autoRenew,
        platform_name: platformName, support_email: supportEmail, support_phone: supportPhone, platform_logo: platformLogo,
        paystack_public_key: paystackPublic, paystack_secret_key: paystackSecret, paystack_webhook_url: webhookUrl,
        paystack_virtual_terminal_code: vtCode, paystack_terminal_whatsapp: vtWhatsapp,
        trial_warning_days: trialWarnDays, expiry_alert_days: expiryAlertDays,
        audit_retention_days: auditRetention,
        marketplace_commission_pct: marketplaceCommissionPct,
        sms_sender_id: smsSenderId,
        mnotify_api_key: mnotifyKey,
        gthink_api_key: gthinkKey,
        sms_bundles: smsBundles,
        plans: plansPayload, feature_flags: flags,
      });
      toast.success('Settings saved');
    } catch (e: unknown) {
      toast.error((e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return (
    <AppLayout title="Platform Settings" subtitle="Configure platform-wide settings" allowedRoles={['platform_admin']}>
      <Spinner />
    </AppLayout>
  );

  return (
    <AppLayout title="Platform Settings" subtitle="Configure platform-wide settings" allowedRoles={['platform_admin']}>
      <div className="space-y-5">

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit flex-wrap">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === t.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Plans ── */}
        {tab === 'plans' && (
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="font-bold text-gray-900">Subscription Plans</h2>
              <p className="text-sm text-gray-400 mt-0.5">Set pricing and limits for each plan. Changes apply to new subscriptions only.</p>
            </div>
            <table className="w-full text-sm">
              <thead className="table-header">
                <tr>{['Plan', 'Price / mo', 'Max Branches', 'Max Users'].map(h => (
                  <th key={h} className="px-6 py-3 text-left">{h}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {plans.map(p => (
                  <tr key={p.key}>
                    <td className="px-6 py-4">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full capitalize ${PLAN_COLORS[p.key]}`}>{p.label}</span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="relative w-28">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                        <input type="number" min={0} className="form-input pl-7" value={p.price}
                          onChange={e => updatePlan(p.key, 'price', parseInt(e.target.value) || 0)} />
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <input type="number" min={1} className="form-input w-28"
                        value={p.max_branches === 999 ? '' : p.max_branches} placeholder="Unlimited"
                        onChange={e => updatePlan(p.key, 'max_branches', parseInt(e.target.value) || 999)} />
                    </td>
                    <td className="px-6 py-4">
                      <input type="number" min={1} className="form-input w-28"
                        value={p.max_users === 999 ? '' : p.max_users} placeholder="Unlimited"
                        onChange={e => updatePlan(p.key, 'max_users', parseInt(e.target.value) || 999)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Billing Policy ── */}
        {tab === 'billing' && (
          <div className="bg-white rounded-xl border border-gray-100 p-6 space-y-6">
            <div>
              <h2 className="font-bold text-gray-900 mb-0.5">Billing Policy</h2>
              <p className="text-sm text-gray-400">Control trial periods, grace windows, currency and auto-renew defaults.</p>
            </div>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="form-label">Trial Duration (days)</label>
                <input type="number" className="form-input" min={1} max={90} value={trialDays}
                  onChange={e => setTrialDays(parseInt(e.target.value))} />
                <p className="text-xs text-gray-400 mt-1.5">New businesses get <strong>{trialDays} days</strong> free before needing to subscribe.</p>
              </div>
              <div>
                <label className="form-label">Grace Period (days)</label>
                <input type="number" className="form-input" min={0} max={30} value={graceDays}
                  onChange={e => setGraceDays(parseInt(e.target.value))} />
                <p className="text-xs text-gray-400 mt-1.5">Accounts stay accessible for <strong>{graceDays} days</strong> after expiry before lockout.</p>
              </div>
              <div>
                <label className="form-label">Default Currency</label>
                <select className="form-input" value={currency} onChange={e => setCurrency(e.target.value)}>
                  {['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES', 'ZAR'].map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-400 mt-1.5">Used for payment logs and invoices across the platform.</p>
              </div>
              <div>
                <label className="form-label">Auto-Renew Default</label>
                <div className="flex items-center gap-3 mt-2">
                  <button type="button" onClick={() => setAutoRenew(!autoRenew)}
                    className={`relative w-11 h-6 rounded-full transition-colors ${autoRenew ? 'bg-[#0D3B6E]' : 'bg-gray-200'}`}>
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${autoRenew ? 'translate-x-5' : ''}`} />
                  </button>
                  <span className="text-sm text-gray-600">{autoRenew ? 'Enabled for new tenants' : 'Disabled for new tenants'}</span>
                </div>
              </div>
              <div>
                <label className="form-label">Marketplace Commission (%)</label>
                <input type="number" className="form-input" min={0} max={100} step={0.5} value={marketplaceCommissionPct}
                  onChange={e => setMarketplaceCommissionPct(parseFloat(e.target.value) || 0)} />
                <p className="text-xs text-gray-400 mt-1.5">
                  Taken out of the tenant payout for orders placed via the <a href="/marketplace" target="_blank" className="underline">shop directory</a> — currently <strong>{marketplaceCommissionPct}%</strong> of the order total.
                </p>
              </div>
            </div>

            {/* SMS resale — moved to SMS & Messaging tab */}
          </div>
        )}

        {/* ── Payment Gateway ── */}
        {tab === 'gateway' && (
          <div className="bg-white rounded-xl border border-gray-100 p-6 space-y-5">
            <div>
              <h2 className="font-bold text-gray-900 mb-0.5">Payment Gateway — Paystack</h2>
              <p className="text-sm text-gray-400">Configure Paystack API keys used for tenant billing and storefront payments.</p>
            </div>
            <div className="grid grid-cols-1 gap-5 max-w-lg">
              <div>
                <label className="form-label">Public Key</label>
                <input type="text" className="form-input font-mono text-sm" placeholder="pk_live_…"
                  value={paystackPublic} onChange={e => setPaystackPublic(e.target.value)} />
              </div>
              <div>
                <label className="form-label">Secret Key</label>
                <div className="relative">
                  <input type={showSecret ? 'text' : 'password'} className="form-input font-mono text-sm pr-10"
                    placeholder="sk_live_…" value={paystackSecret} onChange={e => setPaystackSecret(e.target.value)} />
                  <button type="button" onClick={() => setShowSecret(!showSecret)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-gray-400 mt-1.5">Leave unchanged to keep the existing key. Only the last 4 characters are shown.</p>
              </div>
              <div>
                <label className="form-label">Webhook URL</label>
                <input type="text" className="form-input font-mono text-sm" placeholder="https://api.yourdomain.com/api/webhooks/paystack"
                  value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} />
                <p className="text-xs text-gray-400 mt-1.5">Register this URL in your Paystack dashboard to auto-complete POS terminal payments.</p>
              </div>
              <div className="border-t border-gray-100 pt-5">
                <h3 className="font-semibold text-gray-900 mb-1">Paystack Virtual Terminal (in-store)</h3>
                <p className="text-sm text-gray-400 mb-4">Create a terminal in Paystack Dashboard → Terminals, then paste the code here (e.g. VT_XXXXX).</p>
                <div className="space-y-4">
                  <div>
                    <label className="form-label">Virtual Terminal Code</label>
                    <input type="text" className="form-input font-mono text-sm" placeholder="VT_XXXXX"
                      value={vtCode} onChange={e => setVtCode(e.target.value)} />
                  </div>
                  <div>
                    <label className="form-label">WhatsApp for terminal alerts (optional)</label>
                    <input type="text" className="form-input text-sm" placeholder="+233XXXXXXXXX"
                      value={vtWhatsapp} onChange={e => setVtWhatsapp(e.target.value)} />
                    <p className="text-xs text-gray-400 mt-1.5">Used when creating terminals via Paystack. Cashiers also get WhatsApp confirmations from Paystack.</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 bg-yellow-50 border border-yellow-100 rounded-xl px-4 py-3 text-sm text-yellow-700 max-w-lg">
              <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>Keys are stored securely. The secret key is masked after saving and never returned in full.</span>
            </div>
          </div>
        )}

        {/* ── SMS & Messaging ── */}
        {tab === 'sms' && (
          <div className="bg-white rounded-xl border border-gray-100 p-6 space-y-8">
            <div>
              <h2 className="font-bold text-gray-900 mb-0.5">SMS & Messaging</h2>
              <p className="text-sm text-gray-400">Configure the SMS and email gateway, default sender ID and credit bundles tenants can purchase.</p>
            </div>

            {/* Gateway credentials */}
            <div className="space-y-5">
              <h3 className="font-semibold text-gray-800 border-b border-gray-100 pb-2">Gateway credentials</h3>
              <div className="max-w-2xl">
                <label className="form-label">Gthink API key</label>
                <input
                  className="form-input font-mono text-sm"
                  value={gthinkKey}
                  onChange={e => setGthinkKey(e.target.value)}
                  placeholder="gth_live_… or gth_test_…"
                  autoComplete="off"
                />
                <p className="text-xs text-gray-400 mt-1.5">
                  Once set, every text (staff alerts, customer messages, sign-in codes, campaigns) and every email GEMS sends itself goes through Gthink.
                  A <span className="font-mono">gth_test_</span> key sends nothing for real. Leave the masked value to keep the current key; clear it to go back to mNotify and Gmail.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-2xl">
                <div>
                  <label className="form-label">mNotify API key{gthinkKey ? <span className="ml-1.5 text-[11px] font-normal text-gray-400">(not used while Gthink is set)</span> : null}</label>
                  <input
                    className="form-input font-mono text-sm"
                    value={mnotifyKey}
                    onChange={e => setMnotifyKey(e.target.value)}
                    placeholder="Paste your mNotify API key"
                  />
                  <p className="text-xs text-gray-400 mt-1.5">
                    Get this from <a href="https://mnotify.com" target="_blank" rel="noopener noreferrer" className="underline text-blue-600">mnotify.com</a> → Dashboard → API. All tenant SMS goes through this account. Leave the masked value to keep the current key.
                  </p>
                </div>
                <div>
                  <label className="form-label">Default sender ID</label>
                  <input
                    className="form-input"
                    maxLength={11}
                    value={smsSenderId}
                    onChange={e => setSmsSenderId(e.target.value)}
                    placeholder="e.g. GEMS"
                  />
                  <p className="text-xs text-gray-400 mt-1.5">Up to 11 characters — what recipients see as the sender name on mNotify, where it must be registered. Through Gthink, texts use Gthink&apos;s own sender name instead. Businesses may request their own.</p>
                </div>
              </div>

              {/* Live balance check */}
              <div className="max-w-xs">
                <label className="form-label">Gateway credit balance</label>
                <div className="flex items-center gap-2">
                  <div className="form-input flex-1 flex items-center bg-gray-50">
                    {providerBalance == null
                      ? <span className="text-gray-400 text-sm">Not checked yet</span>
                      : providerBalance.configured === false
                        ? <span className="text-amber-600 text-sm font-medium">No API key set</span>
                      : providerBalance.provider === 'gthink'
                        ? <span className="text-sm text-gray-700">Sent through Gthink{providerBalance.mode === 'test' ? ' (test mode)' : ''}: no balance to show</span>
                        : <span className="font-semibold text-gray-900">{providerBalance.balance ?? 'Unknown'} credits</span>}
                  </div>
                  <button
                    type="button"
                    className="btn-secondary whitespace-nowrap"
                    onClick={() => api.get('/platform/sms/balance')
                      .then(r => setProviderBalance(r.data.data))
                      .catch(e => toast.error(e.response?.data?.message || 'Could not reach mNotify'))}
                  >
                    Check balance
                  </button>
                </div>
                <p className="text-xs text-gray-400 mt-1.5">Your mNotify account balance — the stock all tenants draw from. Top up directly at mnotify.com when this runs low.</p>
              </div>
            </div>

            {/* Sender name requests */}
            <div className="space-y-3">
              <div>
                <h3 className="font-semibold text-gray-800 border-b border-gray-100 pb-2">Sender name requests</h3>
                <p className="text-xs text-gray-400 mt-2">
                  Businesses that asked to send texts under their own name. Approve a name only once it is registered with
                  {gthinkKey ? ' Gthink' : ' mNotify'}. Until then, and if declined, their texts go out under {gthinkKey ? "Gthink's" : 'the default'} sender name.
                </p>
              </div>
              {senderRequests === null ? (
                <p className="text-sm text-gray-400">Loading…</p>
              ) : senderRequests.length === 0 ? (
                <p className="text-sm text-gray-400">No business has asked for a sender name yet.</p>
              ) : (
                <div className="divide-y divide-gray-100 rounded-xl ring-1 ring-gray-100 max-w-2xl">
                  {senderRequests.map(r => (
                    <div key={r.tenant_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="flex-1 min-w-[10rem]">
                        <p className="text-sm font-semibold text-gray-800">{r.sender_id}</p>
                        <p className="text-xs text-gray-500">{r.business_name}{r.choice === 'platform' ? ' · currently sending under the platform name' : ''}</p>
                      </div>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        r.status === 'approved' ? 'bg-emerald-50 text-emerald-700'
                          : r.status === 'rejected' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>
                        {r.status === 'approved' ? 'Approved' : r.status === 'rejected' ? 'Declined' : 'Waiting'}
                      </span>
                      <div className="flex gap-2">
                        {r.status !== 'approved' && (
                          <button type="button" disabled={!!deciding} onClick={() => decideSender(r, 'approved')}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#0D3B6E] text-white disabled:opacity-50">
                            {deciding === r.tenant_id + 'approved' ? 'Saving…' : 'Approve'}
                          </button>
                        )}
                        {r.status !== 'rejected' && (
                          <button type="button" disabled={!!deciding} onClick={() => decideSender(r, 'rejected')}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg ring-1 ring-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50">
                            {deciding === r.tenant_id + 'rejected' ? 'Saving…' : 'Decline'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Credit bundles */}
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-gray-800 border-b border-gray-100 pb-2">Credit bundles</h3>
                <p className="text-xs text-gray-400 mt-2">What tenants pay for prepaid SMS credits. Your margin is this price minus what mNotify charges you per message.</p>
              </div>
              <div className="space-y-2">
                {smsBundles.map((b, i) => (
                  <div key={i} className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end bg-gray-50 rounded-xl p-3 ring-1 ring-gray-100">
                    <div>
                      <label className="form-label text-xs">Bundle name</label>
                      <input className="form-input" value={b.label} placeholder="e.g. Starter"
                        onChange={e => setSmsBundles(p => p.map((x, xi) => xi === i ? { ...x, label: e.target.value } : x))} />
                    </div>
                    <div>
                      <label className="form-label text-xs">Credits</label>
                      <input type="number" min={1} className="form-input" value={b.credits}
                        onChange={e => setSmsBundles(p => p.map((x, xi) => xi === i ? { ...x, credits: parseInt(e.target.value) || 0 } : x))} />
                    </div>
                    <div>
                      <label className="form-label text-xs">Price (GH₵)</label>
                      <input type="number" min={0} step={0.5} className="form-input" value={b.price}
                        onChange={e => setSmsBundles(p => p.map((x, xi) => xi === i ? { ...x, price: parseFloat(e.target.value) || 0 } : x))} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-gray-500 tabular-nums">
                        {b.credits > 0 ? `GH₵ ${(b.price / b.credits).toFixed(3)}/credit` : '—'}
                      </span>
                      <button type="button" className="text-xs text-red-500 hover:text-red-700"
                        onClick={() => setSmsBundles(p => p.filter((_, xi) => xi !== i))}>
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" className="btn-secondary"
                onClick={() => setSmsBundles(p => [...p, { label: '', credits: 0, price: 0 }])}>
                + Add bundle
              </button>
            </div>

            <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 text-sm text-blue-700 max-w-2xl">
              <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>SMS is sent through Gthink when its key is set, otherwise through your mNotify account. Tenants buy credits from you and spend them per message segment. Without either key, SMS is stubbed — OTP codes print to the server console only.</span>
            </div>
          </div>
        )}

        {/* ── Platform Identity ── */}
        {tab === 'identity' && (
          <div className="bg-white rounded-xl border border-gray-100 p-6 space-y-5">
            <div>
              <h2 className="font-bold text-gray-900 mb-0.5">Platform Identity</h2>
              <p className="text-sm text-gray-400">Branding and contact details shown across the platform.</p>
            </div>
            <div className="grid grid-cols-1 gap-5 max-w-lg">
              <div>
                <label className="form-label">Platform Name</label>
                <input type="text" className="form-input" value={platformName}
                  onChange={e => setPlatformName(e.target.value)} />
              </div>
              <div>
                <label className="form-label">Support Email</label>
                <input type="email" className="form-input" value={supportEmail}
                  onChange={e => setSupportEmail(e.target.value)} />
                <p className="text-xs text-gray-400 mt-1.5">Shown to tenants on billing and support pages, and on the public website. Messages sent from the website&apos;s contact form arrive here.</p>
              </div>
              <div>
                <label className="form-label">Support Phone</label>
                <input type="tel" className="form-input" placeholder="e.g. 024 155 0366 or +233 24 155 0366" value={supportPhone}
                  onChange={e => setSupportPhone(e.target.value)} />
                <p className="text-xs text-gray-400 mt-1.5">Shown on the public website for calls, SMS and WhatsApp. Texts sent from the website&apos;s contact form go to this number. Leave it empty to hide the phone options and receive every website message by email.</p>
              </div>
              <div>
                <label className="form-label">Logo URL</label>
                <input type="text" className="form-input" placeholder="https://…" value={platformLogo}
                  onChange={e => setPlatformLogo(e.target.value)} />
                {platformLogo && (
                  <img src={platformLogo} alt="Logo preview" className="mt-2 h-12 object-contain rounded border border-gray-100" />
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Alerts ── */}
        {tab === 'alerts' && (
          <div className="bg-white rounded-xl border border-gray-100 p-6 space-y-6">
            <div>
              <h2 className="font-bold text-gray-900 mb-0.5">Alerts & Notifications</h2>
              <p className="text-sm text-gray-400">Control when warning emails and admin alerts are triggered.</p>
            </div>
            <div className="grid grid-cols-2 gap-6 max-w-xl">
              <div>
                <label className="form-label">Trial Warning (days before expiry)</label>
                <input type="number" className="form-input" min={1} max={30} value={trialWarnDays}
                  onChange={e => setTrialWarnDays(parseInt(e.target.value))} />
                <p className="text-xs text-gray-400 mt-1.5">Send trial expiry warning email <strong>{trialWarnDays} days</strong> before trial ends.</p>
              </div>
              <div>
                <label className="form-label">Expiry Alert Threshold (days)</label>
                <input type="number" className="form-input" min={1} max={30} value={expiryAlertDays}
                  onChange={e => setExpiryAlertDays(parseInt(e.target.value))} />
                <p className="text-xs text-gray-400 mt-1.5">Flag tenants on the dashboard when subscription expires within <strong>{expiryAlertDays} days</strong>.</p>
              </div>
              <div>
                <label className="form-label">Audit Log Retention (days)</label>
                <input type="number" className="form-input" min={30} max={365} value={auditRetention}
                  onChange={e => setAuditRetention(parseInt(e.target.value))} />
                <p className="text-xs text-gray-400 mt-1.5">Audit logs older than <strong>{auditRetention} days</strong> will be purged automatically.</p>
              </div>
            </div>
          </div>
        )}

        {/* ── Feature Flags ── */}
        {tab === 'features' && (
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="font-bold text-gray-900">Feature Flags per Plan</h2>
              <p className="text-sm text-gray-400 mt-0.5">Control which modules are available on each subscription plan.</p>
            </div>
            <table className="w-full text-sm">
              <thead className="table-header">
                <tr>
                  <th className="px-6 py-3 text-left">Module</th>
                  {plans.map(p => (
                    <th key={p.key} className="px-6 py-3 text-center">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full capitalize ${PLAN_COLORS[p.key]}`}>{p.label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {MODULES.map(mod => (
                  <tr key={mod}>
                    <td className="px-6 py-3.5 font-medium text-gray-700 capitalize">{mod}</td>
                    {plans.map(p => {
                      const planKey = p.key as keyof typeof DEFAULT_FLAGS;
                      const enabled = flags[planKey]?.[mod] ?? false;
                      return (
                        <td key={p.key} className="px-6 py-3.5 text-center">
                          <button type="button" onClick={() => toggleFlag(planKey, mod)}
                            className={`relative w-10 h-5 rounded-full transition-colors ${enabled ? 'bg-[#0D3B6E]' : 'bg-gray-200'}`}>
                            <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${enabled ? 'translate-x-5' : ''}`} />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-6 py-3 border-t border-gray-50">
              <div className="flex items-start gap-2 text-xs text-gray-400">
                <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                <span>Feature flag enforcement requires middleware integration on protected routes. These settings define the intended access policy per plan.</span>
              </div>
            </div>
          </div>
        )}

        {/* Save */}
        <div className="flex justify-end">
          <button onClick={save} disabled={saving} className="btn-primary">
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>

      </div>
    </AppLayout>
  );
}
