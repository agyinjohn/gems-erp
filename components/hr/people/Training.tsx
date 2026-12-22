'use client';
import { useEffect, useMemo, useState } from 'react';
import { GraduationCap, Plus, Paperclip, Pencil, Trash2, Search } from 'lucide-react';
import { Modal, EmptyState, Spinner, ConfirmDialog, toast } from '@/components/ui';
import api from '@/lib/api';
import { readDoc, openFile, errorText, day, ghs, type EmployeeLite, type FileData } from '@/lib/people';

type Kind = 'course' | 'certification' | 'licence';
interface Record_ {
  id: string; employee_id: string; employee_name: string; title: string; kind: Kind; provider: string; completed_on: string | null;
  expires_on: string | null; cost: number; notes: string; has_certificate: boolean; certificate_name: string; days_left: number | null;
  status: 'current' | 'expiring' | 'expired';
}
interface Summary { expired: number; expiring: number; spent_this_year: number }

const KIND: Record<Kind, string> = { course: 'Course', certification: 'Certificate', licence: 'Licence' };

function Due({ t }: { t: Record_ }) {
  if (!t.expires_on) return <span className="text-gray-400">Does not expire</span>;
  if (t.status === 'expired') return <span className="text-red-600 font-medium">Expired {day(t.expires_on)}</span>;
  if (t.status === 'expiring') return <span className="text-amber-700 font-medium">{t.days_left === 0 ? 'Expires today' : `Expires in ${t.days_left} day${t.days_left === 1 ? '' : 's'}`}</span>;
  return <span className="text-gray-600">Valid to {day(t.expires_on)}</span>;
}

