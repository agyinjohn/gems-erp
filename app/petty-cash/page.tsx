'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Wallet, Plus, ArrowDownCircle, ArrowUpCircle, Calculator, Undo2, Paperclip, Pencil, Loader2, AlertTriangle, Landmark, Lock } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Modal, ConfirmDialog, EmptyState, Spinner, toast } from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/team';

interface Box {
  id: string; name: string; branch_id: string | null; branch_name: string; custodian_id: string | null; custodian_name: string;
  float: number; spend_limit: number; balance: number; is_active: boolean; low: boolean; top_up_needed: number;
  spent_this_month: number; spends_this_month: number; can_manage: boolean;
  last_count?: { at: string; counted: number; difference: number; by_name: string };
}
interface Entry {
  id: string; kind: 'top_up' | 'spend' | 'count' | 'return'; amount: number; change: number; balance_after: number;
  title: string; category: string; paid_to: string; description: string; date: string; by_name: string;
  has_receipt: boolean; receipt_name: string; voided: boolean; voided_by_name: string; void_reason: string;
}
type Action = 'spend' | 'top_up' | 'count' | 'return';

const ghs = (n: number) => `GH₵ ${n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string) => new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);
const ACTION: Record<Action, { title: string; button: string }> = {
  spend: { title: 'Pay out of petty cash', button: 'Record payment' },
  top_up: { title: 'Top up from the bank', button: 'Top up' },
  count: { title: 'Count the cash', button: 'Save count' },
  return: { title: 'Return cash to the bank', button: 'Return' },
};

function readFile(file: File): Promise<{ file: string; mime_type: string; name: string }> {
  return new Promise((resolve, reject) => {
    if (file.size > 2 * 1024 * 1024) { reject(new Error('The receipt must be under 2 MB.')); return; }
    const r = new FileReader();
    r.onload = () => resolve({ file: String(r.result), mime_type: file.type, name: file.name });
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsDataURL(file);
  });
}

export default function PettyCashPage() {
  const { user } = useAuth();
  const linked = useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get('box'), () => null);
  const [data, setData] = useState<{ boxes: Box[]; can_manage: boolean; categories: { value: string; label: string }[]; books: boolean } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [entries, setEntries] = useState<{ box: string; list: Entry[] } | null>(null);
  const [reload, setReload] = useState(0);
  const [action, setAction] = useState<Action | null>(null);
  const [form, setForm] = useState({ amount: '', title: '', category: 'other', paid_to: '', description: '', date: today(), counted: '' });
  const [receipt, setReceipt] = useState<{ file: string; mime_type: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Box | 'new' | null>(null);
  const [undoing, setUndoing] = useState<Entry | null>(null);
  const [undoReason, setUndoReason] = useState('');
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let live = true;
    api.get('/petty-cash').then(r => { if (live) setData(r.data.data); }).catch(e => toast.error(errorText(e, 'Could not load petty cash')));
    return () => { live = false; };
  }, [reload]);

  const boxes = data?.boxes || [];
  const boxId = picked ?? (boxes.some(b => b.id === linked) ? linked : boxes[0]?.id) ?? null;
  const box = boxes.find(b => b.id === boxId) || null;

  useEffect(() => {
    if (!boxId) return;
    let live = true;
    api.get(`/petty-cash/${boxId}/entries`).then(r => { if (live) setEntries({ box: boxId, list: r.data.data.entries }); }).catch(() => {});
    return () => { live = false; };
  }, [boxId, reload]);

  const open = (a: Action) => { setAction(a); setReceipt(null); setForm({ amount: a === 'top_up' && box ? String(box.top_up_needed || '') : '', title: '', category: 'other', paid_to: '', description: '', date: today(), counted: '' }); };
  const submit = async () => {
    if (!box || !action) return;
    setSaving(true);
    try {
      const path = { spend: 'spend', top_up: 'top-up', count: 'count', return: 'return' }[action];
      const body = action === 'count' ? { counted: form.counted, description: form.description }
        : action === 'spend' ? { amount: form.amount, title: form.title, category: form.category, paid_to: form.paid_to, description: form.description, date: form.date, receipt }
        : { amount: form.amount, date: form.date, description: form.description };
      const r = await api.post(`/petty-cash/${box.id}/${path}`, body);
      toast.success(`Saved. ${box.name} now holds ${ghs(r.data.data.balance)}.`);
      setAction(null); setReload(n => n + 1);
    } catch (e) { toast.error(errorText(e, 'Could not save this')); }
    finally { setSaving(false); }
  };
  const undo = async () => {
    if (!box || !undoing) return;
    try {
      await api.post(`/petty-cash/${box.id}/entries/${undoing.id}/void`, { reason: undoReason });
      toast.success('Undone'); setUndoing(null); setUndoReason(''); setReload(n => n + 1);
    } catch (e) { toast.error(errorText(e, 'Could not undo this')); }
  };
  const viewReceipt = async (e: Entry) => {
    if (!box) return;
    try {
      const r = await api.get(`/petty-cash/${box.id}/entries/${e.id}/receipt`);
      const w = window.open();
      if (w) { w.document.title = r.data.data.name; const el = w.document.createElement(r.data.data.mime_type === 'application/pdf' ? 'iframe' : 'img'); el.setAttribute('src', r.data.data.file); el.setAttribute('style', 'max-width:100%;width:100%;height:100vh;border:0'); w.document.body.appendChild(el); }
    } catch (err) { toast.error(errorText(err, 'Could not open the receipt')); }
  };
  const close = async () => {
    if (!box) return;
    try { await api.put(`/petty-cash/${box.id}`, { is_active: false }); toast.success('Box closed'); setClosing(false); setPicked(null); setReload(n => n + 1); }
    catch (e) { toast.error(errorText(e, 'Could not close the box')); setClosing(false); }
  };

  const manage = !!data?.can_manage;
  const list = entries && entries.box === boxId ? entries.list : null;
  const shortBy = action === 'count' && box && form.counted !== '' ? Math.round((Number(form.counted) - box.balance) * 100) / 100 : 0;

  return (
    <AppLayout title="Petty cash" subtitle="Small spending in cash, kept to a float">
      {!data ? <div className="flex justify-center py-20"><Spinner /></div> : !boxes.length ? (
        <div className="card">
          <EmptyState icon={<Wallet className="w-8 h-8" />} message={manage ? 'No petty cash yet' : 'No petty cash is in your care'}
            description={manage ? 'Set up a box for each place that keeps cash for small spending: fuel, water, transport, small repairs.' : 'When the owner or accountant puts a petty cash box in your care, it shows here.'}
            action={manage ? { label: 'Set up petty cash', onClick: () => setEditing('new') } : undefined} />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-3 items-stretch">
            {boxes.map(b => (
              <button key={b.id} onClick={() => setPicked(b.id)}
                className={`text-left rounded-2xl border p-4 w-full sm:w-64 transition-colors ${b.id === boxId ? 'border-[#0D3B6E] bg-white shadow-sm' : 'border-gray-200 bg-white hover:border-gray-300'}`}>
                <p className="font-semibold text-gray-900 truncate">{b.name}</p>
                <p className="text-xs text-gray-500 truncate">{[b.branch_name, b.custodian_name && `Kept by ${b.custodian_name}`].filter(Boolean).join(' · ') || ' '}</p>
                <p className="text-2xl font-bold text-gray-900 mt-2 tabular-nums">{ghs(b.balance)}</p>
                {b.float > 0 && (
                  <div className="mt-2">
                    <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className={`h-full rounded-full ${b.low ? 'bg-red-500' : 'bg-[#0D3B6E]'}`} style={{ width: `${Math.min(100, (b.balance / b.float) * 100)}%` }} /></div>
                    <p className={`text-xs mt-1 ${b.low ? 'text-red-700 font-medium' : 'text-gray-500'}`}>{b.low ? 'Running low · ' : ''}of a {ghs(b.float)} float</p>
                  </div>
                )}
                {!b.is_active && <p className="text-xs text-gray-500 mt-1 flex items-center gap-1"><Lock className="w-3 h-3" />Closed</p>}
              </button>
            ))}
            {manage && <button onClick={() => setEditing('new')} className="rounded-2xl border border-dashed border-gray-300 p-4 w-full sm:w-40 text-sm text-gray-600 hover:border-[#0D3B6E] flex flex-col items-center justify-center gap-1"><Plus className="w-5 h-5" />New box</button>}
          </div>

          {box && (
            <div className="card space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <h2 className="font-bold text-gray-900">{box.name}</h2>
                  <p className="text-sm text-gray-500">
                    {ghs(box.spent_this_month)} paid out this month in {box.spends_this_month} payment{box.spends_this_month === 1 ? '' : 's'}
                    {box.spend_limit > 0 && ` · up to ${ghs(box.spend_limit)} a payment without a manager`}
                    {box.last_count?.at && ` · last counted ${day(box.last_count.at)} by ${box.last_count.by_name}${box.last_count.difference ? ` (${box.last_count.difference < 0 ? `${ghs(-box.last_count.difference)} short` : `${ghs(box.last_count.difference)} over`})` : ', correct'}`}
                  </p>
                  {!data.books && manage && <p className="text-xs text-amber-700 mt-1">Your chart of accounts is not set up, so petty cash is kept here but not posted to the books.</p>}
                </div>
                {box.is_active && (
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-primary" onClick={() => open('spend')}><ArrowUpCircle className="w-4 h-4" />Pay out</button>
                    {manage && <button className="btn-secondary" onClick={() => open('top_up')}><ArrowDownCircle className="w-4 h-4" />Top up</button>}
                    <button className="btn-secondary" onClick={() => open('count')}><Calculator className="w-4 h-4" />Count</button>
                    {manage && <button className="btn-secondary" onClick={() => open('return')}><Landmark className="w-4 h-4" />Return</button>}
                    {manage && <button className="btn-secondary" aria-label="Change box" onClick={() => setEditing(box)}><Pencil className="w-4 h-4" /></button>}
                  </div>
                )}
              </div>
              {box.low && box.is_active && (
                <p className="text-sm bg-red-50 text-red-800 rounded-lg px-3 py-2 flex items-center gap-2"><AlertTriangle className="w-4 h-4 flex-shrink-0" />Running low. A top-up of {ghs(box.top_up_needed)} brings it back to its float.</p>
              )}

              {!list ? <div className="flex justify-center py-8"><Spinner /></div> : !list.length ? (
                <p className="text-sm text-gray-500 py-6 text-center">Nothing recorded yet. {manage ? 'Start with a top-up from the bank.' : ''}</p>
              ) : (
                <>
                <ul className="sm:hidden divide-y divide-gray-100 -mx-1">
                  {list.map(e => (
                    <li key={e.id} className={`py-2.5 px-1 flex gap-3 ${e.voided ? 'opacity-50' : ''}`}>
                      <div className="flex-1 min-w-0">
                        <p className={`font-medium text-gray-900 text-sm ${e.voided ? 'line-through' : ''}`}>{e.title}</p>
                        <p className="text-xs text-gray-500">{[day(e.date), e.paid_to && `to ${e.paid_to}`, `by ${e.by_name}`].filter(Boolean).join(' · ')}</p>
                        {e.voided && <p className="text-xs text-red-700">Undone: {e.void_reason}</p>}
                      </div>
                      <div className="text-right">
                        <p className={`text-sm tabular-nums ${e.change < 0 ? 'text-gray-900' : 'text-green-700'}`}>{e.change === 0 ? '—' : `${e.change < 0 ? '−' : '+'}${ghs(Math.abs(e.change))}`}</p>
                        <div className="flex justify-end gap-1">
                          {e.has_receipt && <button className="p-1 text-gray-500" aria-label={`Receipt for ${e.title}`} onClick={() => viewReceipt(e)}><Paperclip className="w-4 h-4" /></button>}
                          {manage && !e.voided && e.kind !== 'count' && <button className="p-1 text-gray-500" aria-label={`Undo ${e.title}`} onClick={() => setUndoing(e)}><Undo2 className="w-4 h-4" /></button>}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-gray-500 uppercase tracking-wide border-b border-gray-100">
                      <th className="px-3 py-2 font-semibold">Date</th><th className="px-3 py-2 font-semibold">What</th>
                      <th className="px-3 py-2 font-semibold text-right">In / out</th><th className="px-3 py-2 font-semibold text-right">Left</th><th className="px-3 py-2 w-20"><span className="sr-only">Actions</span></th>
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {list.map(e => (
                        <tr key={e.id} className={`align-top ${e.voided ? 'opacity-50' : ''}`}>
                          <td className="px-3 py-2 whitespace-nowrap text-gray-500">{day(e.date)}</td>
                          <td className="px-3 py-2">
                            <p className={`font-medium text-gray-900 ${e.voided ? 'line-through' : ''}`}>{e.title}</p>
                            <p className="text-xs text-gray-500">
                              {[e.kind === 'spend' && data.categories.find(c => c.value === e.category)?.label, e.paid_to && `to ${e.paid_to}`, e.description, `by ${e.by_name}`].filter(Boolean).join(' · ')}
                            </p>
                            {e.voided && <p className="text-xs text-red-700">Undone by {e.voided_by_name}: {e.void_reason}</p>}
                          </td>
                          <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${e.change < 0 ? 'text-gray-900' : 'text-green-700'}`}>{e.change === 0 ? '—' : `${e.change < 0 ? '−' : '+'}${ghs(Math.abs(e.change))}`}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-gray-500 whitespace-nowrap">{ghs(e.balance_after)}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            {e.has_receipt && <button className="p-1 text-gray-500 hover:text-[#0D3B6E]" aria-label={`Receipt for ${e.title}`} title={e.receipt_name} onClick={() => viewReceipt(e)}><Paperclip className="w-4 h-4" /></button>}
                            {manage && !e.voided && e.kind !== 'count' && <button className="p-1 text-gray-500 hover:text-red-700" aria-label={`Undo ${e.title}`} onClick={() => setUndoing(e)}><Undo2 className="w-4 h-4" /></button>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
              {manage && box.is_active && <div className="text-right"><button className="text-sm text-gray-500 hover:text-red-700" onClick={() => setClosing(true)}>Close this box</button></div>}
            </div>
          )}
        </div>
      )}

      <Modal open={!!action} onClose={() => setAction(null)} title={action ? ACTION[action].title : ''}>
        {action && box && (
          <div className="space-y-3">
            <p className="text-sm text-gray-500">{box.name} holds {ghs(box.balance)}.</p>
            {action === 'count' ? (
              <>
                <div>
                  <label className="form-label" htmlFor="pc-counted">Cash counted (GH₵)</label>
                  <input id="pc-counted" type="number" min={0} step="0.01" className="form-input" value={form.counted} onChange={e => setForm({ ...form, counted: e.target.value })} autoFocus />
                </div>
                {form.counted !== '' && <p className={`text-sm font-medium ${shortBy < 0 ? 'text-red-700' : shortBy > 0 ? 'text-amber-700' : 'text-green-700'}`}>{shortBy < 0 ? `${ghs(-shortBy)} short` : shortBy > 0 ? `${ghs(shortBy)} over` : 'Matches the records'}</p>}
                {shortBy !== 0 && (
                  <div>
                    <label className="form-label" htmlFor="pc-why">What do you know about the difference?{shortBy < 0 && <span className="text-red-600"> *</span>}</label>
                    <textarea id="pc-why" className="form-input" rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
                  </div>
                )}
              </>
            ) : (
              <>
                {action === 'spend' && (
                  <div>
                    <label className="form-label" htmlFor="pc-title">What for</label>
                    <input id="pc-title" className="form-input" placeholder="Generator fuel" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} autoFocus />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="form-label" htmlFor="pc-amount">Amount (GH₵)</label>
                    <input id="pc-amount" type="number" min={0} step="0.01" className="form-input" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} autoFocus={action !== 'spend'} />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="pc-date">Date</label>
                    <input id="pc-date" type="date" max={today()} className="form-input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
                  </div>
                </div>
                {action === 'spend' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="form-label" htmlFor="pc-cat">Category</label>
                        <select id="pc-cat" className="form-input" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                          {data?.categories.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="form-label" htmlFor="pc-to">Paid to</label>
                        <input id="pc-to" className="form-input" value={form.paid_to} onChange={e => setForm({ ...form, paid_to: e.target.value })} />
                      </div>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="pc-receipt">Receipt (picture or PDF)</label>
                      <input id="pc-receipt" type="file" accept="image/*,application/pdf" className="text-sm"
                        onChange={async e => { const f = e.target.files?.[0]; if (!f) { setReceipt(null); return; } try { setReceipt(await readFile(f)); } catch (err) { toast.error((err as Error).message); e.target.value = ''; } }} />
                    </div>
                    {!manage && box.spend_limit > 0 && <p className="text-xs text-gray-500">Payments over {ghs(box.spend_limit)} need the owner or accountant.</p>}
                  </>
                )}
                {action !== 'spend' && (
                  <div>
                    <label className="form-label" htmlFor="pc-note">Note</label>
                    <input id="pc-note" className="form-input" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
                  </div>
                )}
              </>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button className="btn-secondary" onClick={() => setAction(null)}>Cancel</button>
              <button className="btn-primary" disabled={saving} onClick={submit}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}{ACTION[action].button}</button>
            </div>
          </div>
        )}
      </Modal>

      <BoxEditor box={editing} onClose={() => setEditing(null)} onSaved={(id) => { setEditing(null); if (id) setPicked(id); setReload(n => n + 1); }} meId={user?.id || ''} meName={user?.name || ''} />

      <Modal open={!!undoing} onClose={() => setUndoing(null)} title="Undo this entry">
        {undoing && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">{undoing.title}, {ghs(undoing.amount)}, on {day(undoing.date)}. The money goes back where it came from{undoing.kind === 'spend' ? ' and the expense is removed' : ''}.</p>
            <div>
              <label className="form-label" htmlFor="pc-undo">Why</label>
              <input id="pc-undo" className="form-input" value={undoReason} onChange={e => setUndoReason(e.target.value)} autoFocus />
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setUndoing(null)}>Cancel</button>
              <button className="btn-danger" disabled={!undoReason.trim()} onClick={undo}>Undo</button>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={closing} onClose={() => setClosing(false)} onConfirm={close} title="Close this box?" message="A closed box takes no more entries. Its history is kept." />
    </AppLayout>
  );
}

