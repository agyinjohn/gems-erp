'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import api from '@/lib/api';
import { toast } from '@/components/ui';
import {
  X, Trash2, Paperclip, Send, CheckSquare, Square, Plus, History, MessageSquare, FileText, Loader2, Pencil, Hourglass, Timer,
} from 'lucide-react';
import type { Milestone, Task, TaskActivity, ProjectDoc, ChecklistItem, Delivery } from '@/components/projects/types';
import {
  STATUSES, STATUS_LABEL, STATUS_DOT, PRIORITIES, PRIORITY_LABEL, TASK_TYPES, TYPE_LABEL, POINT_SCALE, assigneeId, dayKey, dueState, DUE_TONE, shortDay, type ProjectPerson,
} from './meta';

interface Props {
  projectId: string;
  taskId: string;
  /** The row from the list, shown at once while the full task loads. */
  initial?: Task;
  people: ProjectPerson[];
  milestones: Milestone[];
  /** Every task on the project, to pick what this one waits for. */
  allTasks: Task[];
  stageWord: string;
  canDelete: boolean;
  /** Whether weight (how much the task counts toward its stage) can be set. */
  canWeigh: boolean;
  /** Whoever is looking is on the project, so can time work on the task. */
  canTime?: boolean;
  /** Software projects: sprints and releases to plan the task into. */
  delivery?: Delivery | null;
  onClose: () => void;
  /** A field changed: the task as the server now has it. */
  onSaved: (task: Task) => void;
  onDelete: (task: Task) => void;
  /** Comments or files changed, so the counts on the cards move. */
  onCounts: (taskId: string, counts: { comment_count?: number; file_count?: number }) => void;
}

const FIELD_LABEL: Record<string, string> = {
  status: 'status', priority: 'priority', assignee: 'assignee', due_date: 'due date', start_date: 'start date',
  estimate_hours: 'estimate', stage: 'stage', name: 'name', waits_for: 'what it waits for',
  type: 'kind', story_points: 'points', sprint: 'sprint', release: 'release',
};
const when = (d: string) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const errText = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/**
 * One task, opened from the board, the list or a notification.
 *
 * Everything saves as it changes (a choice at once, typing when you leave the
 * box), so there is no Save button to forget. Comments and the task's history
 * share one timeline, oldest first, the way a conversation reads.
 */
