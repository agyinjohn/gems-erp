'use client';
import { useEffect, useMemo, useState } from 'react';
import { Loader2, PackageCheck, AlertTriangle, ShoppingCart } from 'lucide-react';
import api from '@/lib/api';
import { EmptyState, Spinner, toast } from '@/components/ui';
import { errorText } from '@/lib/team';

interface Suggestion {
  product_id: string; name: string; sku: string; unit: string;
  stock: number; on_order: number; open_orders: string[]; reorder_level: number;
  sold: number; per_day: number; days_left: number | null; suggested: number;
  unit_cost: number; supplier: { id: string; name: string } | null; reason: string; urgent: boolean;
}
interface Line { pick: boolean; quantity: string; unit_cost: string; supplier_id: string }

const ghs = (n: number) => `GH₵ ${n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What to buy next, worked out from what sells; chosen lines become draft purchase orders, one per supplier. */
export default function SuggestedOrders({ branchId, canOrder, onCreated }: { branchId: string; canOrder: boolean; onCreated: () => void }) {
  const [lead, setLead] = useState('7');
  const [cover, setCover] = useState('30');
  const [asked, setAsked] = useState({ lead: '7', cover: '30' });
  const [data, setData] = useState<{ items: Suggestion[]; suppliers: { id: string; name: string }[] } | null>(null);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ lead_days: asked.lead, cover_days: asked.cover });
    if (branchId) q.set('branch_id', branchId);
    api.get(`/reorder/suggestions?${q}`)
      .then(r => {
        if (!live) return;
        const d = r.data.data;
        setData(d); setFailed(false);
        setLines(Object.fromEntries(d.items.map((i: Suggestion) => [i.product_id, { pick: !!i.supplier, quantity: String(i.suggested), unit_cost: String(i.unit_cost), supplier_id: i.supplier?.id || '' }])));
      })
      .catch(e => { if (live) { setFailed(true); toast.error(errorText(e, 'Could not work out suggestions')); } });
    return () => { live = false; };
  }, [asked, branchId, reload]);

  const set = (id: string, patch: Partial<Line>) => setLines(l => ({ ...l, [id]: { ...l[id], ...patch } }));
  const chosen = useMemo(() => (data?.items || []).filter(i => lines[i.product_id]?.pick), [data, lines]);
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; n: number; total: number }>();
    for (const i of chosen) {
      const l = lines[i.product_id];
      const name = data?.suppliers.find(s => s.id === l.supplier_id)?.name || 'No supplier chosen';
      const g = m.get(l.supplier_id || '') || { name, n: 0, total: 0 };
      g.n += 1; g.total += (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0);
      m.set(l.supplier_id || '', g);
    }
    return [...m.entries()];
  }, [chosen, lines, data]);
  const problem = chosen.some(i => !lines[i.product_id].supplier_id) ? 'Choose a supplier for every ticked product.'
    : chosen.some(i => !(Number(lines[i.product_id].quantity) > 0) || !(Number(lines[i.product_id].unit_cost) >= 0) || lines[i.product_id].unit_cost === '') ? 'Every ticked product needs a quantity and a cost.' : '';

  const create = async () => {
    setSaving(true);
    try {
      const r = await api.post('/reorder/orders' + (branchId ? `?branch_id=${branchId}` : ''), {
        lines: chosen.map(i => ({ product_id: i.product_id, supplier_id: lines[i.product_id].supplier_id, quantity: Number(lines[i.product_id].quantity), unit_cost: Number(lines[i.product_id].unit_cost) })),
      });
      const made = r.data.data as { po_number: string; supplier: string }[];
      toast.success(`Made ${made.length} draft order${made.length === 1 ? '' : 's'}: ${made.map(m => `${m.po_number} (${m.supplier})`).join(', ')}`);
      setReload(n => n + 1);
      onCreated();
    } catch (e) { toast.error(errorText(e, 'The orders could not be made')); }
    finally { setSaving(false); }
  };

  const apply = () => setAsked({ lead: String(Math.max(0, Number(lead) || 0)), cover: String(Math.max(1, Number(cover) || 30)) });

  return (
    <div className="space-y-4">
      <div className="card flex flex-col md:flex-row md:items-end gap-3">
        <p className="text-sm text-gray-600 flex-1">
          Worked out from what sold over the last 90 days, what is on the shelf and what is already on order. Enough is suggested to last until a delivery comes and for a while after.
        </p>
        <div className="flex gap-2 items-end">
          <div>
            <label className="form-label" htmlFor="sg-lead">Delivery takes (days)</label>
            <input id="sg-lead" type="number" min={0} className="form-input w-28" value={lead} onChange={e => setLead(e.target.value)} />
          </div>
          <div>
            <label className="form-label" htmlFor="sg-cover">Order enough for (days)</label>
            <input id="sg-cover" type="number" min={1} className="form-input w-28" value={cover} onChange={e => setCover(e.target.value)} />
          </div>
          <button className="btn-secondary" onClick={apply}>Update</button>
        </div>
      </div>

      {!data && !failed ? <div className="flex justify-center py-16"><Spinner /></div>
        : !data?.items.length ? (
          <div className="card"><EmptyState icon={<PackageCheck className="w-8 h-8" />} message="Nothing needs ordering" description="Every product has enough on hand or on order to last until a delivery could arrive." /></div>
        ) : (
          <>
            <div className="card p-0 sm:p-0 overflow-x-auto">
              <table className="w-full text-sm min-w-[900px]">
                <thead><tr className="text-left text-xs text-gray-500 uppercase tracking-wide border-b border-gray-100">
                  {canOrder && <th className="px-3 py-2 w-8"><span className="sr-only">Order</span></th>}
                  <th className="px-3 py-2 font-semibold">Product</th>
                  <th className="px-3 py-2 font-semibold text-right">On hand</th>
                  <th className="px-3 py-2 font-semibold text-right">On order</th>
                  <th className="px-3 py-2 font-semibold text-right">Sells a day</th>
                  <th className="px-3 py-2 font-semibold w-24">Order</th>
                  <th className="px-3 py-2 font-semibold w-28">Unit cost</th>
                  <th className="px-3 py-2 font-semibold w-48">Supplier</th>
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {data.items.map(i => {
                    const l = lines[i.product_id];
                    if (!l) return null;
                    return (
                      <tr key={i.product_id} className={`align-top ${l.pick ? '' : 'opacity-60'}`}>
                        {canOrder && <td className="px-3 py-2.5"><input type="checkbox" aria-label={`Order ${i.name}`} checked={l.pick} onChange={e => set(i.product_id, { pick: e.target.checked })} className="mt-1" /></td>}
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-gray-900">{i.name}</p>
                          <p className={`text-xs flex items-center gap-1 ${i.urgent ? 'text-red-700' : 'text-amber-700'}`}>{i.urgent && <AlertTriangle className="w-3 h-3" />}{i.reason}</p>
                          {i.sku && <p className="text-xs text-gray-400">{i.sku}</p>}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{i.stock}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums" title={i.open_orders.join(', ')}>{i.on_order || '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{i.per_day ? i.per_day.toFixed(1) : '—'}</td>
                        <td className="px-3 py-2"><input aria-label={`Quantity of ${i.name}`} type="number" min={1} className="form-input py-1.5" value={l.quantity} disabled={!canOrder} onChange={e => set(i.product_id, { quantity: e.target.value })} /></td>
                        <td className="px-3 py-2"><input aria-label={`Unit cost of ${i.name}`} type="number" min={0} step="0.01" className="form-input py-1.5" value={l.unit_cost} disabled={!canOrder} onChange={e => set(i.product_id, { unit_cost: e.target.value })} /></td>
                        <td className="px-3 py-2">
                          <select aria-label={`Supplier for ${i.name}`} className={`form-input py-1.5 ${l.pick && !l.supplier_id ? 'border-red-300' : ''}`} value={l.supplier_id} disabled={!canOrder}
                            onChange={e => set(i.product_id, { supplier_id: e.target.value, pick: e.target.value ? true : l.pick })}>
                            <option value="">Choose…</option>
                            {data.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {canOrder && (
              <div className="card flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-1 text-sm">
                  {chosen.length === 0 ? <p className="text-gray-500">Tick the products to order.</p> : (
                    <ul className="space-y-0.5">
                      {groups.map(([id, g]) => <li key={id}><span className="font-medium">{g.name}</span>: {g.n} product{g.n === 1 ? '' : 's'}, {ghs(g.total)}</li>)}
                    </ul>
                  )}
                  {problem && chosen.length > 0 && <p className="text-red-700 mt-1">{problem}</p>}
                </div>
                <button className="btn-primary" disabled={!chosen.length || !!problem || saving} onClick={create}>
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingCart className="w-4 h-4" />}
                  Make {groups.length || ''} draft order{groups.length === 1 ? '' : 's'}
                </button>
              </div>
            )}
          </>
        )}
    </div>
  );
}