function BoxEditor({ box, onClose, onSaved, meId, meName }: { box: Box | 'new' | null; onClose: () => void; onSaved: (id?: string) => void; meId: string; meName: string }) {
  const [shownFor, setShownFor] = useState<Box | 'new' | null>(null);
  const [form, setForm] = useState({ name: '', branch_id: '', custodian_id: '', float: '', spend_limit: '' });
  const [people, setPeople] = useState<{ id: string; name: string; branch: string | null }[]>([]);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  if (box !== shownFor) {
    setShownFor(box);
    if (box && box !== 'new') setForm({ name: box.name, branch_id: box.branch_id || '', custodian_id: box.custodian_id || '', float: String(box.float || ''), spend_limit: box.spend_limit ? String(box.spend_limit) : '' });
    else setForm({ name: '', branch_id: '', custodian_id: '', float: '', spend_limit: '' });
  }
  useEffect(() => {
    if (!box) return;
    let live = true;
    Promise.all([api.get('/staff-chat/people'), api.get('/branches')]).then(([p, b]) => {
      if (!live) return;
      setPeople(p.data.data);
      setBranches((b.data.data || []).map((x: { id?: string; _id?: string; name: string }) => ({ id: String(x.id || x._id), name: x.name })));
    }).catch(() => {});
    return () => { live = false; };
  }, [box]);

  const save = async () => {
    setSaving(true);
    try {
      const r = box && box !== 'new' ? await api.put(`/petty-cash/${box.id}`, form) : await api.post('/petty-cash', form);
      toast.success('Saved'); onSaved(r.data.data.id);
    } catch (e) { toast.error(errorText(e, 'Could not save')); }
    finally { setSaving(false); }
  };

  return (
    <Modal open={!!box} onClose={onClose} title={box === 'new' ? 'Set up petty cash' : 'Change petty cash box'}>
      <div className="space-y-3">
        <div>
          <label className="form-label" htmlFor="bx-name">Name</label>
          <input id="bx-name" className="form-input" placeholder="Main shop petty cash" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="form-label" htmlFor="bx-float">Float (GH₵)</label>
            <input id="bx-float" type="number" min={0} step="0.01" className="form-input" value={form.float} onChange={e => setForm({ ...form, float: e.target.value })} />
            <p className="text-xs text-gray-500 mt-1">What a top-up brings it back to.</p>
          </div>
          <div>
            <label className="form-label" htmlFor="bx-limit">Limit a payment (GH₵)</label>
            <input id="bx-limit" type="number" min={0} step="0.01" className="form-input" placeholder="No limit" value={form.spend_limit} onChange={e => setForm({ ...form, spend_limit: e.target.value })} />
            <p className="text-xs text-gray-500 mt-1">Larger payments need you.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="form-label" htmlFor="bx-branch">Branch</label>
            <select id="bx-branch" className="form-input" value={form.branch_id} onChange={e => setForm({ ...form, branch_id: e.target.value })}>
              <option value="">Not for one branch</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="bx-keeper">Kept by</label>
            <select id="bx-keeper" className="form-input" value={form.custodian_id} onChange={e => setForm({ ...form, custodian_id: e.target.value })}>
              <option value="">Nobody in particular</option>
              {meId && <option value={meId}>{meName} (me)</option>}
              {people.map(p => <option key={p.id} value={p.id}>{p.name}{p.branch ? ` · ${p.branch}` : ''}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs text-gray-500">Whoever keeps it, and the manager of its branch, can pay out of it and count it. Only the owner and accountant move money between it and the bank.</p>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={saving} onClick={save}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}Save</button>
        </div>
      </div>
    </Modal>
  );
}
