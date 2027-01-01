'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  Wallet, AlertTriangle, Clock, Users, MessageSquare, Mail, Link2, Pause, Play, FileText, Printer, Plus, Repeat, Bell, Loader2, Pencil, Square, Zap, Trash2,
} from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import StatementView from '@/components/receivables/StatementView';
import RecurringEditor from '@/components/receivables/RecurringEditor';
import { Modal, ConfirmDialog, EmptyState, Spinner, StatCard, toast } from '@/components/ui';
import RowActions from '@/components/ui/RowActions';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/team';
import { ghs, longDate } from '@/lib/quotes';
import {
  scheduleText, STEP_TEXT, REASON_TEXT,
  type Summary, type OwingCustomer, type OpenInvoice, type Statement, type ReminderSettings, type Recurring,
} from '@/lib/receivables';

type Tab = 'owing' | 'recurring' | 'reminders';
const TABS: { key: Tab; label: string; icon: typeof Wallet }[] = [
  { key: 'owing', label: 'Who owes', icon: Wallet },
  { key: 'recurring', label: 'Recurring invoices', icon: Repeat },
  { key: 'reminders', label: 'Reminders', icon: Bell },
];
const MANAGERS = ['business_owner', 'accountant'];
const short = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' });
const iso = (d: Date) => d.toISOString().slice(0, 10);
const who = (c: OwingCustomer) => (c.customer_id ? { customer_id: c.customer_id } : { name: c.name });
const copy = (text: string, done: string) => navigator.clipboard?.writeText(text).then(() => toast.success(done), () => toast.error('Could not copy. Long-press to copy instead.'));

export default function ReceivablesPage() {
  const { user } = useAuth();
  const linked = useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get('tab'), () => null);
  const [picked, setPicked] = useState<Tab | null>(null);
  const tab: Tab = picked ?? (TABS.some(t => t.key === linked) ? (linked as Tab) : 'owing');
  const manager = !!user && MANAGERS.includes(user.role);

  return (
    <AppLayout title="Receivables" subtitle="Money customers owe, reminders and repeat invoices">
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-5 w-full sm:w-fit overflow-x-auto" role="tablist">
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setPicked(t.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${tab === t.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
            <t.icon className="w-4 h-4" />{t.label}
          </button>
        ))}
      </div>
      {tab === 'owing' && <Owing />}
      {tab === 'recurring' && <RecurringTab manager={manager} />}
      {tab === 'reminders' && <RemindersTab manager={manager} />}
    </AppLayout>
  );
}

// ── Who owes ─────────────────────────────────────────────────────────────────

