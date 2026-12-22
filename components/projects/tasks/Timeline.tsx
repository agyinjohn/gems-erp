'use client';
import { useMemo, useState } from 'react';
import type { Milestone, Task, DependencyIssue } from '@/components/projects/types';
import { STATUS_LABEL, dayKey, todayKey, shortDay } from './meta';

/**
 * The work laid out against the calendar: a bar per task from its start to
 * its due date, grouped under its stage (whose planned dates show as a band),
 * a line for today, and a link from each task to the ones waiting for it —
 * red where the waiting task is planned to start too early.
 *
 * Tasks with no dates can't be placed, so they are listed underneath.
 */

const DAY = 86400000;
const ROW = 34;
const HEAD = 44;
const NAME_W = 220;
const ZOOM = { week: 30, month: 12, quarter: 5 } as const;
type Zoom = keyof typeof ZOOM;

const toDate = (k: string) => new Date(`${k}T00:00:00Z`);
const addDays = (k: string, n: number) => new Date(toDate(k).getTime() + n * DAY).toISOString().slice(0, 10);
const diff = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY);

const BAR: Record<string, string> = {
  todo: 'bg-gray-300', in_progress: 'bg-amber-400', review: 'bg-violet-400', blocked: 'bg-red-400', done: 'bg-green-500',
};

interface Row { kind: 'stage' | 'task'; id: string; name: string; start: string | null; end: string | null; task?: Task; milestone?: Milestone }