export default function Training() {
  const [rows, setRows] = useState<Record_[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'due'>('all');
  const [editing, setEditing] = useState<Record_ | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Record_ | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api.get('/hr/training').then(r => { if (live) { setRows(r.data.data); setSummary(r.data.summary); } })
      .catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not load training')); } });
    return () => { live = false; };
  }, [reload]);
  const shown = useMemo(() => (rows || []).filter(t => (filter === 'all' || t.status !== 'current')
    && (!q.trim() || `${t.employee_name} ${t.title} ${t.provider}`.toLowerCase().includes(q.trim().toLowerCase()))), [rows, q, filter]);
  const cert = async (t: Record_) => {
    try { const r = await api.get(`/hr/training/${t.id}/certificate`); openFile(r.data.data); }
    catch (e) { toast.error(errorText(e, 'Could not open the certificate')); }
  };
  const remove = async () => {
    if (!deleting) return;
    try { await api.delete(`/hr/training/${deleting.id}`); setReload(n => n + 1); toast.success('Deleted'); }
    catch (e) { toast.error(errorText(e, 'Could not delete')); }
    finally { setDeleting(null); }
  };

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button onClick={() => setFilter('due')} className="text-left bg-white rounded-xl border border-gray-100 p-4 hover:border-gray-300">
            <div className="text-xs text-gray-500">Expired</div><div className={`text-2xl font-semibold ${summary.expired ? 'text-red-600' : 'text-gray-900'}`}>{summary.expired}</div>
          </button>
          <button onClick={() => setFilter('due')} className="text-left bg-white rounded-xl border border-gray-100 p-4 hover:border-gray-300">
            <div className="text-xs text-gray-500">Expiring within 30 days</div><div className={`text-2xl font-semibold ${summary.expiring ? 'text-amber-700' : 'text-gray-900'}`}>{summary.expiring}</div>
          </button>
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <div className="text-xs text-gray-500">Spent on training this year</div><div className="text-2xl font-semibold text-gray-900">{ghs(summary.spent_this_year)}</div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[12rem] max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="form-input pl-9" placeholder="Search by name, course or provider" value={q} onChange={e => setQ(e.target.value)} aria-label="Search training" />
        </div>
        <select className="form-input w-auto" value={filter} onChange={e => setFilter(e.target.value as typeof filter)} aria-label="Show">
          <option value="all">Everything</option><option value="due">Expired or expiring</option>
        </select>
        <button className="btn-primary inline-flex items-center gap-2 ml-auto" onClick={() => setEditing('new')}><Plus className="w-4 h-4" />Add training</button>
      </div>

      {rows === null ? <Spinner /> : shown.length === 0 ? (
        <EmptyState icon={<GraduationCap className="w-10 h-10 text-gray-300" />} message={rows.length ? 'Nothing matches' : 'No training recorded yet'}
          description="Record courses, certificates and licences with their expiry. HR is told 30 days before one runs out." />
      ) : (
        <ul className="bg-white rounded-xl border border-gray-100 divide-y divide-gray-50">
          {shown.map(t => (
            <li key={t.id} className="px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="flex-1 min-w-[12rem]">
                <div className="font-medium text-gray-800">{t.title} <span className="text-xs font-normal text-gray-500">· {KIND[t.kind]}</span></div>
                <div className="text-xs text-gray-500">{[t.employee_name, t.provider, t.completed_on && `done ${day(t.completed_on)}`, t.cost ? ghs(t.cost) : ''].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="text-sm shrink-0"><Due t={t} /></div>
              <div className="flex gap-1 shrink-0">
                {t.has_certificate && <button className="p-1.5 text-gray-400 hover:text-[#0D3B6E]" aria-label={`Open the certificate for ${t.title}`} onClick={() => cert(t)}><Paperclip className="w-4 h-4" /></button>}
                <button className="p-1.5 text-gray-400 hover:text-[#0D3B6E]" aria-label={`Edit ${t.title}`} onClick={() => setEditing(t)}><Pencil className="w-4 h-4" /></button>
                <button className="p-1.5 text-gray-400 hover:text-red-600" aria-label={`Delete ${t.title}`} onClick={() => setDeleting(t)}><Trash2 className="w-4 h-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <TrainingEditor record={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload(n => n + 1); }} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} title="Delete this record?"
        message={`${deleting?.title} for ${deleting?.employee_name} will be removed, with its certificate.`} danger />
    </div>
  );
}

function TrainingEditor({ record, onClose, onSaved }: { record: Record_ | null; onClose: () => void; onSaved: () => void }) {
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [f, setF] = useState({
    employee_id: record?.employee_id || '', title: record?.title || '', kind: record?.kind || 'course' as Kind, provider: record?.provider || '',
    completed_on: record?.completed_on?.slice(0, 10) || '', expires_on: record?.expires_on?.slice(0, 10) || '', cost: record?.cost ? String(record.cost) : '', notes: record?.notes || '',
  });
  const [file, setFile] = useState<FileData | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!record) api.get('/employees').then(r => setEmployees((r.data.data as EmployeeLite[]).filter(e => e.status !== 'terminated'))).catch(() => {}); }, [record]);
  const save = async () => {
    setSaving(true);
    const body = { ...f, ...(file !== undefined ? { certificate: file } : {}) };
    try { if (record) await api.put(`/hr/training/${record.id}`, body); else await api.post('/hr/training', body); toast.success('Saved'); onSaved(); }
    catch (e) { toast.error(errorText(e, 'Could not save')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={record ? `Edit ${record.title}` : 'Add training'} size="lg">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {record ? <div className="sm:col-span-2 text-sm text-gray-600">For {record.employee_name}</div> : (
          <div className="sm:col-span-2"><label className="form-label" htmlFor="tr-emp">Employee</label>
            <select id="tr-emp" className="form-input" value={f.employee_id} onChange={e => setF({ ...f, employee_id: e.target.value })}>
              <option value="">Choose…</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select></div>
        )}
        <div className="sm:col-span-2"><label className="form-label" htmlFor="tr-title">Course or certificate</label><input id="tr-title" className="form-input" placeholder="e.g. Food handler certificate" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="tr-kind">Kind</label>
          <select id="tr-kind" className="form-input" value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as Kind })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="form-label" htmlFor="tr-prov">Provider</label><input id="tr-prov" className="form-input" value={f.provider} onChange={e => setF({ ...f, provider: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="tr-done">Completed on</label><input id="tr-done" type="date" className="form-input" value={f.completed_on} onChange={e => setF({ ...f, completed_on: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="tr-exp">Expires on</label><input id="tr-exp" type="date" className="form-input" value={f.expires_on} onChange={e => setF({ ...f, expires_on: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="tr-cost">Cost (GH₵)</label><input id="tr-cost" type="number" min="0" className="form-input" value={f.cost} onChange={e => setF({ ...f, cost: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="tr-file">Certificate</label>
          <input id="tr-file" type="file" accept=".pdf,.doc,.docx,image/*" className="block text-sm w-full" onChange={async e => {
            const pick = e.target.files?.[0]; if (!pick) return;
            const r = await readDoc(pick); if (typeof r === 'string') { toast.error(r); e.target.value = ''; } else setFile(r);
          }} />
          {record?.has_certificate && file === undefined && <p className="text-xs text-gray-500 mt-1">Has {record.certificate_name}. Choose a file to replace it.</p>}
        </div>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="tr-notes">Notes</label><textarea id="tr-notes" rows={2} className="form-input" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving || !f.title.trim() || (!record && !f.employee_id)} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}
