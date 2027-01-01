'use client';
import { useEffect, useState } from 'react';
import { CalendarClock, ScanBarcode, Search, Trash2, Route, ShieldCheck, ShieldOff, Loader2, Pencil } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Modal, EmptyState, Spinner, toast } from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/team';

interface Batch {
  id: string; product_id: string; product_name: string; sku: string; unit: string; branch_name: string;
  batch_number: string; expiry_date: string | null; received_qty: number; remaining_qty: number;
  cost_price: number | null; value: number | null; supplier_name: string; reference: string; received_at: string;
  days_left: number | null; status: 'expired' | 'critical' | 'warning' | 'ok';
}
interface Summary { batches: number; expired: number; expired_value: number; expiring: number; expiring_value: number }
interface TraceRow { at: string; type: string; reference: string; notes: string; qty: number; order_number: string; customer_name: string; customer_phone: string; channel: string }
interface Unit {
  id: string; serial: string; status: 'in_stock' | 'sold' | 'written_off'; product_name: string; sku: string; branch_name: string;
  received_at: string; received_ref: string; order_number: string; customer_name: string; customer_phone: string;
  sold_at: string | null; warranty_until: string | null; warranty: 'active' | 'expired' | 'none' | null;
  history: { at: string; event: string; note: string; ref: string; by_name: string }[];
}

