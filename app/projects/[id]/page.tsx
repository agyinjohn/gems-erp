'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import api from '@/lib/api';
import WorkExpenses from '@/components/money/WorkExpenses';
import { useAuth } from '@/lib/auth';
import { toast, ConfirmDialog, Modal } from '@/components/ui';
import { loadProjectTypes, profileFor, FALLBACK, type ProjectTypeProfile } from '@/lib/projectTypes';
import EditProjectDialog from '@/components/projects/EditProjectDialog';
import {
  RefreshCw, ArrowLeft, AlertTriangle, TrendingUp, TrendingDown,
  MapPin, Calendar, User, FileText, Pencil, Trash2, Link2, Copy, LayoutTemplate,
} from 'lucide-react';

import {
  label, PROJECT_STATUS_STYLE, PROJECT_STATUS_ICON, type TabProps,
} from '@/components/projects/shared';
import type {
  Milestone, Task, Variation, Financials, BillingPosition, ProjectInvoice,
  BillableMilestone, Schedule, BaselineRow, CashFlow, EotClaim, EotPosition,
  DiaryEntry, DiarySummary, ProjectDoc,
  DependencyIssue,
} from '@/components/projects/types';

import ProgressTab from '@/components/projects/tabs/ProgressTab';
import ProgrammeTab from '@/components/projects/tabs/ProgrammeTab';
import ClaimsTab from '@/components/projects/tabs/ClaimsTab';
import MoneyTab from '@/components/projects/tabs/MoneyTab';
import CashflowTab from '@/components/projects/tabs/CashflowTab';
import BillingTab from '@/components/projects/tabs/BillingTab';
import type { HoursBillingData } from '@/components/projects/HoursBilling';
import SiteTab from '@/components/projects/tabs/SiteTab';
import ProjectNotesTab from '@/components/projects/tabs/ProjectNotesTab';
import ReportsTab from '@/components/projects/tabs/ReportsTab';
import OverviewTab from '@/components/projects/tabs/OverviewTab';
import RisksTab from '@/components/projects/tabs/RisksTab';
import RequestsTab from '@/components/projects/tabs/RequestsTab';
import { HEALTH, dueText, type ReportStatus } from '@/components/projects/reporting';

type TabKey = 'overview' | 'progress' | 'programme' | 'claims' | 'money' | 'cashflow' | 'billing' | 'site' | 'notes' | 'reports' | 'risks' | 'requests';

/**
 * The project detail page.
 *
 * Owns the data, the header, and which tab is open; each tab owns its own forms
 * and the calls that write them. The one thing shared downward besides data is
 * the confirmation dialog, so a single one serves all seven.
 */
