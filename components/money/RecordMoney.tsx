'use client';
import { useEffect, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Modal, toast } from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { type MoneyOptions, type Receipt, errorText, readReceipt, today } from '@/lib/money';

/**
 * For someone who sees every branch, which branch the money belongs to:
 * the one picked in the header, else the first. Branch-bound users have no
 * choice; the server records it for their branch.
 */
function useBranchChoice(locked: boolean) {
  const { branches, activeBranchId } = useAuth();
  const [branchId, setBranchId] = useState(activeBranchId || branches[0]?.id || '');
  const show = !locked && branches.length > 1;
  const field = show ? (
    <div>
      <label className="form-label" htmlFor="money-branch">Branch</label>
      <select id="money-branch" className="form-input" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </div>
  ) : null;
  return { params: show && branchId ? { branch_id: branchId } : undefined, field };
}

function Footer({ saving, onClose, label }: { saving: boolean; onClose: () => void; label: string }) {
  return (
    <div className="flex gap-3 justify-end pt-2">
      <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
      <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60">{saving ? 'Saving…' : label}</button>
    </div>
  );
}

// ── money received ───────────────────────────────────────────────────────────
/** A payment recorded by hand, when one is being corrected. */
export interface ReceivedPayment {
  _id: string; amount: number; payer_name?: string; payer_phone?: string; method: string; kind?: string;
  received_at?: string; createdAt: string; reference: string; description?: string;
}

export function RecordPaymentModal({ options, onClose, onSaved, editing }: { options: MoneyOptions; onClose: () => void; onSaved: () => void; editing?: ReceivedPayment }) {
  const [form, setForm] = useState(() => editing ? {
    amount: String(editing.amount), payer_name: editing.payer_name || '', payer_phone: editing.payer_phone || '',
    method: editing.method, kind: editing.kind || 'other', received_at: (editing.received_at || editing.createdAt).slice(0, 10),
    reference: editing.reference, description: editing.description || '',
  } : { amount: '', payer_name: '', payer_phone: '', method: 'cash', kind: 'service', received_at: today(), reference: '', description: '' });
  const [saving, setSaving] = useState(false);
  const branch = useBranchChoice(options.branch_locked);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const { reference: _ref, ...changes } = form;
        void _ref;
        await api.put(`/money/received/${editing._id}`, changes);
        toast.success('Payment updated');
      } else {
        await api.post('/money/received', form, { params: branch.params });
        toast.success('Payment recorded');
      }
      onSaved();
    } catch (err) {
      toast.error(errorText(err, 'Could not record the payment'));
    } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} title={editing ? 'Edit payment' : 'Record money received'}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-500 -mt-1">{editing ? 'Changing the amount, date or what it is for also corrects the books.' : 'For money taken outside the till and the online store, such as a job paid in cash or a deposit.'}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="form-label" htmlFor="pay-amount">Amount (GH₵)</label>
            <input id="pay-amount" className="form-input" inputMode="decimal" required autoFocus value={form.amount} onChange={set('amount')} placeholder="0.00" />
          </div>
          <div>
            <label className="form-label" htmlFor="pay-date">Date received</label>
            <input id="pay-date" type="date" className="form-input" max={today()} value={form.received_at} onChange={set('received_at')} />
          </div>
          <div>
            <label className="form-label" htmlFor="pay-name">Paid by</label>
            <input id="pay-name" className="form-input" required maxLength={120} value={form.payer_name} onChange={set('payer_name')} placeholder="Customer's name" />
          </div>
          <div>
            <label className="form-label" htmlFor="pay-phone">Phone <span className="text-gray-400 font-normal">(optional)</span></label>
            <input id="pay-phone" className="form-input" inputMode="tel" maxLength={30} value={form.payer_phone} onChange={set('payer_phone')} />
          </div>
          <div>
            <label className="form-label" htmlFor="pay-method">How they paid</label>
            <select id="pay-method" className="form-input" value={form.method} onChange={set('method')}>
              {options.methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="pay-kind">What it is for</label>
            <select id="pay-kind" className="form-input" value={form.kind} onChange={set('kind')}>
              {options.kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="pay-ref">Reference <span className="text-gray-400 font-normal">(optional)</span></label>
            <input id="pay-ref" className="form-input" maxLength={60} disabled={!!editing} value={form.reference} onChange={set('reference')} placeholder="MoMo ID, cheque no." />
          </div>
          {!editing && branch.field}
        </div>
        <div>
          <label className="form-label" htmlFor="pay-desc">Note <span className="text-gray-400 font-normal">(optional)</span></label>
          <textarea id="pay-desc" className="form-input" rows={2} maxLength={500} value={form.description} onChange={set('description')} />
        </div>
        <Footer saving={saving} onClose={onClose} label={editing ? 'Save changes' : 'Record payment'} />
      </form>
    </Modal>
  );
}

// ── expense ──────────────────────────────────────────────────────────────────
export type WorkType = 'project' | 'job' | 'contract';
export interface WorkRef { type: WorkType; id: string; name: string }
const WORK_LABEL: Record<WorkType, string> = { project: 'Project', job: 'Job', contract: 'Contract' };

