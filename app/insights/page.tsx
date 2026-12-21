'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  OctagonAlert, TriangleAlert, Info, CircleCheck, RefreshCw, ArrowRight, Lightbulb,
} from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Spinner } from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtGhs } from '@/lib/reportUtils';
import { ChangeBadge, ReportBlock } from '@/components/reports/shared';
import {
  BranchBars, BusyTimes, ExpenseBars, ForecastChart, MoneyWaterfall, ProductBars,
  RankedBars, RunningOut, SalesCompare, Sparkline,
} from '@/components/insights/charts';
import type { Finding, InsightArea, Insights, Severity } from '@/lib/insights';

const AREAS: { key: InsightArea | 'all'; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'sales', label: 'Sales and profit' },
  { key: 'stock', label: 'Stock' },
  { key: 'money', label: 'Money and customers' },
  { key: 'staff', label: 'Staff and operations' },
];

// The label and icon say how urgent a finding is; the cards themselves stay plain.
const SEVERITY: Record<Severity, { label: string; icon: typeof Info }> = {
  critical: { label: 'Act now', icon: OctagonAlert },
  warning: { label: 'Keep an eye on', icon: TriangleAlert },
  info: { label: 'Good to know', icon: Info },
  good: { label: 'Going well', icon: CircleCheck },
};

