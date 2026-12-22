'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { ConfirmDialog, toast } from '@/components/ui';
import { ChevronLeft, ChevronRight, Play, Square, Trash2, Send, Plus, Timer as TimerIcon, AlertCircle } from 'lucide-react';
import {
  type Week, type Entry, STATUS_TEXT, STATUS_TONE, errText, dayName, dayShort, dayLong, shiftDay, todayKey, hrs, clock,
} from './types';

/**
 * A person's week: a running clock, the hours on each project day by day,
 * and sending the week in for approval.
 */
export default function MyWeek({ initialWeek }: { initialWeek?: string }) {
  const [week, setWeek] = useState<Week | null>(null);
  const [linked, setLinked] = useState(true);
  const [anchor, setAnchor] = useState(initialWeek || todayKey());
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [clockPick, setClockPick] = useState({ project_id: '', task_id: '', billable: true });
  const [form, setForm] = useState({ work_date: todayKey(), project_id: '', task_id: '', hours: '', billable: true, notes: '' });
  const [removing, setRemoving] = useState<Entry | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/timesheets/mine', { params: { week: anchor } });
      setLinked(r.data.linked !== false);
      setWeek(r.data.data);
    } catch (e) { toast.error(errText(e, 'Could not load your timesheet')); }
  }, [anchor]);

  useEffect(() => {
    let live = true;
    api.get('/timesheets/mine', { params: { week: anchor } })
      .then(r => { if (!live) return; setLinked(r.data.linked !== false); setWeek(r.data.data); })
      .catch(e => { if (live) toast.error(errText(e, 'Could not load your timesheet')); });
    return () => { live = false; };
  }, [anchor]);

  // The add form books on a day of the week shown, so it follows the week you are on.
  const formDay = week && !week.days.includes(form.work_date)
    ? (week.days.includes(todayKey()) ? todayKey() : week.days[0])
    : form.work_date;

  const running = week?.timer;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const projects = useMemo(() => week?.projects || [], [week]);
  const tasksOf = (pid: string) => projects.find(p => p.id === pid)?.tasks || [];
  const today = todayKey();
  const thisWeek = week ? week.days.includes(today) : true;

  // ── Grid: project by day ──
  const grid = useMemo(() => {
    if (!week) return { rows: [], dayTotals: [] as number[], total: 0 };
    const rows = new Map<string, { label: string; byDay: number[]; total: number }>();
    for (const e of week.entries) {
      if (!e.project || e.status === 'rejected') continue;
      const key = e.project.id;
      const row = rows.get(key) || { label: `${e.project.code} · ${e.project.name}`, byDay: week.days.map(() => 0), total: 0 };
      const i = week.days.indexOf(e.work_date);
      if (i >= 0) row.byDay[i] += e.hours;
      row.total += e.hours;
      rows.set(key, row);
    }
    const list = [...rows.values()];
    const dayTotals = week.days.map((_, i) => list.reduce((s, r) => s + r.byDay[i], 0));
    return { rows: list, dayTotals, total: dayTotals.reduce((a, b) => a + b, 0) };
  }, [week]);

  const toSend = (week?.entries || []).filter(e => e.editable);
  const billableHours = (week?.entries || []).filter(e => e.billable && e.status !== 'rejected').reduce((s, e) => s + e.hours, 0);

  // ── Actions ──
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  const startClock = () => run(async () => {
    if (!clockPick.project_id) { toast.error('Choose the project to time'); return; }
    try {
      const r = await api.post('/timesheets/timer/start', { ...clockPick, task_id: clockPick.task_id || undefined });
      if (r.data.data.booked) toast.info(`The clock that was running was booked: ${hrs(r.data.data.booked.hours)}`);
      setNow(Date.now());
      await load();
    } catch (e) { toast.error(errText(e, 'Could not start the clock')); }
  });

  const stopClock = (discard = false) => run(async () => {
    try {
      const r = await api.post('/timesheets/timer/stop', { discard });
      if (discard) toast.info('Clock thrown away');
      else {
        toast.success(`${hrs(r.data.data.hours)} booked on ${dayShort(r.data.data.work_date)}`);
        if (r.data.data.long) toast.info('That clock ran for over 12 hours. Check the hours before you send the week.');
      }
      await load();
    } catch (e) { toast.error(errText(e, 'Could not stop the clock')); }
  });

  const add = () => run(async () => {
    const h = parseFloat(form.hours);
    if (!form.project_id) { toast.error('Choose a project'); return; }
    if (!Number.isFinite(h) || h <= 0) { toast.error('Enter the hours'); return; }
    try {
      await api.post('/timesheets/entries', { ...form, work_date: formDay, hours: h, task_id: form.task_id || undefined });
      setForm(f => ({ ...f, hours: '', notes: '' }));
      await load();
    } catch (e) { toast.error(errText(e, 'Could not book the hours')); }
  });

  const change = async (entry: Entry, patch: Partial<Pick<Entry, 'hours' | 'notes' | 'billable'>>) => {
    try {
      await api.put(`/timesheets/entries/${entry.id}`, patch);
      await load();
    } catch (e) { toast.error(errText(e, 'Could not change the entry')); await load(); }
  };

  const remove = async () => {
    if (!removing) return;
    try { await api.delete(`/timesheets/entries/${removing.id}`); toast.success('Entry removed'); await load(); }
    catch (e) { toast.error(errText(e, 'Could not remove it')); }
  };

  const submit = () => run(async () => {
    try {
      const r = await api.post('/timesheets/submit', { week: week?.week_start });
      toast.success(`${hrs(r.data.data.hours)} sent for approval`);
      await load();
    } catch (e) { toast.error(errText(e, 'Could not send the week')); }
  });

  if (!linked) {
    return (
      <div className="card text-sm text-gray-600">
        Your login isn&apos;t linked to a staff record, so it has no timesheet. Ask HR to link it under the employee&apos;s profile.
      </div>
    );
  }
  if (!week) return <div className="card text-sm text-gray-400">Loading your week…</div>;

  const byDay = week.days.map(d => ({ day: d, entries: week.entries.filter(e => e.work_date === d) }));

  return (
    <div className="space-y-4">
      {/* Clock */}
      <section aria-labelledby="clock-h" className="card">
        <h2 id="clock-h" className="text-sm font-bold text-gray-800 flex items-center gap-2 mb-3">
          <TimerIcon className="w-4 h-4 text-gray-400" /> Clock
        </h2>
        {running ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-2xl font-semibold text-gray-900 tabular-nums" aria-live="off">
              {clock(now - new Date(running.started_at).getTime())}
            </span>
            <span className="text-sm text-gray-600 min-w-0">
              <span className="font-medium text-gray-800">{running.project?.code}</span> {running.project?.name}
              {running.task && <span className="text-gray-500"> · {running.task.name}</span>}
              {!running.billable && <span className="ml-2 text-xs text-gray-400">not billable</span>}
            </span>
            <div className="flex gap-2 ml-auto">
              <button type="button" className="btn-primary" onClick={() => stopClock(false)} disabled={busy}>
                <Square className="w-4 h-4" /> Stop and book
              </button>
              <button type="button" className="btn-secondary" onClick={() => stopClock(true)} disabled={busy}>Throw away</button>
            </div>
          </div>
        ) : projects.length === 0 ? (
          <p className="text-sm text-gray-500">You aren&apos;t on any active project, so there is nothing to time yet.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[180px]">
              <span className="block text-xs text-gray-500 mb-1">Project</span>
              <select className="form-input" value={clockPick.project_id} onChange={e => setClockPick({ ...clockPick, project_id: e.target.value, task_id: '' })}>
                <option value="">Choose…</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
              </select>
            </label>
            <label className="flex-1 min-w-[180px]">
              <span className="block text-xs text-gray-500 mb-1">Task (optional)</span>
              <select className="form-input" value={clockPick.task_id} onChange={e => setClockPick({ ...clockPick, task_id: e.target.value })} disabled={!clockPick.project_id}>
                <option value="">No particular task</option>
                {tasksOf(clockPick.project_id).map(t => <option key={t.id} value={t.id}>{t.mine ? '★ ' : ''}{t.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-600 pb-2">
              <input type="checkbox" checked={clockPick.billable} onChange={e => setClockPick({ ...clockPick, billable: e.target.checked })} /> Billable
            </label>
            <button type="button" className="btn-primary" onClick={startClock} disabled={busy}>
              <Play className="w-4 h-4" /> Start
            </button>
          </div>
        )}
      </section>

      {/* Week header */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button type="button" className="btn-secondary px-2" aria-label="Week before" onClick={() => setAnchor(shiftDay(week.week_start, -7))}><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" className="btn-secondary px-2" aria-label="Week after" onClick={() => setAnchor(shiftDay(week.week_start, 7))} disabled={thisWeek}><ChevronRight className="w-4 h-4" /></button>
        </div>
        <h2 className="text-base font-semibold text-gray-900">
          Week of {dayShort(week.week_start)}
        </h2>
        {!thisWeek && <button type="button" className="text-sm text-blue-700 hover:underline" onClick={() => setAnchor(todayKey())}>This week</button>}
        <span className="text-sm text-gray-500 ml-auto">
          {hrs(grid.total)} booked · {hrs(billableHours)} billable
        </span>
        <button type="button" className="btn-primary" onClick={submit} disabled={busy || toSend.length === 0}>
          <Send className="w-4 h-4" /> {toSend.length ? `Send ${toSend.length} for approval` : 'Nothing to send'}
        </button>
      </div>

      {/* Summary grid */}
      {grid.rows.length > 0 && (
        <div className="card p-0 overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <caption className="sr-only">Hours by project and day</caption>
            <thead>
              <tr className="text-xs text-gray-500 border-b border-gray-100">
                <th scope="col" className="text-left font-medium px-4 py-2">Project</th>
                {week.days.map(d => (
                  <th key={d} scope="col" className={`font-medium px-2 py-2 text-right ${d === today ? 'text-blue-700' : ''}`}>
                    {dayName(d)} <span className="text-gray-400 font-normal">{dayShort(d).split(' ')[0]}</span>
                  </th>
                ))}
                <th scope="col" className="font-medium px-4 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {grid.rows.map(r => (
                <tr key={r.label} className="border-b border-gray-50">
                  <th scope="row" className="text-left font-normal text-gray-800 px-4 py-2 truncate max-w-[220px]">{r.label}</th>
                  {r.byDay.map((h, i) => <td key={i} className="px-2 py-2 text-right tabular-nums text-gray-700">{h ? hrs(h) : <span className="text-gray-300">–</span>}</td>)}
                  <td className="px-4 py-2 text-right tabular-nums font-medium">{hrs(r.total)}</td>
                </tr>
              ))}
              <tr className="bg-gray-50/60">
                <th scope="row" className="text-left font-medium text-gray-600 px-4 py-2">Day total</th>
                {grid.dayTotals.map((h, i) => <td key={i} className="px-2 py-2 text-right tabular-nums font-medium">{h ? hrs(h) : ''}</td>)}
                <td className="px-4 py-2 text-right tabular-nums font-semibold">{hrs(grid.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Add hours */}
      {projects.length > 0 && (
        <section aria-labelledby="add-h" className="card">
          <h2 id="add-h" className="text-sm font-bold text-gray-800 mb-3">Book hours</h2>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
            <label className="col-span-1">
              <span className="block text-xs text-gray-500 mb-1">Day</span>
              <select className="form-input" value={formDay} onChange={e => setForm({ ...form, work_date: e.target.value })}>
                {week.days.filter(d => d <= today).map(d => <option key={d} value={d}>{dayName(d)} {dayShort(d)}</option>)}
              </select>
            </label>
            <label className="col-span-1">
              <span className="block text-xs text-gray-500 mb-1">Hours</span>
              <input className="form-input" inputMode="decimal" placeholder="e.g. 2.5" value={form.hours} onChange={e => setForm({ ...form, hours: e.target.value })} />
            </label>
            <label className="col-span-2">
              <span className="block text-xs text-gray-500 mb-1">Project</span>
              <select className="form-input" value={form.project_id} onChange={e => setForm({ ...form, project_id: e.target.value, task_id: '' })}>
                <option value="">Choose…</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
              </select>
            </label>
            <label className="col-span-2">
              <span className="block text-xs text-gray-500 mb-1">Task (optional)</span>
              <select className="form-input" value={form.task_id} onChange={e => setForm({ ...form, task_id: e.target.value })} disabled={!form.project_id}>
                <option value="">No particular task</option>
                {tasksOf(form.project_id).map(t => <option key={t.id} value={t.id}>{t.mine ? '★ ' : ''}{t.name}</option>)}
              </select>
            </label>
            <label className="col-span-2 sm:col-span-4">
              <span className="block text-xs text-gray-500 mb-1">What you did (optional)</span>
              <input className="form-input" maxLength={500} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}
                onKeyDown={e => { if (e.key === 'Enter') add(); }} />
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-600 pb-2">
              <input type="checkbox" checked={form.billable} onChange={e => setForm({ ...form, billable: e.target.checked })} /> Billable
            </label>
            <button type="button" className="btn-primary justify-center" onClick={add} disabled={busy}>
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>
        </section>
      )}

      {/* Day by day */}
      <div className="space-y-3">
        {byDay.filter(d => d.entries.length).map(({ day, entries }) => (
          <section key={day} aria-label={dayLong(day)} className="card p-0">
            <h3 className="px-4 py-2 border-b border-gray-100 text-sm font-semibold text-gray-700 flex">
              {dayLong(day)}
              <span className="ml-auto text-gray-500 font-normal tabular-nums">{hrs(entries.filter(e => e.status !== 'rejected').reduce((s, e) => s + e.hours, 0))}</span>
            </h3>
            <ul className="divide-y divide-gray-50">
              {entries.map(e => <EntryRow key={`${e.id}|${e.hours}|${e.notes}|${e.status}`} entry={e} onChange={change} onRemove={() => setRemoving(e)} />)}
            </ul>
          </section>
        ))}
        {week.entries.length === 0 && (
          <p className="text-sm text-gray-500 text-center py-6">No hours booked this week yet.</p>
        )}
      </div>

      <p className="text-xs text-gray-400">
        Hours you book go to the project lead once you send the week. Approved hours can&apos;t be changed; ask your lead. See your tasks on <Link href="/tasks" className="underline">My Tasks</Link>.
      </p>

      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove}
        title="Remove these hours?" message={removing ? `${hrs(removing.hours)} on ${removing.project?.code} on ${dayShort(removing.work_date)}.` : ''} danger />
    </div>
  );
}