/** Pick the project, job or contract an expense is for, or none. */
function WorkPicker({ value, onChange }: { value: { type: WorkType | ''; id: string }; onChange: (v: { type: WorkType | ''; id: string }) => void }) {
  const [lists, setLists] = useState<Record<WorkType, { id: string; name: string }[]> | null>(null);
  useEffect(() => {
    let live = true;
    api.get('/money/expense-work').then((r) => { if (live) setLists(r.data.data); }).catch(() => { if (live) setLists({ project: [], job: [], contract: [] }); });
    return () => { live = false; };
  }, []);
  const items = value.type && lists ? lists[value.type] : [];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label className="form-label" htmlFor="exp-for-type">For a job or project? <span className="text-gray-400 font-normal">(optional)</span></label>
        <select id="exp-for-type" className="form-input" value={value.type} onChange={(e) => onChange({ type: e.target.value as WorkType | '', id: '' })}>
          <option value="">No, a general business expense</option>
          <option value="job">A job</option>
          <option value="contract">A contract</option>
          <option value="project">A project</option>
        </select>
      </div>
      {value.type && (
        <div>
          <label className="form-label" htmlFor="exp-for-id">Which {WORK_LABEL[value.type].toLowerCase()}?</label>
          <select id="exp-for-id" className="form-input" required value={value.id} onChange={(e) => onChange({ ...value, id: e.target.value })}>
            <option value="">{lists ? (items.length ? 'Choose…' : `No open ${value.type}s`) : 'Loading…'}</option>
            {items.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

export function RecordExpenseModal({ options, onClose, onSaved, forWork }: { options: MoneyOptions; onClose: () => void; onSaved: (pending: boolean) => void; forWork?: WorkRef }) {
  const [form, setForm] = useState({ title: '', amount: '', category: 'other', method: 'cash', expense_date: today(), description: '' });
  const [work, setWork] = useState<{ type: WorkType | ''; id: string }>(forWork ? { type: forWork.type, id: forWork.id } : { type: '', id: '' });
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [saving, setSaving] = useState(false);
  const branch = useBranchChoice(options.branch_locked);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const r = await readReceipt(file);
    if (typeof r === 'string') toast.error(r); else setReceipt(r);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await api.post('/money/expenses', { ...form, receipt, ...(work.type && work.id ? { for_type: work.type, for_id: work.id } : {}) }, { params: branch.params });
      const pending = r.data?.data?.status === 'pending';
      toast.success(pending ? 'Expense sent for approval' : 'Expense recorded');
      onSaved(pending);
    } catch (err) {
      toast.error(errorText(err, 'Could not record the expense'));
    } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} title={forWork ? `Record an expense for ${forWork.name}` : 'Record an expense'}>
      <form onSubmit={submit} className="space-y-4">
        {options.expenses_need_approval && (
          <p className="text-sm rounded-lg bg-amber-50 text-amber-800 px-3 py-2">The owner or accountant approves this before it counts in the books and reports.</p>
        )}
        <div>
          <label className="form-label" htmlFor="exp-title">What was it for?</label>
          <input id="exp-title" className="form-input" required autoFocus maxLength={200} value={form.title} onChange={set('title')} placeholder="e.g. Fuel for the generator" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="form-label" htmlFor="exp-amount">Amount (GH₵)</label>
            <input id="exp-amount" className="form-input" inputMode="decimal" required value={form.amount} onChange={set('amount')} placeholder="0.00" />
          </div>
          <div>
            <label className="form-label" htmlFor="exp-date">Date spent</label>
            <input id="exp-date" type="date" className="form-input" max={today()} value={form.expense_date} onChange={set('expense_date')} />
          </div>
          <div>
            <label className="form-label" htmlFor="exp-cat">Category</label>
            <select id="exp-cat" className="form-input" value={form.category} onChange={set('category')}>
              {options.categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="exp-method">Paid with</label>
            <select id="exp-method" className="form-input" value={form.method} onChange={set('method')}>
              {options.methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          {branch.field}
        </div>
        {!forWork && <WorkPicker value={work} onChange={setWork} />}
        <div>
          <label className="form-label" htmlFor="exp-desc">Note <span className="text-gray-400 font-normal">(optional)</span></label>
          <textarea id="exp-desc" className="form-input" rows={2} maxLength={2000} value={form.description} onChange={set('description')} />
        </div>
        <div>
          <span className="form-label">Receipt <span className="text-gray-400 font-normal">(optional)</span></span>
          {receipt ? (
            <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
              <Paperclip className="w-4 h-4 text-gray-400 shrink-0" />
              <span className="truncate flex-1">{receipt.name}</span>
              <button type="button" onClick={() => setReceipt(null)} className="p-1 rounded hover:bg-gray-100" aria-label="Remove receipt"><X className="w-4 h-4 text-gray-500" /></button>
            </div>
          ) : (
            <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-200 px-3 py-3 text-sm text-gray-500 cursor-pointer hover:border-gray-300 hover:bg-gray-50">
              <Paperclip className="w-4 h-4" /> Add a photo or PDF (under 2 MB)
              <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={pick} />
            </label>
          )}
        </div>
        <Footer saving={saving} onClose={onClose} label={options.expenses_need_approval ? 'Send for approval' : 'Record expense'} />
      </form>
    </Modal>
  );
}
