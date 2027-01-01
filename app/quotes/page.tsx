'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  Plus, Search, Send, Pencil, Copy, Trash2, CheckCircle2, XCircle, FileText, Printer, Link2, Mail, MessageSquare, Loader2, Eye, Clock,
} from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import QuoteEditor from '@/components/quotes/QuoteEditor';
import QuoteDocument from '@/components/quotes/QuoteDocument';
import { Modal, ConfirmDialog, EmptyState, Spinner, StatCard, toast } from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import RowActions from '@/components/ui/RowActions';
import { errorText } from '@/lib/team';
import { STATUS, ghs, kindName, type Quote, type QuoteStatus } from '@/lib/quotes';

const FILTERS: { key: string; label: string; statuses?: QuoteStatus[] }[] = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Drafts', statuses: ['draft'] },
  { key: 'open', label: 'Awaiting answer', statuses: ['sent'] },
  { key: 'accepted', label: 'Accepted', statuses: ['accepted'] },
  { key: 'converted', label: 'Invoiced', statuses: ['converted'] },
  { key: 'closed', label: 'Declined & expired', statuses: ['declined', 'expired'] },
];
const EDITABLE: QuoteStatus[] = ['draft', 'sent', 'expired'];
const INVOICERS = ['business_owner', 'accountant', 'sales_staff'];
const shortDate = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' });

interface Business { name: string; logo?: string | null; phone?: string; email?: string; address?: string }

