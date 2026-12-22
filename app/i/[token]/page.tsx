'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, AlertCircle, Printer, Loader2 } from 'lucide-react';
import { publicApi } from '@/lib/api';
import QuoteDocument from '@/components/quotes/QuoteDocument';
import { ghs, longDate } from '@/lib/quotes';
import type { PublicInvoice } from '@/lib/receivables';

/** The customer's view of an invoice: what it is for, what they have paid, what is left and how to pay. */
export default function CustomerInvoicePage() {
  const { token } = useParams<{ token: string }>();
  const [inv, setInv] = useState<PublicInvoice | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    publicApi.get(`/invoice-link/${token}`)
      .then(r => { if (live) setInv(r.data.data); })
      .catch(e => { if (live) setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'This link could not be opened.'); });
    return () => { live = false; };
  }, [token]);

  if (error) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-gray-100 p-8 max-w-md text-center">
          <p className="text-lg font-bold text-gray-900 mb-2">Invoice not available</p>
          <p className="text-sm text-gray-500">{error}</p>
        </div>
      </main>
    );
  }
  if (!inv) return <main className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></main>;

  const paid = inv.status === 'paid' || inv.amount_due <= 0.009;
  const late = inv.status === 'overdue';
  const paidRows = inv.payments.length ? [{ label: `Paid${inv.payments.length > 1 ? ` (${inv.payments.length} payments)` : ''}`, value: inv.amount_paid }, { label: 'Balance due', value: inv.amount_due, strong: true }] : [];

  return (
    <main className="min-h-screen bg-gray-50 py-6 sm:py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="no-print space-y-3">
          {inv.status === 'void' ? (
            <div className="bg-gray-100 text-gray-700 rounded-2xl p-4 text-sm">This invoice has been cancelled. Nothing is owed on it.</div>
          ) : paid ? (
            <div className="bg-green-50 border border-green-100 text-green-900 rounded-2xl p-4 text-sm flex items-center gap-2"><CheckCircle2 className="w-5 h-5 flex-shrink-0" />Paid in full. Thank you.</div>
          ) : (
            <div className={`rounded-2xl p-4 sm:p-5 border ${late ? 'bg-red-50 border-red-100 text-red-900' : 'bg-white border-gray-100 text-gray-800'}`}>
              <p className="flex items-center gap-2 font-semibold">{late && <AlertCircle className="w-5 h-5 flex-shrink-0" />}{ghs(inv.amount_due)} {late ? 'was due' : 'is due'} on {longDate(inv.due_date)}</p>
              {inv.how_to_pay && <p className="text-sm mt-2 whitespace-pre-wrap">{inv.how_to_pay}</p>}
              {(inv.business.phone || inv.business.email) && <p className="text-sm mt-2 opacity-80">Questions? {[inv.business.phone, inv.business.email].filter(Boolean).join(' · ')}</p>}
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-100 rounded-2xl p-5 sm:p-8 shadow-sm">
          <QuoteDocument heading="Invoice" number={inv.invoice_number}
            dates={[{ label: 'Date', value: inv.issue_date }, { label: 'Due', value: inv.due_date }]}
            business={inv.business} customer={{ name: inv.customer_name }}
            lines={inv.lines} subtotal={inv.subtotal} tax={inv.tax_amount} total={inv.total} notes={inv.notes} after={paidRows} />
          {inv.payments.length > 0 && (
            <section className="pt-5 text-sm">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-1">Payments received</p>
              <ul className="space-y-0.5">{inv.payments.map((p, i) => <li key={i} className="flex justify-between max-w-xs"><span>{longDate(p.date)}</span><span className="tabular-nums">{ghs(p.amount)}</span></li>)}</ul>
            </section>
          )}
        </div>
        <div className="no-print flex justify-center">
          <button className="btn-secondary" onClick={() => window.print()}><Printer className="w-4 h-4" />Print or save as PDF</button>
        </div>
      </div>
    </main>
  );
}