export default function TaskPanel({
  projectId, taskId, initial, people, milestones, allTasks, stageWord, canDelete, canWeigh, canTime, delivery,
  onClose, onSaved, onDelete, onCounts,
}: Props) {
  const [task, setTask] = useState<Task | null>(initial || null);
  const [activity, setActivity] = useState<TaskActivity[]>([]);
  const [files, setFiles] = useState<ProjectDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState({ name: initial?.name || '', description: initial?.description || '', estimate: initial?.estimate_hours?.toString() || '' });
  const [newItem, setNewItem] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [uploading, setUploading] = useState(false);
  const [hours, setHours] = useState<{ booked: number; approved: number } | null>(null);
  const [timing, setTiming] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const base = `/projects/${projectId}/tasks/${taskId}`;

  useEffect(() => {
    let live = true;
    api.get(base).then(r => {
      if (!live) return;
      const d = r.data.data;
      setTask(d.task);
      setActivity(d.activity || []);
      setFiles(d.files || []);
      setHours(d.hours || null);
      setDraft({ name: d.task.name || '', description: d.task.description || '', estimate: d.task.estimate_hours?.toString() || '' });
    }).catch(e => {
      if (!live) return;
      toast.error(errText(e, 'Could not open the task'));
      onClose();
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  // Escape closes; focus moves into the panel so keyboard users land in it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const reloadActivity = async () => {
    try { setActivity((await api.get(base)).data.data.activity || []); } catch { /* the change itself saved */ }
  };

  const save = async (patch: Record<string, unknown>) => {
    if (!task) return;
    try {
      const r = await api.put(base, patch);
      // The server sends the assignee as a bare id; show it by name.
      const aid = r.data.data.assignee_id ? String(r.data.data.assignee_id) : '';
      const who = people.find(p => p.id === aid);
      const saved: Task = {
        ...task, ...r.data.data, id: task.id,
        assignee_id: aid ? (who ? { _id: aid, name: who.name } : task.assignee_id) : null,
      };
      setTask(saved);
      onSaved(saved);
      for (const w of r.data.warnings || []) toast.info(w);
      const knock = r.data.knock_on || [];
      if (knock.length) {
        toast.info(`${knock.length} task${knock.length === 1 ? ' waiting for this now starts' : 's waiting for this now start'} too early. See the note above the tasks.`);
      }
      reloadActivity();
    } catch (e) {
      toast.error(errText(e, 'Could not save'));
    }
  };

  // ── checklist ──
  const checklist = task?.checklist || [];
  const sendChecklist = (items: ChecklistItem[]) => save({
    checklist: items.map(c => ({ id: c._id || c.id, text: c.text, done: c.done })),
  });
  const toggleItem = (i: number) => {
    const items = checklist.map((c, j) => (j === i ? { ...c, done: !c.done } : c));
    setTask(t => (t ? { ...t, checklist: items } : t));
    sendChecklist(items);
  };
  const addItem = () => {
    const text = newItem.trim();
    if (!text) return;
    setNewItem('');
    sendChecklist([...checklist, { text, done: false }]);
  };
  const removeItem = (i: number) => sendChecklist(checklist.filter((_, j) => j !== i));

  // ── labels ──
  const labels = task?.labels || [];
  const addLabel = () => {
    const l = newLabel.trim();
    if (!l) return;
    setNewLabel('');
    if (labels.some(x => x.toLowerCase() === l.toLowerCase())) return;
    save({ labels: [...labels, l] });
  };

  // ── files ──
  const attach = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', 'other');
      fd.append('task_id', taskId);
      const r = await api.post(`/projects/${projectId}/documents`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const next = [r.data.data, ...files];
      setFiles(next);
      onCounts(taskId, { file_count: next.length });
      toast.success('File attached');
    } catch (e) {
      toast.error(errText(e, 'Could not attach the file'));
    } finally { setUploading(false); }
  };

  const commentCount = activity.filter(a => a.kind === 'comment').length;

  if (!task) return null;
  const due = dueState(task);

  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <button type="button" aria-label="Close task" className="absolute inset-0 bg-black/30 cursor-default" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Task: ${task.name}`}
        className="relative w-full max-w-xl h-full bg-white shadow-2xl flex flex-col outline-none"
      >
        {/* Header */}
        <div className="flex items-start gap-3 px-5 py-4 border-b border-gray-100">
          <div className="flex-1 min-w-0">
            <label htmlFor="task-name" className="sr-only">Task name</label>
            <input
              id="task-name"
              className="w-full text-lg font-bold text-gray-900 bg-transparent rounded-lg px-1 -mx-1 focus:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#0D3B6E]/20"
              value={draft.name}
              onChange={e => setDraft(d => ({ ...d, name: e.target.value }))}
              onBlur={() => { if (draft.name.trim() && draft.name.trim() !== task.name) save({ name: draft.name.trim() }); else setDraft(d => ({ ...d, name: task.name })); }}
            />
            {due && <p className={`text-xs mt-0.5 ${DUE_TONE[due]}`}>{due === 'late' ? 'Overdue' : due === 'today' ? 'Due today' : 'Due tomorrow'}</p>}
          </div>
          {canDelete && (
            <button type="button" onClick={() => onDelete(task)} className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50" aria-label="Delete task">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={onClose} className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* Fields */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status" id="t-status">
              <select id="t-status" className="form-input" value={task.status} onChange={e => save({ status: e.target.value })}>
                {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </Field>
            <Field label="Priority" id="t-priority">
              <select id="t-priority" className="form-input" value={task.priority || 'normal'} onChange={e => save({ priority: e.target.value })}>
                {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </Field>
            {delivery && (
              <>
                <Field label="Kind" id="t-type">
                  <select id="t-type" className="form-input" value={task.type || 'task'} onChange={e => save({ type: e.target.value })}>
                    {TASK_TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
                  </select>
                </Field>
                <Field label="Points" id="t-points">
                  <select id="t-points" className="form-input" value={task.story_points ?? ''} onChange={e => save({ story_points: e.target.value === '' ? null : Number(e.target.value) })}>
                    <option value="">Not sized</option>
                    {[...new Set([...POINT_SCALE, ...(task.story_points != null ? [task.story_points] : [])])].sort((a, b) => a - b).map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </Field>
                <Field label="Sprint" id="t-sprint">
                  <select id="t-sprint" className="form-input" value={task.sprint_id || ''} onChange={e => save({ sprint_id: e.target.value || null })}>
                    <option value="">Backlog</option>
                    {delivery.sprints.filter(s => s.status !== 'completed' || s.id === task.sprint_id).map(s => (
                      <option key={s.id} value={s.id} disabled={s.status === 'completed'}>{s.name}{s.status === 'active' ? ' (running)' : s.status === 'completed' ? ' (finished)' : ''}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Release" id="t-release">
                  <select id="t-release" className="form-input" value={task.release_id || ''} onChange={e => save({ release_id: e.target.value || null })}>
                    <option value="">None</option>
                    {delivery.releases.filter(r => r.status === 'planned' || r.id === task.release_id).map(r => (
                      <option key={r.id} value={r.id} disabled={r.status === 'released'}>{r.name}{r.status === 'released' ? ' (shipped)' : ''}</option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <Field label="Assigned to" id="t-assignee">
              <select id="t-assignee" className="form-input" value={assigneeId(task)} onChange={e => save({ assignee_id: e.target.value || null })}>
                <option value="">Nobody yet</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label={stageWord} id="t-stage">
              <select id="t-stage" className="form-input" value={task.milestone_id || ''} onChange={e => save({ milestone_id: e.target.value || null })}>
                <option value="">None</option>
                {milestones.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            <Field label="Start" id="t-start">
              <input id="t-start" type="date" className="form-input" value={dayKey(task.start_date)} onChange={e => save({ start_date: e.target.value || null })} />
            </Field>
            <Field label="Due" id="t-due">
              <input id="t-due" type="date" className="form-input" value={dayKey(task.due_date)} onChange={e => save({ due_date: e.target.value || null })} />
            </Field>
            <Field label="Estimate (hours)" id="t-est">
              <input
                id="t-est" type="number" min={0} step="0.5" className="form-input" placeholder="—"
                value={draft.estimate}
                onChange={e => setDraft(d => ({ ...d, estimate: e.target.value }))}
                onBlur={() => {
                  const next = draft.estimate === '' ? null : Number(draft.estimate);
                  if (next !== (task.estimate_hours ?? null)) save({ estimate_hours: next });
                }}
              />
              {hours && (hours.booked > 0 || task.estimate_hours) ? (
                <p className={`text-xs mt-1 ${task.estimate_hours && hours.booked > task.estimate_hours ? 'text-red-600' : 'text-gray-500'}`}>
                  {hours.booked}h booked{task.estimate_hours ? ` of ${task.estimate_hours}h` : ''}
                  {hours.booked > hours.approved && <span className="text-gray-400"> ({hours.approved}h approved)</span>}
                </p>
              ) : null}
            </Field>
            {canTime && task.status !== 'done' && (
              <div className="flex items-end">
                <button type="button" className="btn-secondary w-full justify-center" disabled={timing}
                  onClick={async () => {
                    setTiming(true);
                    try {
                      const r = await api.post('/timesheets/timer/start', { project_id: projectId, task_id: taskId });
                      toast.success(r.data.data.booked ? `Clock started. The one that was running was booked: ${r.data.data.booked.hours}h` : 'Clock started. Stop it on Timesheets.');
                    } catch (e) { toast.error(errText(e, 'Could not start the clock')); }
                    finally { setTiming(false); }
                  }}>
                  <Timer className="w-4 h-4" /> Start clock
                </button>
              </div>
            )}
            {canWeigh && (
              <Field label={`Counts toward ${stageWord.toLowerCase()}`} id="t-weight">
                <input
                  id="t-weight" type="number" min={0} className="form-input" defaultValue={task.weight}
                  onBlur={e => { const w = Number(e.target.value); if (Number.isFinite(w) && w !== task.weight) save({ weight: w }); }}
                />
              </Field>
            )}
          </div>

          {/* Labels */}
          <section aria-labelledby="t-labels-h">
            <h3 id="t-labels-h" className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Labels</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {labels.map(l => (
                <span key={l} className="inline-flex items-center gap-1 text-xs bg-[#0D3B6E]/5 text-[#0D3B6E] rounded-full pl-2.5 pr-1 py-0.5">
                  {l}
                  <button type="button" aria-label={`Remove label ${l}`} onClick={() => save({ labels: labels.filter(x => x !== l) })} className="p-0.5 rounded-full hover:bg-[#0D3B6E]/10">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {labels.length < 8 && (
                <input
                  aria-label="Add a label"
                  className="text-xs border border-dashed border-gray-300 rounded-full px-2.5 py-1 w-28 focus:outline-none focus:border-[#0D3B6E]"
                  placeholder="+ label"
                  value={newLabel}
                  maxLength={30}
                  onChange={e => setNewLabel(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLabel(); } }}
                  onBlur={addLabel}
                />
              )}
            </div>
          </section>

          {/* Dependencies */}
          <Dependencies task={task} allTasks={allTasks} onChange={ids => save({ depends_on: ids })} />

          {/* Description */}
          <section>
            <label htmlFor="t-desc" className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 block">Description</label>
            <textarea
              id="t-desc"
              rows={4}
              className="form-input"
              placeholder="What needs doing, and what counts as done"
              value={draft.description}
              onChange={e => setDraft(d => ({ ...d, description: e.target.value }))}
              onBlur={() => { if (draft.description !== (task.description || '')) save({ description: draft.description }); }}
            />
          </section>

          {/* Checklist */}
          <section aria-labelledby="t-check-h">
            <div className="flex items-center justify-between mb-2">
              <h3 id="t-check-h" className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Checklist</h3>
              {checklist.length > 0 && <span className="text-xs text-gray-400">{checklist.filter(c => c.done).length}/{checklist.length}</span>}
            </div>
            {checklist.length > 0 && (
              <div className="h-1 bg-gray-100 rounded-full overflow-hidden mb-2">
                <div className="h-full bg-green-500 rounded-full" style={{ width: `${(checklist.filter(c => c.done).length / checklist.length) * 100}%` }} />
              </div>
            )}
            <ul className="space-y-1">
              {checklist.map((c, i) => (
                <li key={c._id || c.id || i} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-gray-50">
                  <button type="button" role="checkbox" aria-checked={c.done} aria-label={c.text} onClick={() => toggleItem(i)} className="text-gray-500 hover:text-[#0D3B6E]">
                    {c.done ? <CheckSquare className="w-4 h-4 text-green-600" /> : <Square className="w-4 h-4" />}
                  </button>
                  <span className={`flex-1 text-sm ${c.done ? 'line-through text-gray-400' : 'text-gray-700'}`}>{c.text}</span>
                  <button type="button" aria-label={`Remove ${c.text}`} onClick={() => removeItem(i)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-gray-300 hover:text-red-500">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2 mt-1.5">
              <input
                aria-label="New checklist item"
                className="form-input !py-1.5 text-sm"
                placeholder="Add a step"
                value={newItem}
                maxLength={300}
                onChange={e => setNewItem(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }}
              />
              <button type="button" onClick={addItem} className="btn-secondary !py-1.5" aria-label="Add step"><Plus className="w-4 h-4" /></button>
            </div>
          </section>

          {/* Files */}
          <section aria-labelledby="t-files-h">
            <div className="flex items-center justify-between mb-2">
              <h3 id="t-files-h" className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Files</h3>
              <label className={`inline-flex items-center gap-1 text-xs font-semibold text-[#0D3B6E] cursor-pointer hover:underline ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
                {uploading ? 'Attaching…' : 'Attach a file'}
                <input type="file" className="sr-only" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) attach(f); }} />
              </label>
            </div>
            {files.length === 0 ? (
              <p className="text-xs text-gray-400">No files on this task. They also appear with the project&apos;s files.</p>
            ) : (
              <ul className="space-y-1">
                {files.map(f => (
                  <li key={f.id}>
                    <a href={f.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-gray-700 hover:text-[#0D3B6E] rounded-lg px-1 py-1 hover:bg-gray-50">
                      <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <span className="truncate flex-1">{f.name}</span>
                      <span className="text-xs text-gray-400 flex-shrink-0">{f.uploaded_by?.name}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Timeline */}
          <section aria-labelledby="t-activity-h">
            <h3 id="t-activity-h" className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
              Comments &amp; history {commentCount > 0 && <span className="normal-case font-normal text-gray-400">· {commentCount} comment{commentCount === 1 ? '' : 's'}</span>}
            </h3>
            {loading ? (
              <p className="text-sm text-gray-400">Loading…</p>
            ) : (
              <ol className="space-y-3">
                {activity.map(a => (
                  <ActivityRow
                    key={a.id} a={a} people={people}
                    base={base} canModerate={canDelete}
                    onChanged={next => setActivity(list => {
                      const out = next ? list.map(x => (x.id === a.id ? next : x)) : list.filter(x => x.id !== a.id);
                      onCounts(taskId, { comment_count: out.filter(x => x.kind === 'comment').length });
                      return out;
                    })}
                  />
                ))}
              </ol>
            )}
          </section>
        </div>

        <CommentBox
          base={base}
          people={people}
          onPosted={c => setActivity(list => {
            const out = [...list, c];
            onCounts(taskId, { comment_count: out.filter(x => x.kind === 'comment').length });
            return out;
          })}
        />
      </div>
    </div>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="form-label text-xs">{label}</label>
      {children}
    </div>
  );
}

/** A comment with its @names picked out, or a line of history. */
function ActivityRow({ a, people, base, canModerate, onChanged }: {
  a: TaskActivity; people: ProjectPerson[]; base: string; canModerate: boolean;
  onChanged: (next: TaskActivity | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(a.body || '');

  if (a.kind === 'change') {
    const parts = (a.changes || []).map(c => (c.field === 'created'
      ? 'created this task'
      : c.field === 'pushed_back'
        ? `moved it ${c.to} later because ${c.from} moved`
        : `changed ${FIELD_LABEL[c.field] || c.field} from ${c.from} to ${c.to}`));
    return (
      <li className="flex items-start gap-2 text-xs text-gray-500">
        <History className="w-3.5 h-3.5 mt-0.5 text-gray-300 flex-shrink-0" />
        <span><span className="font-medium text-gray-700">{a.author_name}</span> {parts.join('; ')} · <time dateTime={a.createdAt}>{when(a.createdAt)}</time></span>
      </li>
    );
  }

  const saveEdit = async () => {
    try {
      const r = await api.put(`${base}/comments/${a.id}`, { body: text });
      onChanged({ ...a, ...r.data.data, id: a.id });
      setEditing(false);
    } catch (e) { toast.error(errText(e, 'Could not save the comment')); }
  };
  const remove = async () => {
    try { await api.delete(`${base}/comments/${a.id}`); onChanged(null); }
    catch (e) { toast.error(errText(e, 'Could not remove the comment')); }
  };

  return (
    <li className="flex items-start gap-2">
      <MessageSquare className="w-3.5 h-3.5 mt-1 text-[#0D3B6E]/40 flex-shrink-0" />
      <div className="flex-1 min-w-0 bg-gray-50 rounded-xl px-3 py-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-gray-800">{a.author_name}</span>
          <time dateTime={a.createdAt} className="text-gray-400">{when(a.createdAt)}{a.edited_at ? ' · edited' : ''}</time>
          <span className="flex-1" />
          {a.mine && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="text-gray-400 hover:text-gray-700" aria-label="Edit comment"><Pencil className="w-3 h-3" /></button>
          )}
          {(a.mine || canModerate) && !editing && (
            <button type="button" onClick={remove} className="text-gray-400 hover:text-red-600" aria-label="Remove comment"><Trash2 className="w-3 h-3" /></button>
          )}
        </div>
        {editing ? (
          <div className="mt-1.5 space-y-1.5">
            <textarea aria-label="Edit comment" className="form-input text-sm" rows={3} value={text} onChange={e => setText(e.target.value)} />
            <div className="flex gap-2 justify-end">
              <button type="button" className="btn-secondary !py-1 text-xs" onClick={() => { setEditing(false); setText(a.body || ''); }}>Cancel</button>
              <button type="button" className="btn-primary !py-1 text-xs" onClick={saveEdit} disabled={!text.trim()}>Save</button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-700 whitespace-pre-wrap break-words mt-0.5">
            <WithMentions text={a.body || ''} names={(a.mentions || []).map(m => m.name).concat(people.map(p => p.name))} />
          </p>
        )}
      </div>
    </li>
  );
}

function WithMentions({ text, names }: { text: string; names: string[] }) {
  const unique = [...new Set(names)].sort((x, y) => y.length - x.length);
  if (!unique.length) return <>{text}</>;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(@(?:${unique.map(esc).join('|')}))`, 'g'));
  return <>{parts.map((p, i) => (p.startsWith('@') && unique.includes(p.slice(1))
    ? <span key={i} className="font-semibold text-[#0D3B6E]">{p}</span>
    : <span key={i}>{p}</span>))}</>;
}

/**
 * Writing a comment. Typing @ offers the people on the project; picking one
 * puts their name in and tells them when the comment is sent.
 */
function CommentBox({ base, people, onPosted }: {
  base: string; people: ProjectPerson[]; onPosted: (c: TaskActivity) => void;
}) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<ProjectPerson[]>([]);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  const matches = useMemo(() => (query === null ? [] : people
    .filter(p => p.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 6)), [query, people]);

  const onChange = (value: string, caret: number) => {
    setText(value);
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(value.slice(0, caret));
    setQuery(m ? m[2] : null);
    setActive(0);
  };

  const pick = (p: ProjectPerson) => {
    const el = box.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${p.name} `);
    const next = before + text.slice(caret);
    setText(next);
    setPicked(list => (list.some(x => x.id === p.id) ? list : [...list, p]));
    setQuery(null);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(before.length, before.length); });
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      // Only names still in the text count; one deleted after picking isn't told.
      const mentions = picked.filter(p => body.includes(`@${p.name}`)).map(p => p.id);
      const r = await api.post(`${base}/comments`, { body, mentions });
      onPosted({ ...r.data.data, id: r.data.data.id || r.data.data._id });
      setText(''); setPicked([]); setQuery(null);
    } catch (e) {
      toast.error(errText(e, 'Could not post the comment'));
    } finally { setSending(false); }
  };

  return (
    <div className="border-t border-gray-100 px-5 py-3 relative">
      {matches.length > 0 && (
        <ul role="listbox" aria-label="People on this project" className="absolute bottom-full left-5 mb-1 w-64 bg-white rounded-xl shadow-lg ring-1 ring-gray-200 py-1 z-10">
          {matches.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={e => { e.preventDefault(); pick(p); }}
                className={`w-full text-left px-3 py-1.5 text-sm ${i === active ? 'bg-[#0D3B6E]/5 text-[#0D3B6E]' : 'text-gray-700'}`}
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <label htmlFor="t-comment" className="sr-only">Write a comment</label>
        <textarea
          id="t-comment"
          ref={box}
          rows={2}
          className="form-input text-sm resize-none"
          placeholder="Write a comment. Type @ to mention someone."
          value={text}
          maxLength={4000}
          onChange={e => onChange(e.target.value, e.target.selectionStart)}
          onKeyDown={e => {
            if (matches.length) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => (a + 1) % matches.length); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => (a - 1 + matches.length) % matches.length); return; }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(matches[active]); return; }
              if (e.key === 'Escape') { e.stopPropagation(); setQuery(null); return; }
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); }
          }}
        />
        <button type="button" className="btn-primary !px-3" onClick={send} disabled={!text.trim() || sending} aria-label="Send comment">
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </div>
      <p className="text-[11px] text-gray-400 mt-1">Ctrl + Enter to send</p>
    </div>
  );
}

