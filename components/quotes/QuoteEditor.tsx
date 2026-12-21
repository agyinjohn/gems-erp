'use client';
import { useEffect, useState } from 'react';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import api from '@/lib/api';
import { Modal, toast } from '@/components/ui';
import { errorText } from '@/lib/team';
import { ghs, type Quote } from '@/lib/quotes';

interface Customer { id: string; name: string; company?: string; email?: string; phone?: string }
interface Product { id: string; name: string; price: number; sku?: string }
interface TaxRate { id: string; name: string; rate: number; is_active?: boolean }
type Line = { description: string; quantity: string; unit_price: string; tax_rate: string; product_id: string | null };

const EMPTY: Line = { description: '', quantity: '1', unit_price: '', tax_rate: '0', product_id: null };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (days: number) => iso(new Date(Date.now() + days * 86400000));

type Form = {
  kind: 'quote' | 'proforma'; customer_id: string | null; customer_name: string; customer_email: string; customer_phone: string;
  issue_date: string; valid_until: string; lines: Line[]; notes: string; terms: string;
};

function blank(terms: string): Form {
  return { kind: 'quote', customer_id: null, customer_name: '', customer_email: '', customer_phone: '', issue_date: iso(new Date()), valid_until: plus(30), lines: [{ ...EMPTY }], notes: '', terms };
}
function fromQuote(q: Quote): Form {
  return {
    kind: q.kind, customer_id: q.customer_id, customer_name: q.customer_name, customer_email: q.customer_email, customer_phone: q.customer_phone,
    issue_date: q.issue_date.slice(0, 10), valid_until: q.valid_until.slice(0, 10),
    lines: q.lines.map(l => ({ description: l.description, quantity: String(l.quantity), unit_price: String(l.unit_price), tax_rate: String(l.tax_rate || 0), product_id: l.product_id || null })),
    notes: q.notes, terms: q.terms,
  };
}

const lineTotal = (l: Line) => {
  const net = (parseFloat(l.quantity) || 0) * (parseFloat(l.unit_price) || 0);
  return net * (1 + (parseFloat(l.tax_rate) || 0) / 100);
};