const ghs = (n: number) => `GH₵ ${n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const WINDOWS = [
  { key: 'expired', label: 'Expired', within: 0 },
  { key: '30', label: 'Within 30 days', within: 30 },
  { key: '90', label: 'Within 90 days', within: 90 },
  { key: 'all', label: 'All with stock', within: undefined },
] as const;
type WindowKey = typeof WINDOWS[number]['key'];
const STATUS_STYLE: Record<Batch['status'], string> = {
  expired: 'bg-red-100 text-red-700', critical: 'bg-orange-100 text-orange-700', warning: 'bg-yellow-100 text-yellow-800', ok: 'bg-gray-100 text-gray-600',
};
const left = (b: Batch) => (b.days_left === null ? 'No expiry' : b.days_left < 0 ? `Expired ${-b.days_left}d ago` : b.days_left === 0 ? 'Expires today' : `${b.days_left} days left`);
const EVENT_LABEL: Record<string, string> = {
  received: 'Received', sold: 'Sold', returned: 'Returned', transferred: 'Transferred', warranty_claim: 'Warranty claim',
  repaired: 'Repaired', replaced: 'Replaced', note: 'Note', written_off: 'Written off',
};
const UNIT_STATUS: Record<Unit['status'], string> = { in_stock: 'In stock', sold: 'Sold', written_off: 'Written off' };
const REASONS = ['Expired', 'Damaged', 'Recalled by supplier'];

export default function BatchesPage() {
  const { user } = useAuth();
  const role = user?.role || '';
  const seesBatches = role !== 'sales_staff';
  const canWriteOff = ['business_owner', 'branch_manager', 'warehouse_staff'].includes(role);
  const [tab, setTab] = useState<'expiry' | 'serials'>('expiry');
  const shownTab = seesBatches ? tab : 'serials';

  return (
    <AppLayout title="Batches & serials" subtitle="What expires when, and every unit by its serial number">
      {seesBatches && (
        <div className="flex gap-1 border-b border-gray-200 mb-5" role="tablist">
          {([['expiry', 'Batches & expiry', CalendarClock], ['serials', 'Serial numbers', ScanBarcode]] as const).map(([key, label, Icon]) => (
            <button key={key} role="tab" aria-selected={shownTab === key} onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px ${shownTab === key ? 'border-[#0D3B6E] text-[#0D3B6E]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
              <Icon className="w-4 h-4" />{label}
            </button>
          ))}
        </div>
      )}
      {shownTab === 'expiry' ? <Expiry canWriteOff={canWriteOff} /> : <Serials canEdit={canWriteOff} />}
    </AppLayout>
  );
}

// ── Batches & expiry ─────────────────────────────────────────────────────────

function Expiry({ canWriteOff }: { canWriteOff: boolean }) {
  const [win, setWin] = useState<WindowKey>('30');
  const [rows, setRows] = useState<Batch[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [reload, setReload] = useState(0);
  const [writing, setWriting] = useState<Batch | null>(null);
  const [tracing, setTracing] = useState<Batch | null>(null);
  const [editing, setEditing] = useState<Batch | null>(null);

  useEffect(() => {
    let live = true;
    const w = WINDOWS.find(x => x.key === win)!;
    const q = w.within === undefined ? '' : `?within=${w.within}`;
    api.get(`/inventory/batches${q}`).then(r => {
      if (!live) return;
      const data: Batch[] = r.data.data;
      setRows(win === 'expired' ? data.filter(b => b.status === 'expired') : data);
      setSummary(r.data.summary);
    }).catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not load batches')); } });
    return () => { live = false; };
  }, [win, reload]);

  return (
    <div className="space-y-5">
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Tile label="Expired, still on the shelf" value={String(summary.expired)} note={summary.expired ? `${ghs(summary.expired_value)} at cost` : 'Nothing expired'} tone={summary.expired ? 'bad' : 'plain'} />
          <Tile label="Expiring soon" value={String(summary.expiring)} note={summary.expiring ? `${ghs(summary.expiring_value)} at cost, in this list` : 'Nothing in this window'} tone={summary.expiring ? 'warn' : 'plain'} />
          <Tile label="Batches listed" value={String(summary.batches)} note="With stock left" tone="plain" />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {WINDOWS.map(w => (
          <button key={w.key} onClick={() => { setWin(w.key); setRows(null); }}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${win === w.key ? 'bg-[#0D3B6E] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {w.label}
          </button>
        ))}
      </div>

      {rows === null ? <Spinner /> : rows.length === 0 ? (
        <EmptyState icon={<CalendarClock className="w-10 h-10 text-gray-300" />} message={win === 'expired' ? 'Nothing expired on the shelf' : 'No batches here'}
          description="Batches come from stock received with an expiry date or batch number: on a purchase order, or when adding stock." />
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm hidden md:table">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
              <tr>{['Product', 'Batch', 'Left', 'Expiry', '', ''].map((h, i) => <th key={i} className="px-4 py-3 text-left font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.map(b => (
                <tr key={b.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-800">{b.product_name}</div>
                    <div className="text-xs text-gray-400">{[b.sku, b.branch_name].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-mono text-xs text-gray-700">{b.batch_number || '—'}</div>
                    <div className="text-xs text-gray-400">{[b.supplier_name, b.reference].filter(Boolean).join(' · ') || `Received ${day(b.received_at)}`}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap"><strong>{b.remaining_qty}</strong> <span className="text-gray-400 text-xs">of {b.received_qty} {b.unit}</span>
                    {b.value != null && <div className="text-xs text-gray-400">{ghs(b.value)}</div>}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="text-gray-700">{day(b.expiry_date)}</div>
                    <span className={`inline-block mt-0.5 text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[b.status]}`}>{left(b)}</span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap" colSpan={2}>
                    <button className="btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1" onClick={() => setTracing(b)}><Route className="w-3.5 h-3.5" />Trace</button>
                    {canWriteOff && <button className="btn-secondary text-xs px-2.5 py-1.5 ml-2 inline-flex items-center gap-1" aria-label={`Edit batch ${b.batch_number || b.product_name}`} onClick={() => setEditing(b)}><Pencil className="w-3.5 h-3.5" />Edit</button>}
                    {canWriteOff && <button className="btn-secondary text-xs px-2.5 py-1.5 ml-2 inline-flex items-center gap-1 text-red-600" onClick={() => setWriting(b)}><Trash2 className="w-3.5 h-3.5" />Write off</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="md:hidden divide-y divide-gray-100">
            {rows.map(b => (
              <li key={b.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-gray-800">{b.product_name}</div>
                    <div className="text-xs text-gray-400 break-words">{['Batch ' + (b.batch_number || '—'), b.branch_name].filter(Boolean).join(' · ')}</div>
                  </div>
                  <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[b.status]}`}>{left(b)}</span>
                </div>
                <div className="text-sm text-gray-600">{b.remaining_qty} of {b.received_qty} {b.unit} left · expires {day(b.expiry_date)}</div>
                <div className="flex gap-2">
                  <button className="btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1" onClick={() => setTracing(b)}><Route className="w-3.5 h-3.5" />Trace</button>
                  {canWriteOff && <button className="btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1" onClick={() => setEditing(b)}><Pencil className="w-3.5 h-3.5" />Edit</button>}
                  {canWriteOff && <button className="btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1 text-red-600" onClick={() => setWriting(b)}><Trash2 className="w-3.5 h-3.5" />Write off</button>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <WriteOff batch={writing} onClose={() => setWriting(null)} onDone={() => { setWriting(null); setReload(n => n + 1); }} />
      <Trace batch={tracing} onClose={() => setTracing(null)} />
      {editing && <EditBatch batch={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); setReload(n => n + 1); }} />}
    </div>
  );
}

