export type EntryStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface Ref { id: string; code?: string; name: string }

export interface Entry {
  id: string;
  project: Ref | null;
  task: Ref | null;
  work_date: string;
  hours: number;
  billable: boolean;
  notes: string;
  status: EntryStatus;
  source: string;
  rejected_reason: string;
  editable: boolean;
}

export interface WeekProject { id: string; code: string; name: string; tasks: { id: string; name: string; mine: boolean }[] }

export interface Timer { project: Ref | null; task: Ref | null; started_at: string; billable: boolean; notes: string }

export interface Week {
  week_start: string;
  days: string[];
  projects: WeekProject[];
  entries: Entry[];
  timer: Timer | null;
}

export interface ApprovalRow {
  id: string;
  employee: { id: string; name: string };
  project: Ref | null;
  task: { name: string } | null;
  work_date: string;
  week_start: string;
  hours: number;
  billable: boolean;
  notes: string;
  status: EntryStatus;
  rejected_reason: string;
}

export const STATUS_TEXT: Record<EntryStatus, string> = {
  draft: 'Not sent',
  submitted: 'Waiting for approval',
  approved: 'Approved',
  rejected: 'Turned down',
};

export const STATUS_TONE: Record<EntryStatus, string> = {
  draft: 'bg-gray-100 text-gray-600',
  submitted: 'bg-amber-50 text-amber-700',
  approved: 'bg-green-50 text-green-700',
  rejected: 'bg-red-50 text-red-700',
};

export const errText = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

const fmt = (s: string, o: Intl.DateTimeFormatOptions) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
export const dayName = (s: string) => fmt(s, { weekday: 'short' });
export const dayShort = (s: string) => fmt(s, { day: 'numeric', month: 'short' });
export const dayLong = (s: string) => fmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
export const shiftDay = (s: string, n: number) => new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
/** Today in the viewer's own calendar. */
export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const hrs = (n: number) => `${Math.round(n * 100) / 100}h`;
export const clock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const s = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
