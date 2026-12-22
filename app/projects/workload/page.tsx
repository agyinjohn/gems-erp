'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppLayout from '@/components/layout/AppLayout';
import ProjectsNav from '@/components/projects/ProjectsNav';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface WeekCell {
  week_start: string; planned: number; capacity: number; load_pct: number; booked: number;
  tasks: { id: string; name: string; hours: number; project: { id: string; code: string; name: string } }[];
}
interface Person {
  employee: { id: string; name: string; job_title: string };
  weeks: WeekCell[]; unscheduled_hours: number; no_estimate: number; open_tasks: number;
}
interface Data { weeks: string[]; hours_per_day: number; people: Person[]; scope: 'everyone' | 'my_team' | 'me' }

const DAY = 86400000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const mondayOf = (d: Date) => { const x = new Date(`${ymd(d)}T00:00:00Z`); return new Date(x.getTime() - ((x.getUTCDay() + 6) % 7) * DAY); };
const short = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const h = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// One hue getting darker as the week fills; past full is its own state, with a word.
function tone(c: WeekCell) {
  if (c.capacity === 0 && c.planned === 0) return { cls: 'bg-gray-50 text-gray-400', word: 'Away' };
  if (c.load_pct > 100) return { cls: 'bg-red-100 text-red-800 ring-1 ring-inset ring-red-300', word: 'Over' };
  if (c.load_pct >= 80) return { cls: 'bg-blue-200 text-blue-950', word: 'Full' };
  if (c.load_pct >= 40) return { cls: 'bg-blue-100 text-blue-900', word: '' };
  if (c.planned > 0) return { cls: 'bg-blue-50 text-blue-900', word: '' };
  return { cls: 'bg-white text-gray-400', word: 'Free' };
}