function EditBatch({ batch, onClose, onDone }: { batch: Batch; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ batch_number: batch.batch_number || '', expiry_date: batch.expiry_date ? batch.expiry_date.slice(0, 10) : '', supplier_name: batch.supplier_name || '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/inventory/batches/${batch.id}`, form);
      toast.success('Batch updated');
      onDone();
    } catch (e) { toast.error(errorText(e, 'Could not update the batch')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Edit batch of ${batch.product_name}`} size="sm">
      <div className="space-y-3">
        <div><label className="form-label" htmlFor="eb-number">Batch number</label><input id="eb-number" className="form-input" value={form.batch_number} onChange={e => setForm({ ...form, batch_number: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="eb-expiry">Expiry date</label><input id="eb-expiry" type="date" className="form-input" value={form.expiry_date} onChange={e => setForm({ ...form, expiry_date: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="eb-supplier">Supplier</label><input id="eb-supplier" className="form-input" value={form.supplier_name} onChange={e => setForm({ ...form, supplier_name: e.target.value })} /></div>
        <p className="text-xs text-gray-500">Quantities change through stock movements, so what is on hand always matches what came in and went out.</p>
        <div className="flex justify-end gap-3 pt-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>
    </Modal>
  );
}

function Tile({ label, value, note, tone }: { label: string; value: string; note: string; tone: 'bad' | 'warn' | 'plain' }) {
  const ring = tone === 'bad' ? 'border-red-200' : tone === 'warn' ? 'border-amber-200' : 'border-gray-100';
  return (
    <div className={`bg-white rounded-xl border ${ring} p-4`}>
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-2xl font-semibold text-gray-900 mt-1">{value}</div>
      <div className="text-xs text-gray-500 mt-1">{note}</div>
    </div>
  );
}

function WriteOff({ batch, onClose, onDone }: { batch: Batch | null; onClose: () => void; onDone: () => void }) {
  const [shownFor, setShownFor] = useState<Batch | null>(null);
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('Expired');
  const [other, setOther] = useState('');
  const [saving, setSaving] = useState(false);
  if (batch !== shownFor) {
    setShownFor(batch);
    if (batch) { setQty(String(batch.remaining_qty)); setReason(batch.status === 'expired' ? 'Expired' : 'Damaged'); setOther(''); }
  }
  if (!batch) return null;
  const n = Number(qty);
  const valid = n > 0 && n <= batch.remaining_qty;
  const why = reason === 'Other' ? other.trim() : reason;
  const submit = async () => {
    setSaving(true);
    try {
      const r = await api.post(`/inventory/batches/${batch.id}/write-off`, { qty: n, reason: why });
      toast.success(r.data.data.value ? `${n} written off, a loss of ${ghs(r.data.data.value)}` : `${n} written off`);
      onDone();
    } catch (e) { toast.error(errorText(e, 'Could not write this off')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Write off ${batch.product_name}`} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          Batch <span className="font-mono">{batch.batch_number || '—'}</span>, {batch.remaining_qty} {batch.unit} left, expiry {day(batch.expiry_date)}.
          The stock comes off the shelf and its cost is booked as a loss.
        </p>
        <div>
          <label className="form-label" htmlFor="wo-qty">How many</label>
          <input id="wo-qty" type="number" min="1" max={batch.remaining_qty} className="form-input" value={qty} onChange={e => setQty(e.target.value.replace(/[^0-9.]/g, ''))} />
          {batch.cost_price != null && valid && <p className="text-xs text-gray-500 mt-1">Loss at cost: {ghs(Math.round(batch.cost_price * n * 100) / 100)}</p>}
        </div>
        <div>
          <label className="form-label" htmlFor="wo-reason">Why</label>
          <select id="wo-reason" className="form-input" value={reason} onChange={e => setReason(e.target.value)}>
            {[...REASONS, 'Other'].map(r => <option key={r}>{r}</option>)}
          </select>
          {reason === 'Other' && <input className="form-input mt-2" placeholder="Say why" value={other} onChange={e => setOther(e.target.value)} aria-label="Other reason" />}
        </div>
        <div className="flex justify-end gap-3">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-danger" disabled={!valid || !why || saving} onClick={submit}>{saving ? 'Writing off…' : 'Write off'}</button>
        </div>
      </div>
    </Modal>
  );
}