function EntryRow({ entry: e, onChange, onRemove }: {
  entry: Entry;
  onChange: (e: Entry, patch: Partial<Pick<Entry, 'hours' | 'notes' | 'billable'>>) => void;
  onRemove: () => void;
}) {
  // Keyed on its saved values by the list, so a fresh copy from the server resets these.
  const [hours, setHours] = useState(String(e.hours));
  const [notes, setNotes] = useState(e.notes);

  const saveHours = () => {
    const h = parseFloat(hours);
    if (!Number.isFinite(h) || h <= 0) { setHours(String(e.hours)); return; }
    if (h !== e.hours) onChange(e, { hours: h });
  };

  return (
    <li className="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm text-gray-800 truncate">
          <span className="font-medium">{e.project?.code}</span> {e.project?.name}
          {e.task && <span className="text-gray-500"> · {e.task.name}</span>}
        </p>
        {e.editable ? (
          <input aria-label="What you did" className="mt-1 w-full text-xs text-gray-600 border-0 border-b border-dashed border-gray-200 px-0 py-0.5 focus:ring-0 focus:border-blue-400 bg-transparent"
            placeholder="Add a note" maxLength={500} value={notes} onChange={x => setNotes(x.target.value)} onBlur={() => notes !== e.notes && onChange(e, { notes })} />
        ) : e.notes ? <p className="text-xs text-gray-500 truncate">{e.notes}</p> : null}
        {e.status === 'rejected' && e.rejected_reason && (
          <p className="text-xs text-red-700 mt-1 flex items-start gap-1"><AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" /> {e.rejected_reason}. Fix it and send the week again.</p>
        )}
      </div>
      <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_TONE[e.status]}`}>{STATUS_TEXT[e.status]}</span>
      {e.editable ? (
        <label className="flex items-center gap-1 text-xs text-gray-500">
          <input type="checkbox" checked={e.billable} onChange={x => onChange(e, { billable: x.target.checked })} /> Billable
        </label>
      ) : !e.billable ? <span className="text-xs text-gray-400">Not billable</span> : null}
      {e.editable ? (
        <input aria-label="Hours" className="form-input w-20 text-right tabular-nums py-1" inputMode="decimal" value={hours}
          onChange={x => setHours(x.target.value)} onBlur={saveHours} onKeyDown={x => { if (x.key === 'Enter') (x.target as HTMLInputElement).blur(); }} />
      ) : (
        <span className="w-20 text-right tabular-nums text-sm font-medium">{hrs(e.hours)}</span>
      )}
      {e.editable ? (
        <button type="button" className="p-1.5 text-gray-400 hover:text-red-600 rounded" aria-label="Remove these hours" onClick={onRemove}><Trash2 className="w-4 h-4" /></button>
      ) : <span className="w-7" aria-hidden />}
    </li>
  );
}