export default function Timeline({ tasks, milestones, issues, stageWord, onOpen }: {
  tasks: Task[]; milestones: Milestone[]; issues: DependencyIssue[]; stageWord: string; onOpen: (id: string) => void;
}) {
  const [zoom, setZoom] = useState<Zoom>('month');
  const dw = ZOOM[zoom];
  const today = todayKey();

  const span = (t: Task) => {
    const s = dayKey(t.start_date) || dayKey(t.due_date);
    const e = dayKey(t.due_date) || dayKey(t.start_date);
    return s && e ? (s <= e ? [s, e] : [e, s]) : [null, null];
  };

  const { rows, undated } = useMemo(() => {
    const placed = tasks.filter(t => span(t)[0]);
    const out: Row[] = [];
    const groups: { m: Milestone | null; list: Task[] }[] = [
      ...milestones.map(m => ({ m, list: placed.filter(t => t.milestone_id === m.id) })),
      { m: null, list: placed.filter(t => !t.milestone_id || !milestones.some(m => m.id === t.milestone_id)) },
    ];
    for (const g of groups) {
      const mStart = g.m ? dayKey(g.m.planned_start) || null : null;
      const mEnd = g.m ? dayKey(g.m.planned_end) || null : null;
      if (!g.list.length && !(mStart || mEnd)) continue;
      out.push({
        kind: 'stage', id: g.m?.id || 'none', name: g.m?.name || `No ${stageWord.toLowerCase()}`,
        start: mStart || mEnd, end: mEnd || mStart, milestone: g.m || undefined,
      });
      const sorted = [...g.list].sort((a, b) => (span(a)[0] as string).localeCompare(span(b)[0] as string));
      for (const t of sorted) {
        const [s, e] = span(t);
        out.push({ kind: 'task', id: t.id, name: t.name, start: s, end: e, task: t });
      }
    }
    return { rows: out, undated: tasks.filter(t => !span(t)[0]) };
  }, [tasks, milestones, stageWord]);

  // The window: everything placed, and today, with a little room either side.
  const keys = rows.flatMap(r => [r.start, r.end]).filter(Boolean) as string[];
  const first = addDays([...keys, today].sort()[0], -3);
  const last0 = addDays([...keys, today].sort().slice(-1)[0], 7);
  // A short project still fills the width, rather than stopping partway across.
  const fill = addDays(first, Math.ceil(1000 / dw));
  const lastWanted = last0 > fill ? last0 : fill;
  const last = diff(first, lastWanted) > 730 ? addDays(first, 730) : lastWanted;
  const days = diff(first, last) + 1;
  const width = days * dw;
  const x = (k: string) => diff(first, k) * dw;

  // Month labels, and a tick at each week (or each month when zoomed out).
  const months: { k: string; label: string }[] = [];
  const ticks: { k: string; label: string }[] = [];
  for (let i = 0; i < days; i++) {
    const k = addDays(first, i);
    const d = toDate(k);
    if (d.getUTCDate() === 1 || i === 0) months.push({ k, label: d.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' }) });
    if (zoom !== 'quarter' ? d.getUTCDay() === 1 : d.getUTCDate() === 1) ticks.push({ k, label: zoom === 'quarter' ? '' : String(d.getUTCDate()) });
  }

  const rowOf = new Map(rows.map((r, i) => [r.id, i]));
  const clashing = new Set(issues.map(i => `${i.waits_for_id}>${i.task_id}`));
  const late = new Set(issues.map(i => i.task_id));
  const links = rows.flatMap(r => (r.task?.depends_on || []).map(p => ({ from: String(p), to: r.id })))
    .filter(l => rowOf.has(l.from) && rowOf.has(l.to));

  if (!rows.length) {
    return (
      <div className="mb-4 rounded-xl bg-gray-50 px-4 py-8 text-center">
        <p className="text-sm font-medium text-gray-700">Nothing on the timeline yet</p>
        <p className="text-xs text-gray-500 mt-1">Give tasks a start or due date and they appear here.</p>
        {undated.length > 0 && <Undated tasks={undated} onOpen={onOpen} />}
      </div>
    );
  }

  const bodyH = rows.length * ROW;
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
          {(['todo', 'in_progress', 'review', 'blocked', 'done'] as const).map(s => (
            <span key={s} className="inline-flex items-center gap-1 whitespace-nowrap"><span className={`w-2.5 h-2.5 rounded-sm ${BAR[s]}`} />{STATUS_LABEL[s]}</span>
          ))}
          <span className="inline-flex items-center gap-1 whitespace-nowrap"><span className="w-3 h-0.5 bg-red-500" />Starts too early</span>
        </div>
        <div role="group" aria-label="Zoom" className="inline-flex rounded-lg ring-1 ring-gray-200 p-0.5">
          {(['week', 'month', 'quarter'] as Zoom[]).map(z => (
            <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize ${zoom === z ? 'bg-[#0D3B6E] text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
              {z === 'week' ? 'Days' : z === 'month' ? 'Weeks' : 'Months'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex rounded-xl ring-1 ring-gray-200 overflow-hidden bg-white">
        {/* Names */}
        <div className="flex-shrink-0 border-r border-gray-200 bg-white" style={{ width: NAME_W, maxWidth: '40%' }}>
          <div className="border-b border-gray-200 bg-gray-50 px-3 flex items-end pb-1.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wide" style={{ height: HEAD }}>
            Task
          </div>
          {rows.map(r => (
            <div key={r.id} className={`flex items-center px-3 border-b border-gray-50 ${r.kind === 'stage' ? 'bg-gray-50' : ''}`} style={{ height: ROW }}>
              {r.kind === 'stage' ? (
                <span className="text-xs font-bold text-gray-700 truncate">{r.name}</span>
              ) : (
                <button type="button" onClick={() => onOpen(r.id)} className={`text-left text-xs truncate pl-2 hover:text-[#0D3B6E] hover:underline ${r.task?.status === 'done' ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
                  {late.has(r.id) && <span className="text-red-600 font-bold mr-1" aria-label="Starts too early">!</span>}
                  {r.name}
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Chart */}
        <div className="flex-1 overflow-x-auto">
          <div className="relative" style={{ width, height: HEAD + bodyH }}>
            {/* Header */}
            <div className="absolute inset-x-0 top-0 border-b border-gray-200 bg-gray-50" style={{ height: HEAD }}>
              {months.map(m => (
                <span key={`m${m.k}`} className="absolute top-1 text-[11px] font-semibold text-gray-600 whitespace-nowrap pl-1 border-l border-gray-300" style={{ left: x(m.k) }}>{m.label}</span>
              ))}
              {ticks.map(t => (
                <span key={`t${t.k}`} className="absolute bottom-1 text-[10px] text-gray-400 pl-0.5" style={{ left: x(t.k) }}>{t.label}</span>
              ))}
            </div>
            {/* Grid */}
            {ticks.map(t => <div key={`g${t.k}`} className="absolute w-px bg-gray-100" style={{ left: x(t.k), top: HEAD, height: bodyH }} />)}
            {rows.map((r, i) => r.kind === 'stage' && (
              <div key={`bg${r.id}`} className="absolute inset-x-0 bg-gray-50/70" style={{ top: HEAD + i * ROW, height: ROW }} />
            ))}
            {/* Today */}
            {today >= first && today <= last && (
              <div className="absolute w-0.5 bg-[#0D3B6E]/60 z-10" style={{ left: x(today) + dw / 2, top: HEAD - 6, height: bodyH + 6 }}>
                <span className="absolute -top-0.5 left-1 text-[10px] font-semibold text-[#0D3B6E] bg-white px-0.5 rounded">Today</span>
              </div>
            )}

            {/* Links between tasks */}
            <svg className="absolute left-0 pointer-events-none z-20" style={{ top: HEAD }} width={width} height={bodyH} aria-hidden>
              <defs>
                <marker id="tl-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#9ca3af" /></marker>
                <marker id="tl-arrow-red" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#dc2626" /></marker>
              </defs>
              {links.map(l => {
                const a = rows[rowOf.get(l.from)!]; const b = rows[rowOf.get(l.to)!];
                const x1 = x(a.end!) + dw; const y1 = rowOf.get(l.from)! * ROW + ROW / 2;
                const x2 = x(b.start!); const y2 = rowOf.get(l.to)! * ROW + ROW / 2;
                const bad = clashing.has(`${l.from}>${l.to}`);
                const mid = Math.max(x1 + 6, Math.min(x2 - 6, x1 + 12));
                const d = x2 - 8 > x1
                  ? `M${x1},${y1} H${mid} V${y2} H${x2 - 1}`
                  : `M${x1},${y1} H${x1 + 8} V${(y1 + y2) / 2} H${x2 - 10} V${y2} H${x2 - 1}`;
                return <path key={`${l.from}>${l.to}`} d={d} fill="none" stroke={bad ? '#dc2626' : '#9ca3af'} strokeWidth={bad ? 2 : 1.25} markerEnd={`url(#${bad ? 'tl-arrow-red' : 'tl-arrow'})`} />;
              })}
            </svg>

            {/* Bars */}
            {rows.map((r, i) => {
              if (!r.start || !r.end) return null;
              const left = x(r.start);
              const w = Math.max(dw, (diff(r.start, r.end) + 1) * dw);
              const top = HEAD + i * ROW;
              if (r.kind === 'stage') {
                return (
                  <div key={`s${r.id}`} title={`${r.name}: ${shortDay(r.start)} to ${shortDay(r.end)}`}
                    className="absolute rounded bg-[#0D3B6E]/15 border border-[#0D3B6E]/30" style={{ left, width: w, top: top + 11, height: ROW - 22 }} />
                );
              }
              const t = r.task!;
              const checks = t.checklist || [];
              const pct = t.status === 'done' ? 100 : checks.length ? (checks.filter(c => c.done).length / checks.length) * 100 : 0;
              const label = `${t.name}, ${shortDay(r.start)}${r.start !== r.end ? ` to ${shortDay(r.end)}` : ''}, ${STATUS_LABEL[t.status]}${late.has(t.id) ? ', starts before what it waits for is due' : ''}`;
              return (
                <button
                  key={`b${r.id}`} type="button" onClick={() => onOpen(t.id)} aria-label={label} title={label}
                  className={`absolute z-30 rounded-md text-left overflow-hidden hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B6E] ${BAR[t.status]} ${late.has(t.id) ? 'ring-2 ring-red-500' : ''}`}
                  style={{ left, width: w, top: top + 7, height: ROW - 14 }}
                >
                  {pct > 0 && pct < 100 && <span className="absolute inset-y-0 left-0 bg-black/10" style={{ width: `${pct}%` }} />}
                  {w > 70 && <span className="relative px-1.5 text-[11px] font-medium text-gray-900/80 whitespace-nowrap leading-5">{t.assignee_id?.name?.split(' ')[0] || ''}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {undated.length > 0 && <Undated tasks={undated} onOpen={onOpen} />}
    </div>
  );
}

function Undated({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  return (
    <div className="mt-3 text-left">
      <p className="text-xs font-semibold text-gray-500 mb-1.5">Not on the timeline: no dates yet ({tasks.length})</p>
      <div className="flex flex-wrap gap-1.5">
        {tasks.map(t => (
          <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="text-xs bg-white ring-1 ring-gray-200 rounded-full px-2.5 py-1 text-gray-700 hover:ring-[#0D3B6E]/40">
            {t.name}
          </button>
        ))}
      </div>
    </div>
  );
}
