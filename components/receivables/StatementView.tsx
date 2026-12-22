import { ghs, longDate } from '@/lib/quotes';
import type { Statement } from '@/lib/receivables';

const short = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** A customer statement laid out for the screen and for paper. */
export default function StatementView({ st }: { st: Statement }) {
  return (
    <div className="quote-print bg-white text-gray-900 text-sm">
      <style>{`@media print {
        body * { visibility: hidden !important; }
        .quote-print, .quote-print * { visibility: visible !important; }
        .quote-print { position: absolute; inset: 0 auto auto 0; width: 100%; padding: 24px; }
      }`}</style>
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <p className="text-lg font-bold">{st.business.name}</p>
          {st.business.address && <p className="text-gray-500 whitespace-pre-line">{st.business.address}</p>}
          <p className="text-gray-500">{[st.business.phone, st.business.email].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="sm:text-right">
          <p className="text-xl font-bold uppercase tracking-tight">Statement</p>
          <p className="text-gray-500">{longDate(st.from)} to {longDate(st.to)}</p>
        </div>
      </header>
      <div className="flex flex-col sm:flex-row justify-between gap-3 py-4">
        <div>
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Account of</p>
          <p className="font-semibold">{st.customer.name}</p>
          {(st.customer.phone || st.customer.email) && <p className="text-gray-500">{[st.customer.phone, st.customer.email].filter(Boolean).join(' · ')}</p>}
        </div>
        <div className="sm:text-right">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Balance</p>
          <p className="text-2xl font-bold tabular-nums">{ghs(st.closing)}</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-gray-200 text-xs text-gray-500 uppercase tracking-wide">
              <th className="text-left py-2 pr-2 font-semibold">Date</th><th className="text-left py-2 px-2 font-semibold">Details</th>
              <th className="text-right py-2 px-2 font-semibold">Charged</th><th className="text-right py-2 px-2 font-semibold">Paid</th><th className="text-right py-2 pl-2 font-semibold">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-gray-100 text-gray-500"><td className="py-2 pr-2 whitespace-nowrap">{short(st.from)}</td><td className="py-2 px-2" colSpan={3}>Balance brought forward</td><td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">{ghs(st.opening)}</td></tr>
            {st.lines.map((l, i) => (
              <tr key={i} className="border-b border-gray-100 align-top">
                <td className="py-2 pr-2 whitespace-nowrap">{short(l.date)}</td>
                <td className="py-2 px-2"><span className="font-medium">{l.ref}</span> <span className="text-gray-500">{l.description}</span></td>
                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{l.debit ? ghs(l.debit) : ''}</td>
                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{l.credit ? ghs(l.credit) : ''}</td>
                <td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">{ghs(l.balance)}</td>
              </tr>
            ))}
            {!st.lines.length && <tr><td colSpan={5} className="py-3 text-gray-400 text-center">Nothing in this period.</td></tr>}
            <tr className="font-bold"><td className="py-2 pr-2" colSpan={4}>Balance</td><td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">{ghs(st.closing)}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-5">
        {st.buckets.map(b => (
          <div key={b.key} className="border border-gray-100 rounded-lg px-3 py-2">
            <p className="text-xs text-gray-500">{b.label}</p>
            <p className="font-semibold tabular-nums">{ghs(st.aging[b.key])}</p>
          </div>
        ))}
      </div>
      {st.open_invoices.length > 0 && (
        <p className="text-xs text-gray-500 mt-4">Unpaid now: {st.open_invoices.map(i => `${i.invoice_number} ${ghs(i.amount_due)}${i.days_late ? ` (${i.days_late} days late)` : ''}`).join(' · ')}</p>
      )}
    </div>
  );
}