function Trace({ batch, onClose }: { batch: Batch | null; onClose: () => void }) {
  const [shownFor, setShownFor] = useState<Batch | null>(null);
  const [rows, setRows] = useState<TraceRow[] | null>(null);
  if (batch !== shownFor) { setShownFor(batch); setRows(null); }
  useEffect(() => {
    if (!batch) return;
    let live = true;
    api.get(`/inventory/batches/${batch.id}/trace`).then(r => { if (live) setRows(r.data.data.movements); })
      .catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not trace this batch')); } });
    return () => { live = false; };
  }, [batch]);
  if (!batch) return null;
  const sales = (rows || []).filter(m => m.type === 'sale' && m.order_number);
  return (
    <Modal open onClose={onClose} title={`Where batch ${batch.batch_number || '—'} went`} size="lg">
      <p className="text-sm text-gray-600 mb-4">
        {batch.product_name}: {batch.received_qty} received{batch.supplier_name ? ` from ${batch.supplier_name}` : ''} on {day(batch.received_at)}, {batch.remaining_qty} still on the shelf.
        For a recall, these are the customers who took some.
      </p>
      {rows === null ? <Spinner /> : rows.length === 0 ? (
        <p className="text-sm text-gray-500 py-6 text-center">Nothing has left this batch yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
          {rows.map((m, i) => (
            <li key={i} className="px-4 py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <div className="min-w-0">
                <div className="font-medium text-gray-800">
                  {m.type === 'sale' && m.order_number ? (m.customer_name || 'Walk-in customer') : m.type === 'return' ? 'Returned' : m.notes || 'Stock adjustment'}
                </div>
                <div className="text-xs text-gray-500 break-words">{[m.customer_phone, m.order_number || m.reference, day(m.at)].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="text-gray-700 whitespace-nowrap">{m.type === 'return' ? '+' : '−'}{m.qty}</div>
            </li>
          ))}
        </ul>
      )}
      {sales.length > 0 && <p className="text-xs text-gray-500 mt-3">{sales.length} sale{sales.length === 1 ? '' : 's'}, {sales.filter(s => s.customer_phone).length} with a phone number.</p>}
    </Modal>
  );
}

// ── Serial numbers ───────────────────────────────────────────────────────────

function Serials({ canEdit }: { canEdit: boolean }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | Unit['status']>('');
  const [rows, setRows] = useState<Unit[] | null>(null);
  const [open, setOpen] = useState<Unit | null>(null);
  const [term, setTerm] = useState('');

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams();
    if (term) params.set('q', term);
    if (status) params.set('status', status);
    api.get(`/serials?${params}`).then(r => { if (live) setRows(r.data.data); })
      .catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not load serial numbers')); } });
    return () => { live = false; };
  }, [term, status]);

  const search = (e: React.FormEvent) => { e.preventDefault(); setRows(null); setTerm(q.trim()); };

  return (
    <div className="space-y-4">
      <form onSubmit={search} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="form-input pl-9" placeholder="Serial, customer, phone or order number" value={q} onChange={e => setQ(e.target.value)} aria-label="Search serial numbers" />
        </div>
        <select className="form-input sm:w-40" value={status} onChange={e => { setRows(null); setStatus(e.target.value as typeof status); }} aria-label="Status">
          <option value="">Any status</option>
          <option value="in_stock">In stock</option>
          <option value="sold">Sold</option>
          <option value="written_off">Written off</option>
        </select>
        <button className="btn-primary" type="submit">Search</button>
      </form>

      {rows === null ? <Spinner /> : rows.length === 0 ? (
        <EmptyState icon={<ScanBarcode className="w-10 h-10 text-gray-300" />} message={term ? `Nothing matches “${term}”` : 'No serial numbers yet'}
          description="Turn on “Keep serial numbers” for a product in Inventory. Each unit is recorded as it arrives and named as it sells." />
      ) : (
        <ul className="bg-white rounded-xl border border-gray-100 divide-y divide-gray-50">
          {rows.map(u => (
            <li key={u.id}>
              <button className="w-full text-left px-4 py-3 hover:bg-gray-50 flex flex-wrap items-center justify-between gap-x-4 gap-y-1" onClick={() => setOpen(u)}>
                <div className="min-w-0">
                  <div className="font-mono text-sm text-gray-800 break-all">{u.serial}</div>
                  <div className="text-xs text-gray-500">{u.product_name}{u.customer_name ? ` · ${u.customer_name}` : ''}{u.branch_name ? ` · ${u.branch_name}` : ''}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Warranty unit={u} />
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{UNIT_STATUS[u.status]}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      <UnitDetail unit={open} canEdit={canEdit} onClose={() => setOpen(null)} onChange={u => { setOpen(u); setRows(rs => rs?.map(x => x.id === u.id ? u : x) || rs); }} />
    </div>
  );
}

function Warranty({ unit }: { unit: Unit }) {
  if (unit.warranty === 'active') return <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" />Under warranty</span>;
  if (unit.warranty === 'expired') return <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 inline-flex items-center gap-1"><ShieldOff className="w-3.5 h-3.5" />Warranty ended</span>;
  return null;
}

function UnitDetail({ unit, canEdit, onClose, onChange }: { unit: Unit | null; canEdit: boolean; onClose: () => void; onChange: (u: Unit) => void }) {
  const [event, setEvent] = useState('warranty_claim');
  const [fixing, setFixing] = useState(false);
  const [fix, setFix] = useState({ serial: '', warranty_until: '' });
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [shownFor, setShownFor] = useState<string | null>(null);
  if ((unit?.id || null) !== shownFor) { setShownFor(unit?.id || null); setEvent('warranty_claim'); setNote(''); setFixing(false); }
  if (!unit) return null;
  const log = async () => {
    setSaving(true);
    try {
      const r = await api.post(`/serials/${unit.id}/events`, { event, note });
      onChange(r.data.data); setNote(''); toast.success('Logged');
    } catch (e) { toast.error(errorText(e, 'Could not log this')); }
    finally { setSaving(false); }
  };
  const saveFix = async () => {
    setSaving(true);
    try {
      const r = await api.put(`/serials/${unit.id}`, { serial: fix.serial, warranty_until: fix.warranty_until || null });
      onChange(r.data.data); setFixing(false); toast.success('Unit updated');
    } catch (e) { toast.error(errorText(e, 'Could not update this unit')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${unit.product_name} ${unit.serial}`} size="md">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2"><span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{UNIT_STATUS[unit.status]}</span><Warranty unit={unit} />
          {canEdit && !fixing && <button className="ml-auto btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1" onClick={() => { setFix({ serial: unit.serial, warranty_until: unit.warranty_until ? unit.warranty_until.slice(0, 10) : '' }); setFixing(true); }}><Pencil className="w-3.5 h-3.5" />Edit</button>}
        </div>
        {fixing && (
          <div className="rounded-xl border border-gray-200 p-3 space-y-3">
            <div><label className="form-label" htmlFor="su-serial">Serial number</label><input id="su-serial" className="form-input font-mono" value={fix.serial} onChange={e => setFix({ ...fix, serial: e.target.value })} /></div>
            <div><label className="form-label" htmlFor="su-warranty">Warranty until</label><input id="su-warranty" type="date" className="form-input" value={fix.warranty_until} onChange={e => setFix({ ...fix, warranty_until: e.target.value })} /></div>
            <p className="text-xs text-gray-500">The change is noted in the unit&apos;s history.</p>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setFixing(false)}>Cancel</button>
              <button className="btn-primary" onClick={saveFix} disabled={saving || !fix.serial.trim()}>Save</button>
            </div>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {unit.status === 'sold' && <>
            <dt className="text-gray-500">Sold to</dt><dd className="text-gray-800 break-words">{unit.customer_name || 'Walk-in customer'}{unit.customer_phone ? `, ${unit.customer_phone}` : ''}</dd>
            <dt className="text-gray-500">Sale</dt><dd className="text-gray-800 break-words">{unit.order_number} on {day(unit.sold_at)}</dd>
            <dt className="text-gray-500">Warranty</dt><dd className="text-gray-800">{unit.warranty_until ? `Until ${day(unit.warranty_until)}` : 'None'}</dd>
          </>}
          <dt className="text-gray-500">Received</dt><dd className="text-gray-800 break-words">{day(unit.received_at)}{unit.received_ref ? `, ${unit.received_ref}` : ''}</dd>
          {unit.branch_name && <><dt className="text-gray-500">Branch</dt><dd className="text-gray-800">{unit.branch_name}</dd></>}
        </dl>

        <div>
          <h3 className="text-sm font-medium text-gray-800 mb-2">History</h3>
          <ol className="space-y-2 border-l border-gray-200 pl-4">
            {unit.history.map((h, i) => (
              <li key={i} className="text-sm">
                <div className="text-gray-800">{EVENT_LABEL[h.event] || h.event}{h.ref ? <span className="text-gray-500"> · {h.ref}</span> : null}</div>
                {h.note && <div className="text-gray-600 break-words">{h.note}</div>}
                <div className="text-xs text-gray-400">{day(h.at)}{h.by_name ? ` · ${h.by_name}` : ''}</div>
              </li>
            ))}
          </ol>
        </div>

        <div className="border-t border-gray-100 pt-4 space-y-2">
          <h3 className="text-sm font-medium text-gray-800">Log warranty work</h3>
          <div className="flex flex-col sm:flex-row gap-2">
            <select className="form-input sm:w-44" value={event} onChange={e => setEvent(e.target.value)} aria-label="What happened">
              <option value="warranty_claim">Warranty claim</option>
              <option value="repaired">Repaired</option>
              <option value="replaced">Replaced</option>
              <option value="note">Note</option>
            </select>
            <input className="form-input flex-1" placeholder={event === 'warranty_claim' ? 'What is wrong with it' : 'Details'} value={note} onChange={e => setNote(e.target.value)} aria-label="Note" />
          </div>
          <div className="flex justify-end">
            <button className="btn-primary inline-flex items-center gap-2" disabled={saving || (!note.trim() && event !== 'repaired')} onClick={log}>
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}Log it
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
