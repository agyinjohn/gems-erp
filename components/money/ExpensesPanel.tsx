'use client';
import { useEffect, useState } from 'react';
import { Check, Clock, Paperclip, Receipt as ReceiptIcon, Undo2, X } from 'lucide-react';
import { ConfirmDialog, Modal, toast } from '@/components/ui';
import api from '@/lib/api';
import {
  type ExpenseRow, type ExpensesView, type MoneyOptions, type Receipt,
  cedis, errorText, labelOf, shortDate, today,
} from '@/lib/money';

const monthAgo = () => {
  const d = new Date(); d.setDate(d.getDate() - 30);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function ExpensesPanel({ options, version, onChanged }: { options: MoneyOptions; version: number; onChanged: () => void }) {
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [result, setResult] = useState<{ key: string; data: ExpensesView | null }>({ key: '', data: null });
  const [declining, setDeclining] = useState<ExpenseRow | null>(null);
  const [withdrawing, setWithdrawing] = useState<ExpenseRow | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState('');

  const key = `${from}|${to}|${version}`;
  useEffect(() => {
    let live = true;
    api.get('/money/expenses', { params: { from, to } })
      .then((r) => { if (live) setResult({ key, data: r.data.data }); })
      .catch((err) => { if (live) { setResult({ key, data: null }); toast.error(errorText(err, 'Could not load expenses')); } });
    return () => { live = false; };
  }, [from, to, key]);
  const loading = result.key !== key;
  const data = result.data;

  const refresh = () => onChanged();

  const approve = async (row: ExpenseRow) => {
    setBusy(row.id);
    try {
      await api.post(`/money/expense-requests/${row.id}/approve`, {});
      toast.success(`Approved: ${row.title}`);
      refresh();
    } catch (err) { toast.error(errorText(err, 'Could not approve')); } finally { setBusy(''); }
  };

  const withdraw = async () => {
    if (!withdrawing) return;
    try {
      await api.delete(`/money/expense-requests/${withdrawing.id}`);
      toast.success('Expense withdrawn');
      setWithdrawing(null);
      refresh();
    } catch (err) { toast.error(errorText(err, 'Could not withdraw')); }
  };

  const openReceipt = async (row: ExpenseRow) => {
    try {
      const r = await api.get(`/money/receipts/${row.kind}/${row.id}`);
      setReceipt(r.data.data);
    } catch (err) { toast.error(errorText(err, 'Could not open the receipt')); }
  };

  const cat = (v: string) => labelOf(options.categories, v);
  const biggest = data?.by_category[0]?.amount || 0;

  return (
    <div className="space-y-5">
      {/* Waiting for approval */}
      {!!data?.pending.length && (
        <section className="bg-white rounded-xl border border-amber-200 overflow-hidden">
          <header className="px-4 sm:px-5 py-3 bg-amber-50 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Clock className="w-4 h-4 text-amber-600" />
            <h2 className="font-semibold text-amber-900">{options.can_approve ? 'Waiting for your approval' : 'Waiting for approval'}</h2>
            <span className="text-sm text-amber-700">{data.pending.length} · {cedis(data.pending_total)}</span>
          </header>
          <ul className="divide-y divide-gray-100">
            {data.pending.map((row) => (
              <li key={row.id} className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-medium text-gray-900 truncate">{row.title}</p>
                    <p className="font-semibold text-gray-900 whitespace-nowrap sm:hidden">{cedis(row.amount)}</p>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {cat(row.category)} · {shortDate(row.date)} · {labelOf(options.methods, row.method)}
                    {row.branch_name && <> · {row.branch_name}</>} · by {row.recorded_by}
                  </p>
                  {row.for && <p className="text-xs text-[#0D3B6E] mt-0.5">For {row.for.type}: {row.for.name}</p>}
                  {row.description && <p className="text-sm text-gray-600 mt-1">{row.description}</p>}
                </div>
                <p className="hidden sm:block font-semibold text-gray-900 whitespace-nowrap">{cedis(row.amount)}</p>
                <div className="flex items-center gap-2">
                  {row.has_receipt && (
                    <button onClick={() => openReceipt(row)} className="btn-secondary py-1.5 text-sm inline-flex items-center gap-1"><Paperclip className="w-3.5 h-3.5" /> Receipt</button>
                  )}
                  {options.can_approve ? (
                    <>
                      <button onClick={() => setDeclining(row)} disabled={busy === row.id} className="btn-secondary py-1.5 text-sm inline-flex items-center gap-1"><X className="w-3.5 h-3.5" /> Decline</button>
                      <button onClick={() => approve(row)} disabled={busy === row.id} className="btn-primary py-1.5 text-sm inline-flex items-center gap-1 disabled:opacity-60"><Check className="w-3.5 h-3.5" /> Approve</button>
                    </>
                  ) : (
                    <button onClick={() => setWithdrawing(row)} className="btn-secondary py-1.5 text-sm inline-flex items-center gap-1"><Undo2 className="w-3.5 h-3.5" /> Withdraw</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Range and totals */}
      <div className="bg-white rounded-xl border border-gray-100 p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="form-label" htmlFor="exp-from">From</label>
          <input id="exp-from" type="date" className="form-input" value={from} max={to} onChange={(e) => setFrom(e.target.value || monthAgo())} />
        </div>
        <div>
          <label className="form-label" htmlFor="exp-to">To</label>
          <input id="exp-to" type="date" className="form-input" value={to} min={from} onChange={(e) => setTo(e.target.value || today())} />
        </div>
        <div className="ml-auto text-right">
          <p className="text-xs text-gray-500">Spent in this period</p>
          <p className="text-xl font-bold text-gray-900">{data ? cedis(data.total) : '—'}</p>
        </div>
      </div>

      {!!data?.by_category.length && (
        <div className="bg-white rounded-xl border border-gray-100 p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-3">By category</h3>
          <ul className="space-y-2">
            {data.by_category.map((c) => (
              <li key={c.category} className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-3 text-sm">
                <span className="text-gray-600 truncate">{cat(c.category)}</span>
                <span className="h-2 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full rounded-full bg-[#0D3B6E]" style={{ width: `${Math.max(3, (c.amount / biggest) * 100)}%` }} /></span>
                <span className="font-medium text-gray-900 whitespace-nowrap">{cedis(c.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Booked expenses */}
      <section className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <header className="px-4 sm:px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Expenses <span className="text-gray-400 font-normal text-sm">({data?.expenses.length ?? 0})</span></h2>
        </header>
        {loading && !data ? (
          <p className="p-8 text-center text-gray-400 text-sm">Loading…</p>
        ) : !data?.expenses.length ? (
          <div className="p-12 text-center">
            <ReceiptIcon className="w-12 h-12 text-gray-200 mx-auto mb-3" />
            <p className="text-gray-400 text-sm">No expenses in this period</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-50">
            {data.expenses.map((row) => (
              <li key={row.id} className="px-4 sm:px-5 py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 truncate">{row.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {cat(row.category)} · {shortDate(row.date)}{row.method && <> · {labelOf(options.methods, row.method)}</>}
                    {row.branch_name && <> · {row.branch_name}</>}{row.recorded_by && <> · by {row.recorded_by}</>}
                  </p>
                  {row.for && <p className="text-xs text-[#0D3B6E] mt-0.5">For {row.for.type}: {row.for.name}</p>}
                </div>
                {row.has_receipt && (
                  <button onClick={() => openReceipt(row)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500" aria-label={`Receipt for ${row.title}`}><Paperclip className="w-4 h-4" /></button>
                )}
                <p className="font-semibold text-gray-900 whitespace-nowrap">{cedis(row.amount)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!!data?.rejected.length && (
        <section className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <header className="px-4 sm:px-5 py-3 border-b border-gray-100"><h2 className="font-semibold text-gray-700 text-sm">Not approved</h2></header>
          <ul className="divide-y divide-gray-50">
            {data.rejected.map((row) => (
              <li key={row.id} className="px-4 sm:px-5 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-gray-700 truncate line-through decoration-gray-300">{row.title}</p>
                  <p className="text-gray-500 whitespace-nowrap">{cedis(row.amount)}</p>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">by {row.recorded_by} · {row.reviewed_by}: “{row.review_note}”</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {declining && <DeclineModal row={declining} onClose={() => setDeclining(null)} onDone={() => { setDeclining(null); refresh(); }} />}
      <ConfirmDialog open={!!withdrawing} onClose={() => setWithdrawing(null)} onConfirm={withdraw}
        title="Withdraw expense" message={`Withdraw “${withdrawing?.title}”? It will not be sent for approval.`} danger />
      {receipt && (
        <Modal open onClose={() => setReceipt(null)} title={receipt.name}>
          {receipt.mime_type.startsWith('image/')
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={receipt.file} alt={`Receipt ${receipt.name}`} className="max-w-full rounded-lg mx-auto" />
            : <a href={receipt.file} download={receipt.name} className="btn-primary inline-flex">Download {receipt.name}</a>}
        </Modal>
      )}
    </div>
  );
}

function DeclineModal({ row, onClose, onDone }: { row: ExpenseRow; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/money/expense-requests/${row.id}/reject`, { note });
      toast.success('Expense declined');
      onDone();
    } catch (err) { toast.error(errorText(err, 'Could not decline')); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Decline expense" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-600">“{row.title}”, {cedis(row.amount)}, recorded by {row.recorded_by}. They will see your reason.</p>
        <div>
          <label className="form-label" htmlFor="decline-note">Reason</label>
          <textarea id="decline-note" className="form-input" rows={3} required maxLength={500} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={saving || !note.trim()} className="btn-primary disabled:opacity-60">Decline</button>
        </div>
      </form>
    </Modal>
  );
}
