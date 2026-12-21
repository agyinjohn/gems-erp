'use client';
/**
 * Charts for the Business analysis page.
 *
 * Colour does one job per chart: one blue for the figure that matters, grey
 * for context (the previous period, the fitted trend), two shades of the same
 * blue where a whole splits in two (cost and profit), and a light-to-dark blue
 * scale for the weekday-and-hour grid. Every chart has a table view.
 */
import { useState, type ReactNode } from 'react';
import {
  ResponsiveContainer, ComposedChart, AreaChart, Area, Line, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine, Cell, LabelList,
} from 'recharts';
import { BarChart3, Table2 } from 'lucide-react';
import { fmtGhs } from '@/lib/reportUtils';
import type { Insights } from '@/lib/insights';

type S = Insights['sections'];

export const C = {
  main: '#1757ac',
  light: '#84b9f3',
  pale: '#cce3fd',
  deep: '#0e3d7e',
  context: '#9ca3af',
  loss: '#dc2626',
  grid: '#eef0f3',
  tick: '#6b7280',
};
// Light to dark, for the weekday-and-hour grid. Zero is the empty grey.
const RAMP = ['#cce3fd', '#9dc8f7', '#519ced', '#2370cd', '#0e3d7e'];
const EMPTY_CELL = '#f3f4f6';

const TICK = { fontSize: 11, fill: C.tick };
const shortMoney = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : String(Math.round(v)));
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const clip = (s: string, n = 18) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOW_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DOW_ORDER = [1, 2, 3, 4, 5, 6, 0];
const hourLabel = (h: number) => (h === 0 ? '12am' : h < 12 ? `${h}am` : h === 12 ? '12pm' : `${h - 12}pm`);
const barsHeight = (n: number) => Math.max(120, n * 34 + 36);

// ── frame ────────────────────────────────────────────────────────────────────
export interface TableSpec { head: string[]; rows: ReactNode[][] }

