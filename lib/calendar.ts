/** Shapes and labels for the shared calendar. */

export interface CalItem {
  id: string; event_id?: string; source: string; kind: string; title: string;
  all_day: boolean; start: string; end: string; link?: string | null; can_manage: boolean; amount?: number;
}
export interface EventDetail {
  id: string; title: string; description: string; location: string; kind: string; all_day: boolean;
  start_at: string; end_at: string; repeat: string; repeat_until: string | null;
  audience: 'everyone' | 'custom'; branch_ids: string[]; department_ids: string[]; roles: string[];
  user_ids: string[]; invited: { id: string; name: string }[]; reminder_minutes: number | null;
  created_by: string; created_by_name: string; can_manage: boolean;
}

/** Each kind of entry: its label, and the chip and dot classes it is drawn with. */
export const KIND_STYLE: Record<string, { label: string; dot: string; chip: string }> = {
  meeting:  { label: 'Meeting',  dot: 'bg-blue-600',    chip: 'bg-blue-50 text-blue-900 border-blue-600' },
  event:    { label: 'Event',    dot: 'bg-violet-600',  chip: 'bg-violet-50 text-violet-900 border-violet-600' },
  deadline: { label: 'Deadline', dot: 'bg-red-600',     chip: 'bg-red-50 text-red-900 border-red-600' },
  reminder: { label: 'Reminder', dot: 'bg-amber-500',   chip: 'bg-amber-50 text-amber-900 border-amber-500' },
  holiday:  { label: 'Holiday',  dot: 'bg-emerald-600', chip: 'bg-emerald-50 text-emerald-900 border-emerald-600' },
  birthday: { label: 'Birthday', dot: 'bg-pink-500',    chip: 'bg-pink-50 text-pink-900 border-pink-500' },
  leave:    { label: 'Leave',    dot: 'bg-teal-600',    chip: 'bg-teal-50 text-teal-900 border-teal-600' },
  task:     { label: 'Task',     dot: 'bg-slate-500',   chip: 'bg-slate-50 text-slate-800 border-slate-500' },
  todo:     { label: 'Todo',     dot: 'bg-slate-400',   chip: 'bg-slate-50 text-slate-800 border-slate-400' },
  invoice:  { label: 'Invoice due', dot: 'bg-orange-600', chip: 'bg-orange-50 text-orange-900 border-orange-600' },
  delivery: { label: 'Delivery', dot: 'bg-cyan-600',    chip: 'bg-cyan-50 text-cyan-900 border-cyan-600' },
  contract: { label: 'Contract', dot: 'bg-indigo-600',  chip: 'bg-indigo-50 text-indigo-900 border-indigo-600' },
  project:  { label: 'Project',  dot: 'bg-indigo-400',  chip: 'bg-indigo-50 text-indigo-900 border-indigo-400' },
  expiry:   { label: 'Document expires', dot: 'bg-rose-600', chip: 'bg-rose-50 text-rose-900 border-rose-600' },
};
export const styleOf = (kind: string) => KIND_STYLE[kind] || KIND_STYLE.event;

/** What can be switched on and off, by where it comes from. */
export const LAYERS: { key: string; label: string; sources: string[] }[] = [
  { key: 'events',   label: 'Events',            sources: ['event'] },
  { key: 'people',   label: 'Holidays & birthdays', sources: ['holiday', 'birthday'] },
  { key: 'leave',    label: 'Leave',             sources: ['leave'] },
  { key: 'work',     label: 'Tasks & todos',     sources: ['task', 'todo'] },
  { key: 'business', label: 'Invoices, deliveries, contracts & projects', sources: ['invoice', 'purchase_order', 'contract', 'project'] },
  { key: 'documents', label: 'Documents expiring', sources: ['document'] },
];

export const REMINDER_OPTIONS = [
  { value: '', label: 'No reminder' }, { value: '0', label: 'When it starts' },
  { value: '5', label: '5 minutes before' }, { value: '15', label: '15 minutes before' },
  { value: '30', label: '30 minutes before' }, { value: '60', label: '1 hour before' },
  { value: '120', label: '2 hours before' }, { value: '1440', label: '1 day before' },
  { value: '2880', label: '2 days before' }, { value: '10080', label: '1 week before' },
];

const pad = (n: number) => String(n).padStart(2, '0');
/** A day as YYYY-MM-DD in local time. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

/** The first and last day (YYYY-MM-DD) an entry covers, in local time. */
export function spanOf(i: CalItem): [string, string] {
  if (i.all_day) return [i.start, i.end];
  const s = new Date(i.start); const e = new Date(i.end);
  // A meeting ending exactly at midnight does not spill into the next day.
  const last = new Date(e.getTime() - (e.getTime() > s.getTime() ? 1 : 0));
  return [dayKey(s), dayKey(last)];
}

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** A start time for a small chip: "2 PM", "2:30 PM", "14:30". */
export const shortTime = (iso: string) => timeOf(iso).replace(/:00(?=\s?[AaPp])/, '').replace(/\s?([AaPp])\.?[Mm]\.?$/, (_, x) => x.toLowerCase() + 'm');

export function whenText(i: { all_day: boolean; start: string; end: string }) {
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
  if (i.all_day) {
    const a = fromKey(i.start).toLocaleDateString([], opts);
    return i.end && i.end !== i.start ? `${a} – ${fromKey(i.end).toLocaleDateString([], opts)}` : `${a} · all day`;
  }
  const s = new Date(i.start); const e = new Date(i.end);
  const sameDay = dayKey(s) === dayKey(e);
  return `${s.toLocaleDateString([], opts)}, ${timeOf(i.start)} – ${sameDay ? timeOf(i.end) : `${e.toLocaleDateString([], opts)}, ${timeOf(i.end)}`}`;
}
