'use client';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Plus, MapPin, Repeat, Bell, Users, Pencil, Trash2, ExternalLink, Loader2 } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import EventModal from '@/components/calendar/EventModal';
import { Modal, ConfirmDialog, toast } from '@/components/ui';
import api from '@/lib/api';
import { errorText } from '@/lib/team';
import {
  type CalItem, type EventDetail, LAYERS, REMINDER_OPTIONS, styleOf, dayKey, fromKey, spanOf, timeOf, shortTime, whenText,
} from '@/lib/calendar';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const REPEAT_TEXT: Record<string, string> = { daily: 'Every day', weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' };

/** The 42 days (six weeks, Monday first) the month grid shows. */
function gridFor(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

export default function CalendarPage() {
  const router = useRouter();
  // A link such as /calendar?date=2027-03-11 opens on that day.
  const linked = useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get('date'), () => null);
  const linkedDay = linked && /^\d{4}-\d{2}-\d{2}$/.test(linked) ? linked : null;

  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? linkedDay ?? dayKey(new Date());
  const [monthOf, setMonthOf] = useState<string | null>(null);
  const month = useMemo(() => { const d = fromKey(monthOf ?? selected); return new Date(d.getFullYear(), d.getMonth(), 1); }, [monthOf, selected]);
  const days = useMemo(() => gridFor(month), [month]);

  const [items, setItems] = useState<CalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [editing, setEditing] = useState<EventDetail | string | null>(null);
  const [viewing, setViewing] = useState<{ item: CalItem; detail: EventDetail | null } | null>(null);
  const [removing, setRemoving] = useState<EventDetail | null>(null);

  const rangeKey = `${dayKey(days[0])}|${dayKey(days[41])}`;
  useEffect(() => {
    let live = true;
    const [a, b] = rangeKey.split('|');
    const from = fromKey(a);
    const to = fromKey(b); to.setDate(to.getDate() + 1);
    api.get('/calendar', { params: { from: from.toISOString(), to: to.toISOString() } })
      .then(r => { if (live) setItems(r.data.data); })
      .catch(e => { if (live) toast.error(errorText(e, 'Could not load the calendar')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [rangeKey, reload]);
  const refresh = () => setReload(n => n + 1);

  const shown = useMemo(() => {
    const off = new Set(LAYERS.filter(l => hidden.includes(l.key)).flatMap(l => l.sources));
    return items.filter(i => !off.has(i.source));
  }, [items, hidden]);
  const present = useMemo(() => new Set(items.map(i => i.source)), [items]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalItem[]>();
    for (const i of shown) {
      const [a, b] = spanOf(i);
      for (let d = fromKey(a); dayKey(d) <= b; d.setDate(d.getDate() + 1)) {
        const k = dayKey(d);
        if (!map.has(k)) map.set(k, []);
        map.get(k)!.push(i);
      }
    }
    // All-day first, then by time.
    for (const list of map.values()) list.sort((x, y) => Number(y.all_day) - Number(x.all_day) || x.start.localeCompare(y.start));
    return map;
  }, [shown]);

  const goMonth = (delta: number) => { const d = new Date(month.getFullYear(), month.getMonth() + delta, 1); setMonthOf(dayKey(d)); };
  const goToday = () => { setMonthOf(null); setPicked(dayKey(new Date())); };
  const pickDay = (k: string) => { setPicked(k); if (fromKey(k).getMonth() !== month.getMonth()) setMonthOf(k); };

  const open = useCallback(async (item: CalItem) => {
    if (item.source !== 'event') { if (item.link) router.push(item.link); return; }
    setViewing({ item, detail: null });
    try {
      const r = await api.get(`/calendar/events/${item.event_id}`);
      setViewing({ item, detail: r.data.data });
    } catch (e) { toast.error(errorText(e, 'Could not open the event')); setViewing(null); }
  }, [router]);

  const remove = async () => {
    if (!removing) return;
    try { await api.delete(`/calendar/events/${removing.id}`); toast.success('Event removed'); setViewing(null); refresh(); }
    catch (e) { toast.error(errorText(e, 'Could not remove it')); }
    finally { setRemoving(null); }
  };

  const today = dayKey(new Date());
  const dayItems = byDay.get(selected) || [];

  return (
    <AppLayout title="Calendar" subtitle="Meetings, events and the dates that matter across the business">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex items-center gap-1">
          <button className="btn-secondary px-2.5" onClick={() => goMonth(-1)} aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
          <button className="btn-secondary" onClick={goToday}>Today</button>
          <button className="btn-secondary px-2.5" onClick={() => goMonth(1)} aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <h2 className="text-lg font-bold text-gray-900 ml-1 flex items-center gap-2">
          {month.toLocaleDateString([], { month: 'long', year: 'numeric' })}
          {loading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
        </h2>
        <button className="btn-primary ml-auto" onClick={() => setEditing(selected)}><Plus className="w-4 h-4" />New event</button>
      </div>

      <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Show in the calendar">
        {LAYERS.filter(l => l.key === 'events' || l.sources.some(s => present.has(s))).map(l => {
          const on = !hidden.includes(l.key);
          return (
            <button key={l.key} type="button" aria-pressed={on}
              onClick={() => setHidden(h => (on ? [...h, l.key] : h.filter(x => x !== l.key)))}
              className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${on ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-500 border-gray-200'}`}>
              {l.label}
            </button>
          );
        })}
      </div>

      <div className="grid xl:grid-cols-[1fr_300px] gap-4">
        <div className="card p-0 sm:p-0 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50">
            {WEEKDAYS.map(d => <div key={d} className="px-2 py-2 text-[11px] font-bold text-gray-500 uppercase tracking-wide text-center sm:text-left">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d, idx) => {
              const k = dayKey(d);
              const list = byDay.get(k) || [];
              const inMonth = d.getMonth() === month.getMonth();
              const isSel = k === selected;
              return (
                <div key={k} role="button" tabIndex={0} aria-label={`${d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length} ${list.length === 1 ? 'entry' : 'entries'}`}
                  onClick={() => pickDay(k)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickDay(k); } }}
                  onDoubleClick={() => setEditing(k)}
                  className={`min-h-[64px] sm:min-h-[104px] p-1 sm:p-1.5 border-gray-100 cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500
                    ${idx % 7 !== 6 ? 'border-r' : ''} ${idx < 35 ? 'border-b' : ''} ${isSel ? 'bg-blue-50' : inMonth ? 'bg-white hover:bg-gray-50' : 'bg-gray-50/60 hover:bg-gray-100/60'}`}>
                  <div className="flex justify-center sm:justify-start">
                    <span className={`text-xs w-6 h-6 flex items-center justify-center rounded-full font-semibold
                      ${k === today ? 'bg-[#0D3B6E] text-white' : inMonth ? 'text-gray-800' : 'text-gray-400'}`}>{d.getDate()}</span>
                  </div>
                  {/* Phones: a dot per entry, up to four. */}
                  <div className="flex sm:hidden justify-center gap-0.5 mt-1 flex-wrap">
                    {list.slice(0, 4).map(i => <span key={i.id} className={`w-1.5 h-1.5 rounded-full ${styleOf(i.kind).dot}`} />)}
                  </div>
                  <div className="hidden sm:block space-y-0.5 mt-1">
                    {list.slice(0, 3).map(i => (
                      <button key={i.id} type="button" onClick={e => { e.stopPropagation(); setPicked(k); open(i); }}
                        className={`w-full text-left truncate text-[11px] leading-4 px-1.5 py-0.5 rounded border-l-2 ${styleOf(i.kind).chip}`} title={i.title}>
                        {!i.all_day && spanOf(i)[0] === k && <span className="font-semibold mr-1">{shortTime(i.start)}</span>}{i.title}
                      </button>
                    ))}
                    {list.length > 3 && <p className="text-[11px] text-gray-500 font-medium px-1.5">+{list.length - 3} more</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <aside className="card self-start">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h3 className="font-bold text-gray-900">{fromKey(selected).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            <button className="text-xs font-semibold text-[#0D3B6E] hover:underline flex-shrink-0" onClick={() => setEditing(selected)}>+ Add</button>
          </div>
          {dayItems.length === 0 ? <p className="text-sm text-gray-400 py-4">Nothing on this day.</p> : (
            <ul className="space-y-2">
              {dayItems.map(i => {
                const s = styleOf(i.kind);
                const clickable = i.source === 'event' || !!i.link;
                return (
                  <li key={i.id}>
                    <button type="button" disabled={!clickable} onClick={() => open(i)}
                      className={`w-full text-left rounded-lg border-l-4 px-3 py-2 ${s.chip} ${clickable ? 'hover:brightness-95' : 'cursor-default'}`}>
                      <p className="text-sm font-semibold break-words">{i.title}</p>
                      <p className="text-xs opacity-80 mt-0.5 flex items-center gap-1">
                        <span>{s.label}</span><span aria-hidden>·</span>
                        <span>{i.all_day ? (i.start !== i.end ? whenText(i) : 'All day') : `${timeOf(i.start)} – ${timeOf(i.end)}`}</span>
                        {i.source !== 'event' && i.link && <ExternalLink className="w-3 h-3 ml-auto flex-shrink-0" />}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.item.title || ''}>
        {!viewing?.detail ? <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div> : (() => {
          const d = viewing.detail; const s = styleOf(d.kind);
          return (
            <div className="space-y-3 text-sm text-gray-700">
              <p className="flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-full ${s.dot}`} /><span className="font-medium">{s.label}</span><span className="text-gray-400">· {whenText(viewing.item)}</span></p>
              {d.repeat !== 'none' && <p className="flex items-center gap-2"><Repeat className="w-4 h-4 text-gray-400" />{REPEAT_TEXT[d.repeat]}{d.repeat_until ? ` until ${fromKey(d.repeat_until).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</p>}
              {d.location && <p className="flex items-center gap-2"><MapPin className="w-4 h-4 text-gray-400" />{/^https?:\/\//.test(d.location) ? <a className="text-[#0D3B6E] underline break-all" href={d.location} target="_blank" rel="noreferrer">{d.location}</a> : d.location}</p>}
              {d.reminder_minutes !== null && <p className="flex items-center gap-2"><Bell className="w-4 h-4 text-gray-400" />Reminder {REMINDER_OPTIONS.find(o => o.value === String(d.reminder_minutes))?.label.toLowerCase()}</p>}
              <p className="flex items-start gap-2"><Users className="w-4 h-4 text-gray-400 mt-0.5" />
                <span>
                  From {d.created_by_name}
                  {d.audience === 'everyone' ? ' · for everyone' : (d.branch_ids.length + d.department_ids.length + d.roles.length) ? ' · for selected groups' : ''}
                  {d.invited.length > 0 && <> · with {d.invited.map(p => p.name).join(', ')}</>}
                </span>
              </p>
              {d.description && <p className="whitespace-pre-wrap break-words bg-gray-50 rounded-lg p-3">{d.description}</p>}
              {d.can_manage && (
                <div className="flex justify-end gap-2 pt-2">
                  <button className="btn-secondary text-red-600" onClick={() => setRemoving(d)}><Trash2 className="w-4 h-4" />Remove</button>
                  <button className="btn-primary" onClick={() => { setViewing(null); setEditing(d); }}><Pencil className="w-4 h-4" />Edit</button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      <EventModal editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} danger
        title="Remove this event?"
        message={removing?.repeat !== 'none' ? 'Every repeat of it will be removed, and everyone in it will be told.' : 'It will be removed from everyone’s calendar, and they will be told.'} />
    </AppLayout>
  );
}
