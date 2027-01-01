'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CreditCard, RefreshCw, Plus, Receipt } from 'lucide-react';
import RowActions from '@/components/ui/RowActions';
import AppLayout from '@/components/layout/AppLayout';
import { Modal, toast } from '@/components/ui';
import ExpensesPanel from '@/components/money/ExpensesPanel';
import { RecordExpenseModal, RecordPaymentModal } from '@/components/money/RecordMoney';
import api, { apiCache } from '@/lib/api';
import { type MoneyOptions, errorText } from '@/lib/money';

const SOURCE_LABELS: Record<string, string> = {
  received:       'Recorded by hand',
  storefront:     'Storefront',
  pos:            'POS',
  internal_order: 'Internal order',
  purchase_order: 'Purchase order',
  payroll:        'Payroll',
};

const METHOD_LABELS: Record<string, string> = {
  paystack:      'Paystack',
  cash:          'Cash',
  mobile_money:  'Mobile money',
  bank_transfer: 'Bank transfer',
  card:          'Card',
  cheque:        'Cheque',
  manual:        'Manual',
};

interface PaymentLog {
  _id: string;
  createdAt: string;
  received_at?: string;
  reference: string;
  source: string;
  payer_name?: string;
  payer_email?: string;
  payer_phone?: string;
  description?: string;
  method: string;
  status: string;
  amount: number;
  currency?: string;
  recorded_by_name?: string;
  void_reason?: string;
  kind?: string;
}

type View = 'payments' | 'expenses';

export default function PaymentLogsPage() {
  return (
    <Suspense fallback={null}>
      <PaymentsFromAddress />
    </Suspense>
  );
}

function PaymentsFromAddress() {
  const view: View = useSearchParams().get('view') === 'expenses' ? 'expenses' : 'payments';
  return <PaymentsView key={view} initialView={view} />;
}

