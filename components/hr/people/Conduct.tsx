'use client';
import { useEffect, useMemo, useState } from 'react';
import { Scale, Plus, Undo2, MessageSquareQuote, Search } from 'lucide-react';
import { Modal, EmptyState, Spinner, toast } from '@/components/ui';
import api from '@/lib/api';
import { errorText, day, isoDay, type EmployeeLite } from '@/lib/people';

type Kind = 'verbal_warning' | 'written_warning' | 'final_warning' | 'suspension' | 'dismissal' | 'note' | 'commendation';
interface Case {
  id: string; employee_id: string; employee_name: string; kind: Kind; kind_label: string; title: string; incident_date: string;
  details: string; action: string; expires_at: string | null; active: boolean; issued_by_name: string; issued_at: string;
  acknowledged_at: string | null; employee_response: string; share_with_employee: boolean; withdrawn_at: string | null; withdrawn_reason: string;
}

const KINDS: { key: Kind; label: string; months?: number }[] = [
  { key: 'verbal_warning', label: 'Verbal warning', months: 6 },
  { key: 'written_warning', label: 'Written warning', months: 12 },
  { key: 'final_warning', label: 'Final written warning', months: 12 },
  { key: 'suspension', label: 'Suspension' },
  { key: 'dismissal', label: 'Dismissal' },
  { key: 'note', label: 'File note' },
  { key: 'commendation', label: 'Commendation' },
];
const STYLE: Record<Kind, string> = {
  verbal_warning: 'bg-amber-50 text-amber-700', written_warning: 'bg-orange-50 text-orange-700', final_warning: 'bg-red-50 text-red-700',
  suspension: 'bg-red-50 text-red-700', dismissal: 'bg-gray-800 text-white', note: 'bg-gray-100 text-gray-600', commendation: 'bg-emerald-50 text-emerald-700',
};

