'use client';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Send, CopyPlus, CalendarRange, Trash2 } from 'lucide-react';
import { Modal, EmptyState, Spinner, toast } from '@/components/ui';
import api from '@/lib/api';
import { errorText } from '@/lib/people';

interface Shift { id: string; employee_id: string; date: string; start: string; end: string; role: string; note: string; hours: number; published: boolean }
interface Person { id: string; name: string; job_title: string; has_login: boolean }
interface Week {
  week_start: string; days: string[]; branch_id: string | null; branches: { id: string; name: string }[];
  employees: Person[]; shifts: Shift[]; leave: { employee_id: string; start: string; end: string; type: string }[]; unpublished: number;
}
type Editing = { shift: Shift | null; employee: Person; date: string };

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const dayName = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
const dayNum = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function Rota() {
  const [week, setWeek] = useState(localToday());
  const [branch, setBranch] = useState('');
  const [data, setData] = useState<Week | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.get('/rota', { params: { week, ...(branch ? { branch_id: branch } : {}) } })
      .then(r => { if (live) setData(r.data.data); })
      .catch(e => { if (live) toast.error(errorText(e, 'Could not load the rota')); });
    return () => { live = false; };
  }, [week, branch, reload]);

  const start = data?.week_start;
  const branchBody = branch ? { branch_id: branch } : {};
  const publish = async () => {
    if (!start) return;
    setBusy(true);
    try {
      const r = await api.post('/rota/publish', { week: start, ...branchBody });
      toast.success(`Sent ${r.data.data.published} shift${r.data.data.published === 1 ? '' : 's'} to ${r.data.data.people} ${r.data.data.people === 1 ? 'person' : 'people'}`);
      setReload(n => n + 1);
    } catch (e) { toast.error(errorText(e, 'Could not send the rota')); }
    finally { setBusy(false); }
  };
  const copy = async () => {
    if (!start) return;
    setBusy(true);
    try {
      const r = await api.post('/rota/copy', { from_week: start, to_week: addDays(start, 7), ...branchBody });
      const { copied, skipped } = r.data.data as { copied: number; skipped: unknown[] };
      toast.success(`Copied ${copied} shift${copied === 1 ? '' : 's'} to next week${skipped.length ? `; ${skipped.length} skipped for clashes or leave` : ''}`);
      setWeek(addDays(start, 7));
    } catch (e) { toast.error(errorText(e, 'Could not copy the week')); }
    finally { setBusy(false); }
  };

  const today = localToday();
  const onLeave = (empId: string, d: string) => data?.leave.find(l => l.employee_id === empId && l.start <= d && l.end >= d);
  const totalHours = (empId: string) => (data?.shifts || []).filter(s => s.employee_id === empId).reduce((t, s) => t + s.hours, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50" aria-label="Previous week" onClick={() => start && setWeek(addDays(start, -7))}><ChevronLeft className="w-4 h-4" /></button>
          <button className="px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-sm" onClick={() => setWeek(localToday())}>This week</button>
          <button className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50" aria-label="Next week" onClick={() => start && setWeek(addDays(start, 7))}><ChevronRight className="w-4 h-4" /></button>
        </div>
        {start && <span className="text-sm font-medium text-gray-800">Week of {dayNum(start)}</span>}
        {data && data.branches.length > 0 && (
          <select className="form-input w-auto" value={branch || data.branch_id || ''} onChange={e => setBranch(e.target.value)} aria-label="Branch">
            {data.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <div className="flex gap-2 ml-auto">
          <button className="btn-secondary inline-flex items-center gap-2 text-sm" disabled={busy || !data?.shifts.length} onClick={copy}><CopyPlus className="w-4 h-4" />Copy to next week</button>
          <button className="btn-primary inline-flex items-center gap-2 text-sm" disabled={busy || !data?.unpublished} onClick={publish}>
            <Send className="w-4 h-4" />{data?.unpublished ? `Send ${data.unpublished} shift${data.unpublished === 1 ? '' : 's'}` : 'All sent'}
          </button>
        </div>
      </div>

      {!data ? <Spinner /> : data.employees.length === 0 ? (
        <EmptyState icon={<CalendarRange className="w-10 h-10 text-gray-300" />} message="Nobody to plan for here" description="Employees placed at this branch appear on its rota." />
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm border-collapse">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left font-medium text-gray-500 px-3 py-2 w-44 sticky left-0 bg-white">Person</th>
                {data.days.map(d => (
                  <th key={d} className={`text-left font-medium px-2 py-2 ${d === today ? 'text-[#0D3B6E]' : 'text-gray-500'}`}>
                    {dayName(d)} <span className="font-normal">{dayNum(d)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.employees.map(p => (
                <tr key={p.id} className="border-b border-gray-50 align-top">
                  <td className="px-3 py-2 sticky left-0 bg-white">
                    <div className="font-medium text-gray-800">{p.name}</div>
                    <div className="text-xs text-gray-500">{[p.job_title, `${totalHours(p.id)} h`].filter(Boolean).join(' · ')}</div>
                    {!p.has_login && <div className="text-[11px] text-gray-400">No login, so not told</div>}
                  </td>
                  {data.days.map(d => {
                    const leave = onLeave(p.id, d);
                    const shifts = data.shifts.filter(s => s.employee_id === p.id && s.date === d);
                    return (
                      <td key={d} className="px-1.5 py-1.5">
                        {leave ? (
                          <div className="rounded-lg bg-sky-50 text-sky-700 text-xs px-2 py-1.5">On leave</div>
                        ) : (
                          <div className="space-y-1">
                            {shifts.map(s => (
                              <button key={s.id} onClick={() => setEditing({ shift: s, employee: p, date: d })}
                                className={`w-full text-left rounded-lg px-2 py-1.5 text-xs border ${s.published ? 'bg-[#0D3B6E]/5 border-[#0D3B6E]/20 text-[#0D3B6E]' : 'bg-amber-50 border-dashed border-amber-300 text-amber-800'}`}
                                title={s.published ? 'Sent' : 'Not sent yet'}>
                                <div className="font-medium">{s.start}–{s.end}</div>
                                {s.role && <div className="truncate">{s.role}</div>}
                              </button>
                            ))}
                            <button onClick={() => setEditing({ shift: null, employee: p, date: d })}
                              className="w-full rounded-lg border border-dashed border-gray-200 text-gray-400 hover:text-[#0D3B6E] hover:border-[#0D3B6E]/40 text-xs py-1"
                              aria-label={`Add a shift for ${p.name} on ${dayName(d)} ${dayNum(d)}`}>+</button>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <p className="text-xs text-gray-500">Dashed shifts are not sent yet. Sending tells each person their shifts, and they see them in self-service.</p>}
      {editing && <ShiftModal editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload(n => n + 1); }} />}
    </div>
  );
}

function ShiftModal({ editing, onClose, onSaved }: { editing: Editing; onClose: () => void; onSaved: () => void }) {
  const s = editing.shift;
  const [f, setF] = useState({ start: s?.start || '08:00', end: s?.end || '16:00', role: s?.role || '', note: s?.note || '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      if (s) {
        const r = await api.put(`/rota/shifts/${s.id}`, f);
        toast.success(r.data.was_published ? 'Changed. Send the rota again to tell them.' : 'Saved');
      } else {
        await api.post('/rota/shifts', { ...f, employee_id: editing.employee.id, date: editing.date });
        toast.success('Shift added');
      }
      onSaved();
    } catch (e) { toast.error(errorText(e, 'Could not save the shift')); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!s) return;
    setSaving(true);
    try { await api.delete(`/rota/shifts/${s.id}`); toast.success(s.published ? 'Removed, and they were told' : 'Removed'); onSaved(); }
    catch (e) { toast.error(errorText(e, 'Could not remove the shift')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${editing.employee.name}, ${dayName(editing.date)} ${dayNum(editing.date)}`}>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="form-label" htmlFor="sh-start">Starts</label><input id="sh-start" type="time" className="form-input" value={f.start} onChange={e => setF({ ...f, start: e.target.value })} /></div>
        <div><label className="form-label" htmlFor="sh-end">Ends</label><input id="sh-end" type="time" className="form-input" value={f.end} onChange={e => setF({ ...f, end: e.target.value })} /></div>
        {f.end && f.start && f.end <= f.start && <p className="col-span-2 text-xs text-gray-500">Runs past midnight into the next day.</p>}
        <div className="col-span-2"><label className="form-label" htmlFor="sh-role">Role</label><input id="sh-role" className="form-input" placeholder="e.g. Till, Stockroom" value={f.role} onChange={e => setF({ ...f, role: e.target.value })} /></div>
        <div className="col-span-2"><label className="form-label" htmlFor="sh-note">Note</label><input id="sh-note" className="form-input" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
      </div>
      <div className="flex justify-between gap-3 mt-5">
        {s ? <button className="btn-secondary text-red-600 inline-flex items-center gap-1.5" disabled={saving} onClick={remove}><Trash2 className="w-4 h-4" />Remove</button> : <span />}
        <div className="flex gap-3">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={saving || !f.start || !f.end} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
}
