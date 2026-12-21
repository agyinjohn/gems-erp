'use client';
import { useEffect, useState } from 'react';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import api from '@/lib/api';
import { Modal, toast } from '@/components/ui';
import { errorText } from '@/lib/team';
import { ghs } from '@/lib/quotes';
import type { Recurring } from '@/lib/receivables';

interface Customer { id: string; name: string; company?: string; email?: string; phone?: string }
type Line = { description: string; quantity: string; unit_price: string; tax_rate: string };
type Form = {
  name: string; customer_id: string | null; customer_name: string; customer_email: string; customer_phone: string;
  lines: Line[]; frequency: Recurring['frequency']; every: string; start_date: string; ends: 'never' | 'date' | 'count';
  end_date: string; max_count: string; due_days: string; mode: Recurring['mode']; send_by: Recurring['send_by']; notes: string;
};
const EMPTY: Line = { description: '', quantity: '1', unit_price: '', tax_rate: '0' };
const today = () => new Date().toISOString().slice(0, 10);

function blank(): Form {
  return { name: '', customer_id: null, customer_name: '', customer_email: '', customer_phone: '', lines: [{ ...EMPTY }], frequency: 'monthly', every: '1', start_date: today(), ends: 'never', end_date: '', max_count: '', due_days: '14', mode: 'draft', send_by: 'email', notes: '' };
}
function fromProfile(r: Recurring): Form {
  return {
    name: r.name, customer_id: r.customer_id, customer_name: r.customer_name, customer_email: r.customer_email, customer_phone: r.customer_phone,
    lines: r.lines.map(l => ({ description: l.description, quantity: String(l.quantity), unit_price: String(l.unit_price), tax_rate: String(l.tax_rate || 0) })),
    frequency: r.frequency, every: String(r.every), start_date: r.start_date.slice(0, 10),
    ends: r.end_date ? 'date' : r.max_count ? 'count' : 'never', end_date: r.end_date?.slice(0, 10) || '', max_count: r.max_count ? String(r.max_count) : '',
    due_days: String(r.due_days), mode: r.mode, send_by: r.send_by, notes: r.notes,
  };
}
const lineTotal = (l: Line) => (parseFloat(l.quantity) || 0) * (parseFloat(l.unit_price) || 0) * (1 + (parseFloat(l.tax_rate) || 0) / 100);

