'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import api from '@/lib/api';
import { toast } from '@/components/ui';
import {
  Plus, LayoutGrid, List, Search, MessageSquare, Paperclip, CheckSquare, Calendar, GripVertical, ChartGantt, Hourglass, AlertTriangle, Zap, Rocket,
} from 'lucide-react';
import type { Milestone, Task, TaskStatus, TaskType, DependencyIssue, Delivery } from '@/components/projects/types';
import TaskPanel from './TaskPanel';
import Timeline from './Timeline';
import Sprints from './Sprints';
import Releases from './Releases';
import {
  STATUSES, STATUS_LABEL, STATUS_DOT, STATUS_BADGE, PRIORITIES, PRIORITY_LABEL, PRIORITY_BADGE,
  assigneeId, dueState, dueText, DUE_TONE, between, TASK_TYPES, TYPE_LABEL, TYPE_BADGE, POINT_SCALE, type ProjectPerson,
} from './meta';

interface Props {
  projectId: string;
  tasks: Task[];
  setTasks: (fn: (prev: Task[]) => Task[]) => void;
  refreshWork: () => Promise<void>;
  milestones: Milestone[];
  people: ProjectPerson[];
  stageWord: string;
  /** Lead or manager: may delete tasks and set their weight. */
  canManage: boolean;
  myEmployeeId: string | null;
  /** Tasks planned to start before something they wait for is due. */
  depIssues: DependencyIssue[];
  removeIt: (what: string, url: string, name: string) => void;
  /** Software projects: sprints, the backlog, points and releases. */
  sprintsOn?: boolean;
}

type View = 'board' | 'list' | 'timeline' | 'sprints' | 'releases';
const VIEW_KEY = 'gems_project_task_view';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const errText = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/** Point the address at the open task (or none) so the link can be shared. */
function setTaskInAddress(taskId: string | null) {
  try {
    const url = new URL(window.location.href);
    if (taskId) { url.searchParams.set('task', taskId); url.searchParams.set('tab', 'progress'); }
    else url.searchParams.delete('task');
    window.history.replaceState(window.history.state, '', url.toString());
  } catch { /* the panel works without it */ }
}

/**
 * The project's work: a board to move it along and a list to scan it, the
 * same filters on both, and a quick way to add more. Anyone on the project
 * can add and move tasks; the lead and managers can also delete them.
 */