/**
 * What this task waits for (must be finished first) and what waits for it.
 * The server refuses a circle, so the picker doesn't need to prevent one.
 */
function Dependencies({ task, allTasks, onChange }: {
  task: Task; allTasks: Task[]; onChange: (ids: string[]) => void;
}) {
  const ids = (task.depends_on || []).map(String);
  const waitsFor = ids.map(id => allTasks.find(t => t.id === id)).filter((t): t is Task => !!t);
  const holdsUp = allTasks.filter(t => (t.depends_on || []).map(String).includes(task.id));
  const choices = allTasks.filter(t => t.id !== task.id && !ids.includes(t.id));
  const open = waitsFor.filter(t => t.status !== 'done');

  return (
    <section aria-labelledby="t-deps-h">
      <h3 id="t-deps-h" className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Waits for</h3>
      {open.length > 0 && task.status !== 'done' && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-2.5 py-1.5 mb-2 flex items-center gap-1.5">
          <Hourglass className="w-3.5 h-3.5 flex-shrink-0" />
          Can&apos;t really start until {open.map(t => t.name).join(', ')} {open.length === 1 ? 'is' : 'are'} done.
        </p>
      )}
      {waitsFor.length > 0 && (
        <ul className="space-y-1 mb-2">
          {waitsFor.map(t => (
            <li key={t.id} className="flex items-center gap-2 text-sm rounded-lg px-1 py-0.5 hover:bg-gray-50">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${STATUS_DOT[t.status]}`} aria-hidden />
              <span className={`flex-1 truncate ${t.status === 'done' ? 'text-gray-400 line-through' : 'text-gray-700'}`}>{t.name}</span>
              {t.due_date && <span className="text-xs text-gray-400">due {shortDay(t.due_date)}</span>}
              <button type="button" aria-label={`Stop waiting for ${t.name}`} onClick={() => onChange(ids.filter(x => x !== t.id))} className="p-1 text-gray-300 hover:text-red-500">
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {choices.length > 0 && (
        <select
          aria-label="Add a task this waits for"
          className="form-input !py-1.5 text-sm"
          value=""
          onChange={e => { if (e.target.value) onChange([...ids, e.target.value]); }}
        >
          <option value="">+ Must wait for…</option>
          {choices.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
      {holdsUp.length > 0 && (
        <p className="text-xs text-gray-500 mt-2">
          <span className="font-semibold text-gray-600">Holds up:</span> {holdsUp.map(t => t.name).join(', ')}
        </p>
      )}
    </section>
  );
}