export function ChartCard({ title, subtitle, legend, table, children, className = '', footer, empty }: {
  title: string; subtitle?: ReactNode; legend?: ReactNode; table: TableSpec; children: ReactNode;
  className?: string; footer?: ReactNode; empty?: string | false;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <section className={`card p-0 overflow-hidden ${className}`}>
      <header className="px-4 pt-3 pb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-gray-900">{title}</h3>
          {subtitle && <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        {!empty && (
          <div className="inline-flex shrink-0 rounded-md border border-gray-200 p-0.5" role="group" aria-label={`${title}: show as`}>
            {(['chart', 'table'] as const).map((v) => (
              <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v} title={v === 'chart' ? 'Chart' : 'Table'}
                className={`p-1 rounded ${view === v ? 'bg-gray-100 text-gray-900' : 'text-gray-400 hover:text-gray-700'}`}>
                {v === 'chart' ? <BarChart3 className="w-4 h-4" /> : <Table2 className="w-4 h-4" />}
                <span className="sr-only">{v === 'chart' ? 'Chart' : 'Table'}</span>
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="px-4 pb-4">
        {empty ? <p className="text-sm text-gray-500 py-6">{empty}</p> : view === 'chart' ? (
          <>{legend && <div className="mb-2">{legend}</div>}{children}</>
        ) : <DataTable {...table} />}
        {footer}
      </div>
    </section>
  );
}

export function DataTable({ head, rows }: TableSpec) {
  if (!rows.length) return <p className="text-sm text-gray-500 py-4">Nothing to show.</p>;
  return (
    <div className="overflow-x-auto -mx-4 px-4 max-h-[420px] overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-white">
          <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
            {head.map((h, i) => <th key={h} className={`py-2 pr-3 font-medium whitespace-nowrap ${i ? 'text-right' : ''}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 tabular-nums">
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className={`py-2 pr-3 ${j ? 'text-right whitespace-nowrap' : 'text-gray-900'}`}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; kind?: 'box' | 'line' | 'dash' | 'band' }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-1.5">
          {i.kind === 'line' || i.kind === 'dash' ? (
            <svg width="18" height="6" aria-hidden><line x1="0" y1="3" x2="18" y2="3" stroke={i.color} strokeWidth="2" strokeDasharray={i.kind === 'dash' ? '4 3' : undefined} /></svg>
          ) : <span className="w-3 h-3 rounded-sm" style={{ background: i.color }} aria-hidden />}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

// ── tooltips ─────────────────────────────────────────────────────────────────
type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> };
const rowOf = <T,>(p: TipProps) => (p.active && p.payload?.length ? (p.payload[0].payload as T) : null);

function Tip({ title, lines }: { title: ReactNode; lines: [string, ReactNode, string?][] }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-sm">
      <p className="font-semibold text-gray-800 mb-1">{title}</p>
      {lines.map(([k, v, color]) => (
        <p key={k} className="flex items-center justify-between gap-4 text-gray-600">
          <span className="inline-flex items-center gap-1.5">{color && <span className="w-2 h-2 rounded-full" style={{ background: color }} />}{k}</span>
          <span className="font-medium text-gray-900 tabular-nums">{v}</span>
        </p>
      ))}
    </div>
  );
}

const change = (now: number, before: number) => (before ? `${now >= before ? '+' : ''}${Math.round(((now - before) / before) * 100)}%` : '—');

// ── sparkline for the headline tile ──────────────────────────────────────────
export function Sparkline({ data }: { data: { revenue: number }[] }) {
  if (!data.some((d) => d.revenue)) return null;
  return (
    <div className="h-8 mt-1" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <Area type="monotone" dataKey="revenue" stroke={C.main} strokeWidth={1.5} fill={C.main} fillOpacity={0.1} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 1. this period against the last ──────────────────────────────────────────
export function SalesCompare({ daily, days }: { daily: S['sales']['daily']; days: number }) {
  const now = daily.reduce((s, d) => s + d.revenue, 0);
  const before = daily.reduce((s, d) => s + d.before, 0);
  const back = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() - days * 864e5).toISOString().slice(0, 10);
  return (
    <ChartCard
      title="Money in each day, against the period before"
      subtitle={<>{fmtGhs(now)} in the last {days} days, against {fmtGhs(before)} the {days} days before ({change(now, before)})</>}
      legend={<Legend items={[{ label: `Last ${days} days`, color: C.main }, { label: `The ${days} days before`, color: C.context, kind: 'line' }]} />}
      table={{ head: ['Day', 'Money in', 'Same day before', 'Change'], rows: [...daily].reverse().map((d) => [day(d.date), fmtGhs(d.revenue), fmtGhs(d.before), change(d.revenue, d.before)]) }}
      empty={!daily.some((d) => d.revenue || d.before) && 'Nothing earned in either period yet.'}
    >
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={daily} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tick={TICK} tickFormatter={day} minTickGap={28} axisLine={{ stroke: C.grid }} tickLine={false} />
          <YAxis tick={TICK} width={44} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ stroke: C.context, strokeWidth: 1 }} content={(p: TipProps) => {
            const r = rowOf<S['sales']['daily'][number]>(p);
            return r && <Tip title={day(r.date)} lines={[['Money in', fmtGhs(r.revenue), C.main], [`${day(back(r.date))}`, fmtGhs(r.before), C.context], ['Change', change(r.revenue, r.before)]]} />;
          }} />
          <Area type="linear" dataKey="revenue" stroke={C.main} strokeWidth={2} fill={C.main} fillOpacity={0.1} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
          <Line type="linear" dataKey="before" stroke={C.context} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 2. trend and the next 30 days ────────────────────────────────────────────
export function ForecastChart({ forecast }: { forecast: S['sales']['forecast'] }) {
  if (!forecast) {
    return (
      <ChartCard title="The next 30 days" table={{ head: [], rows: [] }} empty="A forecast appears after two weeks of takings." >{null}</ChartCard>
    );
  }
  const last = forecast.history.at(-1);
  const rows: { date: string; actual?: number; fit?: number; ahead?: number; range?: [number, number] }[] = [
    ...forecast.history.map((h) => ({ date: h.date, actual: h.revenue, fit: h.trend })),
    ...forecast.ahead.map((a) => ({ date: a.date, ahead: a.trend, range: [a.low, a.high] as [number, number] })),
  ];
  // Join the projection to the last real day so the two lines meet.
  if (last) { const i = forecast.history.length - 1; rows[i] = { ...rows[i], ahead: last.trend, range: [last.trend, last.trend] }; }
  return (
    <ChartCard
      title="The next 30 days"
      subtitle={<>About <span className="font-semibold text-gray-900">{fmtGhs(forecast.next_30)}</span>, likely between {fmtGhs(forecast.low)} and {fmtGhs(forecast.high)} if the trend of the last {forecast.based_on} days holds. Daily takings are {forecast.trend_pct >= 0 ? 'rising' : 'falling'} about {Math.abs(forecast.trend_pct)}% a month.</>}
      legend={<Legend items={[{ label: 'Money in each day', color: C.main, kind: 'line' }, { label: 'Trend', color: C.context, kind: 'line' }, { label: 'Expected', color: C.deep, kind: 'dash' }, { label: 'Usual range', color: C.pale }]} />}
      table={{ head: ['Day', 'Expected', 'Low', 'High'], rows: forecast.ahead.map((a) => [day(a.date), fmtGhs(a.trend), fmtGhs(a.low), fmtGhs(a.high)]) }}
      footer={<p className="text-xs text-gray-400 mt-2">A straight line through past takings, not a promise. Seasons and promotions are not taken into account.</p>}
    >
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tick={TICK} tickFormatter={day} minTickGap={32} axisLine={{ stroke: C.grid }} tickLine={false} />
          <YAxis tick={TICK} width={44} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ stroke: C.context, strokeWidth: 1 }} content={(p: TipProps) => {
            const r = rowOf<(typeof rows)[number]>(p);
            if (!r) return null;
            return r.actual !== undefined
              ? <Tip title={day(r.date)} lines={[['Money in', fmtGhs(r.actual), C.main], ['Trend', fmtGhs(r.fit ?? 0), C.context]]} />
              : <Tip title={`${day(r.date)} (expected)`} lines={[['Expected', fmtGhs(r.ahead ?? 0), C.deep], ['Range', `${fmtGhs(r.range?.[0] ?? 0)} – ${fmtGhs(r.range?.[1] ?? 0)}`]]} />;
          }} />
          <Area dataKey="range" stroke="none" fill={C.pale} fillOpacity={0.9} isAnimationActive={false} activeDot={false} />
          <Line dataKey="actual" stroke={C.main} strokeWidth={1.5} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
          <Line dataKey="fit" stroke={C.context} strokeWidth={2} dot={false} activeDot={false} />
          <Line dataKey="ahead" stroke={C.deep} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
          {last && <ReferenceLine x={last.date} stroke={C.context} label={{ value: 'Today', position: 'insideTopLeft', fontSize: 11, fill: C.tick }} />}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 3. where the money went ──────────────────────────────────────────────────
export function MoneyWaterfall({ money }: { money: S['money'] }) {
  // Each cost is a step down from what was earned; only the costs there are.
  const costs = ([['Cost of goods', money.goods], ['Expenses', money.expenses], ['Supplier bills', money.bills || 0], ['Payroll', money.payroll || 0]] as [string, number][])
    .filter(([name, v]) => v > 0 || name === 'Expenses');
  let level = money.sales;
  const steps: { name: string; span: [number, number]; value: number; color: string; sign: string }[] = [
    { name: 'Money in', span: [0, money.sales], value: money.sales, color: C.main, sign: '' },
  ];
  for (const [name, v] of costs) {
    const next = level - v;
    steps.push({ name, span: [Math.min(level, next), Math.max(level, next)], value: v, color: C.light, sign: '− ' });
    level = next;
  }
  steps.push({ name: money.net < 0 ? 'Loss' : 'Left', span: [Math.min(0, money.net), Math.max(0, money.net)], value: money.net, color: money.net < 0 ? C.loss : C.deep, sign: '' });
  return (
    <ChartCard
      title="Where the money went"
      subtitle={money.net < 0 ? `Costs were ${fmtGhs(-money.net)} more than what came in.` : `${fmtGhs(money.net)} left from ${fmtGhs(money.sales)} earned${money.sales ? ` (${Math.round((money.net / money.sales) * 100)}p in every cedi)` : ''}.`}
      table={{ head: ['', 'Amount'], rows: steps.map((st) => [st.name, `${st.sign}${fmtGhs(Math.abs(st.value))}`]) }}
      empty={!money.sales && !money.expenses && !money.bills && !money.payroll && 'Nothing earned or spent in this period.'}
    >
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={steps} margin={{ top: 20, right: 8, bottom: 0, left: 0 }} barCategoryGap="24%">
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="name" tick={TICK} interval={0} tickFormatter={(v: string) => clip(v, 12)} axisLine={{ stroke: C.grid }} tickLine={false} />
          <YAxis tick={TICK} width={44} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <ReferenceLine y={0} stroke={C.context} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<(typeof steps)[number]>(p);
            return r && <Tip title={r.name} lines={[['Amount', `${r.sign}${fmtGhs(Math.abs(r.value))}`, r.color]]} />;
          }} />
          <Bar dataKey="span" radius={[4, 4, 4, 4]}>
            {steps.map((st) => <Cell key={st.name} fill={st.color} />)}
            <LabelList dataKey="value" position="top" formatter={(v: unknown) => shortMoney(Math.abs(Number(v)))} style={{ fontSize: 11, fill: '#374151' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 3b. where the money came from ────────────────────────────────────────────
export function SourceBars({ sources }: { sources: S['income']['by_source'] }) {
  return (
    <ChartCard
      title="Where the money came from"
      subtitle="Each way money comes in, this period against the one before"
      legend={<Legend items={[{ label: 'This period', color: C.main }, { label: 'Period before', color: C.context }]} />}
      table={{ head: ['Source', 'Now', 'Share', 'Before', 'Change'], rows: sources.map((x) => [x.label, fmtGhs(x.now), `${x.share}%`, fmtGhs(x.before), x.change === null ? '—' : `${x.change > 0 ? '+' : ''}${x.change}%`]) }}
      empty={!sources.length && 'Nothing earned in either period.'}
    >
      <ResponsiveContainer width="100%" height={Math.max(140, sources.length * 44 + 36)}>
        <BarChart data={sources} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap="24%" barGap={2}>
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" tick={TICK} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" tick={TICK} width={118} tickFormatter={(v: string) => clip(v, 17)} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<S['income']['by_source'][number]>(p);
            return r && <Tip title={r.label} lines={[['This period', fmtGhs(r.now), C.main], ['Share', `${r.share}%`], ['Period before', fmtGhs(r.before), C.context], ['Change', r.change === null ? '—' : `${r.change > 0 ? '+' : ''}${r.change}%`]]} />;
          }} />
          <Bar dataKey="now" fill={C.main} radius={[0, 4, 4, 0]} />
          <Bar dataKey="before" fill={C.context} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 3c. what customers owe, by how late ──────────────────────────────────────
export function AgeingBars({ owed, footer }: { owed: S['money']['owed_to_you']; footer?: ReactNode }) {
  const late = owed.ageing.slice(1).reduce((t, a) => t + a.amount, 0);
  return (
    <ChartCard
      title="What customers owe you"
      subtitle={<>{fmtGhs(owed.total)} on open invoices, {fmtGhs(late)} of it past due</>}
      legend={<Legend items={[{ label: 'Not yet due', color: C.light }, { label: 'Past due', color: C.main }]} />}
      table={{ head: ['', 'Amount'], rows: owed.ageing.map((a) => [a.label, fmtGhs(a.amount)]) }}
      empty={!owed.total && 'No open invoices.'}
      footer={footer}
    >
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={owed.ageing} margin={{ top: 20, right: 8, bottom: 0, left: 0 }} barCategoryGap="24%">
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="label" tick={TICK} interval={0} tickFormatter={(v: string) => v.replace(' days late', '').replace(' days', '')} axisLine={{ stroke: C.grid }} tickLine={false} />
          <YAxis tick={TICK} width={44} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<S['money']['owed_to_you']['ageing'][number]>(p);
            return r && <Tip title={r.label} lines={[['Owed', fmtGhs(r.amount), r.label === 'Not yet due' ? C.light : C.main]]} />;
          }} />
          <Bar dataKey="amount" radius={[4, 4, 0, 0]} minPointSize={0}>
            {owed.ageing.map((a, i) => <Cell key={a.label} fill={i ? C.main : C.light} />)}
            <LabelList dataKey="amount" position="top" formatter={(v: unknown) => (Number(v) ? shortMoney(Number(v)) : '')} style={{ fontSize: 11, fill: '#374151' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 3d. projects: budget against what is spent or promised ───────────────────
export function ProjectBudget({ rows }: { rows: S['projects']['rows'] }) {
  const data = rows.filter((r) => r.budget !== null && (r.budget || r.forecast_cost))
    .map((r) => ({ ...r, label: `${r.code} ${r.name}`, budget: r.budget || 0, cost: r.forecast_cost || 0 }));
  const anyOver = data.some((r) => r.over_budget);
  return (
    <ChartCard
      title="Budget against cost"
      subtitle="Spent so far plus purchase orders raised, against each project's budget"
      legend={<Legend items={[{ label: 'Budget', color: C.context }, { label: 'Spent or committed', color: C.main }, ...(anyOver ? [{ label: 'Over budget', color: C.loss }] : [])]} />}
      table={{ head: ['Project', 'Budget', 'Spent or committed', 'Left'], rows: data.map((r) => [r.label, fmtGhs(r.budget), fmtGhs(r.cost), r.over_budget ? `Over by ${fmtGhs(r.cost - r.budget)}` : fmtGhs(r.budget - r.cost)]) }}
      empty={!data.length && 'No project budgets set.'}
    >
      <ResponsiveContainer width="100%" height={Math.max(140, data.length * 44 + 36)}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap="24%" barGap={2}>
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" tick={TICK} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" tick={TICK} width={130} tickFormatter={(v: string) => clip(v, 19)} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<(typeof data)[number]>(p);
            return r && <Tip title={r.label} lines={[['Budget', fmtGhs(r.budget), C.context], ['Spent or committed', fmtGhs(r.cost), r.over_budget ? C.loss : C.main], [r.over_budget ? 'Over by' : 'Left', fmtGhs(Math.abs(r.budget - r.cost))]]} />;
          }} />
          <Bar dataKey="budget" fill={C.context} radius={[0, 4, 4, 0]} />
          <Bar dataKey="cost" radius={[0, 4, 4, 0]}>
            {data.map((r) => <Cell key={r.code} fill={r.over_budget ? C.loss : C.main} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 4. best sellers: cost and profit within each product's sales ─────────────
export function ProductBars({ products }: { products: S['sales']['top_products'] }) {
  const rows = products.map((p) => ({
    name: p.name,
    cost: p.profit === null ? 0 : Math.max(0, p.revenue - p.profit),
    profit: p.profit === null ? 0 : Math.max(0, p.profit),
    unknown: p.profit === null ? p.revenue : 0,
    revenue: p.revenue, units: p.units, margin: p.margin, rawProfit: p.profit,
  }));
  const anyUnknown = rows.some((r) => r.unknown);
  return (
    <ChartCard
      title="Best sellers"
      subtitle="Each bar is a product's sales, split into what the goods cost and the profit kept"
      legend={<Legend items={[{ label: 'Cost of goods', color: C.light }, { label: 'Profit', color: C.main }, ...(anyUnknown ? [{ label: 'No cost price set', color: C.context }] : [])]} />}
      table={{ head: ['Product', 'Sold', 'Sales', 'Profit', 'Margin'], rows: products.map((p) => [p.name, p.units, fmtGhs(p.revenue), p.profit === null ? 'No cost price' : fmtGhs(p.profit), p.margin === null ? '—' : `${p.margin}%`]) }}
      empty={!products.length && 'No products sold in this period.'}
    >
      <ResponsiveContainer width="100%" height={barsHeight(rows.length)}>
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" tick={TICK} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" tick={TICK} width={120} tickFormatter={(v: string) => clip(v)} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<(typeof rows)[number]>(p);
            return r && <Tip title={r.name} lines={[['Sales', fmtGhs(r.revenue)], ['Sold', String(r.units)], ...(r.rawProfit === null ? [['Profit', 'No cost price'] as [string, string]] : [['Cost of goods', fmtGhs(r.cost), C.light] as [string, string, string], ['Profit', `${fmtGhs(r.rawProfit)} (${r.margin}%)`, C.main] as [string, string, string]])]} />;
          }} />
          {(['cost', 'profit', 'unknown'] as const).map((k) => (
            <Bar key={k} dataKey={k} stackId="p" fill={k === 'cost' ? C.light : k === 'profit' ? C.main : C.context} stroke="#fff" strokeWidth={1} />
          ))}
          {/* Each product's sales total, in a column on the right. */}
          <YAxis yAxisId="total" orientation="right" type="category" dataKey="name" width={44} axisLine={false} tickLine={false}
            tick={{ fontSize: 11, fill: '#374151' }} tickFormatter={(_: string, i: number) => shortMoney(rows[i]?.revenue ?? 0)} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 5. branches ──────────────────────────────────────────────────────────────
export function BranchBars({ branches }: { branches: S['sales']['by_branch'] }) {
  return (
    <ChartCard
      title="Branches"
      subtitle="Share of sales in this period"
      table={{ head: ['Branch', 'Sales', 'Orders', 'Share', 'Change'], rows: branches.map((b) => [b.name, fmtGhs(b.revenue), b.orders, `${b.share}%`, b.change === null ? '—' : `${b.change > 0 ? '+' : ''}${b.change}%`]) }}
    >
      <ResponsiveContainer width="100%" height={barsHeight(branches.length)}>
        <BarChart data={branches} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }} barCategoryGap="26%">
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" tick={TICK} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" tick={TICK} width={100} tickFormatter={(v: string) => clip(v, 14)} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<S['sales']['by_branch'][number]>(p);
            return r && <Tip title={r.name} lines={[['Sales', fmtGhs(r.revenue), C.main], ['Orders', String(r.orders)], ['Share', `${r.share}%`], ['Change', r.change === null ? '—' : `${r.change > 0 ? '+' : ''}${r.change}%`]]} />;
          }} />
          <Bar dataKey="revenue" fill={C.main} radius={[0, 4, 4, 0]}>
            <LabelList dataKey="share" position="right" formatter={(v: unknown) => `${v}%`} style={{ fontSize: 11, fill: '#374151' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 6. when people buy ───────────────────────────────────────────────────────
export function BusyTimes({ heat }: { heat: S['sales']['heat'] }) {
  const [hover, setHover] = useState<{ dow: number; hour: number } | null>(null);
  const cell = new Map(heat.map((h) => [`${h.dow}-${h.hour}`, h]));
  const hours = heat.filter((h) => h.revenue).map((h) => h.hour);
  const first = hours.length ? Math.min(...hours) : 8;
  const last = hours.length ? Math.max(...hours) : 18;
  const span = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const max = Math.max(0, ...heat.map((h) => h.revenue));
  // Square-root steps, so one very busy hour does not wash out the rest.
  const shade = (v: number) => (v <= 0 || !max ? EMPTY_CELL : RAMP[Math.min(RAMP.length - 1, Math.floor(Math.sqrt(v / max) * RAMP.length))]);
  const dayTotal = (d: number) => heat.filter((h) => h.dow === d).reduce((s, h) => s + h.revenue, 0);
  const hourTotal = (hr: number) => heat.filter((h) => h.hour === hr).reduce((s, h) => s + h.revenue, 0);
  const shown = hover ? cell.get(`${hover.dow}-${hover.hour}`) : null;
  const busiest = heat.reduce<S['sales']['heat'][number] | null>((b, h) => (!b || h.revenue > b.revenue ? h : b), null);
  return (
    <ChartCard
      title="When people buy"
      subtitle={busiest?.revenue ? <>Busiest: {DOW_FULL[busiest.dow]}s, {hourLabel(busiest.hour)} to {hourLabel((busiest.hour + 1) % 24)}. Darker means more sales.</> : 'Darker means more sales.'}
      table={{
        head: ['Day', 'Sales', 'Busiest hour'],
        rows: DOW_ORDER.map((d) => {
          const top = heat.filter((h) => h.dow === d).sort((a, b) => b.revenue - a.revenue)[0];
          return [DOW[d], fmtGhs(dayTotal(d)), top?.revenue ? `${hourLabel(top.hour)} (${fmtGhs(top.revenue)})` : '—'];
        }),
      }}
      empty={!max && 'No sales in this period.'}
    >
      <div className="overflow-x-auto -mx-4 px-4">
        <div className="inline-grid gap-[2px] min-w-full" style={{ gridTemplateColumns: `2.5rem repeat(${span.length}, minmax(1.5rem, 1fr)) 4.5rem` }} onMouseLeave={() => setHover(null)}>
          <span />
          {span.map((h) => <span key={h} className="text-[10px] text-gray-500 text-center">{h % 2 === first % 2 ? hourLabel(h) : ''}</span>)}
          <span className="text-[10px] text-gray-500 text-right">Day total</span>
          {DOW_ORDER.map((d) => (
            <div key={d} className="contents">
              <span className="text-xs text-gray-600 self-center">{DOW[d]}</span>
              {span.map((h) => {
                const c = cell.get(`${d}-${h}`);
                const v = c?.revenue || 0;
                const on = hover?.dow === d && hover.hour === h;
                return (
                  <button key={h} type="button" aria-label={`${DOW[d]} ${hourLabel(h)}: ${fmtGhs(v)}, ${c?.orders || 0} orders`}
                    onMouseEnter={() => setHover({ dow: d, hour: h })} onFocus={() => setHover({ dow: d, hour: h })}
                    className={`h-7 rounded-[3px] outline-none ${on ? 'ring-2 ring-gray-900 ring-offset-1' : ''}`} style={{ background: shade(v) }} />
                );
              })}
              <span className="text-xs text-gray-700 text-right self-center tabular-nums">{shortMoney(dayTotal(d))}</span>
            </div>
          ))}
          <span className="text-[10px] text-gray-500">Hour</span>
          {span.map((h) => <span key={h} className="text-[10px] text-gray-500 text-center tabular-nums">{hourTotal(h) ? shortMoney(hourTotal(h)) : ''}</span>)}
          <span />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 min-h-[1.5rem]">
        <p className="text-sm text-gray-700" aria-live="polite">
          {hover ? <><span className="font-medium">{DOW[hover.dow]} {hourLabel(hover.hour)}–{hourLabel((hover.hour + 1) % 24)}:</span> {fmtGhs(shown?.revenue || 0)} from {shown?.orders || 0} order{shown?.orders === 1 ? '' : 's'}</> : <span className="text-gray-400">Point at a square to see its sales.</span>}
        </p>
        <div className="flex items-center gap-1.5 text-[11px] text-gray-500" aria-hidden>
          <span>None</span>
          <span className="w-4 h-3 rounded-sm" style={{ background: EMPTY_CELL }} />
          {RAMP.map((c) => <span key={c} className="w-4 h-3 rounded-sm" style={{ background: c }} />)}
          <span>Most: {shortMoney(max)}</span>
        </div>
      </div>
    </ChartCard>
  );
}

// ── 7. expenses: now against before ──────────────────────────────────────────
export function ExpenseBars({ categories }: { categories: S['money']['expense_categories'] }) {
  return (
    <ChartCard
      title="Expenses by category"
      subtitle="This period against the one before"
      legend={<Legend items={[{ label: 'This period', color: C.main }, { label: 'Period before', color: C.context }]} />}
      table={{ head: ['Category', 'Now', 'Before', 'Change'], rows: categories.map((c) => [c.category, fmtGhs(c.now), fmtGhs(c.before), c.change === null ? '—' : `${c.change > 0 ? '+' : ''}${c.change}%`]) }}
      empty={!categories.length && 'No expenses recorded.'}
    >
      <ResponsiveContainer width="100%" height={Math.max(140, categories.length * 44 + 36)}>
        <BarChart data={categories} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap="24%" barGap={2}>
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" tick={TICK} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="category" tick={TICK} width={96} tickFormatter={(v: string) => clip(v, 13)} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<S['money']['expense_categories'][number]>(p);
            return r && <Tip title={r.category} lines={[['This period', fmtGhs(r.now), C.main], ['Period before', fmtGhs(r.before), C.context], ['Change', r.change === null ? '—' : `${r.change > 0 ? '+' : ''}${r.change}%`]]} />;
          }} />
          <Bar dataKey="now" fill={C.main} radius={[0, 4, 4, 0]} />
          <Bar dataKey="before" fill={C.context} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 8. stock running out ─────────────────────────────────────────────────────
export function RunningOut({ rows, units, footer }: { rows: S['stock']['running_out']; units: (n: number, u: string) => string; footer?: ReactNode }) {
  const data = rows.slice(0, 12).map((r) => ({ ...r, label: `${r.name}${r.where ? ` · ${r.where}` : ''}`, days: r.qty <= 0 ? 0 : r.days_left }));
  return (
    <ChartCard
      title="Running out"
      subtitle="Days of stock left at the selling rate of the last 30 days. Reorder covers 30 days."
      table={{ head: ['Item', 'Where', 'In stock', 'Sells a day', 'Days left', 'Reorder'], rows: rows.map((r) => [r.name, r.where, r.qty, r.per_day, r.qty <= 0 ? 'Out' : r.days_left, `${r.reorder_qty} ${units(r.reorder_qty, r.unit)}`]) }}
      empty={!rows.length && 'Nothing that is selling will run out in the next two weeks.'}
      footer={footer}
    >
      <ResponsiveContainer width="100%" height={barsHeight(data.length)}>
        <BarChart data={data} layout="vertical" margin={{ top: 12, right: 40, bottom: 0, left: 0 }} barCategoryGap="26%">
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" tick={TICK} domain={[0, 14]} ticks={[0, 7, 14]} tickFormatter={(v: number) => `${v}d`} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" tick={TICK} width={140} tickFormatter={(v: string) => clip(v, 22)} axisLine={false} tickLine={false} />
          <ReferenceLine x={7} stroke={C.context} label={{ value: 'One week', position: 'top', fontSize: 10, fill: C.tick }} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => {
            const r = rowOf<(typeof data)[number]>(p);
            return r && <Tip title={r.label} lines={[['In stock', `${r.qty} ${units(r.qty, r.unit)}`], ['Sells a day', String(r.per_day)], ['Days left', r.qty <= 0 ? 'Out' : String(r.days_left), C.main], ['Reorder', `${r.reorder_qty} ${units(r.reorder_qty, r.unit)}`]]} />;
          }} />
          <Bar dataKey="days" fill={C.main} radius={[0, 4, 4, 0]} minPointSize={3}>
            <LabelList dataKey="days" position="right" formatter={(v: unknown) => (Number(v) <= 0 ? 'Out' : `${v}d`)} style={{ fontSize: 11, fill: '#374151' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ── 9 and 10. simple ranked bars (who owes, cashiers) ────────────────────────
export function RankedBars<T extends Record<string, unknown>>({ title, subtitle, data, nameKey, valueKey, tip, table, empty, footer, label }: {
  title: string; subtitle?: ReactNode; data: T[]; nameKey: keyof T & string; valueKey: keyof T & string;
  tip: (r: T) => [string, ReactNode, string?][]; table: TableSpec; empty?: string | false; footer?: ReactNode; label?: (v: number) => string;
}) {
  return (
    <ChartCard title={title} subtitle={subtitle} table={table} empty={empty} footer={footer}>
      <ResponsiveContainer width="100%" height={barsHeight(data.length)}>
        <BarChart data={data as Record<string, unknown>[]} layout="vertical" margin={{ top: 0, right: 52, bottom: 0, left: 0 }} barCategoryGap="26%">
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" tick={TICK} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey={nameKey as string} tick={TICK} width={110} tickFormatter={(v: string) => clip(String(v), 15)} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f9fafb' }} content={(p: TipProps) => { const r = rowOf<T>(p); return r && <Tip title={String(r[nameKey])} lines={tip(r)} />; }} />
          <Bar dataKey={valueKey as string} fill={C.main} radius={[0, 4, 4, 0]}>
            <LabelList dataKey={valueKey} position="right" formatter={(v: unknown) => (label ? label(Number(v)) : shortMoney(Number(v)))} style={{ fontSize: 11, fill: '#374151' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