function Owing() {
  const [data, setData] = useState<Summary | null>(null);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState<OwingCustomer | null>(null);
  const [statementFor, setStatementFor] = useState<OwingCustomer | null>(null);

  useEffect(() => {
    let live = true;
    api.get('/receivables').then(r => { if (live) setData(r.data.data); }).catch(e => toast.error(errorText(e, 'Could not load receivables')));
    return () => { live = false; };
  }, [reload]);

  if (!data) return <Spinner />;
  const t = data.totals;
  const widest = Math.max(1, ...data.buckets.map(b => t[b.key]));

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard label="Owed to you" value={ghs(t.due)} sub={`${t.invoices} unpaid invoice${t.invoices === 1 ? '' : 's'}`} icon={<Wallet className="w-5 h-5" />} color="bg-blue-50 text-blue-700" />
        <StatCard label="Overdue" value={ghs(t.overdue)} sub={t.due ? `${Math.round((t.overdue / t.due) * 100)}% of what is owed` : '—'} icon={<AlertTriangle className="w-5 h-5" />} color="bg-red-50 text-red-700" />
        <StatCard label="Over 90 days late" value={ghs(t.d90)} sub="Hardest to collect" icon={<Clock className="w-5 h-5" />} color="bg-amber-50 text-amber-700" />
        <StatCard label="Customers owing" value={data.customers.length} sub={`${data.customers.filter(c => c.overdue > 0).length} late`} icon={<Users className="w-5 h-5" />} color="bg-violet-50 text-violet-700" />
      </div>

      {data.customers.length === 0 ? (
        <EmptyState icon="🎉" message="Nobody owes you money" description="Sent invoices that are not yet paid show here, with how late they are." />
      ) : (
        <>
          <div className="card mb-5">
            <p className="text-sm font-semibold text-gray-900 mb-3">How late is the money?</p>
            <div className="space-y-2">
              {data.buckets.map(b => (
                <div key={b.key} className="grid grid-cols-[110px_1fr_auto] sm:grid-cols-[130px_1fr_120px] items-center gap-3 text-sm">
                  <span className="text-gray-600">{b.label}</span>
                  <div className="h-3 bg-gray-50 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${b.key === 'current' ? 'bg-[#0D3B6E]/40' : 'bg-[#0D3B6E]'}`} style={{ width: `${(t[b.key] / widest) * 100}%` }} />
                  </div>
                  <span className="text-right tabular-nums font-medium">{ghs(t[b.key])}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-0 sm:p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 uppercase tracking-wide border-b border-gray-100">
                <th className="px-4 py-3 font-semibold">Customer</th><th className="px-4 py-3 font-semibold text-right">Owes</th>
                <th className="px-4 py-3 font-semibold text-right">Overdue</th><th className="px-4 py-3 font-semibold hidden md:table-cell">Oldest</th>
                <th className="px-4 py-3 font-semibold hidden lg:table-cell">Last reminded</th><th className="px-4 py-3" />
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {data.customers.map(c => (
                  <tr key={c.key} className="hover:bg-gray-50 cursor-pointer" onClick={() => setOpen(c)}>
                    <td className="px-4 py-3"><p className="font-medium text-gray-900 truncate max-w-[220px]">{c.name}</p><p className="text-xs text-gray-400">{c.invoices} invoice{c.invoices === 1 ? '' : 's'}{c.phone ? ` · ${c.phone}` : ''}</p></td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium whitespace-nowrap">{ghs(c.due)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums whitespace-nowrap ${c.overdue ? 'text-red-700 font-medium' : 'text-gray-400'}`}>{c.overdue ? ghs(c.overdue) : '—'}</td>
                    <td className="px-4 py-3 hidden md:table-cell whitespace-nowrap">{c.oldest_days ? <span className={c.oldest_days > 60 ? 'text-red-700' : 'text-gray-600'}>{c.oldest_days} days late</span> : <span className="text-gray-400">Not yet due</span>}</td>
                    <td className="px-4 py-3 hidden lg:table-cell text-gray-500 whitespace-nowrap">{c.last_reminded_at ? short(c.last_reminded_at) : '—'}</td>
                    <td className="px-4 py-3 text-right"><button className="btn-secondary py-1 text-xs" onClick={e => { e.stopPropagation(); setStatementFor(c); }}><FileText className="w-3.5 h-3.5" />Statement</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <CustomerInvoices customer={open} onClose={() => setOpen(null)} onStatement={c => { setOpen(null); setStatementFor(c); }} onChanged={() => setReload(n => n + 1)} />
      <StatementModal customer={statementFor} onClose={() => setStatementFor(null)} />
    </>
  );
}

function CustomerInvoices({ customer, onClose, onStatement, onChanged }: { customer: OwingCustomer | null; onClose: () => void; onStatement: (c: OwingCustomer) => void; onChanged: () => void }) {
  const [list, setList] = useState<OpenInvoice[] | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) return;
    let live = true;
    api.get('/receivables/invoices', { params: who(customer) }).then(r => { if (live) setList(r.data.data); }).catch(e => toast.error(errorText(e, 'Could not load invoices')));
    return () => { live = false; setList(null); };
  }, [customer, reload]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error(errorText(e, 'That did not work')); } finally { setBusy(null); }
  };
  const remind = (inv: OpenInvoice, channel: 'sms' | 'email') => act(`${inv.id}-${channel}`, async () => {
    await api.post(`/receivables/invoices/${inv.id}/remind`, { channel });
    toast.success(channel === 'sms' ? 'Reminder texted' : 'Reminder emailed');
    setReload(n => n + 1); onChanged();
  });
  const pause = (inv: OpenInvoice) => act(`${inv.id}-pause`, async () => {
    await api.put(`/receivables/invoices/${inv.id}/reminders`, { paused: !inv.reminders_paused });
    toast.success(inv.reminders_paused ? 'Automatic reminders back on for this invoice' : 'No more automatic reminders for this invoice');
    setReload(n => n + 1);
  });
  const link = (inv: OpenInvoice) => act(`${inv.id}-link`, async () => {
    const r = await api.get(`/receivables/invoices/${inv.id}/link`);
    await copy(r.data.data.link, 'Link copied. Send it on WhatsApp or anywhere.');
  });

  return (
    <Modal open={!!customer} onClose={onClose} title={customer ? `${customer.name} owes ${ghs(customer.due)}` : ''} size="lg">
      {!list ? <Spinner /> : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <p className="text-sm text-gray-500">{[customer?.phone, customer?.email].filter(Boolean).join(' · ') || 'No phone or email on file'}</p>
            {customer && <button className="btn-secondary" onClick={() => onStatement(customer)}><FileText className="w-4 h-4" />Statement</button>}
          </div>
          {list.map(inv => (
            <div key={inv.id} className="border border-gray-100 rounded-xl p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-gray-900">{inv.invoice_number} <span className="font-normal text-gray-500">· {ghs(inv.amount_due)} of {ghs(inv.total)}</span></p>
                  <p className={`text-xs ${inv.days_late ? 'text-red-700' : 'text-gray-500'}`}>Due {longDate(inv.due_date)}{inv.days_late ? ` · ${inv.days_late} days late` : ''}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button className="btn-secondary py-1 text-xs" disabled={!!busy} onClick={() => remind(inv, 'sms')}>{busy === `${inv.id}-sms` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}Text</button>
                  <button className="btn-secondary py-1 text-xs" disabled={!!busy} onClick={() => remind(inv, 'email')}>{busy === `${inv.id}-email` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}Email</button>
                  <button className="btn-secondary py-1 text-xs" disabled={!!busy} onClick={() => link(inv)}><Link2 className="w-3.5 h-3.5" />Link</button>
                  <button className="btn-secondary py-1 text-xs" disabled={!!busy} onClick={() => pause(inv)} title={inv.reminders_paused ? 'Automatic reminders are off for this invoice' : 'Stop automatic reminders, e.g. for a payment plan'}>
                    {inv.reminders_paused ? <><Play className="w-3.5 h-3.5" />Resume reminders</> : <><Pause className="w-3.5 h-3.5" />Pause reminders</>}
                  </button>
                </div>
              </div>
              {inv.reminders.length > 0 && (
                <ul className="mt-2 text-xs text-gray-500 space-y-0.5">
                  {inv.reminders.slice(0, 4).map((r, i) => (
                    <li key={i}>{short(r.at)} · {STEP_TEXT(r.step)} by {r.channel === 'sms' ? 'text' : r.channel}{r.by_name ? ` (${r.by_name})` : ''} · {r.sent ? <span className="text-green-700">sent</span> : <span className="text-red-700">not sent: {REASON_TEXT[r.reason] || r.reason}</span>}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function StatementModal({ customer, onClose }: { customer: OwingCustomer | null; onClose: () => void }) {
  const [from, setFrom] = useState(() => { const d = new Date(); return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 1))); });
  const [to, setTo] = useState(() => iso(new Date()));
  const [st, setSt] = useState<Statement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) return;
    let live = true;
    api.get('/receivables/statement', { params: { ...who(customer), from, to } })
      .then(r => { if (live) setSt(r.data.data); }).catch(e => toast.error(errorText(e, 'Could not make the statement')));
    return () => { live = false; };
  }, [customer, from, to]);

  const send = async (channel: 'sms' | 'email') => {
    if (!customer) return;
    setBusy(channel);
    try {
      const r = await api.post('/receivables/statement/send', { ...who(customer), from, to, channel });
      toast.success(`Statement ${channel === 'sms' ? 'texted' : 'emailed'} to ${r.data.data.to}`);
    } catch (e) { toast.error(errorText(e, 'Could not send the statement')); }
    finally { setBusy(null); }
  };

  return (
    <Modal open={!!customer} onClose={() => { setSt(null); onClose(); }} title={`Statement: ${customer?.name || ''}`} size="xl">
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-end gap-2">
          <div><label className="form-label" htmlFor="st-from">From</label><input id="st-from" type="date" className="form-input" value={from} max={to} onChange={e => setFrom(e.target.value)} /></div>
          <div><label className="form-label" htmlFor="st-to">To</label><input id="st-to" type="date" className="form-input" value={to} min={from} onChange={e => setTo(e.target.value)} /></div>
          <div className="flex gap-2 sm:ml-auto flex-wrap">
            <button className="btn-secondary" onClick={() => window.print()} disabled={!st}><Printer className="w-4 h-4" />Print</button>
            <button className="btn-secondary" onClick={() => send('email')} disabled={!st || !!busy}>{busy === 'email' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}Email</button>
            <button className="btn-primary" onClick={() => send('sms')} disabled={!st || !!busy}>{busy === 'sms' ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}Text balance</button>
          </div>
        </div>
        <div className="border border-gray-100 rounded-xl p-4 sm:p-6">{st ? <StatementView st={st} /> : <Spinner />}</div>
      </div>
    </Modal>
  );
}

// ── Recurring ────────────────────────────────────────────────────────────────

const STATUS_TONE: Record<Recurring['status'], string> = { active: 'bg-green-100 text-green-800', paused: 'bg-amber-100 text-amber-800', ended: 'bg-gray-100 text-gray-600' };

function RecurringTab({ manager }: { manager: boolean }) {
  const [list, setList] = useState<Recurring[] | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [open, setOpen] = useState<Recurring | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Recurring | null>(null);
  const refresh = () => setReload(n => n + 1);

  useEffect(() => {
    let live = true;
    api.get('/recurring-invoices').then(r => { if (live) setList(r.data.data); }).catch(e => toast.error(errorText(e, 'Could not load recurring invoices')));
    return () => { live = false; };
  }, [reload]);
  useEffect(() => {
    if (!openId) return;
    let live = true;
    api.get(`/recurring-invoices/${openId}`).then(r => { if (live) setOpen(r.data.data); }).catch(e => toast.error(errorText(e, 'Could not open it')));
    return () => { live = false; };
  }, [openId, reload]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); refresh(); } catch (e) { toast.error(errorText(e, 'That did not work')); } finally { setBusy(null); }
  };
  const setStatus = (status: Recurring['status']) => act(status, async () => {
    await api.post(`/recurring-invoices/${openId}/status`, { status });
    toast.success(status === 'paused' ? 'Paused. No invoices until you resume it.' : status === 'active' ? 'Resumed' : 'Ended. The invoices it made stay as they are.');
  });
  const runNow = () => act('run', async () => {
    const r = await api.post(`/recurring-invoices/${openId}/run`);
    const d = r.data.data;
    toast.success(`${d.invoice.invoice_number} made${d.invoice.status === 'draft' ? ' as a draft' : ' and sent'}`);
    if (d.delivered && !d.delivered.sent) toast.error(`The customer could not be told (${REASON_TEXT[d.delivered.reason] || d.delivered.reason}).`);
  });
  const remove = () => act('del', async () => {
    if (!removing) return;
    if (removing.count > 0) {
      await api.post(`/recurring-invoices/${removing.id}/status`, { status: 'ended' });
      toast.success('Ended. The invoices it made stay as they are.');
    } else {
      await api.delete(`/recurring-invoices/${removing.id}`);
      toast.success('Deleted');
    }
    if (removing.id === openId) { setOpenId(null); setOpen(null); }
    setRemoving(null);
  });

  if (!list) return <Spinner />;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <p className="text-sm text-gray-500 max-w-xl">Rent, retainers, subscriptions, service contracts: set them up once and the invoices are made on time.</p>
        {manager && <button className="btn-primary" onClick={() => setEditing('new')}><Plus className="w-4 h-4" />New recurring invoice</button>}
      </div>
      {list.length === 0 ? (
        <EmptyState icon="🔁" message="No recurring invoices" description="Set one up and each invoice is made on schedule, as a draft for you to send or sent straight to the customer."
          action={manager ? { label: 'New recurring invoice', onClick: () => setEditing('new') } : undefined} />
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {list.map(r => (
            <div key={r.id} className="card relative hover:border-[#0D3B6E]/30 transition-colors">
              <div className="flex items-start justify-between gap-2">
                <button type="button" onClick={() => { setOpenId(r.id); setOpen(null); }} className="min-w-0 text-left after:absolute after:inset-0">
                  <p className="font-semibold text-gray-900 truncate">{r.name || r.customer_name}</p>
                  {r.name && <p className="text-xs text-gray-500 truncate">{r.customer_name}</p>}
                </button>
                <div className="flex items-center gap-1 flex-shrink-0 relative z-10">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full capitalize ${STATUS_TONE[r.status]}`}>{r.status}</span>
                  {manager && (
                    <RowActions label={r.name || r.customer_name} canEdit={r.status !== 'ended'} canDelete={r.status !== 'ended'}
                      deleteTitle={r.count > 0 ? 'End' : 'Delete'} onEdit={() => setEditing(r)} onDelete={() => setRemoving(r)} />
                  )}
                </div>
              </div>
              <p className="text-xl font-bold tabular-nums mt-2">{ghs(r.total)}</p>
              <p className="text-sm text-gray-600">{scheduleText(r)} · {r.mode === 'send' ? 'sent automatically' : 'as a draft'}</p>
              <p className="text-xs text-gray-400 mt-1">{r.status === 'active' && r.next_run ? `Next: ${longDate(r.next_run)}` : r.status === 'paused' ? 'Paused' : 'Finished'} · {r.count} made</p>
              {r.last_error && <p className="text-xs text-red-700 mt-1">{r.last_error}</p>}
            </div>
          ))}
        </div>
      )}

      <Modal open={!!openId} onClose={() => { setOpenId(null); setOpen(null); }} title={open ? (open.name || open.customer_name) : 'Recurring invoice'} size="lg">
        {!open ? <Spinner /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div><p className="text-xs text-gray-500">Customer</p><p className="font-medium truncate">{open.customer_name}</p></div>
              <div><p className="text-xs text-gray-500">Each invoice</p><p className="font-medium tabular-nums">{ghs(open.total)}</p></div>
              <div><p className="text-xs text-gray-500">Schedule</p><p className="font-medium">{scheduleText(open)}</p></div>
              <div><p className="text-xs text-gray-500">Payment due</p><p className="font-medium">{open.due_days} days after</p></div>
            </div>
            <p className="text-sm text-gray-600">
              {open.mode === 'send' ? `Sent and posted automatically${open.send_by === 'none' ? '' : `, and the customer told by ${open.send_by === 'sms' ? 'text' : 'email'}`}.` : 'Made as a draft for you to check and send.'}
              {open.max_count ? ` Stops after ${open.max_count} invoices.` : open.end_date ? ` Ends ${longDate(open.end_date)}.` : ''}
            </p>
            {open.upcoming && open.upcoming.length > 0 && open.status === 'active' && (
              <p className="text-sm"><span className="text-gray-500">Coming up:</span> {open.upcoming.map(d => short(d)).join(', ')}</p>
            )}
            {manager && open.status !== 'ended' && (
              <div className="flex flex-wrap gap-2">
                <button className="btn-secondary" onClick={() => setEditing(open)}><Pencil className="w-4 h-4" />Edit</button>
                {open.status === 'active' && <button className="btn-secondary" disabled={!!busy} onClick={runNow}><Zap className="w-4 h-4" />Make the next one now</button>}
                {open.status === 'active' ? <button className="btn-secondary" disabled={!!busy} onClick={() => setStatus('paused')}><Pause className="w-4 h-4" />Pause</button>
                  : <button className="btn-secondary" disabled={!!busy} onClick={() => setStatus('active')}><Play className="w-4 h-4" />Resume</button>}
                {open.count > 0 ? <button className="btn-secondary text-red-600" disabled={!!busy} onClick={() => setStatus('ended')}><Square className="w-4 h-4" />End</button>
                  : <button className="btn-secondary text-red-600" onClick={() => setRemoving(open)}><Trash2 className="w-4 h-4" />Delete</button>}
              </div>
            )}
            <div>
              <p className="text-sm font-semibold mb-2">Invoices made ({open.count})</p>
              {!open.invoices?.length ? <p className="text-sm text-gray-400">None yet.</p> : (
                <ul className="divide-y divide-gray-50 border border-gray-100 rounded-xl">
                  {open.invoices.map(i => (
                    <li key={i.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span><span className="font-medium">{i.invoice_number}</span> <span className="text-gray-500">· {short(i.issue_date)}</span></span>
                      <span className="flex items-center gap-2"><span className="tabular-nums">{ghs(i.total)}</span><span className="text-xs capitalize text-gray-500">{i.status.replace('_', ' ')}</span></span>
                    </li>
                  ))}
                </ul>
              )}
              {open.invoices?.some(i => i.status === 'draft') && <p className="text-xs text-gray-500 mt-2">Drafts are sent from <Link href="/accounting/invoices" className="underline">Accounting → Invoices</Link>.</p>}
            </div>
          </div>
        )}
      </Modal>

      <RecurringEditor editing={editing} onClose={() => setEditing(null)} onSaved={r => { setEditing(null); setOpenId(r.id); refresh(); }} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} danger
        title={removing && removing.count > 0 ? 'End this recurring invoice?' : 'Delete this recurring invoice?'}
        message={removing && removing.count > 0 ? `It has made ${removing.count} invoice${removing.count === 1 ? '' : 's'}, so it is ended rather than deleted: no more invoices, and the ones it made stay as they are.` : 'It has not made any invoices yet, so nothing else changes.'}
        confirmLabel={removing && removing.count > 0 ? 'End it' : 'Delete'} />
    </>
  );
}

// ── Reminder settings ────────────────────────────────────────────────────────

function RemindersTab({ manager }: { manager: boolean }) {
  const [s, setS] = useState<ReminderSettings | null>(null);
  const [after, setAfter] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    api.get('/receivables/settings').then(r => { if (live) { setS(r.data.data); setAfter(r.data.data.after_days.join(', ')); } }).catch(e => toast.error(errorText(e, 'Could not load the settings')));
    return () => { live = false; };
  }, []);

  if (!s) return <Spinner />;
  const set = <K extends keyof ReminderSettings>(k: K, v: ReminderSettings[K]) => setS({ ...s, [k]: v });
  const save = async () => {
    setSaving(true);
    try {
      const r = await api.put('/receivables/settings', { ...s, after_days: after });
      setS(r.data.data); setAfter(r.data.data.after_days.join(', '));
      toast.success(r.data.data.reminders_on ? 'Saved. Reminders go out from 8am.' : 'Saved. Automatic reminders are off.');
    } catch (e) { toast.error(errorText(e, 'Could not save')); }
    finally { setSaving(false); }
  };
  const days = after.split(',').map(x => parseInt(x.trim(), 10)).filter(n => n > 0).sort((a, b) => a - b);

  return (
    <div className="card max-w-2xl space-y-5">
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 w-4 h-4" checked={s.reminders_on} disabled={!manager} onChange={e => set('reminders_on', e.target.checked)} />
        <span><span className="font-semibold text-gray-900">Remind customers to pay</span>
          <span className="block text-sm text-gray-500">Each step is sent once per invoice. Paid, cancelled and paused invoices are left alone.</span></span>
      </label>

      <fieldset disabled={!manager} className={`space-y-4 ${s.reminders_on ? '' : 'opacity-60'}`}>
        <div>
          <p className="form-label">Send by</p>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={s.by_sms} onChange={e => set('by_sms', e.target.checked)} />Text (uses SMS credit)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={s.by_email} onChange={e => set('by_email', e.target.checked)} />Email</label>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className="form-label" htmlFor="rem-before">Days before the due date</label>
            <input id="rem-before" type="number" min={0} max={30} className="form-input" value={s.before_days} onChange={e => set('before_days', parseInt(e.target.value, 10) || 0)} />
            <p className="text-xs text-gray-500 mt-1">0 for no reminder before.</p></div>
          <div><label className="form-label" htmlFor="rem-after">Days after the due date</label>
            <input id="rem-after" className="form-input" value={after} onChange={e => setAfter(e.target.value)} placeholder="1, 7, 14, 30" />
            <p className="text-xs text-gray-500 mt-1">Separate with commas.</p></div>
        </div>
        <div>
          <label className="form-label" htmlFor="rem-note">How to pay (in emails and on the customer&apos;s invoice page)</label>
          <textarea id="rem-note" className="form-input" rows={3} maxLength={600} value={s.note} onChange={e => set('note', e.target.value)} placeholder="e.g. MoMo 024 000 0000 (Abena Stores) or GCB account 1234567890" />
        </div>
        {s.reminders_on && (
          <p className="text-sm bg-blue-50 text-blue-900 rounded-lg px-3 py-2">
            Each invoice gets {[s.before_days > 0 && `a reminder ${s.before_days} day${s.before_days === 1 ? '' : 's'} before it is due`, days.length > 0 && `reminders ${days.join(', ')} days after`].filter(Boolean).join(', then ') || 'no reminders'}.
          </p>
        )}
      </fieldset>
      {manager ? <div className="flex justify-end"><button className="btn-primary" disabled={saving} onClick={save}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}Save</button></div>
        : <p className="text-sm text-gray-500">Only the owner or an accountant can change these.</p>}
    </div>
  );
}