export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const canManage = ['business_owner', 'platform_admin', 'branch_manager', 'accountant'].includes(user?.role || '');
  const isOwner = ['business_owner', 'platform_admin'].includes(user?.role || '');

  const [project, setProject] = useState<any>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [depIssues, setDepIssues] = useState<DependencyIssue[]>([]);
  const [variations, setVariations] = useState<Variation[]>([]);
  const [fin, setFin] = useState<Financials | null>(null);
  const [billing, setBilling] = useState<({ position: BillingPosition | null; invoices: ProjectInvoice[]; billable_milestones: BillableMilestone[] } & Partial<HoursBillingData>) | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [baselines, setBaselines] = useState<BaselineRow[]>([]);
  const [cash, setCash] = useState<CashFlow | null>(null);
  const [eot, setEot] = useState<{ claims: EotClaim[]; position: EotPosition | null } | null>(null);
  const [diary, setDiary] = useState<{ entries: DiaryEntry[]; summary: DiarySummary | null }>({ entries: [], summary: null });
  const [docs, setDocs] = useState<ProjectDoc[]>([]);

  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const search = useSearchParams();
  // Links such as /projects/x?tab=reports&write=1 land on the right tab (and form).
  const TAB_KEYS: TabKey[] = ['overview', 'progress', 'reports', 'risks', 'requests', 'money', 'billing', 'site', 'notes', 'programme', 'claims', 'cashflow'];
  const [tab, setTab] = useState<TabKey>(() => {
    const t = search.get('tab') as TabKey | null;
    return t && TAB_KEYS.includes(t) ? t : 'overview';
  });
  const autoWrite = search.get('write') === '1';
  const [viewer, setViewer] = useState<{ is_staff: boolean; is_lead: boolean; employee_id?: string | null }>({ is_staff: false, is_lead: false });
  const [reportStatus, setReportStatus] = useState<ReportStatus | null>(null);
  const [typeProfiles, setTypeProfiles] = useState<ProjectTypeProfile[]>([FALLBACK]);
  const [savingTpl, setSavingTpl] = useState(false);
  // How many client requests are waiting, for the tab's label.
  const [newRequests, setNewRequests] = useState(0);
  useEffect(() => {
    let live = true;
    api.get(`/projects/${id}/client-requests`).then(r => { if (live) setNewRequests(r.data.counts?.new || 0); }).catch(() => {});
    return () => { live = false; };
  }, [id, tab]);
  const [tplName, setTplName] = useState('');
  const [tplBusy, setTplBusy] = useState(false);
  const saveTemplate = async () => {
    if (!tplName.trim()) return toast.error('Name the template');
    setTplBusy(true);
    try {
      const r = (await api.post('/project-templates', { project_id: id, name: tplName.trim() })).data.data;
      toast.success(`Saved ${r.name}: ${r.stages} stage${r.stages === 1 ? '' : 's'}, ${r.tasks} task${r.tasks === 1 ? '' : 's'}`);
      setSavingTpl(false);
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not save the template');
    } finally { setTplBusy(false); }
  };
  const [confirm, setConfirm] = useState<{ title: string; message: string; danger?: boolean; run: () => void } | null>(null);
  const [editing, setEditing] = useState(false);
  const [clientLink, setClientLink] = useState<string | null>(null);

  const money = (n: number) => `${fin?.currency || 'GHS'} ${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const load = useCallback(async () => {
    if (!id || id === 'undefined') { setLoading(false); return; }
    setLoading(true);
    try {
      const r = await api.get(`/projects/${id}`);
      const d = r.data.data;
      setProject(d.project);
      setMilestones(d.milestones || []);
      setTasks(d.tasks || []);
      setDepIssues(d.dependency_issues || []);
      setVariations(d.variations || []);
      setFin(d.financials);
      setViewer(d.viewer || { is_staff: false, is_lead: false });
      setReportStatus(d.report_status || null);
      // The contract tools (programme, time claims, cash flow) are only fetched
      // when the project uses them — most jobs never do.
      const advanced = !!d.project?.advanced_tools && !!d.viewer?.is_staff;
      const skip = (fallback: any) => Promise.resolve({ data: { data: fallback } });
      // The diary and time claims don't exist on every kind of job, and the API
      // refuses them rather than returning empty. Softened so one refusal can't
      // take the whole page down with it.
      const optional = (fallback: any) => (e: any) => {
        // Swallow 400 (type doesn't support this feature) and also network/5xx
        // errors on non-critical tabs so one failing endpoint can't blank the page.
        if (e?.response?.status === 400 || !e?.response) return { data: { data: fallback } };
        throw e;
      };
      const [b, dy, dc, sc, bl, cf, et] = await Promise.all([
        api.get(`/projects/${id}/billing`),
        api.get(`/projects/${id}/diary`).catch(optional({ entries: [], summary: null })),
        api.get(`/projects/${id}/documents`),
        advanced ? api.get(`/projects/${id}/schedule`).catch(optional({ has_baseline: false, actual_pct: 0, milestones: [], curve: [] })) : skip({ has_baseline: false, actual_pct: 0, milestones: [], curve: [] }),
        advanced ? api.get(`/projects/${id}/baseline`).catch(optional([])) : skip([]),
        advanced ? api.get(`/projects/${id}/cashflow`).catch(optional(null)) : skip(null),
        advanced ? api.get(`/projects/${id}/eot`).catch(optional({ claims: [], position: null })) : skip({ claims: [], position: null }),
      ]);
      setEot(et.data.data);
      setBilling(b.data.data);
      setDiary(dy.data.data);
      setDocs(dc.data.data || []);
      setSchedule(sc.data.data);
      setBaselines(bl.data.data || []);
      setCash(cf.data.data);
      setLoaded(true);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not load the project');
    } finally {
      setLoading(false);
    }
  }, [id]);


  useEffect(() => { if (id && id !== 'undefined') load(); }, [load, id]);

  // Just the project and its work, for task changes: the stages and progress
  // move with them, but billing, the diary and documents don't.
  const refreshWork = useCallback(async () => {
    try {
      const d = (await api.get(`/projects/${id}`)).data.data;
      setProject(d.project);
      setMilestones(d.milestones || []);
      setTasks(d.tasks || []);
      setDepIssues(d.dependency_issues || []);
      setFin(d.financials);
      setViewer(d.viewer || { is_staff: false, is_lead: false });
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not refresh the project');
    }
  }, [id]);
  useEffect(() => { loadProjectTypes().then(setTypeProfiles); }, []);

  // Capabilities arrive after the first paint, so the open tab can turn out not
  // to exist on this kind of job. Resolved while rendering rather than corrected
  // afterwards — an effect that calls setTab would paint the missing tab once
  // before replacing it, and cascade a second render every time.
  const caps = profileFor(typeProfiles, project?.project_type).capabilities;
  const advancedTabs = !!project?.advanced_tools && canManage;
  const openTab: TabKey =
    (tab === 'claims' && (!caps.time_claims || !advancedTabs)) || (tab === 'programme' && (!caps.programme || !advancedTabs)) || (tab === 'cashflow' && !advancedTabs)
      ? 'overview'
      : tab;

  // The read-only page a client is given. Minted on first ask, so a job nobody
  // shares never carries a token at all.
  const shareWithClient = async () => {
    try {
      const r = await api.post(`/projects/${id}/track-link`);
      const url = `${window.location.origin}${r.data.data.path}`;
      setClientLink(url);
      navigator.clipboard?.writeText(url);
      toast.success('Client link copied — it shows progress and invoices, never costs');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not create the link');
    }
  };

  const revokeClientLink = () => setConfirm({
    title: 'Withdraw the client link?',
    message: 'Anyone still holding it will get nothing. You can issue a new one at any time, but it will be a different address.',
    danger: true,
    run: async () => {
      try {
        await api.delete(`/projects/${id}/track-link`);
        setClientLink(null);
        toast.success('Link withdrawn');
      } catch (e: any) { toast.error(e.response?.data?.message || 'Could not withdraw the link'); }
    },
  });

  const deleteProject = () => {
    // The server refuses a billed job outright. The page already knows whether
    // it is one, so say so here rather than opening a dialog that only exists
    // to be turned down.
    const raised = (billing?.invoices || []).filter(i => i.status !== 'void').length;
    if (raised) {
      toast.error(`${project.code} has ${raised} invoice${raised === 1 ? '' : 's'} raised against it. Set it to cancelled instead — that keeps the billing history.`);
      return;
    }
    setConfirm({
      title: `Delete ${project.code}?`,
      message: `“${project.name}” goes, and with it every stage, task, variation, diary entry, claim and document recorded against it. Expenses and purchase orders are kept — they are accounting records in their own right, and are simply untagged.`,
      danger: true,
      run: async () => {
        try {
          await api.delete(`/projects/${id}`);
          toast.success(`${project.code} deleted`);
          router.push('/projects');
        } catch (e: any) {
          toast.error(e.response?.data?.message || 'Could not delete the project');
        }
      },
    });
  };

  const removeIt = (what: string, url: string, name: string) => setConfirm({
    title: `Remove this ${what}?`,
    message: `“${name}” will be deleted.${
      what === 'milestone' || what === 'task' ? ' Progress is recalculated afterwards.' : ''
    }`,
    danger: true,
    run: async () => {
      try { await api.delete(url); await load(); }
      catch (e: any) { toast.error(e.response?.data?.message || 'Could not remove'); }
    },
  });

  // Only the first load shows the placeholder. A refresh keeps the page up, so
  // an open task or a board mid-drag isn't torn down under the person using it.
  if (!loaded) {
    return (
      <AppLayout title="Project" subtitle="Loading…">
        <div className="space-y-4">
          <div className="card animate-pulse h-28" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[...Array(4)].map((_, i) => <div key={i} className="card animate-pulse h-20" />)}
          </div>
        </div>
      </AppLayout>
    );
  }
  if (!project) {
    return (
      <AppLayout title="Project" subtitle="Not found">
        <div className="card text-center py-20">
          <FileText className="w-10 h-10 text-gray-200 mx-auto mb-3" />
          <p className="font-semibold text-gray-600">Project not found</p>
          <button className="btn-secondary mt-4" onClick={() => router.push('/projects')}>
            <ArrowLeft className="w-4 h-4" /> Back to projects
          </button>
        </div>
      </AppLayout>
    );
  }

  // What kind of job this is decides which tabs exist and what things are
  // called. Everything below reads from here rather than assuming construction.
  const profile = profileFor(typeProfiles, project.project_type);
  const cap = profile.capabilities;
  const term = profile.terms;

  const overdue = project.planned_end_date && !['completed', 'cancelled'].includes(project.status)
    && new Date(project.planned_end_date) < new Date();
  const pct = Math.min(100, Math.max(0, fin?.progress_pct || 0));
  const marginPositive = (fin?.margin_to_date || 0) >= 0;

  // Everything every tab needs. Spread rather than listed at each call site, so
  // adding a tab can't quietly miss one.
  const tabProps: TabProps = {
    projectId: id, project, profile, canManage, isOwner, money,
    reload: load, confirmAction: setConfirm, removeIt,
  };


  return (
    <AppLayout
      title={project.name}
      subtitle={`${project.code}${project.customer_name ? ` · ${project.customer_name}` : ''}`}
      allowedRoles={['platform_admin', 'business_owner', 'branch_manager', 'accountant', 'sales_staff', 'warehouse_staff', 'hr_manager', 'procurement_officer', 'employee', 'custom']}
    >
      <div className="space-y-5">

        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button type="button" onClick={() => router.push('/projects')} className="btn-ghost text-sm">
            <ArrowLeft className="w-4 h-4" /> All projects
          </button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={load} className="btn-secondary" disabled={loading}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {canManage && (
              <button type="button" onClick={shareWithClient} className="btn-secondary">
                <Link2 className="w-4 h-4" />
                <span className="hidden sm:inline">Client link</span>
              </button>
            )}
            {canManage && (
              <button type="button" onClick={() => { setTplName(project?.name ? `${project.name} template` : ''); setSavingTpl(true); }} className="btn-secondary">
                <LayoutTemplate className="w-4 h-4" />
                <span className="hidden sm:inline">Save as template</span>
              </button>
            )}
            {canManage && (
              <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
                <Pencil className="w-4 h-4" />
                <span className="hidden sm:inline">Edit</span>
              </button>
            )}
            {isOwner && (
              <button type="button" onClick={deleteProject}
                className="btn-secondary !text-red-600 hover:!bg-red-50">
                <Trash2 className="w-4 h-4" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            )}
          </div>
        </div>

        {/* Project info banner */}
        <div className="card">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="text-xs font-mono text-gray-400 tracking-wide">{project.code}</span>
                <span className={`badge gap-1 ${PROJECT_STATUS_STYLE[project.status] || PROJECT_STATUS_STYLE.draft}`}>
                  {PROJECT_STATUS_ICON[project.status]} {label(project.status)}
                </span>
                <span className="badge bg-gray-100 text-gray-600">{profile.label}</span>
                {overdue && (
                  <span className="badge bg-red-50 text-red-600 gap-1">
                    <AlertTriangle className="w-3 h-3" /> Overdue
                  </span>
                )}
                {reportStatus?.last_health && (
                  <span className={`badge gap-1 ${HEALTH[reportStatus.last_health].chip}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${HEALTH[reportStatus.last_health].dot}`} /> {HEALTH[reportStatus.last_health].label}
                  </span>
                )}
                {reportStatus?.overdue && (
                  <button type="button" onClick={() => setTab('reports')} className="badge bg-gray-100 text-red-600 gap-1 hover:bg-gray-200">
                    Report {dueText(reportStatus)}
                  </button>
                )}
              </div>
              <h1 className="text-lg font-bold text-gray-900 truncate">{project.name}</h1>
              {project.description && (
                <p className="text-sm text-gray-500 mt-1 line-clamp-2">{project.description}</p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
                {project.manager_id?.name && (
                  <span className="text-xs text-gray-500 flex items-center gap-1">
                    <User className="w-3 h-3" /> Lead: <span className="font-medium text-gray-700">{project.manager_id.name}</span>
                  </span>
                )}
                {project.customer_name && (
                  <span className="text-xs text-gray-500 flex items-center gap-1">
                    <User className="w-3 h-3" /> {project.customer_name}
                  </span>
                )}
                {project.site_address && (
                  <span className="text-xs text-gray-500 flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {project.site_address}
                  </span>
                )}
                {project.start_date && (
                  <span className="text-xs text-gray-500 flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {new Date(project.start_date).toLocaleDateString()}
                    {project.planned_end_date && ` → ${new Date(project.planned_end_date).toLocaleDateString()}`}
                  </span>
                )}
              </div>
            </div>
            {/* Overall progress ring-style bar */}
            <div className="sm:w-40 flex-shrink-0">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-gray-400 font-medium">Overall progress</span>
                <span className="font-bold text-gray-800">{Math.round(pct)}%</span>
              </div>
              <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    project.status === 'completed' ? 'bg-blue-500' :
                    project.status === 'on_hold'   ? 'bg-amber-400' : 'bg-[#0D3B6E]'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {milestones.length} milestone{milestones.length !== 1 ? 's' : ''} · {tasks.length} task{tasks.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Alerts */}
        {overdue && (
          <div className="flex items-start gap-2.5 bg-red-50 text-red-800 rounded-xl px-4 py-3 text-sm">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>
              Past its planned completion of {new Date(project.planned_end_date).toLocaleDateString()} and still {label(project.status).toLowerCase()}.
            </span>
          </div>
        )}
        {fin?.is_over_budget && (
          <div className="flex items-start gap-2.5 bg-amber-50 text-amber-800 rounded-xl px-4 py-3 text-sm">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>
              Forecast cost of {money(fin.forecast_cost)} exceeds the {money(fin.budget)} budget by {money(Math.abs(fin.budget_variance))}.
            </span>
          </div>
        )}

        {/* KPI cards — money is for management; leads get the Overview tab instead. */}
        {canManage && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="card">
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">Progress</p>
            <p className="text-2xl font-extrabold text-gray-900 mt-1">{Math.round(pct)}%</p>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-2">
              <div className="h-full bg-[#0D3B6E] rounded-full transition-all" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-xs text-gray-400 mt-1.5">{milestones.filter(m => m.status === 'completed').length} of {milestones.length} stages done</p>
          </div>
          <div className="card">
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">Contract</p>
            <p className="text-2xl font-extrabold text-gray-900 mt-1">{money(fin?.effective_contract || 0)}</p>
            <p className="text-xs text-gray-400 mt-1">
              {fin?.approved_variations ? `+${money(fin.approved_variations)} variations` : 'No variations'}
            </p>
          </div>
          <div className="card">
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">Cost so far</p>
            <p className="text-2xl font-extrabold text-gray-900 mt-1">{money(fin?.actual_cost || 0)}</p>
            <p className="text-xs text-gray-400 mt-1">
              {fin?.committed_cost ? `+${money(fin.committed_cost)} committed` : 'No commitments'}
            </p>
          </div>
          <div className="card">
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">Margin to date</p>
            <p className={`text-2xl font-extrabold mt-1 inline-flex items-center gap-1 ${marginPositive ? 'text-green-600' : 'text-red-600'}`}>
              {marginPositive ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
              {money(Math.abs(fin?.margin_to_date || 0))}
            </p>
            <p className="text-xs text-gray-400 mt-1">Earned value less cost</p>
          </div>
        </div>
        )}

        {/* Tabs */}
        <div className="flex gap-0 border-b border-gray-200 overflow-x-auto">
          {([
            { key: 'overview',  label: 'Overview',   show: true },
            { key: 'progress',  label: `${term.stages} & tasks`, show: true },
            { key: 'reports',   label: reportStatus?.overdue ? 'Reports •' : 'Reports', show: true },
            { key: 'risks',     label: 'Risks',      show: true },
            { key: 'requests',  label: newRequests ? `Client requests (${newRequests})` : 'Client requests', show: true },
            { key: 'money',     label: 'Budget',     show: canManage },
            { key: 'billing',   label: 'Billing',    show: canManage },
            { key: 'site',      label: term.site_tab, show: true },
            { key: 'notes',     label: 'Notes',      show: canManage },
            { key: 'programme', label: 'Programme',  show: advancedTabs && cap.programme },
            { key: 'claims',    label: 'Time claims', show: advancedTabs && cap.time_claims },
            { key: 'cashflow',  label: 'Cash flow',  show: advancedTabs },
          ] as const).filter(t => t.show).map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                openTab === t.key
                  ? 'border-[#0D3B6E] text-[#0D3B6E]'
                  : 'border-transparent text-gray-500 hover:text-gray-800'
              }`}
            >{t.label}</button>
          ))}
        </div>


        {openTab === 'overview'  && (
          <OverviewTab project={project} milestones={milestones} tasks={tasks} reportStatus={reportStatus}
            isLead={viewer.is_lead} stageWord={term.stage} stagesWord={term.stages} onGo={setTab} />
        )}
        {openTab === 'progress'  && <ProgressTab  {...tabProps} canManage={canManage || viewer.is_lead} canBill={canManage} milestones={milestones} tasks={tasks} setTasks={setTasks} depIssues={depIssues} refreshWork={refreshWork} myEmployeeId={viewer.employee_id || null} />}
        {openTab === 'programme' && <ProgrammeTab {...tabProps} schedule={schedule} baselines={baselines} />}
        {openTab === 'claims'    && <ClaimsTab    {...tabProps} eot={eot} />}
        {openTab === 'money'     && <MoneyTab     {...tabProps} fin={fin} variations={variations} />}
        {openTab === 'money' && project && <div className="mt-4"><WorkExpenses work={{ type: 'project', id, name: `${project.code} · ${project.name}` }} /></div>}
        {openTab === 'cashflow'  && cash && <CashflowTab  {...tabProps} cash={cash} />}
        {openTab === 'billing'   && <BillingTab   {...tabProps} billing={billing} />}
        {openTab === 'site'      && <SiteTab      {...tabProps} diary={diary} docs={docs} />}
        {openTab === 'reports'   && <ReportsTab projectId={id} project={project} canManage={canManage} autoWrite={autoWrite} />}
        {openTab === 'requests'  && <RequestsTab projectId={id} project={project} milestones={milestones} canDecide={canManage || viewer.is_lead} onTaskMade={refreshWork} onNewCount={setNewRequests} />}
        {openTab === 'risks'     && <RisksTab projectId={id} project={project} canDelete={canManage || viewer.is_lead} />}
        {openTab === 'notes'     && <ProjectNotesTab projectId={id} canManage={canManage} />}

        <Modal open={savingTpl} onClose={() => setSavingTpl(false)} title="Save as template" size="sm">
          <p className="text-sm text-gray-600 mb-3">Keeps this project&apos;s {term.stages.toLowerCase()} and tasks, with their timing, estimates and checklists, to start new projects from. People, hours and money are not copied.</p>
          <label htmlFor="tpl-name" className="form-label">Template name</label>
          <input id="tpl-name" className="form-input" maxLength={120} value={tplName} onChange={e => setTplName(e.target.value)} />
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" className="btn-secondary" onClick={() => setSavingTpl(false)}>Cancel</button>
            <button type="button" className="btn-primary" onClick={saveTemplate} disabled={tplBusy}>{tplBusy ? 'Saving…' : 'Save template'}</button>
          </div>
        </Modal>

        {clientLink && (
          <div className="flex items-start gap-2.5 bg-blue-50 text-blue-900 rounded-xl px-4 py-3 text-sm flex-wrap">
            <Link2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">The client can watch this job here</p>
              <p className="font-mono text-xs break-all mt-0.5">{clientLink}</p>
              <p className="text-xs mt-1 text-blue-800/80">
                Read-only. It shows progress, stages and their own invoices — never cost, budget or margin.
              </p>
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <button type="button" className="btn-ghost !py-1 text-xs"
                onClick={() => { navigator.clipboard?.writeText(clientLink); toast.success('Copied'); }}>
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
              <button type="button" className="btn-ghost !py-1 text-xs !text-red-600" onClick={revokeClientLink}>
                Withdraw
              </button>
            </div>
          </div>
        )}

        {editing && (
          <EditProjectDialog
            project={project}
            types={typeProfiles}
            onClose={() => setEditing(false)}
            onSaved={load}
          />
        )}

        <ConfirmDialog
          open={!!confirm}
          onClose={() => setConfirm(null)}
          onConfirm={() => { confirm?.run(); setConfirm(null); }}
          title={confirm?.title || ''}
          message={confirm?.message || ''}
          danger={confirm?.danger}
        />
      </div>
    </AppLayout>
  );
}