/** Write a new quote (`editing` = 'new', with the last terms used) or change one. */
export default function QuoteEditor({ editing, lastTerms, onClose, onSaved }: {
  editing: Quote | 'new' | null; lastTerms: string; onClose: () => void; onSaved: (q: Quote) => void;
}) {
  const [form, setForm] = useState<Form>(blank(''));
  const [saving, setSaving] = useState(false);
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [custQuery, setCustQuery] = useState('');
  const [custHits, setCustHits] = useState<Customer[]>([]);
  const [prodFor, setProdFor] = useState<number | null>(null);
  const [prodHits, setProdHits] = useState<Product[]>([]);

  const [shownFor, setShownFor] = useState<Quote | 'new' | null>(null);
  if (editing !== shownFor) {
    setShownFor(editing);
    setCustQuery(''); setCustHits([]); setProdFor(null);
    if (editing) setForm(editing === 'new' ? blank(lastTerms) : fromQuote(editing));
  }

  useEffect(() => {
    if (!editing) return;
    api.get('/tax-rates').then(r => setRates((r.data.data || []).filter((t: TaxRate) => t.is_active !== false))).catch(() => {});
  }, [editing]);

  // Customers and products as the person types.
  useEffect(() => {
    const q = custQuery.trim();
    if (q.length < 2) return;
    const t = setTimeout(() => {
      api.get('/customers', { params: { search: q, limit: 6 } }).then(r => setCustHits(r.data.data || [])).catch(() => setCustHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [custQuery]);
  const prodQuery = prodFor === null ? '' : form.lines[prodFor]?.description.trim() || '';
  useEffect(() => {
    if (prodQuery.length < 2) return;
    const t = setTimeout(() => {
      api.get('/products', { params: { search: prodQuery, limit: 6, is_active: true } }).then(r => setProdHits(r.data.data || [])).catch(() => setProdHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [prodQuery]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  const setLine = (i: number, patch: Partial<Line>) => setForm(f => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const pickCustomer = (c: Customer) => {
    setForm(f => ({ ...f, customer_id: c.id, customer_name: c.company || c.name, customer_email: c.email || '', customer_phone: c.phone || '' }));
    setCustQuery(''); setCustHits([]);
  };
  const pickProduct = (i: number, p: Product) => { setLine(i, { description: p.name, unit_price: String(p.price ?? ''), product_id: p.id }); setProdFor(null); setProdHits([]); };

  const subtotal = form.lines.reduce((s, l) => s + (parseFloat(l.quantity) || 0) * (parseFloat(l.unit_price) || 0), 0);
  const total = form.lines.reduce((s, l) => s + lineTotal(l), 0);

  const save = async () => {
    if (!form.customer_name.trim()) { toast.error('Who is the quote for?'); return; }
    const lines = form.lines.filter(l => l.description.trim() || l.unit_price);
    if (!lines.length) { toast.error('Add at least one line.'); return; }
    const payload = {
      ...form,
      lines: lines.map(l => ({ description: l.description, quantity: parseFloat(l.quantity) || 0, unit_price: parseFloat(l.unit_price) || 0, tax_rate: parseFloat(l.tax_rate) || 0, product_id: l.product_id })),
    };
    setSaving(true);
    try {
      const r = editing === 'new' ? await api.post('/quotes', payload) : await api.put(`/quotes/${(editing as Quote).id}`, payload);
      toast.success(editing === 'new' ? `${r.data.data.quote_number} saved as a draft` : 'Quote saved');
      onSaved(r.data.data);
    } catch (e) { toast.error(errorText(e, 'Could not save the quote')); }
    finally { setSaving(false); }
  };

  const isNew = editing === 'new';
  const rateOptions = [...new Map([[0, 'No tax'], ...rates.map(r => [r.rate, `${r.name} (${r.rate}%)`] as [number, string])]).entries()];

  return (
    <Modal open={!!editing} onClose={onClose} title={isNew ? 'New quote' : `Edit ${(editing as Quote | null)?.quote_number || ''}`} size="xl">
      <div className="space-y-5">
        {isNew && (
          <div className="flex gap-2">
            {(['quote', 'proforma'] as const).map(k => (
              <button key={k} type="button" onClick={() => set('kind', k)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${form.kind === k ? 'bg-[#0D3B6E] text-white border-[#0D3B6E]' : 'border-gray-200 text-gray-600'}`}>
                {k === 'quote' ? 'Quotation' : 'Proforma invoice'}
              </button>
            ))}
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div className="relative">
              <label className="form-label" htmlFor="q-customer">Customer *</label>
              <input id="q-customer" className="form-input" value={form.customer_name} placeholder="Type a name to search your customers"
                onChange={e => { set('customer_name', e.target.value); set('customer_id', null); setCustQuery(e.target.value); if (e.target.value.trim().length < 2) setCustHits([]); }} />
              {custHits.length > 0 && custQuery && (
                <ul className="absolute z-20 mt-1 w-full bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden">
                  {custHits.map(c => (
                    <li key={c.id}><button type="button" className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm" onClick={() => pickCustomer(c)}>
                      {c.company || c.name}{c.company && <span className="text-gray-400"> · {c.name}</span>}{c.phone && <span className="text-xs text-gray-400"> · {c.phone}</span>}
                    </button></li>
                  ))}
                </ul>
              )}
              {form.customer_id && <p className="text-xs text-green-700 mt-1">Linked to the customer record.</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="form-label" htmlFor="q-email">Email</label><input id="q-email" type="email" className="form-input" value={form.customer_email} onChange={e => set('customer_email', e.target.value)} /></div>
              <div><label className="form-label" htmlFor="q-phone">Phone</label><input id="q-phone" className="form-input" value={form.customer_phone} onChange={e => set('customer_phone', e.target.value)} /></div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 content-start">
            <div><label className="form-label" htmlFor="q-issue">Date</label><input id="q-issue" type="date" className="form-input" value={form.issue_date} onChange={e => set('issue_date', e.target.value)} /></div>
            <div><label className="form-label" htmlFor="q-valid">Valid until</label><input id="q-valid" type="date" className="form-input" min={form.issue_date} value={form.valid_until} onChange={e => set('valid_until', e.target.value)} /></div>
            <div className="col-span-2 flex gap-1.5 flex-wrap">
              {[7, 14, 30, 60].map(d => (
                <button key={d} type="button" className="text-xs px-2.5 py-1 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50"
                  onClick={() => set('valid_until', iso(new Date(new Date(form.issue_date).getTime() + d * 86400000)))}>{d} days</button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="hidden md:grid grid-cols-12 gap-2 text-xs font-semibold text-gray-500 uppercase tracking-wide px-1 mb-1">
            <span className="col-span-5">Item</span><span className="col-span-1 text-right">Qty</span><span className="col-span-2 text-right">Price</span><span className="col-span-2">Tax</span><span className="col-span-2 text-right">Amount</span>
          </div>
          <div className="space-y-2">
            {form.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-start bg-gray-50 md:bg-transparent rounded-lg p-2 md:p-0">
                <div className="col-span-12 md:col-span-5 relative">
                  <input className="form-input" placeholder="Description, or search products" aria-label={`Line ${i + 1} description`} value={l.description}
                    onFocus={() => setProdFor(i)} onBlur={() => setTimeout(() => setProdFor(p => (p === i ? null : p)), 150)}
                    onChange={e => { setLine(i, { description: e.target.value, product_id: null }); setProdFor(i); if (e.target.value.trim().length < 2) setProdHits([]); }} />
                  {prodFor === i && prodHits.length > 0 && l.description.trim().length >= 2 && (
                    <ul className="absolute z-20 mt-1 w-full bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden">
                      {prodHits.map(p => (
                        <li key={p.id}><button type="button" className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm flex justify-between gap-2" onMouseDown={e => e.preventDefault()} onClick={() => pickProduct(i, p)}>
                          <span className="truncate">{p.name}</span><span className="text-gray-400 flex-shrink-0">{ghs(p.price)}</span>
                        </button></li>
                      ))}
                    </ul>
                  )}
                </div>
                <input type="number" min="0" step="any" className="form-input col-span-3 md:col-span-1 text-right" aria-label={`Line ${i + 1} quantity`} value={l.quantity} onChange={e => setLine(i, { quantity: e.target.value })} />
                <input type="number" min="0" step="any" className="form-input col-span-4 md:col-span-2 text-right" aria-label={`Line ${i + 1} price`} placeholder="0.00" value={l.unit_price} onChange={e => setLine(i, { unit_price: e.target.value })} />
                <select className="form-input col-span-5 md:col-span-2" aria-label={`Line ${i + 1} tax`} value={l.tax_rate} onChange={e => setLine(i, { tax_rate: e.target.value })}>
                  {rateOptions.map(([rate, label]) => <option key={rate} value={String(rate)}>{label}</option>)}
                  {!rateOptions.some(([rate]) => String(rate) === l.tax_rate) && <option value={l.tax_rate}>{l.tax_rate}%</option>}
                </select>
                <div className="col-span-12 md:col-span-2 flex items-center justify-end gap-1">
                  <span className="text-sm font-medium tabular-nums">{ghs(lineTotal(l))}</span>
                  <button type="button" className="p-1.5 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 disabled:opacity-30" aria-label={`Remove line ${i + 1}`}
                    disabled={form.lines.length === 1} onClick={() => setForm(f => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))}><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3 mt-3">
            <button type="button" className="btn-secondary text-sm" onClick={() => setForm(f => ({ ...f, lines: [...f.lines, { ...EMPTY }] }))}><Plus className="w-4 h-4" />Add line</button>
            <dl className="text-sm min-w-[220px] space-y-1">
              <div className="flex justify-between text-gray-500"><dt>Subtotal</dt><dd className="tabular-nums">{ghs(subtotal)}</dd></div>
              <div className="flex justify-between text-gray-500"><dt>Tax</dt><dd className="tabular-nums">{ghs(total - subtotal)}</dd></div>
              <div className="flex justify-between font-bold border-t border-gray-200 pt-1"><dt>Total</dt><dd className="tabular-nums">{ghs(total)}</dd></div>
            </dl>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-3">
          <div><label className="form-label" htmlFor="q-notes">Notes for the customer</label><textarea id="q-notes" className="form-input" rows={3} maxLength={2000} value={form.notes} onChange={e => set('notes', e.target.value)} /></div>
          <div><label className="form-label" htmlFor="q-terms">Terms</label><textarea id="q-terms" className="form-input" rows={3} maxLength={4000} value={form.terms} onChange={e => set('terms', e.target.value)} placeholder="e.g. 50% deposit on acceptance, balance on delivery." /></div>
        </div>

        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}{isNew ? 'Save draft' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
}
