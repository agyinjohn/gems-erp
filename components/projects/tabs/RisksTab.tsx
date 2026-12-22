'use client';
import { useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import { toast, Modal, ConfirmDialog } from '@/components/ui';
import { projectPeople } from '@/components/projects/tasks/meta';
import { Plus, ShieldAlert, Flame, Pencil, Trash2 } from 'lucide-react';

type Kind = 'risk' | 'issue';
type Status = 'open' | 'mitigating' | 'closed';
interface Risk {
  id: string; ref: string; kind: Kind; title: string; description: string;
  likelihood: number; impact: number; score: number; status: Status;
  owner: { id: string; name: string } | null; response: string; due_date: string | null;
  closed_at: string | null; closed_note: string; updatedAt: string;
}
interface Props {
  projectId: string;
  project: { manager_id?: unknown; team?: unknown[] } | null;
  canDelete: boolean;
}

const STATUS_LABEL: Record<Status, string> = { open: 'Open', mitigating: 'Being handled', closed: 'Closed' };
const LEVELS = ['', 'Very low', 'Low', 'Medium', 'High', 'Very high'];
function severity(score: number) {
  if (score >= 20) return { word: 'Severe', cls: 'bg-red-100 text-red-800 ring-red-300' };
  if (score >= 12) return { word: 'High', cls: 'bg-orange-100 text-orange-800 ring-orange-300' };
  if (score >= 6) return { word: 'Medium', cls: 'bg-amber-50 text-amber-800 ring-amber-200' };
  return { word: 'Low', cls: 'bg-gray-100 text-gray-700 ring-gray-200' };
}
const errText = (e: unknown, f: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || f;
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');

const EMPTY = { kind: 'risk' as Kind, title: '', description: '', likelihood: 3, impact: 3, owner_id: '', response: '', due_date: '', status: 'open' as Status, closed_note: '' };

export default function RisksTab({ projectId, project, canDelete }: Props) {
  const people = projectPeople(project as Parameters<typeof projectPeople>[0]);
  const [rows, setRows] = useState<Risk[] | null>(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<Risk | 'new' | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [gone, setGone] = useState<Risk | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    let live = true;
    api.get(`/projects/${projectId}/risks`).then(r => { if (live) setRows(r.data.data); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [projectId, tick]);

  const openRows = useMemo(() => (rows || []).filter(r => r.status !== 'closed'), [rows]);
  const closed = useMemo(() => (rows || []).filter(r => r.status === 'closed'), [rows]);

  const start = (r: Risk | 'new', kind: Kind = 'risk') => {
    setForm(r === 'new' ? { ...EMPTY, kind } : {
      kind: r.kind, title: r.title, description: r.description, likelihood: r.likelihood, impact: r.impact,
      owner_id: r.owner?.id || '', response: r.response, due_date: r.due_date ? r.due_date.slice(0, 10) : '', status: r.status, closed_note: r.closed_note,
    });
    setEditing(r);
  };
  const save = async () => {
    if (!form.title.trim()) return toast.error('Give it a short title');
    setSaving(true);
    try {
      const body = { ...form, owner_id: form.owner_id || null, due_date: form.due_date || null };
      if (editing === 'new') {
        const r = (await api.post(`/projects/${projectId}/risks`, body)).data.data as Risk;
        toast.success(`${r.ref} added`);
      } else if (editing) {
        await api.put(`/projects/${projectId}/risks/${editing.id}`, body);
        toast.success(`${editing.ref} saved`);
      }
      setEditing(null);
      setTick(t => t + 1);
    } catch (e) { toast.error(errText(e, 'Could not save it')); } finally { setSaving(false); }
  };
  const setStatus = async (r: Risk, status: Status) => {
    try {
      await api.put(`/projects/${projectId}/risks/${r.id}`, { status });
      setTick(t => t + 1);
    } catch (e) { toast.error(errText(e, 'Could not change it')); }
  };
  const remove = async () => {
    if (!gone) return;
    try { await api.delete(`/projects/${projectId}/risks/${gone.id}`); toast.success(`${gone.ref} deleted`); setTick(t => t + 1); }
    catch (e) { toast.error(errText(e, 'Could not delete it')); }
  };

  const score = form.kind === 'issue' ? form.impact * 5 : form.likelihood * form.impact;
  const sev = severity(score);

  const Card = ({ r }: { r: Risk }) => {
    const s = severity(r.score);
    return (
      <li className="py-3 flex flex-wrap items-start gap-3">
        <span className={`shrink-0 inline-flex flex-col items-center justify-center w-14 rounded-lg ring-1 py-1 ${s.cls}`} aria-label={`Score ${r.score} of 25, ${s.word.toLowerCase()}`}>
          <span className="text-base font-bold leading-none">{r.score}</span>
          <span className="text-[10px] font-semibold mt-0.5">{s.word}</span>
        </span>
        <div className="flex-1 min-w-[200px]">
          <p className="text-sm">
            <span className="font-mono text-xs text-gray-400 mr-1.5">{r.ref}</span>
            <span className={`font-semibold ${r.status === 'closed' ? 'text-gray-500 line-through' : 'text-gray-900'}`}>{r.title}</span>
          </p>
          <p className="text-xs text-gray-500 mt-0.5">
            {r.kind === 'issue' ? `Issue · impact ${LEVELS[r.impact].toLowerCase()}` : `Risk · ${LEVELS[r.likelihood].toLowerCase()} chance, ${LEVELS[r.impact].toLowerCase()} impact`}
            {' · '}{r.owner ? `owned by ${r.owner.name}` : <span className="text-amber-700">no owner</span>}
            {r.due_date && r.status !== 'closed' ? ` · review by ${day(r.due_date)}` : ''}
          </p>
          {r.response && <p className="text-sm text-gray-700 mt-1"><span className="text-gray-500">Plan: </span>{r.response}</p>}
          {r.status === 'closed' && r.closed_note && <p className="text-sm text-gray-600 mt-1"><span className="text-gray-500">Closed: </span>{r.closed_note}</p>}
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <select aria-label={`Status of ${r.ref}`} className="form-input !w-auto !py-1 text-sm" value={r.status} onChange={e => setStatus(r, e.target.value as Status)}>
            {(Object.keys(STATUS_LABEL) as Status[]).map(k => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
          </select>
          <button type="button" className="btn-icon" onClick={() => start(r)} aria-label={`Edit ${r.ref}`}><Pencil className="w-4 h-4" /></button>
          {canDelete && <button type="button" className="btn-icon text-red-600" onClick={() => setGone(r)} aria-label={`Delete ${r.ref}`}><Trash2 className="w-4 h-4" /></button>}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <section className="card" aria-labelledby="risks-h">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="risks-h" className="font-semibold text-gray-900">Risks and issues</h2>
            <p className="text-sm text-gray-500">A risk might happen; an issue already has. Give each an owner and a plan. The worst come first.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => start('new', 'issue')}><Flame className="w-4 h-4" /> Log an issue</button>
            <button type="button" className="btn-primary" onClick={() => start('new', 'risk')}><Plus className="w-4 h-4" /> Add a risk</button>
          </div>
        </div>
        {!rows ? <p className="text-sm text-gray-400 mt-4">Loading…</p> : openRows.length === 0 ? (
          <p className="text-sm text-gray-500 mt-4 flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-gray-300" aria-hidden />Nothing open.</p>
        ) : (
          <ul className="divide-y divide-gray-100 mt-2" aria-label="Open risks and issues">
            {openRows.map(r => <Card key={r.id} r={r} />)}
          </ul>
        )}
        {closed.length > 0 && (
          <div className="mt-3 border-t border-gray-100 pt-3">
            <button type="button" className="text-sm text-gray-600 hover:text-gray-900" aria-expanded={showClosed} onClick={() => setShowClosed(v => !v)}>
              {showClosed ? 'Hide' : 'Show'} {closed.length} closed
            </button>
            {showClosed && <ul className="divide-y divide-gray-100" aria-label="Closed risks and issues">{closed.map(r => <Card key={r.id} r={r} />)}</ul>}
          </div>
        )}
      </section>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? (form.kind === 'issue' ? 'Log an issue' : 'Add a risk') : `Edit ${editing ? editing.ref : ''}`}>
        <div className="space-y-3">
          <div role="radiogroup" aria-label="Kind" className="flex gap-2">
            {(['risk', 'issue'] as Kind[]).map(k => (
              <label key={k} className={`flex-1 cursor-pointer rounded-lg ring-1 px-3 py-2 text-sm ${form.kind === k ? 'ring-[#0D3B6E] bg-blue-50 text-[#0D3B6E]' : 'ring-gray-200 text-gray-700'}`}>
                <input type="radio" className="sr-only" name="rk-kind" checked={form.kind === k} onChange={() => setForm(f => ({ ...f, kind: k }))} />
                <span className="font-semibold">{k === 'risk' ? 'Risk' : 'Issue'}</span>
                <span className="block text-xs text-gray-500">{k === 'risk' ? 'Might happen' : 'Has happened'}</span>
              </label>
            ))}
          </div>
          <div>
            <label htmlFor="rk-title" className="form-label">Title *</label>
            <input id="rk-title" className="form-input" maxLength={200} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder={form.kind === 'issue' ? 'e.g. Supplier delivered the wrong steel' : 'e.g. Rain could delay the roofing'} />
          </div>
          <div>
            <label htmlFor="rk-desc" className="form-label">What it is about</label>
            <textarea id="rk-desc" rows={2} className="form-input resize-none" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {form.kind === 'risk' && (
              <div>
                <label htmlFor="rk-like" className="form-label">How likely</label>
                <select id="rk-like" className="form-input" value={form.likelihood} onChange={e => setForm(f => ({ ...f, likelihood: Number(e.target.value) }))}>
                  {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} · {LEVELS[n]}</option>)}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="rk-imp" className="form-label">Impact</label>
              <select id="rk-imp" className="form-input" value={form.impact} onChange={e => setForm(f => ({ ...f, impact: Number(e.target.value) }))}>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} · {LEVELS[n]}</option>)}
              </select>
            </div>
            <div className={form.kind === 'risk' ? 'col-span-2' : ''}>
              <span className="form-label">Score</span>
              <p className="text-sm"><span className={`inline-block rounded-md ring-1 px-2 py-0.5 font-semibold ${sev.cls}`}>{score} · {sev.word}</span>
                <span className="text-xs text-gray-500 ml-2">{form.kind === 'risk' ? 'chance × impact' : 'impact × 5, since it has happened'}</span></p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rk-owner" className="form-label">Owner</label>
              <select id="rk-owner" className="form-input" value={form.owner_id} onChange={e => setForm(f => ({ ...f, owner_id: e.target.value }))}>
                <option value="">Nobody yet</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rk-due" className="form-label">Review by</label>
              <input id="rk-due" type="date" className="form-input" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
            </div>
          </div>
          <div>
            <label htmlFor="rk-plan" className="form-label">{form.kind === 'issue' ? 'What we are doing about it' : 'How we will prevent or soften it'}</label>
            <textarea id="rk-plan" rows={2} className="form-input resize-none" value={form.response} onChange={e => setForm(f => ({ ...f, response: e.target.value }))} />
          </div>
          {editing !== 'new' && form.status === 'closed' && (
            <div>
              <label htmlFor="rk-close" className="form-label">How it ended</label>
              <input id="rk-close" className="form-input" value={form.closed_note} onChange={e => setForm(f => ({ ...f, closed_note: e.target.value }))} />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!gone} onClose={() => setGone(null)} onConfirm={remove} danger title={`Delete ${gone?.ref}?`} message="It leaves the log for good. To keep a record, close it instead." />
    </div>
  );
}
