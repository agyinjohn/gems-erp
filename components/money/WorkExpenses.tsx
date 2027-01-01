'use client';
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Receipt as ReceiptIcon } from 'lucide-react';
import api from '@/lib/api';
import type { MoneyOptions } from '@/lib/money';
import { RecordExpenseModal, type WorkRef } from './RecordMoney';

interface Row { id: string; title: string; amount: number; date: string; recorded_by: string; category?: string }
interface Data { total: number; expenses: Row[]; pending: Row[] }

const cedis = (n: number) => `GH₵ ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * What a job, contract or project has cost in expenses, with a button to record
 * another against it. When the work's value is known, shows what is left.
 * Hidden for anyone who cannot record expenses.
 */
export default function WorkExpenses({ work, value, compact = false }: { work: WorkRef; value?: number; compact?: boolean }) {
  const [options, setOptions] = useState<MoneyOptions | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [recording, setRecording] = useState(false);
  const [denied, setDenied] = useState(false);

  const load = useCallback(() => {
    api.get(`/money/expenses-for/${work.type}/${work.id}`)
      .then((r) => setData(r.data.data))
      .catch((e) => { if (e?.response?.status === 403) setDenied(true); });
  }, [work.type, work.id]);

  useEffect(() => {
    let live = true;
    api.get('/money/options').then((r) => { if (live) setOptions(r.data.data); }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => { load(); }, [load]);

  if (denied || (options && !options.can_record)) return null;

  const left = value !== undefined && data ? Math.round((value - data.total) * 100) / 100 : null;

  return (
    <div className="bg-white rounded-lg border border-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-gray-50">
        <p className="text-sm font-semibold text-gray-900 flex items-center gap-2"><ReceiptIcon className="w-4 h-4 text-gray-400" /> Expenses</p>
        {options && (
          <button type="button" className="btn-secondary py-1 text-xs" onClick={() => setRecording(true)}>
            <Plus className="w-3.5 h-3.5" /> Record expense
          </button>
        )}
      </div>
      {!data ? (
        <div className="p-3"><Loader2 className="w-4 h-4 animate-spin text-gray-400" /></div>
      ) : (
        <>
          {data.expenses.length === 0 && data.pending.length === 0 && (
            <p className="px-3 py-3 text-sm text-gray-500">No expenses recorded for this yet.</p>
          )}
          {(compact ? data.expenses.slice(0, 5) : data.expenses).map((e) => (
            <div key={e.id} className="flex justify-between gap-3 px-3 py-2 text-sm border-b border-gray-50">
              <span className="text-gray-700 min-w-0"><span className="block truncate">{e.title}</span><span className="block text-xs text-gray-400">{day(e.date)}{e.recorded_by ? ` · ${e.recorded_by}` : ''}</span></span>
              <span className="text-gray-900 font-medium whitespace-nowrap">{cedis(e.amount)}</span>
            </div>
          ))}
          {compact && data.expenses.length > 5 && <p className="px-3 py-1.5 text-xs text-gray-500">and {data.expenses.length - 5} more</p>}
          {data.pending.map((e) => (
            <div key={e.id} className="flex justify-between gap-3 px-3 py-2 text-sm border-b border-gray-50 bg-amber-50/40">
              <span className="text-gray-700 min-w-0"><span className="block truncate">{e.title}</span><span className="block text-xs text-amber-700">Waiting for approval · {e.recorded_by}</span></span>
              <span className="text-gray-500 whitespace-nowrap">{cedis(e.amount)}</span>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm font-bold bg-gray-50">
            <span>Total spent</span><span>{cedis(data.total)}</span>
          </div>
          {left !== null && (
            <div className={`flex justify-between px-3 py-2 text-sm font-semibold ${left < 0 ? 'text-red-700' : 'text-green-700'}`}>
              <span>{left < 0 ? 'Costing more than it earns' : 'Left after expenses'}</span><span>{cedis(left)}</span>
            </div>
          )}
        </>
      )}
      {recording && options && (
        <RecordExpenseModal options={options} forWork={work} onClose={() => setRecording(false)} onSaved={() => { setRecording(false); load(); }} />
      )}
    </div>
  );
}