function PaymentsView({ initialView }: { initialView: View }) {
  const [view, setView] = useState<View>(initialView);
  const [options, setOptions] = useState<MoneyOptions | null>(null);
  const [recording, setRecording] = useState<'' | 'payment' | 'expense'>('');
  const [version, setVersion] = useState(0);
  const changed = () => setVersion((v) => v + 1);

  useEffect(() => {
    api.get('/money/options').then((r) => setOptions(r.data.data)).catch(() => setOptions(null));
  }, [version]);

  const pending = options?.pending_expenses || 0;
  const tabs: { k: View; label: string; icon: typeof CreditCard; badge?: number }[] = [
    { k: 'payments', label: 'Payments', icon: CreditCard },
    ...(options?.can_record ? [{ k: 'expenses' as View, label: 'Expenses', icon: Receipt, badge: pending }] : []),
  ];

  return (
    <AppLayout title="Payments" subtitle="Money in and money spent" allowedRoles={['business_owner', 'accountant', 'branch_manager', 'custom']}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          {tabs.length > 1 && (
            <div className="flex gap-1 p-1 bg-white rounded-xl border border-gray-100 shadow-sm">
              {tabs.map((t) => (
                <button key={t.k} onClick={() => setView(t.k)}
                  className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium transition-colors ${view === t.k ? 'bg-[#0D3B6E] text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
                  <t.icon className="w-4 h-4" /> {t.label}
                  {!!t.badge && <span className={`text-xs px-1.5 rounded-full ${view === t.k ? 'bg-white/20' : 'bg-amber-100 text-amber-800'}`}>{t.badge}</span>}
                </button>
              ))}
            </div>
          )}
          {options?.can_record && (
            <div className="flex gap-2 ml-auto">
              <button onClick={() => setRecording('payment')} className="btn-secondary inline-flex items-center gap-1.5 text-sm"><Plus className="w-4 h-4" /> Record payment</button>
              <button onClick={() => setRecording('expense')} className="btn-primary inline-flex items-center gap-1.5 text-sm"><Plus className="w-4 h-4" /> Record expense</button>
            </div>
          )}
        </div>

        {view === 'payments' || !options
          ? <PaymentsTable canVoid={!!options?.can_approve} options={options} version={version} onChanged={changed} />
          : <ExpensesPanel options={options} version={version} onChanged={changed} />}
      </div>

      {recording === 'payment' && options && (
        <RecordPaymentModal options={options} onClose={() => setRecording('')} onSaved={() => { setRecording(''); setView('payments'); changed(); }} />
      )}
      {recording === 'expense' && options && (
        <RecordExpenseModal options={options} onClose={() => setRecording('')} onSaved={() => { setRecording(''); setView('expenses'); changed(); }} />
      )}
    </AppLayout>
  );
}

function PaymentsTable({ canVoid, options, version, onChanged }: { canVoid: boolean; options: MoneyOptions | null; version: number; onChanged: () => void }) {
  const [logs, setLogs]         = useState<PaymentLog[]>([]);
  const [total, setTotal]       = useState(0);
  const [page, setPage]         = useState(1);
  const [pages, setPages]       = useState(1);
  const [loading, setLoading]   = useState(true);
  const [source, setSource]     = useState('');
  const [status, setStatus]     = useState('');
  const [from, setFrom]         = useState('');
  const [to, setTo]             = useState('');
  const [voiding, setVoiding]   = useState<PaymentLog | null>(null);
  const [editing, setEditing]   = useState<PaymentLog | null>(null);

  const load = useCallback(async (p = 1, fresh = false) => {
    const params: Record<string, string | number> = { page: p, limit: 50 };
    if (source) params.source = source;
    if (status) params.status = status;
    if (from)   params.from   = from;
    if (to)     params.to     = to;
    const key = `/payment-logs?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString()}`;
    const cached = fresh ? null : apiCache.get(key);
    if (cached) {
      setLogs(cached.logs); setTotal(cached.total); setPages(cached.pages); setPage(p);
      setLoading(false);
      if (!apiCache.isStale(key)) return;
    } else {
      setLoading(true);
    }
    try {
      const r = await api.get('/payment-logs', { params });
      const payload = { logs: r.data.data, total: r.data.total, pages: r.data.pages };
      apiCache.set(key, payload);
      setLogs(payload.logs); setTotal(payload.total); setPages(payload.pages); setPage(p);
    } catch (err) {
      toast.error(errorText(err, 'Could not load payments'));
    } finally { setLoading(false); }
  }, [source, status, from, to]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on filter change; load sets state after the request
  useEffect(() => { load(1, version > 0); }, [load, version]);

  return (
    <>
      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="form-label" htmlFor="pl-source">Source</label>
          <select id="pl-source" className="form-input" value={source} onChange={e => setSource(e.target.value)}>
            <option value="">All sources</option>
            {Object.entries(SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="pl-status">Status</label>
          <select id="pl-status" className="form-input" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="success">Success</option>
            <option value="failed">Failed</option>
            <option value="pending">Pending</option>
            <option value="refunded">Refunded</option>
            <option value="voided">Cancelled</option>
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="pl-from">From</label>
          <input id="pl-from" type="date" className="form-input" value={from} onChange={e => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="form-label" htmlFor="pl-to">To</label>
          <input id="pl-to" type="date" className="form-input" value={to} onChange={e => setTo(e.target.value)} />
        </div>
        <button onClick={() => { setSource(''); setStatus(''); setFrom(''); setTo(''); }} className="text-xs text-red-500 hover:underline">Clear</button>
        <button onClick={() => load(1, true)} className="ml-auto flex items-center gap-1.5 text-xs text-blue-600 hover:underline">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-semibold text-gray-800">Transactions <span className="text-gray-400 font-normal text-sm">({total})</span></h2>
        </div>

        {loading && !logs.length ? (
          <div className="p-8 text-center text-gray-400 text-sm">Loading…</div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center">
            <CreditCard className="w-12 h-12 text-gray-200 mx-auto mb-3" />
            <p className="text-gray-400 text-sm">No payment records found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <tr>
                  <th className="px-5 py-3 text-left">Date</th>
                  <th className="px-5 py-3 text-left">Reference</th>
                  <th className="px-5 py-3 text-left">Source</th>
                  <th className="px-5 py-3 text-left">Payer</th>
                  <th className="px-5 py-3 text-left">Method</th>
                  <th className="px-5 py-3 text-left">Status</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  {canVoid && <th className="px-3 py-3"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {logs.map(log => {
                  const when = new Date(log.received_at || log.createdAt);
                  const voided = log.status === 'voided';
                  return (
                    <tr key={log._id} className={`hover:bg-gray-50 transition-colors ${voided ? 'text-gray-400' : ''}`}>
                      <td className="px-5 py-3 text-gray-500 whitespace-nowrap">
                        {when.toLocaleDateString()}<br />
                        <span className="text-xs text-gray-400">{log.received_at ? 'recorded ' + new Date(log.createdAt).toLocaleDateString() : when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-gray-700">{log.reference}</td>
                      <td className="px-5 py-3">
                        <span className="text-xs text-gray-600">{SOURCE_LABELS[log.source] || log.source.replace('_', ' ')}</span>
                        {log.recorded_by_name && <div className="text-xs text-gray-400">by {log.recorded_by_name}</div>}
                      </td>
                      <td className="px-5 py-3">
                        <div className="text-gray-800 font-medium">{log.payer_name || '—'}</div>
                        {(log.payer_email || log.payer_phone) && <div className="text-xs text-gray-400">{log.payer_email || log.payer_phone}</div>}
                        {log.source === 'received' && log.description && <div className="text-xs text-gray-500 max-w-[16rem] truncate" title={log.description}>{log.description}</div>}
                      </td>
                      <td className="px-5 py-3 text-gray-600">{METHOD_LABELS[log.method] || log.method}</td>
                      <td className="px-5 py-3">
                        <span className={`text-xs capitalize ${voided ? 'text-red-600' : 'text-gray-600'}`} title={log.void_reason || undefined}>{voided ? 'Cancelled' : log.status}</span>
                      </td>
                      <td className={`px-5 py-3 text-right font-bold whitespace-nowrap ${voided ? 'line-through' : 'text-gray-900'}`}>
                        {log.currency === 'USD' ? '$' : 'GH₵'} {Number(log.amount).toFixed(2)}
                      </td>
                      {canVoid && (
                        <td className="px-3 py-3 text-right">
                          {log.source === 'received' && !voided && (
                            <RowActions label={`payment ${log.reference}`} deleteTitle="Cancel"
                              onEdit={() => setEditing(log)} onDelete={() => setVoiding(log)} />
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pages > 1 && (
          <div className="px-5 py-4 border-t border-gray-100 flex items-center justify-between text-sm">
            <span className="text-gray-400">Page {page} of {pages}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => load(page - 1)} className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 hover:bg-gray-50">Prev</button>
              <button disabled={page >= pages} onClick={() => load(page + 1)} className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 hover:bg-gray-50">Next</button>
            </div>
          </div>
        )}
      </div>

      {editing && options && <RecordPaymentModal options={options} editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
      {voiding && <VoidModal log={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); onChanged(); }} />}
    </>
  );
}

function VoidModal({ log, onClose, onDone }: { log: PaymentLog; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/money/received/${log._id}/void`, { reason });
      toast.success('Payment cancelled');
      onDone();
    } catch (err) { toast.error(errorText(err, 'Could not cancel the payment')); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Cancel payment" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-600">GH₵ {Number(log.amount).toFixed(2)} from {log.payer_name}. It stays on the list marked cancelled, and is taken out of the totals and the books.</p>
        <div>
          <label className="form-label" htmlFor="void-reason">Reason</label>
          <textarea id="void-reason" className="form-input" rows={3} required maxLength={300} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={onClose} className="btn-secondary">Keep it</button>
          <button type="submit" disabled={saving || !reason.trim()} className="btn-primary bg-red-600 hover:bg-red-700 disabled:opacity-60">Cancel payment</button>
        </div>
      </form>
    </Modal>
  );
}
