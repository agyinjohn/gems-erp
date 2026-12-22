import type { Task, TaskPriority, TaskStatus, TaskType } from '@/components/projects/types';

/**
 * How project tasks read on screen: the board's columns, priority tones and
 * due-date wording. One place, so the board, the list, the task panel and My
 * Tasks can't disagree about what "In review" looks like.
 */

export const STATUSES: TaskStatus[] = ['todo', 'in_progress', 'review', 'blocked', 'done'];
export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do', in_progress: 'In progress', review: 'In review', blocked: 'Blocked', done: 'Done',
};
export const STATUS_DOT: Record<TaskStatus, string> = {
  todo: 'bg-gray-400', in_progress: 'bg-amber-500', review: 'bg-violet-500', blocked: 'bg-red-500', done: 'bg-green-600',
};
export const STATUS_BADGE: Record<TaskStatus, string> = {
  todo: 'bg-gray-100 text-gray-600', in_progress: 'bg-amber-50 text-amber-700', review: 'bg-violet-50 text-violet-700',
  blocked: 'bg-red-50 text-red-600', done: 'bg-green-50 text-green-700',
};

export const PRIORITIES: TaskPriority[] = ['urgent', 'high', 'normal', 'low'];
export const PRIORITY_LABEL: Record<TaskPriority, string> = { urgent: 'Urgent', high: 'High', normal: 'Normal', low: 'Low' };
export const PRIORITY_BADGE: Record<TaskPriority, string> = {
  urgent: 'bg-red-50 text-red-700', high: 'bg-orange-50 text-orange-700', normal: 'bg-gray-100 text-gray-500', low: 'bg-gray-50 text-gray-400',
};
export const TASK_TYPES: TaskType[] = ['task', 'feature', 'bug', 'chore'];
export const TYPE_LABEL: Record<TaskType, string> = { task: 'Task', feature: 'Feature', bug: 'Bug', chore: 'Chore' };
export const TYPE_BADGE: Record<TaskType, string> = {
  task: 'bg-gray-100 text-gray-600', feature: 'bg-violet-50 text-violet-700', bug: 'bg-red-50 text-red-700', chore: 'bg-slate-100 text-slate-600',
};
/** The usual sizes; any number from 0 to 100 is allowed. */
export const POINT_SCALE = [0, 1, 2, 3, 5, 8, 13, 20];
export const PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export const assigneeId = (t: Task) => (t.assignee_id ? String(t.assignee_id._id || t.assignee_id.id || '') : '');

/** Dates are stored as midnight UTC of a calendar day; read them back as that day. */
export const dayKey = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const todayKey = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};
export const shortDay = (d?: string | null) => (d
  ? new Date(`${dayKey(d)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  : '');

/** 'late' | 'today' | 'soon' (tomorrow) | null — for colouring a due date. */
export function dueState(t: Pick<Task, 'due_date' | 'status'>): 'late' | 'today' | 'soon' | null {
  if (!t.due_date || t.status === 'done') return null;
  const due = dayKey(t.due_date);
  const today = todayKey();
  if (due < today) return 'late';
  if (due === today) return 'today';
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const tk = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  return due === tk ? 'soon' : null;
}
export const DUE_TONE = { late: 'text-red-600 font-semibold', today: 'text-amber-700 font-semibold', soon: 'text-amber-700' } as const;
export const dueText = (t: Pick<Task, 'due_date' | 'status'>) => {
  const s = dueState(t);
  if (s === 'late') return `Overdue · ${shortDay(t.due_date)}`;
  if (s === 'today') return 'Due today';
  if (s === 'soon') return 'Due tomorrow';
  return t.due_date ? `Due ${shortDay(t.due_date)}` : '';
};

/** People who can be given work or mentioned: the lead and the team. */
export interface ProjectPerson { id: string; name: string }
type PersonRef = { _id?: string; id?: string; name?: string } | string | null | undefined;
export function projectPeople(project: { manager_id?: PersonRef; team?: PersonRef[] } | null | undefined): ProjectPerson[] {
  return [project?.manager_id, ...(project?.team || [])]
    .filter((p): p is { _id?: string; id?: string; name: string } => !!p && typeof p === 'object' && !!p.name)
    .map(p => ({ id: String(p._id || p.id), name: p.name }))
    .filter((p, i, all) => all.findIndex(q => q.id === p.id) === i);
}

/** A board position between two neighbours (either may be missing). */
export function between(before?: number, after?: number) {
  if (before === undefined && after === undefined) return 0;
  if (before === undefined) return (after as number) - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}
