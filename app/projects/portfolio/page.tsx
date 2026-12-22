'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppLayout from '@/components/layout/AppLayout';
import ProjectsNav from '@/components/projects/ProjectsNav';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CircleAlert, TriangleAlert, CircleCheck, ShieldAlert, ListChecks, CalendarClock, User } from 'lucide-react';

type Rating = 'red' | 'amber' | 'green';
interface Row {
  id: string; code: string; name: string; project_type: string; status: string; customer_name: string;
  lead: { id: string; name: string } | null; progress_pct: number;
  start_date: string | null; planned_end_date: string | null; currency: string;
  contract: number; budget: number; forecast_cost: number; invoiced: number; received: number;
  tasks: { total: number; done: number; overdue: number }; late_stages: number;
  open_risks: number; open_issues: number;
  health: { rating: Rating; reasons: string[] };
}
interface Data { projects: Row[]; counts: Record<Rating, number>; totals: { currency: string; contract: number; invoiced: number; received: number }[] }

// Status colours carry an icon and a word too, never colour alone.
const HEALTH: Record<Rating, { label: string; icon: typeof CircleAlert; badge: string; bar: string }> = {
  red:   { label: 'Needs action', icon: CircleAlert,   badge: 'bg-red-50 text-red-700 ring-red-200',       bar: 'bg-red-500' },
  amber: { label: 'Watch',        icon: TriangleAlert, badge: 'bg-amber-50 text-amber-800 ring-amber-200', bar: 'bg-amber-400' },
  green: { label: 'On track',     icon: CircleCheck,   badge: 'bg-green-50 text-green-700 ring-green-200', bar: 'bg-green-500' },
};
const money = (n: number, c: string) => `${c} ${new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0)}`;
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');

