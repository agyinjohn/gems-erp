'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import { Modal, toast } from '@/components/ui';
import { Check, X } from 'lucide-react';
import { type ApprovalRow, type EntryStatus, STATUS_TEXT, STATUS_TONE, errText, dayName, dayShort, hrs } from './types';

type View = Extract<EntryStatus, 'submitted' | 'approved' | 'rejected'>;
const VIEWS: { key: View; label: string }[] = [
  { key: 'submitted', label: 'Waiting' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Turned down' },
];

/**
 * Hours sent in on projects this person leads (or, for managers, any project),
 * grouped by person and week, so a lead approves a week in one go or picks
 * out the lines to send back.
 */
export default function Approvals({ onCount }: { onCount?: (n: number) => void }) {
  const [view, setView] = useState<View>('submitted');
  const [rows, setRows] = useState<ApprovalRow[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState<string[] | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async (v: View) => {
    try {
      const r = await api.get('/timesheets/approvals', { params: { status: v } });
      setRows(r.data.data);
      if (v === 'submitted') onCount?.(r.data.data.length);
    } catch (e) { toast.error(errText(e, 'Could not load the hours')); setRows([]); }
  }, [onCount]);

  useEffect(() => {
    let live = true;
    api.get('/timesheets/approvals', { params: { status: view } })
      .then(r => { if (!live) return; setRows(r.data.data); if (view === 'submitted') onCount?.(r.data.data.length); })
      .catch(e => { if (live) { toast.error(errText(e, 'Could not load the hours')); setRows([]); } });
    return () => { live = false; };
  }, [view, onCount]);

  const groups = useMemo(() => {
    const m = new Map<string, { key: string; person: string; week: string; rows: ApprovalRow[]; hours: number; billable: number }>();
    for (const r of rows || []) {
      const key = `${r.employee.id}|${r.week_start}`;
      const g = m.get(key) || { key, person: r.employee.name, week: r.week_start, rows: [], hours: 0, billable: 0 };
      g.rows.push(r); g.hours += r.hours; if (r.billable) g.billable += r.hours;
      m.set(key, g);
    }
    return [...m.values()];
  }, [rows]);

  const toggle = (ids: string[], on: boolean) => setPicked(p => {
    const n = new Set(p);
    ids.forEach(id => (on ? n.add(id) : n.delete(id)));
    return n;
  });

  const decide = async (ids: string[], decision: 'approve' | 'reject', why?: string) => {
    setBusy(true);
    try {
      const r = await api.post('/timesheets/approvals', { ids, decision, reason: why });
      toast.success(decision === 'approve' ? `${r.data.data.decided} approved` : `${r.data.data.decided} sent back`);
      setPicked(new Set()); setRejecting(null); setReason('');
      await load(view);
    } catch (e) { toast.error(errText(e, 'Could not save the decision')); await load(view); }
    finally { setBusy(false); }
  };

  const pickedIds = [...picked];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Hours by state" className="flex bg-white border border-gray-200 rounded-lg p-1">
          {VIEWS.map(v => (
            <button key={v.key} role="tab" aria-selected={view === v.key} type="button"
              onClick={() => { setView(v.key); setRows(null); setPicked(new Set()); }}
              className={`px-3 py-1.5 text-sm rounded-md ${view === v.key ? 'bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
              {v.label}
            </button>
          ))}
        </div>
        {view === 'submitted' && pickedIds.length > 0 && (
          <div className="flex gap-2 ml-auto">
            <button type="button" className="btn-primary" disabled={busy} onClick={() => decide(pickedIds, 'approve')}>
              <Check className="w-4 h-4" /> Approve {pickedIds.length}
            </button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setRejecting(pickedIds)}>
              <X className="w-4 h-4" /> Turn down {pickedIds.length}
            </button>
          </div>
        )}
      </div>

      {!rows ? <div className="card text-sm text-gray-400">Loading…</div> : groups.length === 0 ? (
        <div className="card text-sm text-gray-500 text-center py-8">
          {view === 'submitted' ? 'Nothing waiting for you. Hours people send in on your projects show here.' : 'Nothing here.'}
        </div>
      ) : groups.map(g => {
        const ids = g.rows.map(r => r.id);
        const all = ids.every(id => picked.has(id));
        return (
          <section key={g.key} aria-label={`${g.person}, week of ${dayShort(g.week)}`} className="card p-0">
            <header className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center gap-x-3 gap-y-2">
              {view === 'submitted' && (
                <input type="checkbox" aria-label={`Pick all of ${g.person}'s hours this week`} checked={all} onChange={e => toggle(ids, e.target.checked)} />
              )}
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-gray-900">{g.person}</h3>
                <p className="text-xs text-gray-500">Week of {dayShort(g.week)} · {hrs(g.hours)} · {hrs(g.billable)} billable</p>
              </div>
              {view === 'submitted' && (
                <div className="flex gap-2 ml-auto">
                  <button type="button" className="btn-primary py-1.5" disabled={busy} onClick={() => decide(ids, 'approve')}>
                    <Check className="w-4 h-4" /> Approve week
                  </button>
                  <button type="button" className="btn-secondary py-1.5" disabled={busy} onClick={() => setRejecting(ids)}>Turn down</button>
                </div>
              )}
            </header>
            <ul className="divide-y divide-gray-50">
              {g.rows.map(r => (
                <li key={r.id} className="px-4 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  {view === 'submitted' && (
                    <input type="checkbox" aria-label={`Pick ${hrs(r.hours)} on ${dayShort(r.work_date)}`} checked={picked.has(r.id)} onChange={e => toggle([r.id], e.target.checked)} />
                  )}
                  <span className="w-20 text-gray-500">{dayName(r.work_date)} {dayShort(r.work_date)}</span>
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="font-medium text-gray-800">{r.project?.code}</span>
                    {r.task && <span className="text-gray-600"> · {r.task.name}</span>}
                    {r.notes && <span className="block text-xs text-gray-500 truncate">{r.notes}</span>}
                    {r.status === 'rejected' && r.rejected_reason && <span className="block text-xs text-red-700">{r.rejected_reason}</span>}
                  </span>
                  {!r.billable && <span className="text-xs text-gray-400">Not billable</span>}
                  {view !== 'submitted' && <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_TONE[r.status]}`}>{STATUS_TEXT[r.status]}</span>}
                  <span className="w-14 text-right tabular-nums font-medium">{hrs(r.hours)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title="Turn these hours down">
        <div className="space-y-3">
          <p className="text-sm text-gray-600">They go back to the person to fix and send again. Say what needs fixing.</p>
          <label className="block">
            <span className="block text-xs text-gray-500 mb-1">Reason</span>
            <textarea className="form-input" rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} autoFocus />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setRejecting(null)}>Cancel</button>
            <button type="button" className="btn-danger" disabled={busy || !reason.trim()} onClick={() => rejecting && decide(rejecting, 'reject', reason.trim())}>
              Turn down {rejecting?.length}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
