import { ghs, longDate, type QuoteLine } from '@/lib/quotes';

interface Props {
  /** "Quotation", "Invoice"… */
  heading: string; number: string;
  dates: { label: string; value: string }[];
  business: { name: string; logo?: string | null; phone?: string; email?: string; address?: string };
  customer: { name: string; email?: string; phone?: string };
  lines: QuoteLine[]; subtotal: number; tax: number; total: number; notes?: string; terms?: string;
  /** Rows under the total, e.g. what has been paid and what is left. */
  after?: { label: string; value: number; strong?: boolean }[];
}

/**
 * A quote laid out as a document, for the screen and for paper. Everything
 * outside a `.quote-print` block is hidden when printing.
 */
export default function QuoteDocument(p: Props) {
  const anyTax = p.lines.some(l => l.tax_rate > 0);
  return (
    <div className="quote-print bg-white text-gray-900 text-sm">
      <style>{`@media print {
        body * { visibility: hidden !important; }
        .quote-print, .quote-print * { visibility: visible !important; }
        .quote-print { position: absolute; inset: 0 auto auto 0; width: 100%; padding: 24px; }
        .no-print { display: none !important; }
      }`}</style>
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-gray-200">
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the business's own logo, any host */}
          {p.business.logo && <img src={p.business.logo} alt="" className="w-14 h-14 object-contain rounded" />}
          <div>
            <p className="text-lg font-bold">{p.business.name}</p>
            {p.business.address && <p className="text-gray-500 whitespace-pre-line">{p.business.address}</p>}
            <p className="text-gray-500">{[p.business.phone, p.business.email].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="sm:text-right">
          <p className="text-xl font-bold tracking-tight uppercase">{p.heading}</p>
          <p className="font-semibold">{p.number}</p>
          {p.dates.map(d => <p key={d.label} className="text-gray-500">{d.label}: {longDate(d.value)}</p>)}
        </div>
      </header>

      <section className="py-4">
        <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Prepared for</p>
        <p className="font-semibold">{p.customer.name}</p>
        {(p.customer.email || p.customer.phone) && <p className="text-gray-500">{[p.customer.phone, p.customer.email].filter(Boolean).join(' · ')}</p>}
      </section>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-gray-200 text-xs text-gray-500 uppercase tracking-wide">
              <th className="text-left py-2 pr-2 font-semibold">Item</th>
              <th className="text-right py-2 px-2 font-semibold">Qty</th>
              <th className="text-right py-2 px-2 font-semibold">Price</th>
              {anyTax && <th className="text-right py-2 px-2 font-semibold">Tax</th>}
              <th className="text-right py-2 pl-2 font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {p.lines.map((l, i) => (
              <tr key={i} className="border-b border-gray-100 align-top">
                <td className="py-2 pr-2 whitespace-pre-wrap break-words">{l.description}</td>
                <td className="py-2 px-2 text-right tabular-nums">{l.quantity}</td>
                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{ghs(l.unit_price)}</td>
                {anyTax && <td className="py-2 px-2 text-right tabular-nums">{l.tax_rate ? `${l.tax_rate}%` : '—'}</td>}
                <td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap font-medium">{ghs(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end pt-3">
        <dl className="w-full max-w-xs space-y-1">
          <div className="flex justify-between text-gray-500"><dt>Subtotal</dt><dd className="tabular-nums">{ghs(p.subtotal)}</dd></div>
          {p.tax > 0 && <div className="flex justify-between text-gray-500"><dt>Tax</dt><dd className="tabular-nums">{ghs(p.tax)}</dd></div>}
          <div className="flex justify-between font-bold text-base border-t border-gray-200 pt-2"><dt>Total</dt><dd className="tabular-nums">{ghs(p.total)}</dd></div>
          {p.after?.map(r => (
            <div key={r.label} className={`flex justify-between ${r.strong ? 'font-bold text-base border-t border-gray-200 pt-2' : 'text-gray-500'}`}><dt>{r.label}</dt><dd className="tabular-nums">{ghs(r.value)}</dd></div>
          ))}
        </dl>
      </div>

      {p.notes && <section className="pt-5"><p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-1">Notes</p><p className="whitespace-pre-wrap">{p.notes}</p></section>}
      {p.terms && <section className="pt-4"><p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-1">Terms</p><p className="whitespace-pre-wrap text-gray-600">{p.terms}</p></section>}
    </div>
  );
}
