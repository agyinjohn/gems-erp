'use client';
import { useEffect, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Modal, toast } from '@/components/ui';
import { ROLE_LABELS, NOTICE_POSTERS, roleName, errorText } from '@/lib/team';
import { KIND_STYLE, REMINDER_OPTIONS, type EventDetail } from '@/lib/calendar';

interface Person { id: string; name: string; role: string; branch: string | null }
interface Named { id: string; name: string }

type Form = {
  title: string; kind: string; description: string; location: string; all_day: boolean;
  start_date: string; start_time: string; end_date: string; end_time: string;
  repeat: string; repeat_until: string; reminder_minutes: string;
  audience: 'everyone' | 'custom'; branch_ids: string[]; department_ids: string[]; roles: string[]; user_ids: string[];
};

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function blank(day: string): Form {
  return {
    title: '', kind: 'meeting', description: '', location: '', all_day: false,
    start_date: day, start_time: '09:00', end_date: day, end_time: '10:00',
    repeat: 'none', repeat_until: '', reminder_minutes: '15',
    audience: 'custom', branch_ids: [], department_ids: [], roles: [], user_ids: [],
  };
}

function fromDetail(e: EventDetail): Form {
  const s = e.all_day ? null : new Date(e.start_at);
  const en = e.all_day ? null : new Date(e.end_at);
  return {
    title: e.title, kind: e.kind, description: e.description, location: e.location, all_day: e.all_day,
    start_date: s ? localDate(s) : e.start_at, start_time: s ? localTime(s) : '09:00',
    end_date: en ? localDate(en) : e.end_at, end_time: en ? localTime(en) : '10:00',
    repeat: e.repeat, repeat_until: e.repeat_until || '', reminder_minutes: e.reminder_minutes === null ? '' : String(e.reminder_minutes),
    audience: e.audience, branch_ids: e.branch_ids, department_ids: e.department_ids, roles: e.roles, user_ids: e.user_ids,
  };
}

