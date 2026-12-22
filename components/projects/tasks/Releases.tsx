'use client';
import { useState } from 'react';
import api from '@/lib/api';
import { ConfirmDialog, toast } from '@/components/ui';
import { Rocket, Plus, Copy, Trash2, Bug } from 'lucide-react';
import type { Delivery, Release, Task } from '@/components/projects/types';
import { STATUS_LABEL, STATUS_BADGE, TYPE_LABEL, TYPE_BADGE } from './meta';

interface Props {
  projectId: string;
  tasks: Task[];
  delivery: Delivery;
  canManage: boolean;
  reload: () => Promise<void>;
  onOpen: (id: string) => void;
}

const errText = (e: unknown, f: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || f;
const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Versions that ship to the client. Work is put in a release from the task;
 * shipping writes the notes from what was finished, grouped by kind.
 */
export default function Releases({ projectId, tasks, delivery, canManage, reload, onOpen }: Props) {
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', target_date: '', description: '' });
  const [blocked, setBlocked] = useState<{ release: Release; message: string } | null>(null);
  const [removing, setRemoving] = useState<Release | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const planned = delivery.releases.filter(r => r.status === 'planned');
  const shipped = delivery.releases.filter(r => r.status === 'released').sort((a, b) => +new Date(b.released_at || 0) - +new Date(a.released_at || 0));
  const inRelease = (id: string) => tasks.filter(t => t.release_id === id);

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const create = () => run(async () => {
    if (!form.name.trim()) { toast.error('Name the release, such as v1.2'); return; }
    try {
      await api.post(`/projects/${projectId}/releases`, { ...form, name: form.name.trim(), target_date: form.target_date || null });
      setForm({ name: '', target_date: '', description: '' });
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not add the release')); }
  });

  const ship = (r: Release, leaveOutOpen = false) => run(async () => {
    try {
      const res = await api.post(`/projects/${projectId}/releases/${r.id}/ship`, { leave_out_open: leaveOutOpen });
      toast.success(`${r.name} shipped${res.data.left_out ? `; ${res.data.left_out} unfinished left out` : ''}`);
      setBlocked(null);
      await reload();
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status === 409) setBlocked({ release: r, message: errText(e, '') });
      else toast.error(errText(e, 'Could not ship the release'));
    }
  });

  const saveNotes = (r: Release) => run(async () => {
    try { await api.put(`/projects/${projectId}/releases/${r.id}`, { notes: notes[r.id] }); toast.success('Notes saved'); await reload(); }
    catch (e) { toast.error(errText(e, 'Could not save the notes')); }
  });

  const remove = () => run(async () => {
    if (!removing) return;
    try { await api.delete(`/projects/${projectId}/releases/${removing.id}`); toast.success(`${removing.name} deleted`); await reload(); }
    catch (e) { toast.error(errText(e, 'Could not delete the release')); }
  });

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success('Notes copied'); } catch { toast.error('Could not copy; select the text instead'); }
  };

  return (
    <div className="space-y-4 mb-4">
      {planned.length === 0 && shipped.length === 0 && (
        <p className="text-sm text-gray-500 rounded-xl bg-gray-50 px-4 py-3">
          No releases yet. {canManage ? 'Add one below, then put finished work in it from each task.' : 'The project lead plans releases.'}
        </p>
      )}

      {planned.map(r => {
        const list = inRelease(r.id);
        const pct = r.task_count ? Math.round((r.done_count / r.task_count) * 100) : 0;
        return (
          <section key={r.id} aria-label={`Release ${r.name}`} className="rounded-xl ring-1 ring-gray-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-gray-900">{r.name}</h3>
              {r.target_date && <span className="text-xs text-gray-500">target {day(r.target_date)}</span>}
              {r.open_bugs > 0 && <span className="text-xs text-red-700 inline-flex items-center gap-1"><Bug className="w-3.5 h-3.5" /> {r.open_bugs} open bug{r.open_bugs === 1 ? '' : 's'}</span>}
              {canManage && (
                <span className="ml-auto flex gap-1.5">
                  <button type="button" className="btn-secondary !py-1 !px-2" aria-label={`Delete ${r.name}`} onClick={() => setRemoving(r)}><Trash2 className="w-3.5 h-3.5" /></button>
                  <button type="button" className="btn-primary !py-1" onClick={() => ship(r)} disabled={busy || r.task_count === 0}>
                    <Rocket className="w-3.5 h-3.5" /> Ship {r.name}
                  </button>
                </span>
              )}
            </div>
            {r.description && <p className="text-sm text-gray-600 mt-1">{r.description}</p>}
            <div className="mt-2 flex items-center gap-3">
              <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden" role="img" aria-label={`${r.done_count} of ${r.task_count} done`}>
                <div className="h-full bg-green-600 rounded-full" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-xs text-gray-600 tabular-nums whitespace-nowrap">{r.done_count} of {r.task_count} done</span>
            </div>
            {list.length ? (
              <ul className="mt-2 divide-y divide-gray-100 rounded-lg ring-1 ring-gray-100 bg-white">
                {list.map(t => (
                  <li key={t.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <span className={`text-[10px] font-semibold rounded px-1.5 py-0.5 ${TYPE_BADGE[t.type || 'task']}`}>{TYPE_LABEL[t.type || 'task']}</span>
                    <button type="button" className="flex-1 min-w-0 truncate text-left text-gray-800" onClick={() => onOpen(t.id)}>{t.name}</button>
                    <span className={`text-[11px] font-semibold rounded px-1.5 py-0.5 ${STATUS_BADGE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-gray-400 mt-2">No work in it yet. Open a task and choose this release.</p>}
          </section>
        );
      })}

      {canManage && (
        <section aria-labelledby="new-rel" className="rounded-xl ring-1 ring-dashed ring-gray-200 p-4">
          <h3 id="new-rel" className="text-sm font-semibold text-gray-800">New release</h3>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 mt-2 items-end">
            <label className="col-span-1"><span className="form-label text-xs">Version</span>
              <input className="form-input" placeholder="v1.2" maxLength={60} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label className="col-span-1 sm:col-span-2"><span className="form-label text-xs">Target date</span>
              <input type="date" className="form-input" value={form.target_date} onChange={e => setForm({ ...form, target_date: e.target.value })} /></label>
            <label className="col-span-2"><span className="form-label text-xs">What it&apos;s for (optional)</span>
              <input className="form-input" maxLength={1000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
            <button type="button" className="btn-secondary justify-center" onClick={create} disabled={busy}><Plus className="w-4 h-4" /> Add</button>
          </div>
        </section>
      )}

      {shipped.length > 0 && (
        <section aria-labelledby="shipped-h">
          <h3 id="shipped-h" className="text-sm font-semibold text-gray-800 mb-2">Shipped</h3>
          <ul className="space-y-2">
            {shipped.map(r => (
              <li key={r.id} className="rounded-xl ring-1 ring-gray-200 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-semibold text-gray-900">{r.name}</h4>
                  <span className="text-[11px] font-semibold rounded-full px-2 py-0.5 bg-green-50 text-green-700">Shipped {r.released_at && day(r.released_at)}</span>
                  <span className="text-xs text-gray-500">{r.done_count} task{r.done_count === 1 ? '' : 's'}</span>
                  <button type="button" className="ml-auto btn-secondary !py-1" onClick={() => copy(notes[r.id] ?? r.notes)}><Copy className="w-3.5 h-3.5" /> Copy notes</button>
                </div>
                <label className="block mt-2">
                  <span className="sr-only">Release notes for {r.name}</span>
                  <textarea className="form-input font-mono text-xs" rows={Math.min(14, (notes[r.id] ?? r.notes).split('\n').length + 1)}
                    readOnly={!canManage} value={notes[r.id] ?? r.notes} onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))} />
                </label>
                {canManage && notes[r.id] !== undefined && notes[r.id] !== r.notes && (
                  <button type="button" className="btn-secondary !py-1 mt-2" onClick={() => saveNotes(r)} disabled={busy}>Save notes</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog open={!!blocked} onClose={() => setBlocked(null)} onConfirm={() => blocked && ship(blocked.release, true)}
        title={`Ship ${blocked?.release.name || ''} without the unfinished work?`}
        message={`${blocked?.message || ''} They will be taken out of the release, and the notes will list only what is done.`} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} danger
        title={`Delete ${removing?.name || 'the release'}?`} message="Its work stays on the project, no longer in a release." />
    </div>
  );
}