export default function QuotesPage() {
  const { user, can } = useAuth();
  const mayEdit = can('accounting', 'edit', ['branch_manager', 'sales_staff', 'accountant']);
  const mayDelete = can('accounting', 'delete', ['branch_manager', 'accountant']);
  const linked = useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get('open'), () => null);

  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [summary, setSummary] = useState<Record<string, { count: number; total: number }>>({});
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [business, setBusiness] = useState<Business>({ name: '' });

  const [editing, setEditing] = useState<Quote | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [open, setOpen] = useState<Quote | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [convertOpen, setConvertOpen] = useState(false);
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [removing, setRemoving] = useState<Quote | null>(null);

  const refresh = () => setReload(n => n + 1);

  useEffect(() => {
    api.get('/my-tenant').then(r => {
      const t = r.data.data || {};
      setBusiness({ name: t.business_name || '', logo: t.logo || null, phone: t.phone || '', email: t.email || '', address: t.address || '' });
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let live = true;
    api.get('/quotes')
      .then(r => { if (live) { setQuotes(r.data.data); setSummary(r.data.summary || {}); } })
      .catch(e => { if (live) toast.error(errorText(e, 'Could not load quotes')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [reload]);

  const shownId = openId ?? linked;
  useEffect(() => {
    if (!shownId) return;
    let live = true;
    api.get(`/quotes/${shownId}`).then(r => { if (live) setOpen(r.data.data); })
      .catch(e => { if (live) { toast.error(errorText(e, 'That quote could not be opened')); setOpenId(null); } });
    return () => { live = false; };
  }, [shownId, reload]);
  const closeOpen = () => { setOpenId(null); setOpen(null); if (linked) window.history.replaceState(null, '', '/quotes'); };

  const list = useMemo(() => {
    const f = FILTERS.find(x => x.key === filter);
    const q = query.trim().toLowerCase();
    return quotes.filter(x => (!f?.statuses || f.statuses.includes(x.status))
      && (!q || x.quote_number.toLowerCase().includes(q) || x.customer_name.toLowerCase().includes(q)));
  }, [quotes, filter, query]);

  const lastTerms = quotes.find(q => q.terms)?.terms || '';
  const stat = (s: QuoteStatus) => summary[s] || { count: 0, total: 0 };
  const decided = stat('accepted').count + stat('converted').count + stat('declined').count;
  const winRate = decided ? Math.round(((stat('accepted').count + stat('converted').count) / decided) * 100) : null;

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error(errorText(e, 'That did not work')); } finally { setBusy(null); }
  };

  const send = (channel: 'link' | 'email' | 'sms') => act(`send-${channel}`, async () => {
    if (!open) return;
    const r = await api.post(`/quotes/${open.id}/send`, { channel });
    const q: Quote = r.data.data;
    if (channel === 'link') {
      await navigator.clipboard?.writeText(q.link || '').catch(() => {});
      toast.success('Marked as sent. The customer link is copied. Paste it into WhatsApp or anywhere.');
    } else if (r.data.delivery.sent) toast.success(channel === 'email' ? `Emailed to ${q.customer_email}` : `Texted to ${q.customer_phone}`);
    else toast.error(`Marked as sent, but it could not be delivered: ${r.data.delivery.reason || 'check your email/SMS settings'}. Copy the link instead.`);
    setSendOpen(false); refresh();
  });

  const decide = (decision: 'accepted' | 'declined') => act(decision, async () => {
    if (!open) return;
    await api.post(`/quotes/${open.id}/decision`, { decision, reason: declineReason });
    toast.success(decision === 'accepted' ? 'Marked as accepted' : 'Marked as declined');
    setDeclineOpen(false); setDeclineReason(''); refresh();
  });

  const convert = () => act('convert', async () => {
    if (!open) return;
    const r = await api.post(`/quotes/${open.id}/convert`, { due_date: dueDate });
    toast.success(`Invoice ${r.data.data.invoice.invoice_number} created as a draft. Review and send it from Accounting.`);
    setConvertOpen(false); refresh();
  });

  const duplicate = () => act('dup', async () => {
    if (!open) return;
    const r = await api.post(`/quotes/${open.id}/duplicate`);
    toast.success(`${r.data.data.quote_number} created from it`);
    setOpenId(r.data.data.id); setOpen(null); refresh();
  });

  const remove = () => act('del', async () => {
    if (!removing) return;
    await api.delete(`/quotes/${removing.id}`);
    toast.success(`${removing.quote_number} deleted`); setRemoving(null); closeOpen(); refresh();
  });

  return (
    <AppLayout title="Quotes" subtitle="Quotations and proforma invoices for customers">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard label="Awaiting answer" value={ghs(stat('sent').total)} sub={`${stat('sent').count} sent`} icon={<Clock className="w-5 h-5" />} color="bg-blue-50 text-blue-700" />
        <StatCard label="Accepted, not invoiced" value={ghs(stat('accepted').total)} sub={`${stat('accepted').count} quotes`} icon={<CheckCircle2 className="w-5 h-5" />} color="bg-green-50 text-green-700" />
        <StatCard label="Invoiced" value={ghs(stat('converted').total)} sub={`${stat('converted').count} quotes`} icon={<FileText className="w-5 h-5" />} color="bg-violet-50 text-violet-700" />
        <StatCard label="Won" value={winRate === null ? '—' : `${winRate}%`} sub="of quotes answered" icon={<CheckCircle2 className="w-5 h-5" />} color="bg-amber-50 text-amber-700" />
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 overflow-x-auto max-w-full">
          {FILTERS.map(f => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${filter === f.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>{f.label}</button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="form-input pl-9" placeholder="Number or customer" aria-label="Search quotes" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <button className="btn-primary" onClick={() => setEditing('new')}><Plus className="w-4 h-4" />New quote</button>
      </div>

      {loading ? <Spinner /> : list.length === 0 ? (
        <EmptyState icon="🧾" message={quotes.length ? 'No quotes here' : 'No quotes yet'}
          description={quotes.length ? 'Try another filter.' : 'Write a quotation or proforma, send the customer a link, and turn it into an invoice when they accept.'}
          action={quotes.length ? undefined : { label: 'New quote', onClick: () => setEditing('new') }} />
      ) : (
        <div className="card p-0 sm:p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500 uppercase tracking-wide border-b border-gray-100">
              <th className="px-4 py-3 font-semibold">Number</th><th className="px-4 py-3 font-semibold">Customer</th>
              <th className="px-4 py-3 font-semibold hidden md:table-cell">Date</th><th className="px-4 py-3 font-semibold hidden md:table-cell">Valid until</th>
              <th className="px-4 py-3 font-semibold text-right">Total</th><th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody className="divide-y divide-gray-50">
              {list.map(q => (
                <tr key={q.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => { setOpenId(q.id); setOpen(null); }}>
                  <td className="px-4 py-3 font-semibold text-[#0D3B6E] whitespace-nowrap">{q.quote_number}</td>
                  <td className="px-4 py-3 max-w-[220px] truncate">{q.customer_name}</td>
                  <td className="px-4 py-3 text-gray-500 hidden md:table-cell whitespace-nowrap">{shortDate(q.issue_date)}</td>
                  <td className="px-4 py-3 text-gray-500 hidden md:table-cell whitespace-nowrap">{shortDate(q.valid_until)}</td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap">{ghs(q.total)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS[q.status].tone}`}>{STATUS[q.status].label}</span>
                    {q.status === 'sent' && q.viewed_at && <span className="text-xs text-gray-400 ml-2 inline-flex items-center gap-1"><Eye className="w-3 h-3" />Seen</span>}
                  </td>
                  <td className="px-2 py-2" onClick={e => e.stopPropagation()}>
                    {q.status !== 'converted' && (
                      <RowActions label={q.quote_number} canEdit={mayEdit && EDITABLE.includes(q.status)} canDelete={mayDelete}
                        onEdit={() => setEditing(q)} onDelete={() => setRemoving(q)} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!shownId} onClose={closeOpen} title={open ? `${open.quote_number} · ${open.customer_name}` : 'Quote'} size="xl">
        {!open ? <Spinner /> : (
          <div className="space-y-4">
            <div className="no-print flex flex-wrap items-center gap-2">
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS[open.status].tone}`}>{STATUS[open.status].label}</span>
              <span className="text-xs text-gray-500">
                {[
                  `By ${open.created_by_name}`,
                  open.sent_at && `sent ${shortDate(open.sent_at)}`,
                  open.viewed_at && `seen by the customer ${shortDate(open.viewed_at)}`,
                  open.decided_at && `${open.status === 'declined' ? 'declined' : 'accepted'} ${shortDate(open.decided_at)}${open.decided_by_name ? ` by ${open.decided_by_name}${open.decided_online ? ' online' : ''}` : ''}`,
                ].filter(Boolean).join(' · ')}
              </span>
            </div>
            {open.status === 'declined' && open.decline_reason && <p className="no-print text-sm bg-red-50 text-red-800 rounded-lg px-3 py-2">Reason given: {open.decline_reason}</p>}
            {open.invoice && (
              <p className="no-print text-sm bg-violet-50 text-violet-900 rounded-lg px-3 py-2">
                Invoiced as <Link href="/accounting/invoices" className="font-semibold underline">{open.invoice.invoice_number}</Link> ({open.invoice.status}).
              </p>
            )}

            <div className="no-print flex flex-wrap gap-2">
              {EDITABLE.includes(open.status) && <button className="btn-primary" onClick={() => setSendOpen(true)}><Send className="w-4 h-4" />{open.status === 'draft' ? 'Send' : 'Send again'}</button>}
              {['sent', 'accepted', 'draft'].includes(open.status) && user && INVOICERS.includes(user.role) && (
                <button className={open.status === 'accepted' ? 'btn-primary' : 'btn-secondary'} onClick={() => setConvertOpen(true)}><FileText className="w-4 h-4" />Make invoice</button>
              )}
              {['draft', 'sent', 'expired', 'declined'].includes(open.status) && <button className="btn-secondary" disabled={busy === 'accepted'} onClick={() => decide('accepted')}><CheckCircle2 className="w-4 h-4" />Accepted</button>}
              {['draft', 'sent', 'expired', 'accepted'].includes(open.status) && <button className="btn-secondary" onClick={() => setDeclineOpen(true)}><XCircle className="w-4 h-4" />Declined</button>}
              {EDITABLE.includes(open.status) && <button className="btn-secondary" onClick={() => setEditing(open)}><Pencil className="w-4 h-4" />Edit</button>}
              <button className="btn-secondary" disabled={busy === 'dup'} onClick={duplicate}><Copy className="w-4 h-4" />Duplicate</button>
              <button className="btn-secondary" onClick={() => window.print()}><Printer className="w-4 h-4" />Print</button>
              {open.link && <button className="btn-secondary" onClick={() => navigator.clipboard?.writeText(open.link || '').then(() => toast.success('Customer link copied'))}><Link2 className="w-4 h-4" />Copy link</button>}
              {open.status !== 'converted' && mayDelete && <button className="btn-secondary text-red-600" onClick={() => setRemoving(open)}><Trash2 className="w-4 h-4" />Delete</button>}
            </div>

            <div className="border border-gray-100 rounded-xl p-4 sm:p-6">
              <QuoteDocument heading={kindName(open.kind)} number={open.quote_number} dates={[{ label: 'Date', value: open.issue_date }, { label: 'Valid until', value: open.valid_until }]}
                business={business} customer={{ name: open.customer_name, email: open.customer_email, phone: open.customer_phone }}
                lines={open.lines} subtotal={open.subtotal} tax={open.tax_amount} total={open.total} notes={open.notes} terms={open.terms} />
            </div>
          </div>
        )}
      </Modal>

      <Modal open={sendOpen} onClose={() => setSendOpen(false)} title="Send to the customer" priority>
        {open && (
          <div className="space-y-2">
            <p className="text-sm text-gray-500 mb-3">The customer gets a private link where they can read, print, accept or decline it.</p>
            {([
              { ch: 'link' as const, icon: Link2, label: 'Copy the link', hint: 'To send on WhatsApp or anywhere yourself', ok: true },
              { ch: 'email' as const, icon: Mail, label: 'Email it', hint: open.customer_email || 'Add an email address to the quote first', ok: !!open.customer_email },
              { ch: 'sms' as const, icon: MessageSquare, label: 'Text it', hint: open.customer_phone || 'Add a phone number to the quote first', ok: !!open.customer_phone },
            ]).map(o => (
              <button key={o.ch} disabled={!o.ok || !!busy} onClick={() => send(o.ch)}
                className="w-full flex items-center gap-3 border border-gray-200 rounded-xl px-4 py-3 text-left hover:bg-gray-50 disabled:opacity-50 disabled:hover:bg-white">
                {busy === `send-${o.ch}` ? <Loader2 className="w-5 h-5 animate-spin text-gray-400" /> : <o.icon className="w-5 h-5 text-[#0D3B6E]" />}
                <span><span className="block text-sm font-semibold text-gray-900">{o.label}</span><span className="block text-xs text-gray-500">{o.hint}</span></span>
              </button>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={declineOpen} onClose={() => setDeclineOpen(false)} title="Mark as declined" priority size="sm">
        <div className="space-y-3">
          <textarea className="form-input" rows={3} maxLength={1000} placeholder="Why, if they said (optional)" value={declineReason} onChange={e => setDeclineReason(e.target.value)} />
          <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={() => setDeclineOpen(false)}>Cancel</button><button className="btn-primary" disabled={busy === 'declined'} onClick={() => decide('declined')}>Mark declined</button></div>
        </div>
      </Modal>

      <Modal open={convertOpen} onClose={() => setConvertOpen(false)} title="Make an invoice from this quote" priority size="sm">
        <div className="space-y-3">
          <p className="text-sm text-gray-500">A draft invoice is made with the same customer and lines. Nothing is posted to your books until you send it from Accounting.</p>
          <div><label className="form-label" htmlFor="conv-due">Payment due</label><input id="conv-due" type="date" className="form-input" value={dueDate} onChange={e => setDueDate(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={() => setConvertOpen(false)}>Cancel</button>
            <button className="btn-primary" disabled={busy === 'convert'} onClick={convert}>{busy === 'convert' && <Loader2 className="w-4 h-4 animate-spin" />}Make invoice</button></div>
        </div>
      </Modal>

      <QuoteEditor editing={editing} lastTerms={lastTerms} onClose={() => setEditing(null)}
        onSaved={q => { setEditing(null); setOpenId(q.id); setOpen(null); refresh(); }} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} danger title="Delete this quote?" message={removing?.status === 'draft' ? `${removing?.quote_number} will be deleted.` : `${removing?.quote_number} will be deleted and the customer's link to it will stop working. To keep a record, mark it declined instead.`} />
    </AppLayout>
  );
}
