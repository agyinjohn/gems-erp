'use client';
import { useEffect, useState } from 'react';
import { CalendarRange, ListChecks, Scale, GraduationCap, Paperclip } from 'lucide-react';
import { Spinner, toast } from '@/components/ui';
import api from '@/lib/api';
import { errorText, day, openFile } from '@/lib/people';

interface Shift { id: string; date: string; start: string; end: string; role: string; note: string; hours: number }
interface Task { checklist_id: string; item_id: string; title: string; due_date: string | null; done: boolean; for_name: string; kind: 'onboarding' | 'offboarding' }
interface Case { id: string; kind: string; kind_label: string; title: string; incident_date: string; details: string; action: string; expires_at: string | null; active: boolean; issued_by_name: string; acknowledged_at: string | null; employee_response: string }
interface Training { id: string; title: string; provider: string; completed_on: string | null; expires_on: string | null; has_certificate: boolean; status: 'current' | 'expiring' | 'expired'; days_left: number | null }
interface Mine { shifts: Shift[]; tasks: Task[]; conduct: Case[]; training: Training[] }

const shiftDay = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

function Card({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-gray-100">
      <h2 className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 font-semibold text-gray-900 text-sm">{icon}{title}</h2>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** Self-service: my shifts, my joining or leaving steps, records HR shared with me, and my training. */
export default function MyWork() {
  const [data, setData] = useState<Mine | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api.get('/ess/people').then(r => { if (live) setData(r.data.data); }).catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, []);

  if (data === undefined) return <Spinner />;
  if (data === null) return <p className="text-sm text-gray-500">Your HR record is not linked to your login yet. Ask HR to link it.</p>;

  const tick = async (t: Task) => {
    const set = (done: boolean) => setData(d => d && { ...d, tasks: d.tasks.map(x => x.item_id === t.item_id ? { ...x, done } : x) });
    set(!t.done);
    try { await api.patch(`/ess/checklists/${t.checklist_id}/items/${t.item_id}`, { done: !t.done }); }
    catch (e) { set(t.done); toast.error(errorText(e, 'Could not update')); }
  };
  const cert = async (t: Training) => {
    try { const r = await api.get(`/ess/training/${t.id}/certificate`); openFile(r.data.data); }
    catch (e) { toast.error(errorText(e, 'Could not open the certificate')); }
  };
  const acknowledged = (c: Case) => setData(d => d && { ...d, conduct: d.conduct.map(x => x.id === c.id ? c : x) });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <Card icon={<CalendarRange className="w-4 h-4 text-[#0D3B6E]" />} title="My shifts (next three weeks)">
        {data.shifts.length === 0 ? <p className="text-sm text-gray-500">No shifts sent to you yet.</p> : (
          <ul className="divide-y divide-gray-50 -my-2">
            {data.shifts.map(s => (
              <li key={s.id} className="py-2 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm text-gray-800">{shiftDay(s.date)}</span>
                <span className="text-sm font-medium text-gray-900">{s.start}–{s.end}{s.role && <span className="font-normal text-gray-500"> · {s.role}</span>}</span>
                {s.note && <span className="w-full text-xs text-gray-500">{s.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card icon={<ListChecks className="w-4 h-4 text-[#0D3B6E]" />} title="My to-do from HR">
        {data.tasks.length === 0 ? <p className="text-sm text-gray-500">Nothing for you to do.</p> : (
          <ul className="space-y-2">
            {data.tasks.map(t => {
              const late = !t.done && t.due_date && new Date(t.due_date) < new Date();
              return (
                <li key={t.item_id} className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1" checked={t.done} onChange={() => tick(t)} aria-label={t.title} />
                  <div className="min-w-0">
                    <div className={`text-sm ${t.done ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{t.title}</div>
                    <div className="text-xs text-gray-500">
                      {t.for_name ? `${t.kind === 'onboarding' ? 'For' : 'For leaver'} ${t.for_name}` : t.kind === 'onboarding' ? 'Your joining checklist' : 'Your leaving checklist'}
                      {t.due_date && !t.done && <span className={late ? 'text-red-600' : ''}> · due {day(t.due_date)}</span>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {data.conduct.length > 0 && (
        <Card icon={<Scale className="w-4 h-4 text-[#0D3B6E]" />} title="Records HR shared with you">
          <ul className="space-y-4">{data.conduct.map(c => <ConductItem key={c.id} c={c} onDone={acknowledged} />)}</ul>
        </Card>
      )}

      <Card icon={<GraduationCap className="w-4 h-4 text-[#0D3B6E]" />} title="My training and certificates">
        {data.training.length === 0 ? <p className="text-sm text-gray-500">None recorded.</p> : (
          <ul className="divide-y divide-gray-50 -my-2">
            {data.training.map(t => (
              <li key={t.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm text-gray-800">{t.title}</div>
                  <div className="text-xs text-gray-500">{[t.provider, t.completed_on && `done ${day(t.completed_on)}`].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs ${t.status === 'expired' ? 'text-red-600' : t.status === 'expiring' ? 'text-amber-700' : 'text-gray-500'}`}>
                    {!t.expires_on ? 'No expiry' : t.status === 'expired' ? `Expired ${day(t.expires_on)}` : `Valid to ${day(t.expires_on)}`}
                  </span>
                  {t.has_certificate && <button className="p-1 text-gray-400 hover:text-[#0D3B6E]" aria-label={`Open the certificate for ${t.title}`} onClick={() => cert(t)}><Paperclip className="w-4 h-4" /></button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function ConductItem({ c, onDone }: { c: Case; onDone: (c: Case) => void }) {
  const [response, setResponse] = useState('');
  const [saving, setSaving] = useState(false);
  const acknowledge = async () => {
    setSaving(true);
    try { const r = await api.post(`/ess/conduct/${c.id}/acknowledge`, { response }); onDone(r.data.data); toast.success('Thank you. HR can see you have read it.'); }
    catch (e) { toast.error(errorText(e, 'Could not send')); }
    finally { setSaving(false); }
  };
  return (
    <li className="text-sm">
      <div className="font-medium text-gray-900">{c.kind_label}: {c.title}</div>
      <div className="text-xs text-gray-500">{day(c.incident_date)} · from {c.issued_by_name || 'HR'}{c.active && c.expires_at ? ` · in force to ${day(c.expires_at)}` : ''}</div>
      {c.details && <p className="mt-1.5 text-gray-700 whitespace-pre-line">{c.details}</p>}
      {c.action && <p className="mt-1.5 text-gray-700 whitespace-pre-line"><span className="font-medium">Expected: </span>{c.action}</p>}
      {c.acknowledged_at ? (
        <p className="mt-2 text-xs text-gray-500">You acknowledged this on {day(c.acknowledged_at)}{c.employee_response ? `, saying: “${c.employee_response}”` : '.'}</p>
      ) : (
        <div className="mt-2 space-y-2">
          {c.kind !== 'commendation' && <textarea rows={2} className="form-input" placeholder="Your side (optional)" aria-label={`Your side on ${c.title}`} value={response} onChange={e => setResponse(e.target.value)} />}
          <button className="btn-primary text-sm" disabled={saving} onClick={acknowledge}>{saving ? 'Sending…' : 'I have read this'}</button>
        </div>
      )}
    </li>
  );
}