export default function WorkloadPage() {
  const { user } = useAuth();
  const canManage = ['business_owner', 'platform_admin', 'branch_manager', 'accountant'].includes(user?.role || '');
  const [from, setFrom] = useState(() => ymd(mondayOf(new Date())));
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<{ person: Person; cell: WeekCell } | null>(null);
  const thisWeek = ymd(mondayOf(new Date()));

  useEffect(() => {
    let live = true;
    api.get('/projects/workload', { params: { from, weeks: 6 } })
      .then(r => { if (live) setData(r.data.data); })
      .catch((e: unknown) => { if (live) setErr((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not load the workload.'); });
    return () => { live = false; };
  }, [from]);
  const move = (weeks: number) => { setOpen(null); setData(null); setFrom(f => ymd(new Date(new Date(`${f}T00:00:00Z`).getTime() + weeks * 7 * DAY))); };

  const over = data?.people.filter(p => p.weeks.some(w => w.load_pct > 100)).length || 0;

  return (
    <AppLayout title="Projects" subtitle="Who has how much project work, week by week"
      allowedRoles={['platform_admin', 'business_owner', 'branch_manager', 'accountant', 'sales_staff', 'warehouse_staff', 'hr_manager', 'procurement_officer', 'employee', 'custom']}>
      <div className="space-y-5">
        <ProjectsNav canManage={canManage} />

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg ring-1 ring-gray-200 bg-white">
            <button type="button" className="px-2.5 py-1.5 text-gray-600 hover:text-gray-900" onClick={() => move(-6)} aria-label="Earlier weeks"><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" className="px-3 py-1.5 text-sm font-medium text-gray-700 border-x border-gray-200 disabled:text-gray-400" onClick={() => { setOpen(null); setData(null); setFrom(thisWeek); }} disabled={from === thisWeek}>This week</button>
            <button type="button" className="px-2.5 py-1.5 text-gray-600 hover:text-gray-900" onClick={() => move(6)} aria-label="Later weeks"><ChevronRight className="w-4 h-4" /></button>
          </div>
          {data && (
            <p className="text-sm text-gray-500">
              {data.scope === 'me' ? 'Your project work' : data.scope === 'my_team' ? 'You and the people on projects you lead' : 'Everyone on running projects'}
              {over > 0 && <span className="text-red-700 font-medium"> · {over} {over === 1 ? 'person has' : 'people have'} more than they can do in a week</span>}
            </p>
          )}
        </div>

        {err && <p className="text-sm text-red-600">{err}</p>}
        {!data && !err && <p className="text-sm text-gray-400">Loading…</p>}

        {data && data.people.length === 0 && <div className="card text-sm text-gray-500">Nobody is on a running project yet.</div>}

        {data && data.people.length > 0 && (
          <div className="card !p-0 overflow-x-auto">
            <table className="w-full text-sm border-separate border-spacing-0">
              <caption className="sr-only">Planned project hours against hours free, per person and week</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 bg-white text-left font-semibold text-gray-600 px-4 py-3 border-b border-gray-100 min-w-[150px]">Person</th>
                  {data.weeks.map(w => (
                    <th key={w} scope="col" className={`text-center font-semibold px-2 py-3 border-b border-gray-100 min-w-[88px] ${w === thisWeek ? 'text-[#0D3B6E]' : 'text-gray-600'}`}>
                      {w === thisWeek ? 'This week' : `w/c ${short(w)}`}
                    </th>
                  ))}
                  <th scope="col" className="text-center font-semibold text-gray-600 px-3 py-3 border-b border-gray-100 min-w-[96px]">No date</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map(p => (
                  <tr key={p.employee.id}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-4 py-2 border-b border-gray-50 font-normal">
                      <span className="block font-medium text-gray-900">{p.employee.name}</span>
                      <span className="block text-xs text-gray-400">{p.open_tasks} open task{p.open_tasks === 1 ? '' : 's'}{p.no_estimate ? ` · ${p.no_estimate} not estimated` : ''}</span>
                    </th>
                    {p.weeks.map(c => {
                      const t = tone(c);
                      const isOpen = open?.person.employee.id === p.employee.id && open.cell.week_start === c.week_start;
                      return (
                        <td key={c.week_start} className="px-1 py-1 border-b border-gray-50">
                          <button type="button"
                            onClick={() => setOpen(isOpen ? null : { person: p, cell: c })}
                            aria-expanded={isOpen}
                            aria-label={`${p.employee.name}, week of ${short(c.week_start)}: ${h(c.planned)} of ${h(c.capacity)} hours planned${t.word ? `, ${t.word.toLowerCase()}` : ''}${c.booked ? `, ${h(c.booked)} booked` : ''}`}
                            className={`w-full rounded-md px-2 py-2 text-center tabular-nums ${t.cls} ${isOpen ? 'outline outline-2 outline-[#0D3B6E]' : ''}`}>
                            <span className="block text-sm font-semibold">{h(c.planned)}<span className="font-normal opacity-70">/{h(c.capacity)}h</span></span>
                            <span className="block text-[11px]">{t.word || `${c.load_pct}%`}{c.booked ? ` · ${h(c.booked)} booked` : ''}</span>
                          </button>
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 border-b border-gray-50 text-center text-gray-600 tabular-nums">{p.unscheduled_hours ? `${h(p.unscheduled_hours)}h` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {open && (
          <section className="card" aria-label="Week detail">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-gray-900">{open.person.employee.name}, week of {short(open.cell.week_start)}</h2>
                <p className="text-sm text-gray-500">{h(open.cell.planned)} hours planned of {h(open.cell.capacity)} free{open.cell.booked ? `, ${h(open.cell.booked)} booked so far` : ''}.</p>
              </div>
              <button type="button" className="btn-icon" onClick={() => setOpen(null)} aria-label="Close week detail"><X className="w-4 h-4" /></button>
            </div>
            {open.cell.tasks.length === 0 ? <p className="text-sm text-gray-400 mt-3">Nothing planned this week.</p> : (
              <ul className="mt-3 divide-y divide-gray-100">
                {open.cell.tasks.map(t => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <Link href={`/projects/${t.project.id}?tab=progress&task=${t.id}`} className="min-w-0 hover:text-[#0D3B6E]">
                      <span className="font-mono text-xs text-gray-400 mr-2">{t.project.code}</span>
                      <span className="text-gray-800">{t.name}</span>
                    </Link>
                    <span className="tabular-nums text-gray-700 shrink-0">{h(t.hours)}h</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <p className="text-xs text-gray-400">
          Each task&apos;s estimate, less hours already booked on it, is spread over the working days up to its due date. Overdue work counts this week.
          Free hours are {data?.hours_per_day ?? 8} a working day from today on, less approved leave. Work with no due date is under No date.
        </p>
      </div>
    </AppLayout>
  );
}