const pctText = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`);
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'never');

export default function InsightsPage() {
  const [days, setDays] = useState(30);
  // The branch comes from the picker in the header, as on the dashboard.
  const { activeBranchId = '', branches = [], branch, loading: authLoading } = useAuth();
  const branchId = activeBranchId;
  const [area, setArea] = useState<InsightArea | 'all'>('all');
  // Each answer remembers what it was asked for, so "loading" is simply
  // "the answer on screen is not for the current choice yet".
  const [reload, setReload] = useState(0);
  const want = `${days}|${branchId}|${reload}`;
  const [result, setResult] = useState<{ key: string; data?: Insights; error?: string } | null>(null);
  const [last, setLast] = useState<Insights | null>(null);

  useEffect(() => {
    if (authLoading) return;
    let live = true;
    api.get('/insights', { params: { days, branch_id: branchId || undefined } })
      .then((r) => { if (live) { setResult({ key: want, data: r.data.data }); setLast(r.data.data); } })
      .catch((e: { response?: { data?: { message?: string } } }) => {
        if (live) setResult({ key: want, error: e.response?.data?.message || 'Could not load the analysis.' });
      });
    return () => { live = false; };
  }, [days, branchId, want, authLoading]);

  const loading = result?.key !== want;
  const error = !loading ? result?.error : '';
  const data = loading ? last : result?.data || null;
  const load = () => setReload((n) => n + 1);

  const shown = useMemo(() => (data?.findings || []).filter((f) => area === 'all' || f.area === area), [data, area]);
  const findings: Finding[] = data?.findings || [];
  const branchName = data?.branch_id
    ? [...branches, ...(branch ? [branch] : [])].find((b) => String(b.id ?? (b as { _id?: string })._id) === String(data.branch_id))?.name
    : null;
  

  return (
    <AppLayout
      title="Business analysis"
      subtitle="What your figures are saying, and what to do about it"
      allowedRoles={['business_owner', 'branch_manager', 'custom']}
    >
      <div className="space-y-5">
        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5" role="group" aria-label="Period">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                aria-pressed={days === d}
                className={`px-3 py-1.5 text-sm rounded-md ${days === d ? 'bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                Last {d} days
              </button>
            ))}
          </div>
          {data && (
            <span className="text-sm text-gray-600">
              {data.branch_id ? `Showing ${branchName || 'your branch'}` : 'Showing all branches'}
              {!data.branch_locked && <span className="text-gray-400"> · change the branch at the top of the page</span>}
            </span>
          )}
          <button type="button" onClick={load} className="btn-secondary py-1.5" disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {loading && !data ? (
          <div className="py-16"><Spinner /></div>
        ) : error ? (
          <div className="card text-center py-12 text-red-600">{error}</div>
        ) : data && (() => { const h = data.headline; const s = data.sections; return (
          <>
            {/* Headline */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-3">
              <Tile label="Sales" value={fmtGhs(h.revenue)} sub={<><ChangeBadge value={h.revenue_change} /><Sparkline data={s.sales.daily} /></>} />
              <Tile label="Gross profit" value={fmtGhs(h.gross_profit)} sub={<span className="text-xs text-gray-500">Margin {pctText(h.margin)}</span>} />
              <Tile label="Expenses" value={fmtGhs(h.expenses)} sub={<CostChange value={h.expenses_change} />} />
              <Tile label="Left after costs" value={fmtGhs(h.net)} tone={h.net < 0 ? 'text-red-600' : undefined} sub={<span className="text-xs text-gray-500">After goods and expenses</span>} />
              <Tile label="Orders" value={String(h.orders)} sub={<span className="text-xs text-gray-500">{fmtGhs(h.avg_order)} on average</span>} className="col-span-2 lg:col-span-1" />
            </div>

            {/* Findings */}
            <section aria-labelledby="findings-title" className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 id="findings-title" className="text-lg font-bold text-gray-900 flex items-center gap-2"><Lightbulb className="w-5 h-5 text-gray-500" /> What we found</h2>
                  <p className="text-sm text-gray-500">From your own records for the last {data.period.days} days, compared with the {data.period.days} days before.</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(SEVERITY) as Severity[]).filter((k) => data.counts[k]).map((k) => (
                    <span key={k} className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-gray-100 text-gray-700">{(() => { const I = SEVERITY[k].icon; return <I className="w-3.5 h-3.5 text-gray-500" aria-hidden />; })()}{data.counts[k]} {SEVERITY[k].label.toLowerCase()}</span>
                  ))}
                </div>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Area">
                {AREAS.map((a) => {
                  const n = a.key === 'all' ? findings.length : findings.filter((f) => f.area === a.key).length;
                  return (
                    <button key={a.key} type="button" role="tab" aria-selected={area === a.key} onClick={() => setArea(a.key)}
                      className={`shrink-0 text-sm px-3 py-1.5 rounded-full border ${area === a.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                      {a.label} <span className="opacity-70">({n})</span>
                    </button>
                  );
                })}
              </div>
              {shown.length ? (
                <ul className="grid gap-2.5 md:grid-cols-2">
                  {shown.map((f) => <FindingCard key={f.id} f={f} />)}
                </ul>
              ) : <div className="card text-sm text-gray-500 text-center py-8">Nothing to report here for this period.</div>}
            </section>

            {/* Sales and profit */}
            <Section id="sales" title="Sales and profit">
              <div className="grid gap-4 xl:grid-cols-2">
                <SalesCompare daily={s.sales.daily} days={data.period.days} />
                <ForecastChart forecast={s.sales.forecast} />
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                <ProductBars products={s.sales.top_products} />
                <div className="space-y-4">
                  {s.sales.by_branch.length > 1 && <BranchBars branches={s.sales.by_branch} />}
                  {s.sales.falling.length > 0 && (
                    <ReportBlock title="Selling less than before">
                      <Table head={['Product', 'Now', 'Before', 'Change']} rows={s.sales.falling.map((p) => [p.name, fmtGhs(p.now), fmtGhs(p.before), `${p.change}%`])} />
                    </ReportBlock>
                  )}
                </div>
              </div>
              <BusyTimes heat={s.sales.heat} />
            </Section>

            {/* Stock */}
            <Section id="stock" title="Stock" subtitle={`${s.stock.items} stock lines worth about ${fmtGhs(s.stock.stock_value)} at cost`}>
              <RunningOut rows={s.stock.running_out} units={units}
                footer={s.stock.running_out.length > 0 && <Link href="/procurement" className="mt-3 inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">Raise a purchase order <ArrowRight className="w-4 h-4" /></Link>} />
              <ReportBlock title="Not selling" subtitle="In stock and unsold for 60 days or more">
                <Table head={['Item', 'Where', 'In stock', 'Value', 'Last sold']} rows={s.stock.dead.map((d) => [d.name, d.where, d.qty, fmtGhs(d.value), d.last_sold ? `${day(d.last_sold)} (${d.days_unsold} days ago)` : 'Not in 6 months'])} empty="No dead stock." />
              </ReportBlock>
            </Section>

            {/* Money and customers */}
            <Section id="money" title="Money and customers">
              <div className="grid gap-4 xl:grid-cols-2">
                <MoneyWaterfall money={s.money} />
                <ExpenseBars categories={s.money.expense_categories} />
              </div>
              <RankedBars
                title="Who owes you"
                subtitle={s.money.overdue.invoices ? `${fmtGhs(s.money.overdue.total)} overdue on ${s.money.overdue.invoices} invoice${s.money.overdue.invoices === 1 ? '' : 's'}` : undefined}
                data={s.money.overdue.customers} nameKey="name" valueKey="amount"
                tip={(c) => [['Overdue', fmtGhs(c.amount)], ['Invoices', String(c.invoices)], ['Days late', String(c.days_late)]]}
                table={{ head: ['Customer', 'Overdue', 'Invoices', 'Days late'], rows: s.money.overdue.customers.map((c) => [c.name, fmtGhs(c.amount), c.invoices, c.days_late]) }}
                empty={!s.money.overdue.customers.length && 'No overdue invoices.'}
                footer={s.money.overdue.invoices > 0 && <Link href="/accounting/ar" className="mt-3 inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">Accounts receivable <ArrowRight className="w-4 h-4" /></Link>}
              />
              <ReportBlock title="Regular customers who stopped buying" subtitle={s.money.repeat_rate !== null ? `${s.money.repeat_rate}% of ${s.money.customers} named customers bought more than once this year` : undefined}>
                <Table head={['Customer', 'Orders', 'Spent this year', 'Last order', 'Usually every']} rows={s.money.lapsed_customers.map((c) => [c.name, c.orders, fmtGhs(c.spend), `${day(c.last_order)} (${c.days_since} days ago)`, `${c.usual_gap} days`])} empty="Your regular customers are still buying." />
              </ReportBlock>
            </Section>

            {/* Staff and operations */}
            <Section id="staff" title="Staff and operations">
              <RankedBars
                title="At the till"
                subtitle="Average sales a shift, closed shifts in this period. The table shows cash short and over."
                data={s.staff.cashiers} nameKey="name" valueKey="per_shift"
                tip={(c) => [['A shift', fmtGhs(c.per_shift)], ['Shifts', String(c.shifts)], ['Sales', fmtGhs(c.sales)], ['Short', c.short_count ? `${fmtGhs(c.short_total)} (${c.short_count})` : '—'], ['Over', c.over_total ? fmtGhs(c.over_total) : '—']]}
                table={{ head: ['Cashier', 'Shifts', 'Sales', 'A shift', 'Short', 'Over'], rows: s.staff.cashiers.map((c) => [c.name, c.shifts, fmtGhs(c.sales), fmtGhs(c.per_shift), c.short_count ? `${fmtGhs(c.short_total)} (${c.short_count})` : '—', c.over_total ? fmtGhs(c.over_total) : '—']) }}
                empty={!s.staff.cashiers.length && 'No closed shifts in this period.'}
              />
              <div className="grid gap-4 lg:grid-cols-3">
                <ReportBlock title="Payroll against sales">
                  {s.staff.payroll ? (
                    <dl className="text-sm divide-y divide-gray-100">
                      <Row k={`Payroll, ${s.staff.payroll.month}`} v={fmtGhs(s.staff.payroll.cost)} />
                      <Row k={s.staff.payroll.against} v={fmtGhs(s.staff.payroll.revenue)} />
                      <Row k="Share of sales" v={pctText(s.staff.payroll.pct)} strong />
                    </dl>
                  ) : <p className="text-sm text-gray-500">No approved payroll yet.</p>}
                </ReportBlock>
                <ReportBlock title="Leave">
                  <dl className="text-sm divide-y divide-gray-100">
                    <Row k="Waiting for a decision" v={s.staff.leave.pending} />
                    <Row k="On leave today" v={s.staff.leave.now} />
                    <Row k="Starting in two weeks" v={s.staff.leave.soon} />
                  </dl>
                </ReportBlock>
                <ReportBlock title="Projects needing attention">
                  {s.staff.projects.length ? (
                    <ul className="text-sm space-y-2">
                      {s.staff.projects.map((p) => (
                        <li key={p.code}>
                          <span className="font-medium">{p.code}</span> {p.name}
                          <span className={`block text-xs ${p.issue === 'late' ? 'text-red-600' : 'text-amber-700'}`}>
                            {p.issue === 'late' ? `${p.days_late} days past the end date, ${p.progress}% done` : `${p.progress}% done, ${p.expected}% of the time used`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-gray-500">All open projects are on schedule.</p>}
                </ReportBlock>
              </div>
            </Section>
          </>
        ); })()}
      </div>
    </AppLayout>
  );
}

function FindingCard({ f }: { f: Finding }) {
  const sev = SEVERITY[f.severity];
  const Icon = sev.icon;
  const href = f.action?.href;
  const scroll = (e: React.MouseEvent) => {
    if (!href?.startsWith('#')) return;
    e.preventDefault();
    document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <li className="card p-4">
      <div className="flex gap-3">
        <Icon className="w-5 h-5 shrink-0 mt-0.5 text-gray-400" aria-hidden />
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-gray-500">{sev.label}</p>
          <h3 className="font-semibold text-gray-900 leading-snug">{f.title}</h3>
          <p className="text-sm text-gray-600 mt-1 break-words">{f.detail}</p>
          {f.action && href && (
            <Link href={href} onClick={scroll} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
              {f.action.label} <ArrowRight className="w-4 h-4" />
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}

function Section({ id, title, subtitle, children }: { id: string; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        {subtitle && <p className="text-sm text-gray-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, value, sub, tone, className = '' }: { label: string; value: string; sub?: ReactNode; tone?: string; className?: string }) {
  return (
    <div className={`card p-3 sm:p-4 ${className}`}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-lg sm:text-xl font-bold mt-0.5 sm:mt-1 ${tone || 'text-gray-900'}`}>{value}</p>
      <div className="mt-0.5">{sub}</div>
    </div>
  );
}

/** Like the change badge, but a rise is the bad direction. */
function CostChange({ value }: { value: number | null }) {
  if (value === null) return null;
  const up = value > 0;
  return <span className={`text-xs font-medium ${up ? 'text-red-600' : 'text-green-700'}`}>{up ? '↑ +' : '↓ '}{value}% vs prior</span>;
}

function Row({ k, v, strong, tone }: { k: string; v: ReactNode; strong?: boolean; tone?: string }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-gray-600">{k}</dt>
      <dd className={`${strong ? 'font-semibold' : ''} ${tone || 'text-gray-900'}`}>{v}</dd>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-gray-500">{empty || 'Nothing to show.'}</p>;
  return (
    <div className="overflow-x-auto -mx-4 px-4">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
            {head.map((h, i) => <th key={h} className={`py-2 pr-3 font-medium whitespace-nowrap ${i ? 'text-right' : ''}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => <td key={j} className={`py-2 pr-3 ${j ? 'text-right whitespace-nowrap' : 'text-gray-900'}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** '3 pieces', '1 piece', '2 kg'. */
const units = (n: number, unit: string) => (n === 1 || /s$|^(kg|g|l|ml|m|cm)$/i.test(unit) ? unit : `${unit}s`);
