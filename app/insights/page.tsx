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
  AgeingBars, BranchBars, BusyTimes, ExpenseBars, ForecastChart, MoneyWaterfall, ProductBars, ProjectBudget,
  RankedBars, RunningOut, SalesCompare, SourceBars, Sparkline,
} from '@/components/insights/charts';
import type { Finding, InsightArea, Insights, Severity } from '@/lib/insights';

const AREAS: { key: InsightArea | 'all'; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'sales', label: 'Sales' },
  { key: 'stock', label: 'Stock' },
  { key: 'work', label: 'Jobs and projects' },
  { key: 'money', label: 'Money' },
  { key: 'customers', label: 'Customers' },
  { key: 'staff', label: 'Staff' },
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
      subtitle="Everything your business earned and spent, and what to do about it"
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
        ) : data && (() => { const h = data.headline; const s = data.sections; const has = data.present; return (
          <>
            {/* Headline: what came in, what it cost, what is left, and what is owed either way. */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
              <Tile label="Money in" value={fmtGhs(h.revenue)} sub={<><ChangeBadge value={h.revenue_change} /><Sparkline data={s.income.daily} /></>} />
              <Tile label="Gross profit" value={fmtGhs(h.gross_profit)} sub={<span className="text-xs text-gray-500">{h.margin === null ? 'After the cost of goods' : `Margin ${pctText(h.margin)}`}</span>} />
              <Tile label="Running costs" value={fmtGhs(h.expenses)} sub={<><CostChange value={h.expenses_change} /><span className="block text-xs text-gray-500">Expenses, bills and pay</span></>} />
              <Tile label="Left after costs" value={fmtGhs(h.net)} tone={h.net < 0 ? 'text-red-600' : undefined} sub={<span className="text-xs text-gray-500">{h.revenue ? `${Math.round((h.net / h.revenue) * 100)}p in every cedi` : 'After goods, expenses, bills and pay'}</span>} />
              <Tile label="Customers owe you" value={fmtGhs(h.owed_to_you)} sub={<span className="text-xs text-gray-500">{s.money.overdue.total ? `${fmtGhs(s.money.overdue.total)} overdue` : 'Nothing overdue'}</span>} />
              <Tile label="You owe suppliers" value={fmtGhs(h.you_owe)} sub={<span className="text-xs text-gray-500">{s.money.you_owe.items.some((i) => i.days_late > 0) ? 'Some of it late' : 'Bills and goods not yet paid'}</span>} />
              {h.cash !== null && (
                <Tile label="Cash and bank" value={fmtGhs(h.cash)} tone={h.cash < 0 ? 'text-red-600' : undefined}
                  sub={<span className="text-xs text-gray-500">{s.money.cash?.runway_months != null ? `Lasts about ${s.money.cash.runway_months} months at this rate` : 'From your books'}</span>} />
              )}
              {has.shop && <Tile label="Orders" value={String(h.orders)} sub={<span className="text-xs text-gray-500">{fmtGhs(h.avg_order)} on average</span>} />}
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
                {AREAS.map((a) => ({ ...a, n: a.key === 'all' ? findings.length : findings.filter((f) => f.area === a.key).length }))
                  .filter((a) => a.key === 'all' || a.n > 0)
                  .map((a) => (
                    <button key={a.key} type="button" role="tab" aria-selected={area === a.key} onClick={() => setArea(a.key)}
                      className={`shrink-0 text-sm px-3 py-1.5 rounded-full border ${area === a.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                      {a.label} <span className="opacity-70">({a.n})</span>
                    </button>
                  ))}
              </div>
              {shown.length ? (
                <ul className="grid gap-2.5 md:grid-cols-2">
                  {shown.map((f) => <FindingCard key={f.id} f={f} />)}
                </ul>
              ) : <div className="card text-sm text-gray-500 text-center py-8">Nothing to report here for this period.</div>}
            </section>

            {/* Money in, from every source */}
            <Section id="income" title="Money in" subtitle="Paid orders, invoices and money recorded by hand, each counted once">
              <div className="grid gap-4 xl:grid-cols-2">
                <SourceBars sources={s.income.by_source} />
                <SalesCompare daily={s.income.daily} days={data.period.days} />
              </div>
              <ForecastChart forecast={s.income.forecast} />
            </Section>

            {/* Sales of goods and services through orders */}
            {has.shop && (
              <Section id="sales" title="Sales" subtitle={`Orders from the till, the online shop and your staff${s.sales.refund_rate ? `. Refunds ${s.sales.refund_rate}% of sales` : ''}${s.sales.discount_rate ? `, discounts ${s.sales.discount_rate}%` : ''}.`}>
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
                {s.sales.heat.length > 0 && <BusyTimes heat={s.sales.heat} />}
              </Section>
            )}

            {/* Stock */}
            {has.stock && (
              <Section id="stock" title="Stock" subtitle={`${s.stock.items} stock lines worth about ${fmtGhs(s.stock.stock_value)} at cost`}>
                <RunningOut rows={s.stock.running_out} units={units}
                  footer={s.stock.running_out.length > 0 && <Link href="/procurement" className="mt-3 inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">Raise a purchase order <ArrowRight className="w-4 h-4" /></Link>} />
                <div className="grid gap-4 xl:grid-cols-2">
                  <ReportBlock title="Not selling" subtitle="In stock and unsold for 60 days or more">
                    <Table head={['Item', 'Where', 'In stock', 'Value', 'Last sold']} rows={s.stock.dead.map((d) => [d.name, d.where, d.qty, fmtGhs(d.value), d.last_sold ? `${day(d.last_sold)} (${d.days_unsold} days ago)` : 'Not in 6 months'])} empty="No dead stock." />
                  </ReportBlock>
                  <ReportBlock title="Written off" subtitle={s.stock.loss_total ? `${fmtGhs(s.stock.loss_total)} of stock adjusted down in this period` : 'Stock adjusted down by hand in this period'}>
                    <Table head={['Item', 'Quantity', 'Value at cost', 'Reason given']} rows={s.stock.losses.map((l) => [l.name, l.qty, fmtGhs(l.value), l.notes.join('; ') || '—'])} empty="No stock written off." />
                  </ReportBlock>
                </div>
              </Section>
            )}

            {/* Service work: quotes and jobs */}
            {has.work && (
              <Section id="work" title="Jobs and service requests" subtitle="Quotes, work in hand, and work done but not yet billed">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
                  <Tile label="Requests received" value={String(s.work.requests.received)} sub={<span className="text-xs text-gray-500">In this period</span>} />
                  <Tile label="Quotes accepted" value={pctText(s.work.requests.quote_rate)} sub={<span className="text-xs text-gray-500">{s.work.requests.decided ? `${s.work.requests.accepted} of ${s.work.requests.decided} decided` : 'None decided yet'}</span>} />
                  <Tile label="Turnaround" value={s.work.requests.avg_turnaround_days === null ? '—' : `${s.work.requests.avg_turnaround_days} days`} sub={<span className="text-xs text-gray-500">Request to completion, on average</span>} />
                  <Tile label="Done, not invoiced" value={fmtGhs(s.work.jobs.unbilled_total)} tone={s.work.jobs.unbilled_total ? 'text-amber-700' : undefined} sub={<span className="text-xs text-gray-500">{s.work.jobs.open} jobs still open</span>} />
                </div>
                <div className="grid gap-4 xl:grid-cols-3">
                  <ReportBlock title="Waiting for a price">
                    <Table head={['Customer', 'Request', 'Waiting']} rows={s.work.waiting.map((w) => [w.customer, w.ref, `${w.days} days`])} empty="Every request has a quote." />
                  </ReportBlock>
                  <ReportBlock title="Finished, not invoiced">
                    <Table head={['Job', 'Value', 'Done']} rows={s.work.jobs.unbilled.map((j) => [`${j.code} ${j.title}`, fmtGhs(j.value), `${j.days} days ago`])} empty="All finished work is invoiced." />
                  </ReportBlock>
                  <ReportBlock title="Past the promised date">
                    <Table head={['Job', 'Customer', 'Late']} rows={s.work.jobs.late.map((j) => [`${j.code} ${j.title}`, j.customer || '—', `${j.days_late} days`])} empty="No job is late." />
                  </ReportBlock>
                </div>
              </Section>
            )}

            {/* Projects and contracts */}
            {(has.projects || has.contracts) && (
              <Section id="projects" title="Projects and contracts">
                {has.projects && (
                  <div className="grid gap-4 xl:grid-cols-2">
                    <ProjectBudget rows={s.projects.rows} />
                    <ReportBlock title="Progress and billing" subtitle="Done against time used; billed against work done">
                      <Table head={['Project', 'Done', 'Time used', 'Invoiced', 'Received', 'Not billed']} rows={s.projects.rows.map((p) => [
                        <span key="n">{p.code} {p.name}{p.issue && <span className={`block text-xs ${p.issue === 'late' ? 'text-red-600' : 'text-amber-700'}`}>{p.issue === 'late' ? `${p.days_late} days past the end date` : 'Behind schedule'}</span>}</span>,
                        `${p.progress}%`, p.expected === null ? '—' : `${Math.min(100, p.expected)}%`,
                        p.invoiced === null ? '—' : fmtGhs(p.invoiced), p.received === null ? '—' : fmtGhs(p.received), p.unbilled ? fmtGhs(p.unbilled) : '—',
                      ])} empty="No open projects." />
                    </ReportBlock>
                  </div>
                )}
                {has.contracts && (
                  <div className="grid gap-4 xl:grid-cols-2">
                    <ReportBlock title="Contract payments" subtitle="Overdue, or due in the next two weeks">
                      <Table head={['Contract', 'Payment', 'Amount', 'Due']} rows={s.contracts.payments_due.map((m) => [`${m.contract} ${m.title}`, m.label, fmtGhs(m.amount), m.days_late ? <span key="d" className="text-red-600">{m.days_late} days overdue</span> : day(m.due_date)])} empty="No contract payments due." />
                    </ReportBlock>
                    <ReportBlock title="Active contracts" subtitle="Soonest to end first">
                      <Table head={['Contract', 'Client', 'Value', 'Ends']} rows={s.contracts.rows.map((c) => [`${c.number} ${c.title}`, c.customer || '—', fmtGhs(c.value), c.end_date ? `${day(c.end_date)}${c.auto_renew ? ' (renews)' : c.days_left !== null && c.days_left <= 30 ? ` (${c.days_left} days)` : ''}` : 'Open-ended'])} />
                    </ReportBlock>
                  </div>
                )}
              </Section>
            )}

            {/* Money */}
            <Section id="money" title="Money" subtitle="Where it went, who owes you and who you owe">
              <div className="grid gap-4 xl:grid-cols-2">
                <MoneyWaterfall money={s.money} />
                <ExpenseBars categories={s.money.expense_categories} />
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                <AgeingBars owed={s.money.owed_to_you} footer={s.money.owed_to_you.total > 0 && <Link href="/accounting/ar" className="mt-3 inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">Accounts receivable <ArrowRight className="w-4 h-4" /></Link>} />
                <RankedBars
                  title="Who owes you"
                  subtitle={s.money.overdue.invoices ? `${fmtGhs(s.money.overdue.total)} overdue on ${s.money.overdue.invoices} invoice${s.money.overdue.invoices === 1 ? '' : 's'}` : undefined}
                  data={s.money.overdue.customers} nameKey="name" valueKey="amount"
                  tip={(c) => [['Overdue', fmtGhs(c.amount)], ['Invoices', String(c.invoices)], ['Days late', String(c.days_late)]]}
                  table={{ head: ['Customer', 'Overdue', 'Invoices', 'Days late'], rows: s.money.overdue.customers.map((c) => [c.name, fmtGhs(c.amount), c.invoices, c.days_late]) }}
                  empty={!s.money.overdue.customers.length && 'No overdue invoices.'}
                />
              </div>
              <div className={`grid gap-4 ${s.money.cash ? 'xl:grid-cols-2' : ''}`}>
                <ReportBlock title="What you owe" subtitle={s.money.you_owe.total ? `${fmtGhs(s.money.you_owe.total)} in supplier bills and goods received but not paid for` : undefined}>
                  <Table head={['Supplier', 'Reference', 'Owed', 'Due']} rows={s.money.you_owe.items.map((b) => [b.name, b.ref, fmtGhs(b.amount), b.days_late ? <span key="d" className="text-red-600">{b.days_late} days late</span> : b.due_date ? day(b.due_date) : 'On delivery'])} empty="Nothing owed to suppliers." />
                </ReportBlock>
                {s.money.cash && (
                  <ReportBlock title="Cash and tax" subtitle="From your books, for the whole business">
                    <dl className="text-sm divide-y divide-gray-100">
                      <Row k="Cash and bank now" v={fmtGhs(s.money.cash.balance)} strong tone={s.money.cash.balance < 0 ? 'text-red-600' : undefined} />
                      <Row k="Coming in a month (last 90 days)" v={fmtGhs(s.money.cash.monthly_in)} />
                      <Row k="Going out a month (last 90 days)" v={fmtGhs(s.money.cash.monthly_out)} />
                      <Row k="Lasts at this rate" v={s.money.cash.runway_months === null ? 'More comes in than goes out' : `About ${s.money.cash.runway_months} months`} />
                      {s.money.taxes && (s.money.taxes.vat + s.money.taxes.paye + s.money.taxes.ssnit > 0) && (
                        <Row k="Held for VAT, PAYE and SSNIT" v={`${fmtGhs(s.money.taxes.vat)} · ${fmtGhs(s.money.taxes.paye)} · ${fmtGhs(s.money.taxes.ssnit)}`} />
                      )}
                    </dl>
                  </ReportBlock>
                )}
              </div>
            </Section>

            {/* Capital and investments: kept apart from what the business earns */}
            {s.capital && (s.capital.capital.put_in > 0 || s.capital.capital.taken_out > 0 || s.capital.investments.invested_total > 0) && (() => {
              const c = s.capital; const p = c.period; const iv = c.investments;
              return (
                <Section id="capital" title="Capital and investments" subtitle="Money owners and investors put in or took out, and what the business has invested. None of it is counted as sales or profit above.">
                  <div className="grid gap-4 xl:grid-cols-2">
                    <ReportBlock title={`In the last ${data?.period.days ?? 30} days`}>
                      <dl className="text-sm divide-y divide-gray-100">
                        <Row k="Capital put in" v={fmtGhs(p.put_in)} tone={p.put_in > 0 ? 'text-emerald-700' : undefined} />
                        <Row k="Taken out by owners" v={fmtGhs(p.taken_out)} tone={p.taken_out > 0 ? 'text-amber-700' : undefined} />
                        <Row k="Newly invested" v={fmtGhs(p.invested)} />
                        <Row k="Cashed out of investments" v={fmtGhs(p.cashed_out)} />
                        <Row k="Earned from investments" v={fmtGhs(p.investment_income)} strong />
                      </dl>
                    </ReportBlock>
                    <ReportBlock title="Where it stands" subtitle="Since records began">
                      <dl className="text-sm divide-y divide-gray-100">
                        <Row k="Capital put in, less taken out" v={fmtGhs(c.capital.net)} strong />
                        <Row k="Still invested" v={`${fmtGhs(iv.outstanding)}${iv.active_count ? ` in ${iv.active_count}` : ''}`} />
                        <Row k="Investments have earned" v={fmtGhs(iv.profit)} tone={iv.profit < 0 ? 'text-red-600' : undefined} />
                        {iv.maturing_soon.length > 0 && <Row k="Maturing within 30 days" v={iv.maturing_soon.map((m) => m.name).join(', ')} />}
                      </dl>
                      <Link href="/accounting/capital" className="mt-3 inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">Capital &amp; investment <ArrowRight className="w-4 h-4" /></Link>
                    </ReportBlock>
                  </div>
                  {c.capital.by_contributor.length > 0 && (
                    <ReportBlock title="Who has put money in">
                      <Table head={['Name', 'Put in', 'Taken out', 'Share of capital']} rows={c.capital.by_contributor.map((b) => [b.name, fmtGhs(b.put_in), fmtGhs(b.taken_out), `${b.share_pct}%`])} />
                    </ReportBlock>
                  )}
                </Section>
              );
            })()}

            {/* Customers */}
            <Section id="customers" title="Customers">
              <ReportBlock title="Regular customers who stopped buying" subtitle={s.customers.repeat_rate !== null ? `${s.customers.repeat_rate}% of ${s.customers.known} named customers bought more than once this year` : undefined}>
                <Table head={['Customer', 'Orders', 'Spent this year', 'Last order', 'Usually every']} rows={s.customers.lapsed.map((c) => [c.name, c.orders, fmtGhs(c.spend), `${day(c.last_order)} (${c.days_since} days ago)`, `${c.usual_gap} days`])} empty="Your regular customers are still buying." />
              </ReportBlock>
              {(has.leads || has.online) && (
                <div className="grid gap-4 xl:grid-cols-2">
                  {has.leads && (
                    <ReportBlock title="Leads" subtitle={`${s.customers.leads.open} open, worth ${fmtGhs(s.customers.leads.pipeline)}${s.customers.leads.win_rate !== null ? `. ${s.customers.leads.win_rate}% of those closed in this period were won` : ''}`}>
                      <Table head={['Lead', 'Stage', 'Value', 'Follow-up']} rows={s.customers.leads.stale.map((l) => [l.title, l.stage, fmtGhs(l.value), <span key="d" className="text-amber-700">{l.days_late} days overdue</span>])} empty="Every open lead is followed up on time." />
                    </ReportBlock>
                  )}
                  {has.online && (
                    <ReportBlock title="Online shop" subtitle={`${fmtGhs(s.customers.online.paid)} paid from ${s.customers.online.paid_count} orders; ${fmtGhs(s.customers.online.unpaid)} from ${s.customers.online.unpaid_count} never paid${s.customers.reviews.average !== null ? `. Reviews average ${s.customers.reviews.average} stars from ${s.customers.reviews.count}` : ''}`}>
                      <Table head={['Low review', 'Stars', 'Said']} rows={s.customers.reviews.low.map((r) => [r.product, r.rating, r.body || '—'])} empty="No 1 or 2 star reviews in this period." />
                    </ReportBlock>
                  )}
                </div>
              )}
            </Section>

            {/* Staff */}
            {has.staff && (
              <Section id="staff" title="Staff">
                {s.staff.cashiers.length > 0 && (
                  <RankedBars
                    title="At the till"
                    subtitle="Average sales a shift, closed shifts in this period. The table shows cash short and over."
                    data={s.staff.cashiers} nameKey="name" valueKey="per_shift"
                    tip={(c) => [['A shift', fmtGhs(c.per_shift)], ['Shifts', String(c.shifts)], ['Sales', fmtGhs(c.sales)], ['Short', c.short_count ? `${fmtGhs(c.short_total)} (${c.short_count})` : '—'], ['Over', c.over_total ? fmtGhs(c.over_total) : '—']]}
                    table={{ head: ['Cashier', 'Shifts', 'Sales', 'A shift', 'Short', 'Over'], rows: s.staff.cashiers.map((c) => [c.name, c.shifts, fmtGhs(c.sales), fmtGhs(c.per_shift), c.short_count ? `${fmtGhs(c.short_total)} (${c.short_count})` : '—', c.over_total ? fmtGhs(c.over_total) : '—']) }}
                  />
                )}
                <div className="grid gap-4 lg:grid-cols-3">
                  <ReportBlock title="Payroll against money in">
                    {s.staff.payroll ? (
                      <dl className="text-sm divide-y divide-gray-100">
                        <Row k={`Payroll, ${s.staff.payroll.month}`} v={fmtGhs(s.staff.payroll.cost)} />
                        <Row k={s.staff.payroll.against} v={fmtGhs(s.staff.payroll.revenue)} />
                        <Row k="Share" v={pctText(s.staff.payroll.pct)} strong />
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
                  <ReportBlock title="Attendance">
                    {s.staff.attendance ? (
                      <dl className="text-sm divide-y divide-gray-100">
                        <Row k="Working days recorded" v={s.staff.attendance.days} />
                        <Row k="Absent" v={s.staff.attendance.absent} />
                        <Row k="Half days" v={s.staff.attendance.half_days} />
                        <Row k="Absence rate" v={pctText(s.staff.attendance.absence_rate)} strong />
                      </dl>
                    ) : <p className="text-sm text-gray-500">No attendance recorded in this period.</p>}
                  </ReportBlock>
                </div>
              </Section>
            )}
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