/** Set up or change a recurring invoice. */
export default function RecurringEditor({ editing, onClose, onSaved }: { editing: Recurring | 'new' | null; onClose: () => void; onSaved: (r: Recurring) => void }) {
  const [form, setForm] = useState<Form>(blank());
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Customer[]>([]);
  const [shownFor, setShownFor] = useState<Recurring | 'new' | null>(null);
  if (editing !== shownFor) {
    setShownFor(editing); setQ(''); setHits([]);
    if (editing) setForm(editing === 'new' ? blank() : fromProfile(editing));
  }

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    const t = setTimeout(() => { api.get('/customers', { params: { search: s, limit: 6 } }).then(r => setHits(r.data.data || [])).catch(() => setHits([])); }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  const setLine = (i: number, patch: Partial<Line>) => setForm(f => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const total = form.lines.reduce((s, l) => s + lineTotal(l), 0);
  const isNew = editing === 'new';
  const started = !isNew && (editing as Recurring | null)?.count ? true : false;

  const save = async () => {
    const lines = form.lines.filter(l => l.description.trim() || l.unit_price);
    const payload = {
      name: form.name, customer_id: form.customer_id, customer_name: form.customer_name, customer_email: form.customer_email, customer_phone: form.customer_phone,
      lines: lines.map(l => ({ description: l.description, quantity: parseFloat(l.quantity) || 0, unit_price: parseFloat(l.unit_price) || 0, tax_rate: parseFloat(l.tax_rate) || 0 })),
      frequency: form.frequency, every: parseInt(form.every, 10) || 1, ...(started ? {} : { start_date: form.start_date }),
      end_date: form.ends === 'date' ? form.end_date : null, max_count: form.ends === 'count' ? parseInt(form.max_count, 10) || null : null,
      due_days: parseInt(form.due_days, 10) || 0, mode: form.mode, send_by: form.send_by, notes: form.notes,
    };
    setSaving(true);
    try {
      const r = isNew ? await api.post('/recurring-invoices', payload) : await api.put(`/recurring-invoices/${(editing as Recurring).id}`, payload);
      toast.success(isNew ? 'Recurring invoice set up' : 'Saved. Invoices from now on use the new details.');
      onSaved(r.data.data);
    } catch (e) { toast.error(errorText(e, 'Could not save')); }
    finally { setSaving(false); }
  };

  return (
    <Modal open={!!editing} onClose={onClose} title={isNew ? 'New recurring invoice' : 'Edit recurring invoice'} size="xl">
      <div className="space-y-5">
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div><label className="form-label" htmlFor="r-name">Name (for you)</label><input id="r-name" className="form-input" placeholder="e.g. Shop rent, Monthly retainer" value={form.name} onChange={e => set('name', e.target.value)} maxLength={120} /></div>
            <div className="relative">
              <label className="form-label" htmlFor="r-customer">Customer *</label>
              <input id="r-customer" className="form-input" value={form.customer_name} placeholder="Type to search your customers"
                onChange={e => { set('customer_name', e.target.value); set('customer_id', null); setQ(e.target.value); if (e.target.value.trim().length < 2) setHits([]); }} />
              {hits.length > 0 && q && (
                <ul className="absolute z-20 mt-1 w-full bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden">
                  {hits.map(c => (
                    <li key={c.id}><button type="button" className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm"
                      onClick={() => { setForm(f => ({ ...f, customer_id: c.id, customer_name: c.company || c.name, customer_email: c.email || '', customer_phone: c.phone || '' })); setQ(''); setHits([]); }}>
                      {c.company || c.name}{c.phone && <span className="text-xs text-gray-400"> · {c.phone}</span>}
                    </button></li>
                  ))}
                </ul>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="form-label" htmlFor="r-email">Email</label><input id="r-email" type="email" className="form-input" value={form.customer_email} onChange={e => set('customer_email', e.target.value)} /></div>
              <div><label className="form-label" htmlFor="r-phone">Phone</label><input id="r-phone" className="form-input" value={form.customer_phone} onChange={e => set('customer_phone', e.target.value)} /></div>
            </div>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="form-label" htmlFor="r-every">Every</label><input id="r-every" type="number" min={1} max={12} className="form-input" value={form.every} onChange={e => set('every', e.target.value)} /></div>
              <div><label className="form-label" htmlFor="r-freq">&nbsp;</label>
                <select id="r-freq" aria-label="How often" className="form-input" value={form.frequency} onChange={e => set('frequency', e.target.value as Form['frequency'])}>
                  <option value="weekly">week(s)</option><option value="monthly">month(s)</option><option value="quarterly">quarter(s)</option><option value="yearly">year(s)</option>
                </select></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="form-label" htmlFor="r-start">First invoice</label><input id="r-start" type="date" className="form-input" min={started ? undefined : today()} disabled={started} value={form.start_date} onChange={e => set('start_date', e.target.value)} /></div>
              <div><label className="form-label" htmlFor="r-due">Payment due after</label>
                <div className="flex items-center gap-2"><input id="r-due" type="number" min={0} max={365} className="form-input" value={form.due_days} onChange={e => set('due_days', e.target.value)} /><span className="text-sm text-gray-500">days</span></div></div>
            </div>
            <div>
              <label className="form-label" htmlFor="r-ends">Ends</label>
              <div className="flex gap-2">
                <select id="r-ends" className="form-input" value={form.ends} onChange={e => set('ends', e.target.value as Form['ends'])}>
                  <option value="never">Never</option><option value="date">On a date</option><option value="count">After a number of invoices</option>
                </select>
                {form.ends === 'date' && <input type="date" aria-label="End date" className="form-input" min={form.start_date} value={form.end_date} onChange={e => set('end_date', e.target.value)} />}
                {form.ends === 'count' && <input type="number" aria-label="Number of invoices" min={1} className="form-input w-28" value={form.max_count} onChange={e => set('max_count', e.target.value)} />}
              </div>
            </div>
          </div>
        </div>

        <div>
          <p className="form-label">What to invoice</p>
          <div className="space-y-2">
            {form.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <input className="form-input col-span-12 md:col-span-5" placeholder="Description" aria-label={`Line ${i + 1} description`} value={l.description} onChange={e => setLine(i, { description: e.target.value })} />
                <input type="number" min="0" step="any" className="form-input col-span-3 md:col-span-1 text-right" aria-label={`Line ${i + 1} quantity`} value={l.quantity} onChange={e => setLine(i, { quantity: e.target.value })} />
                <input type="number" min="0" step="any" className="form-input col-span-4 md:col-span-2 text-right" aria-label={`Line ${i + 1} price`} placeholder="Price" value={l.unit_price} onChange={e => setLine(i, { unit_price: e.target.value })} />
                <div className="col-span-3 md:col-span-2 flex items-center gap-1"><input type="number" min="0" max="100" step="any" className="form-input text-right" aria-label={`Line ${i + 1} tax percent`} value={l.tax_rate} onChange={e => setLine(i, { tax_rate: e.target.value })} /><span className="text-xs text-gray-400">%</span></div>
                <div className="col-span-2 md:col-span-2 flex items-center justify-end gap-1">
                  <span className="text-sm tabular-nums hidden md:inline">{ghs(lineTotal(l))}</span>
                  <button type="button" className="p-1.5 rounded text-gray-400 hover:text-red-500 disabled:opacity-30" aria-label={`Remove line ${i + 1}`} disabled={form.lines.length === 1} onClick={() => setForm(f => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))}><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between mt-2">
            <button type="button" className="btn-secondary text-sm" onClick={() => setForm(f => ({ ...f, lines: [...f.lines, { ...EMPTY }] }))}><Plus className="w-4 h-4" />Add line</button>
            <p className="text-sm font-bold">Each invoice: <span className="tabular-nums">{ghs(total)}</span></p>
          </div>
        </div>

        <fieldset className="border border-gray-100 rounded-xl p-4 space-y-3">
          <legend className="text-sm font-semibold px-1">When each one is made</legend>
          <label className="flex items-start gap-2 text-sm"><input type="radio" name="mode" className="mt-1" checked={form.mode === 'draft'} onChange={() => set('mode', 'draft')} />
            <span><span className="font-medium">Make a draft for me to check and send</span><span className="block text-gray-500 text-xs">You are told when it is ready.</span></span></label>
          <label className="flex items-start gap-2 text-sm"><input type="radio" name="mode" className="mt-1" checked={form.mode === 'send'} onChange={() => set('mode', 'send')} />
            <span><span className="font-medium">Send it straight away</span><span className="block text-gray-500 text-xs">It is posted to the books as owed, and the customer gets a link to it.</span></span></label>
          {form.mode === 'send' && (
            <div className="flex items-center gap-2 pl-6 text-sm"><span className="text-gray-500">Tell the customer by</span>
              <select className="form-input w-auto" aria-label="Tell the customer by" value={form.send_by} onChange={e => set('send_by', e.target.value as Form['send_by'])}>
                <option value="email">email</option><option value="sms">text</option><option value="none">nothing (I will tell them)</option>
              </select></div>
          )}
        </fieldset>

        <div><label className="form-label" htmlFor="r-notes">Note on each invoice</label><textarea id="r-notes" className="form-input" rows={2} maxLength={2000} value={form.notes} onChange={e => set('notes', e.target.value)} /></div>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}{isNew ? 'Set up' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
}