export default function Conduct() {
  const [rows, setRows] = useState<Case[] | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'commendation'>('all');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Case | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api.get('/hr/conduct').then(r => { if (live) setRows(r.data.data); }).catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not load records')); } });
    return () => { live = false; };
  }, [reload]);
  const shown = useMemo(() => (rows || []).filter(c =>
    (filter === 'all' || (filter === 'active' ? c.active : c.kind === 'commendation'))
    && (!q.trim() || `${c.employee_name} ${c.title}`.toLowerCase().includes(q.trim().toLowerCase()))), [rows, q, filter]);
  const activeCount = (rows || []).filter(c => c.active).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[12rem] max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="form-input pl-9" placeholder="Search by name or what happened" value={q} onChange={e => setQ(e.target.value)} aria-label="Search records" />
        </div>
        <select className="form-input w-auto" value={filter} onChange={e => setFilter(e.target.value as typeof filter)} aria-label="Show">
          <option value="all">Everything</option><option value="active">Warnings in force ({activeCount})</option><option value="commendation">Commendations</option>
        </select>
        <button className="btn-primary inline-flex items-center gap-2 ml-auto" onClick={() => setAdding(true)}><Plus className="w-4 h-4" />New record</button>
      </div>

      {rows === null ? <Spinner /> : shown.length === 0 ? (
        <EmptyState icon={<Scale className="w-10 h-10 text-gray-300" />} message={rows.length ? 'Nothing matches' : 'No records yet'}
          description="Warnings, file notes and commendations are kept here, with the employee's acknowledgement and their side." />
      ) : (
        <ul className="bg-white rounded-xl border border-gray-100 divide-y divide-gray-50">
          {shown.map(c => (
            <li key={c.id}>
              <button className="w-full text-left px-4 py-3 hover:bg-gray-50 flex flex-wrap items-center gap-x-3 gap-y-1" onClick={() => setOpen(c)}>
                <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${STYLE[c.kind]}`}>{c.kind_label}</span>
                <span className="font-medium text-gray-800">{c.employee_name}</span>
                <span className="text-sm text-gray-600 flex-1 min-w-0 truncate">{c.title}</span>
                <span className="text-xs text-gray-500 shrink-0">
                  {day(c.incident_date)}
                  {c.withdrawn_at ? ' · withdrawn' : c.active ? ` · in force to ${day(c.expires_at)}` : c.expires_at ? ' · lapsed' : ''}
                  {c.acknowledged_at && ' · acknowledged'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && <NewCase onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setReload(n => n + 1); }} />}
      {open && <CaseModal c={open} onClose={() => setOpen(null)} onChanged={(c) => { setOpen(c); setRows(rs => rs?.map(x => x.id === c.id ? c : x) || rs); }} />}
    </div>
  );
}

function NewCase({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [f, setF] = useState({ employee_id: '', kind: 'verbal_warning' as Kind, title: '', incident_date: isoDay(), details: '', action: '', valid_months: '', share_with_employee: true });
  const [saving, setSaving] = useState(false);
  useEffect(() => { api.get('/employees').then(r => setEmployees((r.data.data as EmployeeLite[]).filter(e => e.status !== 'terminated'))).catch(() => {}); }, []);
  const kind = KINDS.find(k => k.key === f.kind)!;
  const save = async () => {
    setSaving(true);
    try { await api.post('/hr/conduct', f); toast.success('Recorded'); onSaved(); }
    catch (e) { toast.error(errorText(e, 'Could not save')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="New conduct record" size="lg">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label className="form-label" htmlFor="cd-emp">Employee</label>
          <select id="cd-emp" className="form-input" value={f.employee_id} onChange={e => setF({ ...f, employee_id: e.target.value })}>
            <option value="">Choose…</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select></div>
        <div><label className="form-label" htmlFor="cd-kind">What it is</label>
          <select id="cd-kind" className="form-input" value={f.kind} onChange={e => { const k = e.target.value as Kind; setF({ ...f, kind: k, share_with_employee: k !== 'note', valid_months: '' }); }}>
            {KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select></div>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="cd-title">In a line</label><input id="cd-title" className="form-input" placeholder="e.g. Late three times in March" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="cd-date">When it happened</label><input id="cd-date" type="date" max={isoDay()} className="form-input" value={f.incident_date} onChange={e => setF({ ...f, incident_date: e.target.value })} /></div>
        {kind.months ? (
          <div><label className="form-label" htmlFor="cd-months">Stays in force for (months)</label><input id="cd-months" type="number" min="0" max="60" className="form-input" placeholder={String(kind.months)} value={f.valid_months} onChange={e => setF({ ...f, valid_months: e.target.value })} /></div>
        ) : <div />}
        <div className="sm:col-span-2"><label className="form-label" htmlFor="cd-details">What happened</label><textarea id="cd-details" rows={4} className="form-input" value={f.details} onChange={e => setF({ ...f, details: e.target.value })} /></div>
        {f.kind !== 'commendation' && f.kind !== 'note' && (
          <div className="sm:col-span-2"><label className="form-label" htmlFor="cd-action">What is expected from now</label><textarea id="cd-action" rows={2} className="form-input" value={f.action} onChange={e => setF({ ...f, action: e.target.value })} /></div>
        )}
        <label className="sm:col-span-2 flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" className="mt-0.5" checked={f.share_with_employee} onChange={e => setF({ ...f, share_with_employee: e.target.checked })} />
          <span>Show it to the employee in self-service, where they acknowledge it and can add their side. They are told.</span>
        </label>
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving || !f.employee_id || !f.title.trim()} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}

function CaseModal({ c, onClose, onChanged }: { c: Case; onClose: () => void; onChanged: (c: Case) => void }) {
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const withdraw = async () => {
    setSaving(true);
    try { const r = await api.post(`/hr/conduct/${c.id}/withdraw`, { reason }); onChanged(r.data.data); setWithdrawing(false); toast.success('Withdrawn'); }
    catch (e) { toast.error(errorText(e, 'Could not withdraw')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${c.kind_label}: ${c.employee_name}`} size="lg">
      <div className="space-y-4 text-sm">
        <div>
          <div className="font-medium text-gray-900">{c.title}</div>
          <div className="text-xs text-gray-500 mt-0.5">
            Happened {day(c.incident_date)} · recorded by {c.issued_by_name || '—'} on {day(c.issued_at)}
            {c.expires_at && !c.withdrawn_at && (c.active ? ` · in force to ${day(c.expires_at)}` : ` · lapsed ${day(c.expires_at)}`)}
            {!c.share_with_employee && ' · not shown to the employee'}
          </div>
        </div>
        {c.details && <div><div className="form-label">What happened</div><p className="whitespace-pre-line text-gray-700">{c.details}</p></div>}
        {c.action && <div><div className="form-label">What is expected</div><p className="whitespace-pre-line text-gray-700">{c.action}</p></div>}
        {c.share_with_employee && (
          <div className="rounded-lg bg-gray-50 p-3">
            {c.acknowledged_at ? (
              <>
                <div className="text-gray-700">Acknowledged {day(c.acknowledged_at)}</div>
                {c.employee_response && <p className="mt-2 text-gray-700 whitespace-pre-line flex gap-2"><MessageSquareQuote className="w-4 h-4 shrink-0 text-gray-400 mt-0.5" />{c.employee_response}</p>}
              </>
            ) : <div className="text-gray-500">Not acknowledged yet.</div>}
          </div>
        )}
        {c.withdrawn_at && <div className="rounded-lg bg-amber-50 text-amber-800 p-3">Withdrawn {day(c.withdrawn_at)}: {c.withdrawn_reason}</div>}
        {!c.withdrawn_at && (withdrawing ? (
          <div className="border-t border-gray-100 pt-4">
            <label className="form-label" htmlFor="cd-why">Why it is withdrawn</label>
            <textarea id="cd-why" rows={2} className="form-input" value={reason} onChange={e => setReason(e.target.value)} />
            <div className="flex justify-end gap-2 mt-2">
              <button className="btn-secondary" onClick={() => setWithdrawing(false)}>Back</button>
              <button className="btn-primary" disabled={saving || !reason.trim()} onClick={withdraw}>Withdraw</button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end border-t border-gray-100 pt-4">
            <button className="btn-secondary inline-flex items-center gap-2" onClick={() => setWithdrawing(true)}><Undo2 className="w-4 h-4" />Withdraw</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
