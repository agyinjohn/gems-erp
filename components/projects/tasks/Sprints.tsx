'use client';
import { useState } from 'react';
import api from '@/lib/api';
import { Modal, toast } from '@/components/ui';
import { Play, Flag, Plus, Pencil, Trash2, ChevronDown, ChevronRight, Gauge } from 'lucide-react';
import type { Delivery, Sprint, Task, TaskStatus, TaskType, Burndown } from '@/components/projects/types';
import BurndownChart from './BurndownChart';
import {
  STATUSES, STATUS_LABEL, STATUS_BADGE, TASK_TYPES, TYPE_LABEL, TYPE_BADGE, POINT_SCALE, PRIORITY_RANK,
} from './meta';

interface Props {
  projectId: string;
  tasks: Task[];
  delivery: Delivery;
  canManage: boolean;
  reload: () => Promise<void>;
  onOpen: (id: string) => void;
  change: (task: Task, patch: Partial<Task>) => Promise<void>;
}

const errText = (e: unknown, f: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || f;
const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const iso = (s: string) => new Date(s).toISOString().slice(0, 10);
const pts = (n: number) => `${Math.round(n * 10) / 10} pt${n === 1 ? '' : 's'}`;
const sum = (list: Task[]) => list.reduce((s, t) => s + (t.story_points || 0), 0);
const daysLeft = (end: string) => {
  const today = new Date(); const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((new Date(`${iso(end)}T00:00:00Z`).getTime() - t) / 86400000);
};

/**
 * Sprint planning for a software project: the running sprint with its
 * burndown, the sprints coming up, the backlog to plan from, and what past
 * sprints got done.
 */
export default function Sprints({ projectId, tasks, delivery, canManage, reload, onOpen, change }: Props) {
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState<Sprint | null>(null);
  const [moveTo, setMoveTo] = useState('backlog');
  const [editing, setEditing] = useState<Sprint | null>(null);
  const [edit, setEdit] = useState({ name: '', goal: '', start_date: '', end_date: '' });
  const [quick, setQuick] = useState({ name: '', type: 'feature' as TaskType, points: '' });
  const [pastOpen, setPastOpen] = useState<string | null>(null);
  const [pastLine, setPastLine] = useState<Burndown | null>(null);

  const active = delivery.sprints.find(s => s.status === 'active') || null;
  const planned = delivery.sprints.filter(s => s.status === 'planned');
  const past = delivery.sprints.filter(s => s.status === 'completed').reverse();
  const open = delivery.sprints.filter(s => s.status !== 'completed');
  const inSprint = (id: string) => tasks.filter(t => t.sprint_id === id);
  const backlog = tasks.filter(t => !t.sprint_id && t.status !== 'done')
    .sort((a, b) => PRIORITY_RANK[a.priority || 'normal'] - PRIORITY_RANK[b.priority || 'normal'] || (a.position ?? 0) - (b.position ?? 0));
  const velocity = delivery.velocity.average;

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const newSprint = () => run(async () => {
    try { const r = await api.post(`/projects/${projectId}/sprints`, {}); toast.success(`${r.data.data.name} added`); await reload(); }
    catch (e) { toast.error(errText(e, 'Could not add a sprint')); }
  });

  const start = (s: Sprint) => run(async () => {
    try {
      const r = await api.post(`/projects/${projectId}/sprints/${s.id}/start`);
      toast.success(`${s.name} started with ${pts(r.data.data.committed_points)}`);
      for (const w of r.data.warnings || []) toast.info(w);
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not start the sprint')); }
  });

  const end = () => run(async () => {
    if (!ending) return;
    try {
      const r = await api.post(`/projects/${projectId}/sprints/${ending.id}/complete`, { move_to: moveTo });
      const d = r.data.data;
      toast.success(`${ending.name} ended: ${pts(d.completed_points)} done${d.carried_count ? `, ${d.carried_count} moved to ${d.moved_to}` : ''}`);
      setEnding(null);
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not end the sprint')); }
  });

  const saveEdit = () => run(async () => {
    if (!editing) return;
    try {
      await api.put(`/projects/${projectId}/sprints/${editing.id}`, editing.status === 'active'
        ? { name: edit.name, goal: edit.goal, end_date: edit.end_date }
        : edit);
      setEditing(null); await reload();
    } catch (e) { toast.error(errText(e, 'Could not save the sprint')); }
  });

  const remove = (s: Sprint) => run(async () => {
    try {
      const r = await api.delete(`/projects/${projectId}/sprints/${s.id}`);
      toast.success(`${s.name} deleted${r.data.data.returned_to_backlog ? `; ${r.data.data.returned_to_backlog} back in the backlog` : ''}`);
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not delete the sprint')); }
  });

  const addToBacklog = () => run(async () => {
    if (!quick.name.trim()) { toast.error('Give it a name'); return; }
    try {
      await api.post(`/projects/${projectId}/tasks`, {
        name: quick.name.trim(), type: quick.type, story_points: quick.points === '' ? undefined : Number(quick.points),
      });
      setQuick(q => ({ ...q, name: '' }));
      await reload();
    } catch (e) { toast.error(errText(e, 'Could not add it')); }
  });

  const showPast = async (s: Sprint) => {
    if (pastOpen === s.id) { setPastOpen(null); return; }
    setPastOpen(s.id); setPastLine(null);
    try { setPastLine((await api.get(`/projects/${projectId}/sprints/${s.id}/burndown`)).data.data); }
    catch (e) { toast.error(errText(e, 'Could not load the burndown')); }
  };

  const openEdit = (s: Sprint) => { setEditing(s); setEdit({ name: s.name, goal: s.goal, start_date: iso(s.start_date), end_date: iso(s.end_date) }); };

  const rowProps = { sprints: open, onOpen, change };

  return (
    <div className="space-y-5 mb-4">
      {/* Running sprint */}
      {active ? (
        <section aria-labelledby="sprint-now" className="rounded-xl ring-1 ring-blue-100 bg-blue-50/30 p-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h3 id="sprint-now" className="font-bold text-gray-900 flex items-center gap-2">
                {active.name}
                <span className="text-[11px] font-semibold rounded-full px-2 py-0.5 bg-blue-100 text-blue-800">Running</span>
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                {day(active.start_date)} to {day(active.end_date)} · {(() => { const n = daysLeft(active.end_date); return n > 0 ? `${n} day${n === 1 ? '' : 's'} left` : n === 0 ? 'last day' : `${-n} day${n === -1 ? '' : 's'} over`; })()}
              </p>
              {active.goal && <p className="text-sm text-gray-700 mt-1.5">Goal: {active.goal}</p>}
            </div>
            {canManage && (
              <div className="flex gap-2">
                <button type="button" className="btn-secondary !py-1.5" onClick={() => openEdit(active)} aria-label={`Edit ${active.name}`}><Pencil className="w-4 h-4" /></button>
                <button type="button" className="btn-primary !py-1.5" disabled={busy} onClick={() => { setMoveTo(planned[0]?.id || 'backlog'); setEnding(active); }}>
                  <Flag className="w-4 h-4" /> End sprint
                </button>
              </div>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-2 mt-3 text-sm">
            <div className="bg-white rounded-lg px-3 py-2"><dt className="text-xs text-gray-500">Done</dt><dd className="font-semibold">{active.done_count} of {active.task_count} tasks</dd></div>
            <div className="bg-white rounded-lg px-3 py-2"><dt className="text-xs text-gray-500">Points done</dt><dd className="font-semibold">{active.completed_points} of {active.points}</dd></div>
            <div className="bg-white rounded-lg px-3 py-2"><dt className="text-xs text-gray-500">Taken on at start</dt><dd className="font-semibold">{pts(active.committed_points)}</dd></div>
          </dl>
          {delivery.burndown && <div className="mt-3 bg-white rounded-lg p-3"><BurndownChart data={delivery.burndown} title={`${active.name} burndown`} /></div>}
          <SprintRows tasks={inSprint(active.id)} {...rowProps} empty="Nothing in this sprint." showStatus />
        </section>
      ) : (
        <p className="text-sm text-gray-500 rounded-xl bg-gray-50 px-4 py-3">
          No sprint is running. {planned.length ? 'Plan work into the next sprint below, then start it.' : canManage ? 'Add a sprint to start planning.' : 'The project lead plans sprints.'}
        </p>
      )}

      {/* Coming up */}
      {planned.map(s => {
        const list = inSprint(s.id);
        const total = sum(list);
        const heavy = velocity != null && total > velocity * 1.2;
        return (
          <section key={s.id} aria-label={s.name} className="rounded-xl ring-1 ring-gray-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-gray-900">{s.name}</h3>
              <span className="text-xs text-gray-500">{day(s.start_date)} to {day(s.end_date)}</span>
              <span className={`text-xs ${heavy ? 'text-amber-700 font-semibold' : 'text-gray-500'}`}>
                · {list.length} task{list.length === 1 ? '' : 's'}, {pts(total)}{velocity != null && ` (usually ${pts(velocity)})`}
              </span>
              {canManage && (
                <span className="ml-auto flex gap-1.5">
                  <button type="button" className="btn-secondary !py-1 !px-2" onClick={() => openEdit(s)} aria-label={`Edit ${s.name}`}><Pencil className="w-3.5 h-3.5" /></button>
                  <button type="button" className="btn-secondary !py-1 !px-2" onClick={() => remove(s)} disabled={busy} aria-label={`Delete ${s.name}`}><Trash2 className="w-3.5 h-3.5" /></button>
                  <button type="button" className="btn-primary !py-1" onClick={() => start(s)} disabled={busy || !!active}
                    title={active ? `${active.name} is still running` : undefined}>
                    <Play className="w-3.5 h-3.5" /> Start
                  </button>
                </span>
              )}
            </div>
            {s.goal && <p className="text-sm text-gray-600 mt-1">Goal: {s.goal}</p>}
            {heavy && <p className="text-xs text-amber-700 mt-1">More than the team usually finishes in a sprint.</p>}
            <SprintRows tasks={list} {...rowProps} empty="Nothing planned yet. Move work in from the backlog." />
          </section>
        );
      })}

      {canManage && (
        <button type="button" className="btn-secondary" onClick={newSprint} disabled={busy}><Plus className="w-4 h-4" /> New sprint</button>
      )}

      {/* Backlog */}
      <section aria-labelledby="backlog-h" className="rounded-xl ring-1 ring-gray-200 p-4">
        <h3 id="backlog-h" className="font-semibold text-gray-900">
          Backlog <span className="text-xs font-normal text-gray-500">· {backlog.length} task{backlog.length === 1 ? '' : 's'}, {pts(sum(backlog))}
            {delivery.backlog.unestimated > 0 && `, ${delivery.backlog.unestimated} without points`}</span>
        </h3>
        <SprintRows tasks={backlog} {...rowProps} empty="The backlog is empty." />
        <div className="flex flex-wrap items-end gap-2 mt-3 pt-3 border-t border-gray-100">
          <label className="flex-1 min-w-[12rem]">
            <span className="form-label text-xs">Add to backlog</span>
            <input className="form-input" placeholder="What needs doing?" maxLength={200} value={quick.name}
              onChange={e => setQuick({ ...quick, name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') addToBacklog(); }} />
          </label>
          <label>
            <span className="form-label text-xs">Kind</span>
            <select className="form-input" value={quick.type} onChange={e => setQuick({ ...quick, type: e.target.value as TaskType })}>
              {TASK_TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </label>
          <label>
            <span className="form-label text-xs">Points</span>
            <select className="form-input" value={quick.points} onChange={e => setQuick({ ...quick, points: e.target.value })}>
              <option value="">—</option>
              {POINT_SCALE.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <button type="button" className="btn-secondary" onClick={addToBacklog} disabled={busy}><Plus className="w-4 h-4" /> Add</button>
        </div>
      </section>

      {/* Past sprints */}
      {past.length > 0 && (
        <section aria-labelledby="past-h" className="rounded-xl ring-1 ring-gray-200 p-4">
          <h3 id="past-h" className="font-semibold text-gray-900 flex items-center gap-2">
            <Gauge className="w-4 h-4 text-gray-400" /> Past sprints
            {velocity != null && <span className="text-xs font-normal text-gray-500">· velocity {pts(velocity)} a sprint (last {delivery.velocity.recent.length})</span>}
          </h3>
          <ul className="mt-2 divide-y divide-gray-100">
            {past.map(s => (
              <li key={s.id}>
                <button type="button" aria-expanded={pastOpen === s.id} onClick={() => showPast(s)}
                  className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-left text-sm hover:bg-gray-50 rounded">
                  {pastOpen === s.id ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
                  <span className="font-medium text-gray-800 w-24">{s.name}</span>
                  <span className="text-gray-500 text-xs">{day(s.start_date)} to {day(s.end_date)}</span>
                  <span className="ml-auto text-xs text-gray-600 tabular-nums">
                    {s.completed_points} of {s.committed_points} pts done{s.carried_count ? ` · ${s.carried_count} moved on` : ''}
                  </span>
                </button>
                {pastOpen === s.id && (
                  <div className="pb-3 pl-6">{pastLine ? <BurndownChart data={pastLine} title={`${s.name} burndown`} /> : <p className="text-xs text-gray-400">Loading…</p>}</div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal open={!!ending} onClose={() => setEnding(null)} title={`End ${ending?.name || 'sprint'}`}>
        {ending && (() => {
          const left = inSprint(ending.id).filter(t => t.status !== 'done');
          return (
            <div className="space-y-3">
              <p className="text-sm text-gray-600">
                {ending.done_count} of {ending.task_count} tasks done ({pts(ending.completed_points)}). Done work stays with this sprint and counts toward the team&apos;s velocity.
              </p>
              {left.length > 0 ? (
                <label className="block">
                  <span className="form-label">Move the {left.length} unfinished task{left.length === 1 ? '' : 's'} to</span>
                  <select className="form-input" value={moveTo} onChange={e => setMoveTo(e.target.value)}>
                    {planned.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    <option value="backlog">The backlog</option>
                  </select>
                </label>
              ) : <p className="text-sm text-green-700">Everything in it is done.</p>}
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={() => setEnding(null)}>Cancel</button>
                <button type="button" className="btn-primary" onClick={end} disabled={busy}>End sprint</button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit ${editing?.name || 'sprint'}`}>
        <div className="space-y-3">
          <label className="block"><span className="form-label">Name</span>
            <input className="form-input" maxLength={80} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
          <label className="block"><span className="form-label">Goal</span>
            <textarea className="form-input" rows={2} maxLength={500} value={edit.goal} onChange={e => setEdit({ ...edit, goal: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-2">
            <label><span className="form-label">Starts</span>
              <input type="date" className="form-input" value={edit.start_date} disabled={editing?.status === 'active'} onChange={e => setEdit({ ...edit, start_date: e.target.value })} /></label>
            <label><span className="form-label">Ends</span>
              <input type="date" className="form-input" value={edit.end_date} onChange={e => setEdit({ ...edit, end_date: e.target.value })} /></label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button type="button" className="btn-primary" onClick={saveEdit} disabled={busy}>Save</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SprintRows({ tasks, sprints, onOpen, change, empty, showStatus = false }: {
  tasks: Task[]; sprints: Sprint[]; onOpen: (id: string) => void; change: (t: Task, p: Partial<Task>) => Promise<void>;
  empty: string; showStatus?: boolean;
}) {
  if (!tasks.length) return <p className="text-sm text-gray-400 mt-2">{empty}</p>;
  return (
    <ul className="mt-2 divide-y divide-gray-100 rounded-lg ring-1 ring-gray-100 bg-white overflow-hidden">
      {tasks.map(t => {
        const type = t.type || 'task';
        return (
          <li key={t.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
            <span className={`text-[10px] font-semibold rounded px-1.5 py-0.5 ${TYPE_BADGE[type]}`}>{TYPE_LABEL[type]}</span>
            <button type="button" onClick={() => onOpen(t.id)} className={`min-w-0 flex-1 basis-40 text-left text-sm truncate ${t.status === 'done' ? 'text-gray-400 line-through' : 'text-gray-800'}`}>
              {t.name}{t.assignee_id?.name && <span className="text-xs text-gray-400"> · {t.assignee_id.name}</span>}
            </button>
            <select aria-label={`Points for ${t.name}`} className="text-xs rounded-md border-gray-200 py-1 pl-2 pr-6 w-16"
              value={t.story_points ?? ''} onChange={e => change(t, { story_points: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">— pts</option>
              {[...new Set([...POINT_SCALE, ...(t.story_points != null ? [t.story_points] : [])])].sort((a, b) => a - b).map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            {showStatus && (
              <select aria-label={`Status of ${t.name}`} className={`text-xs font-semibold rounded-md border-0 py-1 pl-2 pr-6 ${STATUS_BADGE[t.status]}`}
                value={t.status} onChange={e => change(t, { status: e.target.value as TaskStatus })}>
                {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            )}
            {t.status !== 'done' && (
              <select aria-label={`Sprint for ${t.name}`} className="text-xs rounded-md border-gray-200 py-1 pl-2 pr-6"
                value={t.sprint_id || ''} onChange={e => change(t, { sprint_id: e.target.value || null })}>
                <option value="">Backlog</option>
                {sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}
          </li>
        );
      })}
    </ul>
  );
}