export default function PortfolioPage() {
  const { user } = useAuth();
  const canManage = ['business_owner', 'platform_admin', 'branch_manager', 'accountant'].includes(user?.role || '');
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [only, setOnly] = useState<Rating | ''>('');

  useEffect(() => {
    let live = true;
    api.get('/projects/portfolio')
      .then(r => { if (live) setData(r.data.data); })
      .catch((e: unknown) => { if (live) setErr((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not load the projects.'); });
    return () => { live = false; };
  }, []);

  const rows = useMemo(() => (data?.projects || []).filter(p => !only || p.health.rating === only), [data, only]);

  return (
    <AppLayout title="Projects" subtitle="How every running project is doing"
      allowedRoles={['platform_admin', 'business_owner', 'branch_manager', 'accountant', 'sales_staff', 'warehouse_staff', 'hr_manager', 'procurement_officer', 'employee', 'custom']}>
      <div className="space-y-5">
        <ProjectsNav canManage={canManage} />

        {err && <p className="text-sm text-red-600">{err}</p>}
        {!data && !err && <p className="text-sm text-gray-400">Loading…</p>}

        {data && (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Show projects">
              <button type="button" aria-pressed={!only} onClick={() => setOnly('')}
                className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${!only ? 'bg-[#0D3B6E] text-white ring-[#0D3B6E]' : 'bg-white text-gray-700 ring-gray-200'}`}>
                All {data.projects.length}
              </button>
              {(['red', 'amber', 'green'] as Rating[]).map(k => {
                const H = HEALTH[k]; const Icon = H.icon;
                return (
                  <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(only === k ? '' : k)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${only === k ? 'bg-[#0D3B6E] text-white ring-[#0D3B6E]' : `${H.badge}`}`}>
                    <Icon className="w-4 h-4" aria-hidden /> {H.label} {data.counts[k]}
                  </button>
                );
              })}
              {canManage && data.totals.map(t => (
                <span key={t.currency} className="ml-auto text-sm text-gray-500 self-center">
                  Running work {money(t.contract, t.currency)} · invoiced {money(t.invoiced, t.currency)} · received {money(t.received, t.currency)}
                </span>
              ))}
            </div>

            {rows.length === 0 ? (
              <div className="card text-sm text-gray-500">
                {data.projects.length === 0 ? 'No running projects you can see.' : 'None in this group.'}
              </div>
            ) : (
              <ul className="space-y-3" aria-label="Projects by health">
                {rows.map(p => {
                  const H = HEALTH[p.health.rating]; const Icon = H.icon;
                  const done = p.tasks.total ? Math.round((p.tasks.done / p.tasks.total) * 100) : null;
                  return (
                    <li key={p.id} className="card !p-0 overflow-hidden">
                      <div className="flex">
                        <span className={`w-1.5 shrink-0 ${H.bar}`} aria-hidden />
                        <div className="flex-1 min-w-0 p-4 grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2 py-0.5 ring-1 ${H.badge}`}>
                                <Icon className="w-3.5 h-3.5" aria-hidden /> {H.label}
                              </span>
                              <span className="font-mono text-xs text-gray-400">{p.code}</span>
                              {p.status === 'on_hold' && <span className="text-xs text-amber-700">On hold</span>}
                              {p.status === 'draft' && <span className="text-xs text-gray-500">Draft</span>}
                            </div>
                            <Link href={`/projects/${p.id}`} className="block mt-1 font-semibold text-gray-900 hover:text-[#0D3B6E] truncate">{p.name}</Link>
                            <p className="text-xs text-gray-500 mt-0.5 flex flex-wrap gap-x-3">
                              {p.customer_name && <span>{p.customer_name}</span>}
                              <span className="inline-flex items-center gap-1"><User className="w-3 h-3" aria-hidden />{p.lead?.name || 'No lead'}</span>
                            </p>
                            {p.health.reasons.length > 0 && (
                              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Why">
                                {p.health.reasons.map(r => <li key={r} className="text-xs rounded-md bg-gray-100 text-gray-700 px-2 py-0.5">{r}</li>)}
                              </ul>
                            )}
                          </div>
                          <div className="text-sm">
                            <div className="flex justify-between text-xs text-gray-500"><span>Progress</span><span className="font-semibold text-gray-800">{p.progress_pct}%</span></div>
                            <div className="h-1.5 rounded-full bg-gray-100 mt-1" role="progressbar" aria-valuenow={p.progress_pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} progress`}>
                              <div className="h-1.5 rounded-full bg-[#0D3B6E]" style={{ width: `${Math.min(100, p.progress_pct)}%` }} />
                            </div>
                            <p className="text-xs text-gray-500 mt-2 inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" aria-hidden />Ends {day(p.planned_end_date)}</p>
                          </div>
                          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                            <dt className="text-gray-500 inline-flex items-center gap-1"><ListChecks className="w-3.5 h-3.5" aria-hidden />Tasks</dt>
                            <dd className="text-gray-800 text-right">{p.tasks.done}/{p.tasks.total}{done != null ? ` (${done}%)` : ''}{p.tasks.overdue ? <span className="text-red-600"> · {p.tasks.overdue} late</span> : null}</dd>
                            <dt className="text-gray-500 inline-flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5" aria-hidden />Risks · issues</dt>
                            <dd className="text-gray-800 text-right">{p.open_risks} · {p.open_issues}</dd>
                            {canManage && (
                              <>
                                <dt className="text-gray-500">Cost / budget</dt>
                                <dd className={`text-right ${p.budget > 0 && p.forecast_cost > p.budget ? 'text-red-600 font-semibold' : 'text-gray-800'}`}>
                                  {p.budget > 0 ? `${money(p.forecast_cost, p.currency)} / ${money(p.budget, p.currency)}` : 'No budget'}
                                </dd>
                                <dt className="text-gray-500">Invoiced</dt>
                                <dd className="text-gray-800 text-right">{money(p.invoiced, p.currency)} of {money(p.contract, p.currency)}</dd>
                              </>
                            )}
                          </dl>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="text-xs text-gray-400">
              Needs action: past its end date, over budget, a stage late, or a severe risk open. Watch: tasks overdue, cost near the budget, ending soon with much left, a high risk open, or on hold.
            </p>
          </>
        )}
      </div>
    </AppLayout>
  );
}
