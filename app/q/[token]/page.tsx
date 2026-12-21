'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, XCircle, Printer, Loader2, Clock } from 'lucide-react';
import { publicApi } from '@/lib/api';
import QuoteDocument from '@/components/quotes/QuoteDocument';
import { kindName, longDate, type PublicQuote } from '@/lib/quotes';

const errorOf = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/** The customer's own view of a quote: read it, print it, accept or decline it. */
export default function CustomerQuotePage() {
  const { token } = useParams<{ token: string }>();
  const [quote, setQuote] = useState<PublicQuote | null>(null);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<'accepted' | 'declined' | null>(null);
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let live = true;
    publicApi.get(`/quote-link/${token}`)
      .then(r => { if (live) setQuote(r.data.data); })
      .catch(e => { if (live) setError(errorOf(e, 'This link could not be opened.')); });
    return () => { live = false; };
  }, [token]);

  const respond = async () => {
    if (!answer) return;
    if (!name.trim()) { setFormError('Please type your name.'); return; }
    setSaving(true); setFormError('');
    try {
      const r = await publicApi.post(`/quote-link/${token}/respond`, { decision: answer, name, reason });
      setQuote(r.data.data); setAnswer(null);
    } catch (e) { setFormError(errorOf(e, 'Your answer could not be sent. Please try again.')); }
    finally { setSaving(false); }
  };

  if (error) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-gray-100 p-8 max-w-md text-center">
          <p className="text-lg font-bold text-gray-900 mb-2">Quote not available</p>
          <p className="text-sm text-gray-500">{error}</p>
        </div>
      </main>
    );
  }
  if (!quote) return <main className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></main>;

  const what = kindName(quote.kind).toLowerCase();
  const done = quote.status === 'accepted' || quote.status === 'converted';

  return (
    <main className="min-h-screen bg-gray-50 py-6 sm:py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="no-print">
          {quote.status === 'sent' && (
            <div className="bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3">
              <p className="text-sm text-gray-700 flex-1">
                {quote.business.name} has sent you this {what}. It is valid until <strong>{longDate(quote.valid_until)}</strong>.
              </p>
              <div className="flex gap-2">
                <button className="btn-primary bg-green-700 hover:bg-green-800" onClick={() => { setAnswer('accepted'); setFormError(''); }}><CheckCircle2 className="w-4 h-4" />Accept</button>
                <button className="btn-secondary" onClick={() => { setAnswer('declined'); setFormError(''); }}><XCircle className="w-4 h-4" />Decline</button>
              </div>
            </div>
          )}
          {done && (
            <div className="bg-green-50 border border-green-100 text-green-900 rounded-2xl p-4 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
              <span>Accepted{quote.decided_by_name ? ` by ${quote.decided_by_name}` : ''}{quote.decided_at ? ` on ${longDate(quote.decided_at)}` : ''}. {quote.business.name} will be in touch.</span>
            </div>
          )}
          {quote.status === 'declined' && (
            <div className="bg-gray-100 text-gray-700 rounded-2xl p-4 text-sm flex items-center gap-2"><XCircle className="w-5 h-5 flex-shrink-0" />You declined this {what}. Thank you for letting us know.</div>
          )}
          {quote.status === 'expired' && (
            <div className="bg-amber-50 border border-amber-100 text-amber-900 rounded-2xl p-4 text-sm flex items-center gap-2"><Clock className="w-5 h-5 flex-shrink-0" />This {what} ran out on {longDate(quote.valid_until)}. Please contact {quote.business.name} for a new one.</div>
          )}

          {answer && (
            <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 mt-3 space-y-3">
              <p className="font-semibold text-gray-900">{answer === 'accepted' ? `Accept this ${what}` : `Decline this ${what}`}</p>
              <div>
                <label className="form-label" htmlFor="your-name">Your name</label>
                <input id="your-name" className="form-input" maxLength={120} value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
              </div>
              {answer === 'declined' && (
                <div>
                  <label className="form-label" htmlFor="why">Anything we should know? (optional)</label>
                  <textarea id="why" className="form-input" rows={2} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} />
                </div>
              )}
              {formError && <p className="text-sm text-red-600" role="alert">{formError}</p>}
              <div className="flex gap-2 justify-end">
                <button className="btn-secondary" onClick={() => setAnswer(null)}>Cancel</button>
                <button className="btn-primary" disabled={saving} onClick={respond}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}{answer === 'accepted' ? 'Confirm acceptance' : 'Send'}</button>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-100 rounded-2xl p-5 sm:p-8 shadow-sm">
          <QuoteDocument heading={kindName(quote.kind)} number={quote.quote_number} dates={[{ label: 'Date', value: quote.issue_date }, { label: 'Valid until', value: quote.valid_until }]}
            business={quote.business} customer={{ name: quote.customer_name }}
            lines={quote.lines} subtotal={quote.subtotal} tax={quote.tax_amount} total={quote.total} notes={quote.notes} terms={quote.terms} />
        </div>
        <div className="no-print flex justify-center">
          <button className="btn-secondary" onClick={() => window.print()}><Printer className="w-4 h-4" />Print or save as PDF</button>
        </div>
      </div>
    </main>
  );
}
