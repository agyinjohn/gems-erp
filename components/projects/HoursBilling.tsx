'use client';
import { useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { ConfirmDialog, toast } from '@/components/ui';
import { Clock, Receipt, Repeat, AlertTriangle } from 'lucide-react';
import { projectPeople } from '@/components/projects/tasks/meta';

export type BillingMode = 'stages' | 'hourly' | 'retainer';

export interface RetainerMonth {
  month: string; label: string; included_hours: number; used_hours: number; pending_hours: number;
  over_hours: number; overage_rate: number; overage_amount: number; billed: boolean;
}

export interface HoursBillingData {
  billing_mode: BillingMode;
  default_bill_rate: number;
  bill_rates: { employee_id: string; rate: number }[];
  retainer: { amount: number; included_hours: number; overage_rate: number; active: boolean };
  hours: null | {
    totals: { waiting_approval: number; approved_billable: number; approved_non_billable: number };
    unbilled: null | { people: { employee_id: string; name: string; hours: number; rate: number; amount: number }[]; hours: number; amount: number; missing_rate: string[] };
    retainer_months: RetainerMonth[] | null;
    retainer_schedule: null | { id: string; status: string; next_run: string | null; total: number; count: number };
  };
}

const MODES: { key: BillingMode; label: string; hint: string }[] = [
  { key: 'stages', label: 'By stage', hint: 'Invoice stages or amounts of work as they are done.' },
  { key: 'hourly', label: 'By the hour', hint: 'Invoice approved billable hours at each person\'s rate.' },
  { key: 'retainer', label: 'Monthly retainer', hint: 'A fixed amount each month with hours included; extra hours billed after the month.' },
];

const errText = (e: unknown, f: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || f;
const hrs = (n: number) => `${Math.round(n * 100) / 100}h`;
const dateText = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

interface Props {
  projectId: string;
  project: { customer_id?: unknown; manager_id?: unknown; team?: unknown[] };
  data: HoursBillingData;
  money: (n: number) => string;
  reload: () => Promise<void>;
}

/**
 * How the client pays for the project, and billing the hours people book.
 * Stage billing is the rest of the tab; this covers by-the-hour and retainers.
 */
export default function HoursBilling({ projectId, project, data, money, reload }: Props) {
  const [busy, setBusy] = useState(false);
  const people = projectPeople(project as Parameters<typeof projectPeople>[0]);
  const [rates, setRates] = useState(() => ({
    default: data.default_bill_rate ? String(data.default_bill_rate) : '',
    own: Object.fromEntries(data.bill_rates.map(r => [r.employee_id, String(r.rate)])) as Record<string, string>,
  }));
  const [ret, setRet] = useState({
    amount: data.retainer.amount ? String(data.retainer.amount) : '',
    included_hours: data.retainer.included_hours ? String(data.retainer.included_hours) : '',
    overage_rate: data.retainer.overage_rate ? String(data.retainer.overage_rate) : '',
    start_date: '', mode: 'draft' as 'draft' | 'send',
  });
  const [due, setDue] = useState('');
  const [ending, setEnding] = useState(false);
  const mode = data.billing_mode;
  const h = data.hours;
  const noClient = !project.customer_id;

  const go = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const setMode = (m: BillingMode) => go(async () => {
    try { await api.put(`/projects/${projectId}`, { billing_mode: m }); await reload(); }
    catch (e) { toast.error(errText(e, 'Could not change how the project bills')); }
  });

  const saveRates = () => go(async () => {
    const num = (s: string) => (s.trim() === '' ? 0 : Number(s));
    const list = Object.entries(rates.own).map(([employee_id, r]) => ({ employee_id, rate: num(r) }));
    if ([num(rates.default), ...list.map(r => r.rate)].some(n => !Number.isFinite(n) || n < 0)) { toast.error('Rates must be numbers, zero or more'); return; }
    try {
      await api.put(`/projects/${projectId}`, { default_bill_rate: num(rates.default), bill_rates: list.filter(r => r.rate > 0) });
      toast.success('Rates saved'); await reload();
    } catch (e) { toast.error(errText(e, 'Could not save the rates')); }
  });

  const billHours = () => go(async () => {
    try {
      const r = await api.post(`/projects/${projectId}/invoices/hours`, { due_date: due || undefined });
      toast.success(`${r.data.data.invoice_number} raised as a draft for ${money(r.data.data.total)}`);
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not bill the hours')); }
  });

  const saveRetainer = () => go(async () => {
    try {
      await api.put(`/projects/${projectId}/retainer`, {
        amount: Number(ret.amount), included_hours: Number(ret.included_hours || 0), overage_rate: Number(ret.overage_rate || 0),
        start_date: ret.start_date || undefined, mode: ret.mode,
      });
      toast.success(data.retainer.active ? 'Retainer updated' : 'Retainer set up. The first invoice is made on its date.');
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not save the retainer')); }
  });

  const endRetainer = () => go(async () => {
    try { await api.delete(`/projects/${projectId}/retainer`); toast.success('Retainer ended. Invoices already made stay.'); await reload(); }
    catch (e) { toast.error(errText(e, 'Could not end the retainer')); }
  });

  const billOverage = (m: RetainerMonth) => go(async () => {
    try {
      const r = await api.post(`/projects/${projectId}/retainer/overage`, { month: m.month });
      toast.success(`${r.data.data.invoice_number} raised for ${hrs(m.over_hours)} over the retainer`);
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not bill the extra hours')); }
  });

  return (
    <section aria-labelledby="pays-h" className="card space-y-5">
      <div>
        <h2 id="pays-h" className="font-bold text-gray-900">How the client pays</h2>
        <div role="radiogroup" aria-label="How the client pays" className="grid sm:grid-cols-3 gap-2 mt-3">
          {MODES.map(m => (
            <button key={m.key} type="button" role="radio" aria-checked={mode === m.key} disabled={busy}
              onClick={() => mode !== m.key && setMode(m.key)}
              className={`text-left rounded-xl px-4 py-3 ring-1 transition-colors ${mode === m.key ? 'ring-2 ring-blue-600 bg-blue-50/50' : 'ring-gray-200 hover:bg-gray-50'}`}>
              <span className="block text-sm font-semibold text-gray-900">{m.label}</span>
              <span className="block text-xs text-gray-500 mt-0.5">{m.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {noClient && mode !== 'stages' && (
        <p className="flex items-start gap-2 text-sm bg-amber-50 text-amber-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> Link a client to the project before billing it.
        </p>
      )}

      {h && (
        <dl className="grid grid-cols-3 gap-3 text-sm">
          {[
            ['Waiting for approval', h.totals.waiting_approval, 'text-amber-700'],
            ['Approved, billable', h.totals.approved_billable, 'text-gray-900'],
            ['Approved, not billable', h.totals.approved_non_billable, 'text-gray-500'],
          ].map(([l, v, tone]) => (
            <div key={l as string} className="bg-gray-50 rounded-lg px-3 py-2">
              <dt className="text-xs text-gray-500">{l}</dt>
              <dd className={`text-lg font-semibold tabular-nums ${tone}`}>{hrs(v as number)}</dd>
            </div>
          ))}
        </dl>
      )}

      {mode === 'hourly' && (
        <>
          <div>
            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2"><Clock className="w-4 h-4 text-gray-400" /> Hourly rates</h3>
            <p className="text-xs text-gray-500 mt-0.5">What the client pays for an hour. A person&apos;s own rate wins over the project&apos;s.</p>
            <div className="grid sm:grid-cols-2 gap-2 mt-3">
              <label className="flex items-center gap-3 bg-gray-50 rounded-lg px-3 py-2">
                <span className="flex-1 text-sm font-medium text-gray-800">Everyone (project rate)</span>
                <input className="form-input w-28 text-right" inputMode="decimal" placeholder="0.00" value={rates.default}
                  onChange={e => setRates(r => ({ ...r, default: e.target.value }))} aria-label="Project hourly rate" />
              </label>
              {people.map(p => (
                <label key={p.id} className="flex items-center gap-3 rounded-lg px-3 py-2 ring-1 ring-gray-100">
                  <span className="flex-1 text-sm text-gray-700 truncate">{p.name}</span>
                  <input className="form-input w-28 text-right" inputMode="decimal" placeholder={rates.default || 'project rate'}
                    value={rates.own[p.id] || ''} aria-label={`${p.name}'s hourly rate`}
                    onChange={e => setRates(r => ({ ...r, own: { ...r.own, [p.id]: e.target.value } }))} />
                </label>
              ))}
            </div>
            <button type="button" className="btn-secondary mt-3" onClick={saveRates} disabled={busy}>Save rates</button>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2"><Receipt className="w-4 h-4 text-gray-400" /> Hours ready to bill</h3>
            {!h?.unbilled || h.unbilled.people.length === 0 ? (
              <p className="text-sm text-gray-500 mt-2">
                No approved billable hours waiting. Hours show here once the lead approves them on <Link href="/timesheets?view=approvals" className="underline">Timesheets</Link>.
              </p>
            ) : (
              <>
                <table className="w-full text-sm mt-2">
                  <caption className="sr-only">Approved hours not yet billed</caption>
                  <thead><tr className="text-xs text-gray-500 text-left"><th className="py-1 font-medium">Person</th><th className="py-1 font-medium text-right">Hours</th><th className="py-1 font-medium text-right">Rate</th><th className="py-1 font-medium text-right">Amount</th></tr></thead>
                  <tbody>
                    {h.unbilled.people.map(p => (
                      <tr key={p.employee_id} className="border-t border-gray-50">
                        <td className="py-1.5">{p.name}</td>
                        <td className="py-1.5 text-right tabular-nums">{hrs(p.hours)}</td>
                        <td className={`py-1.5 text-right tabular-nums ${p.rate > 0 ? '' : 'text-red-600'}`}>{p.rate > 0 ? money(p.rate) : 'No rate'}</td>
                        <td className="py-1.5 text-right tabular-nums font-medium">{money(p.amount)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-gray-200 font-semibold"><td className="py-1.5">Total</td><td className="py-1.5 text-right tabular-nums">{hrs(h.unbilled.hours)}</td><td /><td className="py-1.5 text-right tabular-nums">{money(h.unbilled.amount)}</td></tr>
                  </tbody>
                </table>
                {h.unbilled.missing_rate.length > 0 && (
                  <p className="text-xs text-red-700 mt-2">Set a rate for {h.unbilled.missing_rate.join(', ')} before billing.</p>
                )}
                <div className="flex flex-wrap items-end gap-3 mt-3">
                  <label>
                    <span className="form-label">Due date</span>
                    <input type="date" className="form-input" value={due} onChange={e => setDue(e.target.value)} />
                  </label>
                  <button type="button" className="btn-primary" onClick={billHours} disabled={busy || noClient || h.unbilled.missing_rate.length > 0}>
                    <Receipt className="w-4 h-4" /> Bill {hrs(h.unbilled.hours)}
                  </button>
                  <p className="text-xs text-gray-400">Creates a draft invoice, one line per person. Blank due date uses the project&apos;s payment terms.</p>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {mode === 'retainer' && (
        <>
          <div>
            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2"><Repeat className="w-4 h-4 text-gray-400" /> Retainer</h3>
            {h?.retainer_schedule && data.retainer.active ? (
              <p className="text-xs text-gray-500 mt-0.5">
                {money(h.retainer_schedule.total)} a month · {h.retainer_schedule.count} invoice{h.retainer_schedule.count === 1 ? '' : 's'} made
                {h.retainer_schedule.next_run && <> · next on {dateText(h.retainer_schedule.next_run)}</>}.{' '}
                Managed with your other <Link href="/receivables" className="underline">recurring invoices</Link>.
              </p>
            ) : <p className="text-xs text-gray-500 mt-0.5">Bills a fixed amount each month on a recurring invoice.</p>}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
              <label><span className="form-label">Each month *</span>
                <input className="form-input" inputMode="decimal" value={ret.amount} onChange={e => setRet({ ...ret, amount: e.target.value })} /></label>
              <label><span className="form-label">Hours included</span>
                <input className="form-input" inputMode="decimal" value={ret.included_hours} onChange={e => setRet({ ...ret, included_hours: e.target.value })} /></label>
              <label><span className="form-label">Rate for extra hours</span>
                <input className="form-input" inputMode="decimal" value={ret.overage_rate} onChange={e => setRet({ ...ret, overage_rate: e.target.value })} /></label>
              {!data.retainer.active && (
                <label><span className="form-label">First invoice</span>
                  <input type="date" className="form-input" value={ret.start_date} onChange={e => setRet({ ...ret, start_date: e.target.value })} /></label>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-600 mt-2">
              <input type="checkbox" checked={ret.mode === 'send'} onChange={e => setRet({ ...ret, mode: e.target.checked ? 'send' : 'draft' })} />
              Send each invoice to the client straight away (otherwise it waits as a draft for you to check)
            </label>
            <div className="flex gap-2 mt-3">
              <button type="button" className="btn-primary" onClick={saveRetainer} disabled={busy || noClient}>
                {data.retainer.active ? 'Save changes' : 'Start retainer'}
              </button>
              {data.retainer.active && <button type="button" className="btn-danger" onClick={() => setEnding(true)} disabled={busy}>End retainer</button>}
            </div>
            {!data.retainer.active && !ret.start_date && <p className="text-xs text-gray-400 mt-1">Blank first invoice date means the 1st of next month.</p>}
          </div>

          {h?.retainer_months && (
            <div className="border-t border-gray-100 pt-4">
              <h3 className="text-sm font-semibold text-gray-800">Hours against the retainer</h3>
              <ul className="mt-2 space-y-2">
                {h.retainer_months.map((m, i) => {
                  const pct = m.included_hours > 0 ? Math.min(100, (m.used_hours / m.included_hours) * 100) : 0;
                  const over = m.over_hours > 0;
                  const ended = i === 0; // the first row is last month, which is over
                  return (
                    <li key={m.month} className="rounded-lg ring-1 ring-gray-100 px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-medium text-gray-800 w-36">{m.label}</span>
                        <span className="tabular-nums text-gray-700">{hrs(m.used_hours)} of {hrs(m.included_hours)}</span>
                        {m.pending_hours > 0 && <span className="text-xs text-amber-700">{hrs(m.pending_hours)} waiting for approval</span>}
                        {over && <span className="text-xs text-red-700 font-medium">{hrs(m.over_hours)} over · {money(m.overage_amount)}</span>}
                        <span className="ml-auto">
                          {m.billed ? <span className="text-xs text-green-700">Extra hours billed</span>
                            : over && ended ? (
                              <button type="button" className="btn-secondary py-1" onClick={() => billOverage(m)} disabled={busy || noClient || m.pending_hours > 0}
                                title={m.pending_hours > 0 ? 'Decide on the waiting hours first' : undefined}>
                                Bill {hrs(m.over_hours)} extra
                              </button>
                            ) : over ? <span className="text-xs text-gray-400">Bill once the month is over</span> : null}
                        </span>
                      </div>
                      {m.included_hours > 0 && (
                        <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden" role="img" aria-label={`${Math.round(pct)}% of included hours used`}>
                          <div className={`h-full rounded-full ${over ? 'bg-red-500' : pct > 80 ? 'bg-amber-500' : 'bg-blue-600'}`} style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      <ConfirmDialog open={ending} onClose={() => setEnding(false)} onConfirm={endRetainer} danger
        title="End the retainer?" message="No more monthly invoices will be made. Invoices already made stay as they are." />
    </section>
  );
}