export default function TaskWork({
  projectId, tasks, setTasks, refreshWork, milestones, people, stageWord, canManage, myEmployeeId, depIssues, removeIt, sprintsOn = false,
}: Props) {
  const search = useSearchParams();
  const [savedView, setViewState] = useState<View>(() => {
    try {
      const v = window.localStorage.getItem(VIEW_KEY) as View | null;
      return v && ['list', 'timeline', 'sprints', 'releases'].includes(v) ? v : 'board';
    } catch { return 'board'; }
  });
  // Sprint views only exist on software projects.
  const view: View = !sprintsOn && (savedView === 'sprints' || savedView === 'releases') ? 'board' : savedView;

  // Sprints and releases, read again whenever the tasks change.
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const loadDelivery = useCallback(async () => {
    if (!sprintsOn) return;
    try { setDelivery((await api.get(`/projects/${projectId}/delivery`)).data.data); } catch { /* the board works without it */ }
  }, [projectId, sprintsOn]);
  useEffect(() => {
    if (!sprintsOn) return;
    let live = true;
    api.get(`/projects/${projectId}/delivery`).then(r => { if (live) setDelivery(r.data.data); }).catch(() => {});
    return () => { live = false; };
  }, [projectId, sprintsOn, tasks]);
  const reloadAll = async () => { await refreshWork(); await loadDelivery(); };
  const setView = (v: View) => { setViewState(v); try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* fine */ } };
  const [openId, setOpenId] = useState<string | null>(() => search.get('task'));
  const open = (id: string | null) => { setOpenId(id); setTaskInAddress(id); };

  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const [priority, setPriority] = useState('');
  const [labelF, setLabelF] = useState('');
  const [stage, setStage] = useState('');
  const [hideDone, setHideDone] = useState(false);
  const [sprintF, setSprintF] = useState('');
  const [typeF, setTypeF] = useState('');

  const allLabels = useMemo(() => [...new Set(tasks.flatMap(t => t.labels || []))].sort((a, b) => a.localeCompare(b)), [tasks]);
  const filtered = useMemo(() => tasks.filter(t => {
    if (q && !`${t.name} ${t.description || ''} ${(t.labels || []).join(' ')}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (who === 'me' && assigneeId(t) !== myEmployeeId) return false;
    if (who === 'none' && assigneeId(t)) return false;
    if (who && who !== 'me' && who !== 'none' && assigneeId(t) !== who) return false;
    if (priority && (t.priority || 'normal') !== priority) return false;
    if (labelF && !(t.labels || []).includes(labelF)) return false;
    if (stage === 'none' && t.milestone_id) return false;
    if (stage && stage !== 'none' && t.milestone_id !== stage) return false;
    if (hideDone && t.status === 'done') return false;
    if (typeF && (t.type || 'task') !== typeF) return false;
    if (sprintF === 'current' && (!delivery?.active_sprint_id || t.sprint_id !== delivery.active_sprint_id)) return false;
    if (sprintF === 'backlog' && t.sprint_id) return false;
    if (sprintF && sprintF !== 'current' && sprintF !== 'backlog' && t.sprint_id !== sprintF) return false;
    return true;
  }), [tasks, q, who, priority, labelF, stage, hideDone, myEmployeeId, typeF, sprintF, delivery]);
  const filtering = !!(q || who || priority || labelF || stage || typeF || sprintF);

  const byPosition = (a: Task, b: Task) => (a.position ?? 0) - (b.position ?? 0);

  /** Save a change at once on screen, then on the server; put it back if refused. */
  const change = async (task: Task, patch: Partial<Task>) => {
    setTasks(list => list.map(t => (t.id === task.id ? { ...t, ...patch } : t)));
    try {
      const r = await api.put(`/projects/${projectId}/tasks/${task.id}`, patch);
      for (const w of r.data.warnings || []) toast.info(w);
      refreshWork();
    } catch (e) {
      toast.error(errText(e, 'Could not move the task'));
      refreshWork();
    }
  };

  // ── board drag and drop ──
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ status: TaskStatus; beforeId: string | null } | null>(null);

  const dropInto = (status: TaskStatus, beforeId: string | null) => {
    const task = tasks.find(t => t.id === dragId);
    setDragId(null); setDropAt(null);
    if (!task) return;
    const column = tasks.filter(t => t.status === status && t.id !== task.id).sort(byPosition);
    const idx = beforeId ? column.findIndex(t => t.id === beforeId) : column.length;
    const at = idx < 0 ? column.length : idx;
    // Dropped back where it was: nothing to save.
    const was = tasks.filter(t => t.status === status).sort(byPosition).findIndex(t => t.id === task.id);
    if (task.status === status && was === at) return;
    const position = between(column[at - 1]?.position ?? undefined, column[at]?.position ?? undefined);
    change(task, { status, position });
  };

  // ── quick add ──
  const [form, setForm] = useState({ name: '', assignee_id: '', due_date: '', priority: 'normal', milestone_id: '', type: 'task' as TaskType, points: '' });
  const [adding, setAdding] = useState(false);
  const add = async () => {
    if (!form.name.trim()) { toast.error('Give the task a name'); return; }
    setAdding(true);
    try {
      await api.post(`/projects/${projectId}/tasks`, {
        name: form.name.trim(),
        assignee_id: form.assignee_id || undefined,
        due_date: form.due_date || undefined,
        priority: form.priority,
        // With the list filtered to one stage, new work lands in it.
        milestone_id: form.milestone_id || (stage && stage !== 'none' ? stage : undefined),
        ...(sprintsOn ? {
          type: form.type,
          story_points: form.points === '' ? undefined : Number(form.points),
          // With the board showing one sprint, new work lands in it.
          sprint_id: sprintF === 'current' ? delivery?.active_sprint_id || undefined
            : sprintF && sprintF !== 'backlog' ? sprintF : undefined,
        } : {}),
      });
      setForm(f => ({ ...f, name: '' }));
      await refreshWork();
    } catch (e) {
      toast.error(errText(e, 'Could not add the task'));
    } finally { setAdding(false); }
  };

  const openTask = tasks.find(t => t.id === openId);
  const stageName = (id?: string | null) => milestones.find(m => m.id === id)?.name;

  return (
    <div className="card">
      {/* Heading */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="font-bold text-gray-900">Tasks</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Tasks roll up into their {stageWord.toLowerCase()}. In progress and in review count as half done.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-gray-400 font-medium whitespace-nowrap">
            {tasks.filter(t => t.status === 'done').length}/{tasks.length} done
          </span>
          <div role="group" aria-label="Show tasks as" className="inline-flex flex-wrap rounded-lg ring-1 ring-gray-200 p-0.5">
            {([['board', LayoutGrid, 'Board'], ['list', List, 'List'], ['timeline', ChartGantt, 'Timeline'],
              ...(sprintsOn ? [['sprints', Zap, 'Sprints'], ['releases', Rocket, 'Releases']] as const : [])] as const).map(([v, Icon, text]) => (
              <button
                key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md ${view === v ? 'bg-[#0D3B6E] text-white' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                <Icon className="w-3.5 h-3.5" /> {text}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative flex-1 min-w-[10rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input aria-label="Search tasks" className="form-input !pl-8 !py-1.5 text-sm" placeholder="Search tasks" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <select aria-label="Person" className="form-input !w-auto !py-1.5 text-sm" value={who} onChange={e => setWho(e.target.value)}>
          <option value="">Everyone</option>
          {myEmployeeId && <option value="me">My tasks</option>}
          <option value="none">Not assigned</option>
          {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="Priority" className="form-input !w-auto !py-1.5 text-sm" value={priority} onChange={e => setPriority(e.target.value)}>
          <option value="">Any priority</option>
          {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
        {milestones.length > 0 && (
          <select aria-label={stageWord} className="form-input !w-auto !py-1.5 text-sm" value={stage} onChange={e => setStage(e.target.value)}>
            <option value="">Every {stageWord.toLowerCase()}</option>
            {milestones.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            <option value="none">No {stageWord.toLowerCase()}</option>
          </select>
        )}
        {allLabels.length > 0 && (
          <select aria-label="Label" className="form-input !w-auto !py-1.5 text-sm" value={labelF} onChange={e => setLabelF(e.target.value)}>
            <option value="">Any label</option>
            {allLabels.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
        )}
        {sprintsOn && (
          <>
            <select aria-label="Sprint" className="form-input !w-auto !py-1.5 text-sm" value={sprintF} onChange={e => setSprintF(e.target.value)}>
              <option value="">Every sprint</option>
              {delivery?.active_sprint_id && <option value="current">Current sprint</option>}
              <option value="backlog">Backlog</option>
              {(delivery?.sprints || []).map(sp => <option key={sp.id} value={sp.id}>{sp.name}{sp.status === 'completed' ? ' (done)' : ''}</option>)}
            </select>
            <select aria-label="Kind" className="form-input !w-auto !py-1.5 text-sm" value={typeF} onChange={e => setTypeF(e.target.value)}>
              <option value="">Any kind</option>
              {TASK_TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </>
        )}
        <label className="inline-flex items-center gap-1.5 text-sm text-gray-600 whitespace-nowrap">
          <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
        </label>
        {filtering && (
          <button type="button" className="text-xs font-semibold text-[#0D3B6E] hover:underline" onClick={() => { setQ(''); setWho(''); setPriority(''); setLabelF(''); setStage(''); setTypeF(''); setSprintF(''); }}>
            Clear filters
          </button>
        )}
      </div>

      {depIssues.length > 0 && (
        <Clashes issues={depIssues} projectId={projectId} refreshWork={refreshWork} onOpen={open} />
      )}

      {view === 'sprints' && sprintsOn ? (
        delivery ? <Sprints projectId={projectId} tasks={tasks} delivery={delivery} canManage={canManage} reload={reloadAll} onOpen={open} change={change} />
          : <p className="text-sm text-gray-400 mb-4">Loading sprints…</p>
      ) : view === 'releases' && sprintsOn ? (
        delivery ? <Releases projectId={projectId} tasks={tasks} delivery={delivery} canManage={canManage} reload={reloadAll} onOpen={open} />
          : <p className="text-sm text-gray-400 mb-4">Loading releases…</p>
      ) : tasks.length === 0 ? (
        <p className="text-sm text-gray-400 mb-4">No tasks yet. Add the first below.</p>
      ) : view === 'timeline' ? (
        <Timeline tasks={filtered} milestones={milestones} issues={depIssues} stageWord={stageWord} onOpen={open} />
      ) : view === 'board' ? (
        <div className="flex gap-3 overflow-x-auto pb-2 mb-4 -mx-1 px-1" aria-label="Task board">
          {STATUSES.filter(s => !(hideDone && s === 'done')).map(status => {
            const column = filtered.filter(t => t.status === status).sort(byPosition);
            const over = dropAt?.status === status;
            return (
              <section
                key={status}
                aria-label={`${STATUS_LABEL[status]}, ${column.length} task${column.length === 1 ? '' : 's'}`}
                className={`flex-shrink-0 w-64 sm:w-72 rounded-xl p-2 transition-colors ${over ? 'bg-[#0D3B6E]/5 ring-2 ring-[#0D3B6E]/20' : 'bg-gray-50'}`}
                onDragOver={e => { if (!dragId) return; e.preventDefault(); if (dropAt?.status !== status || dropAt.beforeId !== null) { if (!(e.target as HTMLElement).closest('[data-task-card]')) setDropAt({ status, beforeId: null }); } }}
                onDrop={e => { e.preventDefault(); dropInto(status, dropAt?.status === status ? dropAt.beforeId : null); }}
              >
                <header className="flex items-center gap-2 px-1.5 py-1 mb-1.5">
                  <span className={`w-2 h-2 rounded-full ${STATUS_DOT[status]}`} />
                  <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wide">{STATUS_LABEL[status]}</h3>
                  <span className="text-xs text-gray-400">{column.length}</span>
                </header>
                <ul className="space-y-2 min-h-[3rem]">
                  {column.map(t => (
                    <li
                      key={t.id}
                      data-task-card
                      draggable
                      onDragStart={e => { setDragId(t.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); }}
                      onDragEnd={() => { setDragId(null); setDropAt(null); }}
                      onDragOver={e => {
                        if (!dragId) return;
                        e.preventDefault();
                        const r = e.currentTarget.getBoundingClientRect();
                        const after = e.clientY > r.top + r.height / 2;
                        const i = column.findIndex(x => x.id === t.id);
                        const beforeId = after ? (column[i + 1]?.id ?? null) : t.id;
                        if (dropAt?.status !== status || dropAt.beforeId !== beforeId) setDropAt({ status, beforeId });
                      }}
                      className={`relative ${dragId === t.id ? 'opacity-40' : ''}`}
                    >
                      {over && dropAt?.beforeId === t.id && dragId !== t.id && <div className="absolute -top-1.5 left-0 right-0 h-0.5 bg-[#0D3B6E] rounded" />}
                      <TaskCard t={t} stage={stageName(t.milestone_id)} onOpen={() => open(t.id)}
                        waitingOn={(t.depends_on || []).map(id => tasks.find(x => x.id === String(id))).filter((x): x is Task => !!x && x.status !== 'done').map(x => x.name)}
                        early={depIssues.some(i => i.task_id === t.id)} />
                    </li>
                  ))}
                </ul>
                {over && dropAt?.beforeId === null && column.length > 0 && <div className="mt-1.5 h-0.5 bg-[#0D3B6E] rounded" />}
              </section>
            );
          })}
        </div>
      ) : (
        <ListView
          tasks={[...filtered].sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || byPosition(a, b))}
          stageName={stageName}
          stageWord={stageWord}
          onOpen={open}
          onStatus={(t, status) => change(t, { status })}
        />
      )}
      {view !== 'sprints' && view !== 'releases' && tasks.length > 0 && filtered.length === 0 && (
        <p className="text-sm text-gray-400 mb-4">No tasks match these filters.</p>
      )}

      {/* Quick add */}
      {view !== 'sprints' && view !== 'releases' && <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 border-t border-gray-100 pt-4">
        <div className="col-span-2">
          <label htmlFor="new-task" className="form-label text-xs">New task</label>
          <input
            id="new-task" className="form-input" placeholder="What needs doing?" value={form.name} maxLength={200}
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          />
        </div>
        <div>
          <label htmlFor="new-task-who" className="form-label text-xs">Assign to</label>
          <select id="new-task-who" className="form-input" value={form.assignee_id} onChange={e => setForm(f => ({ ...f, assignee_id: e.target.value }))}>
            <option value="">{people.length ? 'Nobody yet' : 'Add a team first'}</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="new-task-due" className="form-label text-xs">Due</label>
          <input id="new-task-due" type="date" className="form-input" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
        </div>
        <div>
          <label htmlFor="new-task-pri" className="form-label text-xs">Priority</label>
          <select id="new-task-pri" className="form-input" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
            {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </div>
        <div className="flex items-end">
          <button type="button" className="btn-secondary w-full justify-center" onClick={add} disabled={adding}>
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
        {milestones.length > 0 && (
          <div className="col-span-2">
            <label htmlFor="new-task-stage" className="form-label text-xs">{stageWord}</label>
            <select id="new-task-stage" className="form-input" value={form.milestone_id} onChange={e => setForm(f => ({ ...f, milestone_id: e.target.value }))}>
              <option value="">{stage && stage !== 'none' ? `${stageName(stage)} (filtered)` : 'None'}</option>
              {milestones.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
        )}
        {sprintsOn && (
          <>
            <div>
              <label htmlFor="new-task-type" className="form-label text-xs">Kind</label>
              <select id="new-task-type" className="form-input" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as TaskType }))}>
                {TASK_TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="new-task-pts" className="form-label text-xs">Points</label>
              <select id="new-task-pts" className="form-input" value={form.points} onChange={e => setForm(f => ({ ...f, points: e.target.value }))}>
                <option value="">—</option>
                {POINT_SCALE.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </>
        )}
      </div>}

      {openId && (
        <TaskPanel
          key={openId}
          projectId={projectId}
          taskId={openId}
          initial={openTask}
          people={people}
          milestones={milestones}
          allTasks={tasks}
          stageWord={stageWord}
          canDelete={canManage}
          canWeigh={canManage}
          canTime={!!myEmployeeId && people.some(p => p.id === myEmployeeId)}
          delivery={sprintsOn ? delivery : null}
          onClose={() => open(null)}
          onSaved={saved => { setTasks(list => list.map(t => (t.id === saved.id ? { ...t, ...saved } : t))); refreshWork(); }}
          onCounts={(id, counts) => setTasks(list => list.map(t => (t.id === id ? { ...t, ...counts } : t)))}
          onDelete={t => { open(null); removeIt('task', `/projects/${projectId}/tasks/${t.id}`, t.name); }}
        />
      )}
    </div>
  );
}

function TaskCard({ t, stage, onOpen, waitingOn, early }: { t: Task; stage?: string; onOpen: () => void; waitingOn: string[]; early: boolean }) {
  const due = dueState(t);
  const checks = t.checklist || [];
  const pri = t.priority || 'normal';
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left bg-white rounded-lg ring-1 ring-gray-200 hover:ring-[#0D3B6E]/40 hover:shadow-sm px-3 py-2.5 group cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-start gap-1.5">
        <p className={`flex-1 text-sm font-medium leading-snug ${t.status === 'done' ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{t.name}</p>
        <GripVertical className="w-3.5 h-3.5 text-gray-300 opacity-0 group-hover:opacity-100 flex-shrink-0 mt-0.5" aria-hidden />
      </div>
      {(pri !== 'normal' || (t.labels || []).length > 0 || (t.type && t.type !== 'task') || t.story_points != null) && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {t.type && t.type !== 'task' && <span className={`text-[10px] font-semibold rounded px-1.5 py-0.5 ${TYPE_BADGE[t.type]}`}>{TYPE_LABEL[t.type]}</span>}
          {t.story_points != null && <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 bg-gray-100 text-gray-700" title="Story points">{t.story_points} pt{t.story_points === 1 ? '' : 's'}</span>}
          {pri !== 'normal' && <span className={`text-[10px] font-semibold rounded px-1.5 py-0.5 ${PRIORITY_BADGE[pri]}`}>{PRIORITY_LABEL[pri]}</span>}
          {(t.labels || []).slice(0, 3).map(l => <span key={l} className="text-[10px] rounded px-1.5 py-0.5 bg-[#0D3B6E]/5 text-[#0D3B6E]">{l}</span>)}
        </div>
      )}
      {stage && <p className="text-[11px] text-gray-400 mt-1 truncate">{stage}</p>}
      {waitingOn.length > 0 && t.status !== 'done' && (
        <p className={`text-[11px] mt-1 inline-flex items-center gap-1 ${early ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>
          <Hourglass className="w-3 h-3 flex-shrink-0" />
          <span className="truncate">Waits for {waitingOn.join(', ')}</span>
        </p>
      )}
      <div className="flex items-center gap-2.5 mt-2 text-[11px] text-gray-500">
        {t.due_date && (
          <span className={`inline-flex items-center gap-1 ${due ? DUE_TONE[due] : ''}`}><Calendar className="w-3 h-3" />{dueText(t).replace(/^Due /, '')}</span>
        )}
        {checks.length > 0 && (
          <span className={`inline-flex items-center gap-1 ${checks.every(c => c.done) ? 'text-green-600' : ''}`}>
            <CheckSquare className="w-3 h-3" />{checks.filter(c => c.done).length}/{checks.length}
          </span>
        )}
        {!!t.comment_count && <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" />{t.comment_count}</span>}
        {!!t.file_count && <span className="inline-flex items-center gap-1"><Paperclip className="w-3 h-3" />{t.file_count}</span>}
        <span className="flex-1" />
        {t.assignee_id?.name ? (
          <span title={t.assignee_id.name} className="w-6 h-6 rounded-full bg-[#0D3B6E] text-white text-[10px] font-bold flex items-center justify-center">
            {initials(t.assignee_id.name)}
            <span className="sr-only">Assigned to {t.assignee_id.name}</span>
          </span>
        ) : <span className="text-gray-300">Unassigned</span>}
      </div>
    </button>
  );
}

function ListView({ tasks, stageName, stageWord, onOpen, onStatus }: {
  tasks: Task[]; stageWord: string; stageName: (id?: string | null) => string | undefined;
  onOpen: (id: string) => void; onStatus: (t: Task, s: TaskStatus) => void;
}) {
  if (!tasks.length) return null;
  return (
    <ul className="divide-y divide-gray-100 mb-4 ring-1 ring-gray-100 rounded-xl overflow-hidden">
      {tasks.map(t => {
        const due = dueState(t);
        const pri = t.priority || 'normal';
        return (
          <li key={t.id} className="flex items-center gap-3 px-3 py-2.5 bg-white hover:bg-gray-50">
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${STATUS_DOT[t.status]}`} aria-hidden />
            <button type="button" onClick={() => onOpen(t.id)} className="min-w-0 flex-1 text-left">
              <span className={`block text-sm font-medium truncate ${t.status === 'done' ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{t.name}</span>
              <span className="block text-xs text-gray-400 truncate">
                {stageName(t.milestone_id) || `No ${stageWord.toLowerCase()}`}
                {t.assignee_id?.name && <> · <span className="text-gray-600">{t.assignee_id.name}</span></>}
                {t.due_date && <> · <span className={due ? DUE_TONE[due] : ''}>{dueText(t)}</span></>}
                {!!t.comment_count && <> · {t.comment_count} comment{t.comment_count === 1 ? '' : 's'}</>}
              </span>
            </button>
            {pri !== 'normal' && <span className={`hidden sm:inline text-[10px] font-semibold rounded px-1.5 py-0.5 ${PRIORITY_BADGE[pri]}`}>{PRIORITY_LABEL[pri]}</span>}
            <select
              aria-label={`Status of ${t.name}`}
              className={`text-xs font-semibold rounded-lg border-0 py-1 pl-2 pr-7 ${STATUS_BADGE[t.status]}`}
              value={t.status}
              onChange={e => onStatus(t, e.target.value as TaskStatus)}
            >
              {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </li>
        );
      })}
    </ul>
  );
}


/**
 * Work planned to start before what it waits for is due, and a way to push
 * the waiting tasks back. Grouped by the task being waited for, since that is
 * the one whose dates moved.
 */
function Clashes({ issues, projectId, refreshWork, onOpen }: {
  issues: DependencyIssue[]; projectId: string; refreshWork: () => Promise<void>; onOpen: (id: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const groups = [...new Set(issues.map(i => i.waits_for_id))].map(id => ({
    id, name: issues.find(i => i.waits_for_id === id)!.waits_for_name, list: issues.filter(i => i.waits_for_id === id),
  }));
  const pushBack = async (id: string) => {
    setBusy(id);
    try {
      const r = await api.post(`/projects/${projectId}/tasks/${id}/push-back-waiting`);
      const n = r.data.data.moved.length;
      toast.success(n ? `Moved ${n} task${n === 1 ? '' : 's'} later` : 'Nothing needed moving');
      await refreshWork();
    } catch (e) {
      toast.error(errText(e, 'Could not move the tasks'));
    } finally { setBusy(null); }
  };
  return (
    <div role="status" className="mb-4 rounded-xl bg-red-50 ring-1 ring-red-100 px-4 py-3">
      <p className="text-sm font-semibold text-red-800 flex items-center gap-1.5">
        <AlertTriangle className="w-4 h-4" />
        {issues.length} task{issues.length === 1 ? ' is' : 's are'} planned to start before what {issues.length === 1 ? 'it waits' : 'they wait'} for is due
      </p>
      <ul className="mt-2 space-y-2">
        {groups.map(g => (
          <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-red-900">
            <span className="flex-1 min-w-[12rem]">
              {g.list.map((i, n) => (
                <span key={i.task_id}>
                  {n > 0 && ', '}
                  <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => onOpen(i.task_id)}>{i.task_name}</button>
                  {' '}<span className="text-red-700">({i.days_short} day{i.days_short === 1 ? '' : 's'} early)</span>
                </span>
              ))}
              {' '}waiting for{' '}
              <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => onOpen(g.id)}>{g.name}</button>
            </span>
            <button type="button" className="btn-secondary !py-1 text-xs" disabled={busy === g.id} onClick={() => pushBack(g.id)}>
              {busy === g.id ? 'Moving…' : 'Push them back'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