/** Add or change one event. `editing` is the event, or a day (YYYY-MM-DD) for a new one. */
export default function EventModal({ editing, onClose, onSaved }: {
  editing: EventDetail | string | null; onClose: () => void; onSaved: () => void;
}) {
  const { user } = useAuth();
  const [form, setForm] = useState<Form>(blank(''));
  const [people, setPeople] = useState<Person[]>([]);
  const [branches, setBranches] = useState<Named[]>([]);
  const [departments, setDepartments] = useState<Named[]>([]);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const canAddress = !!user && NOTICE_POSTERS.includes(user.role);
  const isManager = user?.role === 'branch_manager';
  const isNew = typeof editing === 'string';

  const [shownFor, setShownFor] = useState<EventDetail | string | null>(null);
  if (editing !== shownFor) {
    // Reset the form whenever a different event (or day) is opened.
    setShownFor(editing);
    setSearch('');
    if (editing) setForm(typeof editing === 'string' ? blank(editing) : fromDetail(editing));
  }

  useEffect(() => {
    if (!editing) return;
    api.get('/staff-chat/people').then(r => setPeople(r.data.data)).catch(() => {});
    if (canAddress && !isManager) {
      api.get('/branches').then(r => setBranches((r.data.data || []).map((b: Named) => ({ id: b.id, name: b.name })))).catch(() => {});
      api.get('/departments').then(r => setDepartments((r.data.data || []).map((d: Named) => ({ id: d.id, name: d.name })))).catch(() => {});
    }
  }, [editing, canAddress, isManager]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  const toggle = (k: 'branch_ids' | 'department_ids' | 'roles' | 'user_ids', v: string) =>
    setForm(f => ({ ...f, [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v] }));
  const groupsOn = form.audience === 'everyone' || form.branch_ids.length + form.department_ids.length + form.roles.length > 0;

  const save = async () => {
    if (!form.title.trim()) { toast.error('Give the event a title.'); return; }
    const start = form.all_day ? form.start_date : new Date(`${form.start_date}T${form.start_time}`).toISOString();
    const endDate = form.end_date || form.start_date;
    const end = form.all_day ? endDate : new Date(`${endDate}T${form.end_time}`).toISOString();
    const payload = {
      title: form.title, kind: form.kind, description: form.description, location: form.location, all_day: form.all_day,
      start_at: start, end_at: end, repeat: form.repeat, repeat_until: form.repeat === 'none' ? null : (form.repeat_until || null),
      reminder_minutes: form.reminder_minutes === '' ? null : Number(form.reminder_minutes),
      user_ids: form.user_ids,
      ...(canAddress ? { audience: form.audience, branch_ids: form.branch_ids, department_ids: form.department_ids, roles: form.roles } : {}),
    };
    setSaving(true);
    try {
      if (isNew) await api.post('/calendar/events', payload);
      else if (editing) await api.put(`/calendar/events/${editing.id}`, payload);
      toast.success(isNew ? 'Added to the calendar' : 'Event updated');
      onSaved();
    } catch (e) { toast.error(errorText(e, 'Could not save the event')); }
    finally { setSaving(false); }
  };

  const invited = people.filter(p => form.user_ids.includes(p.id));
  const q = search.trim().toLowerCase();
  const matches = q ? people.filter(p => !form.user_ids.includes(p.id) && (p.name.toLowerCase().includes(q) || roleName(p.role).toLowerCase().includes(q))).slice(0, 6) : [];

  return (
    <Modal open={!!editing} onClose={onClose} title={isNew ? 'New event' : 'Edit event'} size="lg">
      <div className="space-y-4">
        <div>
          <label className="form-label" htmlFor="ev-title">Title *</label>
          <input id="ev-title" className="form-input" maxLength={150} value={form.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Monthly sales meeting" />
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(KIND_STYLE).filter(([k]) => ['meeting', 'event', 'deadline', 'reminder'].includes(k)).map(([k, s]) => (
            <button key={k} type="button" onClick={() => set('kind', k)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border flex items-center gap-2 ${form.kind === k ? 'border-gray-900 bg-gray-50 text-gray-900' : 'border-gray-200 text-gray-500'}`}>
              <span className={`w-2.5 h-2.5 rounded-full ${s.dot}`} />{s.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={form.all_day} onChange={e => set('all_day', e.target.checked)} />All day
        </label>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="form-label" htmlFor="ev-start">Starts</label>
            <div className="flex gap-2">
              <input id="ev-start" type="date" className="form-input" value={form.start_date}
                onChange={e => setForm(f => ({ ...f, start_date: e.target.value, end_date: f.end_date < e.target.value ? e.target.value : f.end_date }))} />
              {!form.all_day && <input type="time" aria-label="Start time" className="form-input w-28" value={form.start_time} onChange={e => set('start_time', e.target.value)} />}
            </div>
          </div>
          <div>
            <label className="form-label" htmlFor="ev-end">Ends</label>
            <div className="flex gap-2">
              <input id="ev-end" type="date" className="form-input" min={form.start_date} value={form.end_date} onChange={e => set('end_date', e.target.value)} />
              {!form.all_day && <input type="time" aria-label="End time" className="form-input w-28" value={form.end_time} onChange={e => set('end_time', e.target.value)} />}
            </div>
          </div>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="form-label" htmlFor="ev-repeat">Repeats</label>
            <select id="ev-repeat" className="form-input" value={form.repeat} onChange={e => set('repeat', e.target.value)}>
              <option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option>
              <option value="monthly">Every month</option><option value="yearly">Every year</option>
            </select>
          </div>
          {form.repeat !== 'none' && (
            <div>
              <label className="form-label" htmlFor="ev-until">Until (optional)</label>
              <input id="ev-until" type="date" className="form-input" min={form.start_date} value={form.repeat_until} onChange={e => set('repeat_until', e.target.value)} />
            </div>
          )}
          <div>
            <label className="form-label" htmlFor="ev-remind">Remind people</label>
            <select id="ev-remind" className="form-input" value={form.reminder_minutes} onChange={e => set('reminder_minutes', e.target.value)}>
              {REMINDER_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="form-label" htmlFor="ev-location">Where (optional)</label>
          <input id="ev-location" className="form-input" maxLength={200} value={form.location} onChange={e => set('location', e.target.value)} placeholder="e.g. Head office, or a meeting link" />
        </div>
        <div>
          <label className="form-label" htmlFor="ev-desc">Details (optional)</label>
          <textarea id="ev-desc" className="form-input" rows={3} maxLength={4000} value={form.description} onChange={e => set('description', e.target.value)} />
        </div>

        <div>
          <span className="form-label">Invite colleagues</span>
          {invited.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {invited.map(p => (
                <span key={p.id} className="inline-flex items-center gap-1 text-xs bg-blue-50 text-[#0D3B6E] rounded-full pl-2.5 pr-1 py-1">
                  {p.name}<button type="button" onClick={() => toggle('user_ids', p.id)} aria-label={`Remove ${p.name}`} className="p-0.5 hover:bg-blue-100 rounded-full"><X className="w-3 h-3" /></button>
                </span>
              ))}
            </div>
          )}
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="form-input pl-9" placeholder="Type a name" value={search} onChange={e => setSearch(e.target.value)} />
            {matches.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden">
                {matches.map(p => (
                  <li key={p.id}>
                    <button type="button" className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm" onClick={() => { toggle('user_ids', p.id); setSearch(''); }}>
                      {p.name} <span className="text-xs text-gray-400">· {roleName(p.role)}{p.branch ? ` · ${p.branch}` : ''}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {canAddress && (
          <div>
            <span className="form-label">Also put it in the calendar of</span>
            {isManager ? (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={groupsOn} onChange={e => setForm(f => ({ ...f, audience: e.target.checked ? 'everyone' : 'custom', branch_ids: [], department_ids: [], roles: [] }))} />
                Everyone in your branch
              </label>
            ) : (
              <>
                <div className="flex gap-2 mb-3 flex-wrap">
                  {([['none', 'Only those invited'], ['everyone', 'Everyone'], ['custom', 'Choose groups']] as const).map(([v, l]) => {
                    const active = v === 'everyone' ? form.audience === 'everyone' : v === 'custom' ? form.audience === 'custom' && groupsOn : !groupsOn;
                    return (
                      <button key={v} type="button"
                        onClick={() => setForm(f => v === 'everyone' ? { ...f, audience: 'everyone' } : v === 'none' ? { ...f, audience: 'custom', branch_ids: [], department_ids: [], roles: [] } : { ...f, audience: 'custom', roles: f.branch_ids.length + f.department_ids.length + f.roles.length ? f.roles : ['sales_staff'] })}
                        className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${active ? 'bg-[#0D3B6E] text-white border-[#0D3B6E]' : 'border-gray-200 text-gray-600'}`}>{l}</button>
                    );
                  })}
                </div>
                {form.audience === 'custom' && groupsOn && (
                  <div className="grid sm:grid-cols-3 gap-4 bg-gray-50 rounded-xl p-3">
                    {[
                      { k: 'branch_ids' as const, label: 'Branches', items: branches.map(b => ({ v: b.id, l: b.name })) },
                      { k: 'department_ids' as const, label: 'Departments', items: departments.map(d => ({ v: d.id, l: d.name })) },
                      { k: 'roles' as const, label: 'Roles', items: Object.entries(ROLE_LABELS).filter(([r]) => r !== 'business_owner').map(([v, l]) => ({ v, l })) },
                    ].map(g => (
                      <div key={g.k}>
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">{g.label}</p>
                        {g.items.length === 0 ? <p className="text-xs text-gray-400">None yet</p> : g.items.map(i => (
                          <label key={i.v} className="flex items-center gap-2 text-sm text-gray-700 py-0.5">
                            <input type="checkbox" checked={form[g.k].includes(i.v)} onChange={() => toggle(g.k, i.v)} />{i.l}
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}{isNew ? 'Add to calendar' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
}
