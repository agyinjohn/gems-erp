'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AppLayout from '@/components/layout/AppLayout';
import api from '@/lib/api';
import { loadProjectTypes, FALLBACK, type ProjectTypeProfile } from '@/lib/projectTypes';
import { toast } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import LeadSelect from '@/components/projects/LeadSelect';
import ProjectsNav from '@/components/projects/ProjectsNav';
import { FREQUENCY, HEALTH, dueText, type Frequency, type ReportStatus } from '@/components/projects/reporting';
import {
  Plus, RefreshCw, Briefcase, AlertTriangle, Search,
  X, Calendar, MapPin, User, ChevronRight, Clock3, FileText,
} from 'lucide-react';
import { PROJECT_STATUS_STYLE, PROJECT_STATUS_ICON, label } from '@/components/projects/shared';

interface Project {
  id: string;
  _id?: string;
  code: string;
  name: string;
  description?: string;
  customer_name?: string;
  contract_value: number;
  currency: string;
  status: string;
  progress_pct: number;
  start_date?: string;
  planned_end_date?: string;
  is_overdue?: boolean;
  site_address?: string;
  manager_id?: { _id?: string; name: string } | null;
  report_status?: ReportStatus;
  project_type?: string;
}

const STATUS_BAR: Record<string, string> = {
  draft:     'bg-gray-300',
  active:    'bg-[#0D3B6E]',
  on_hold:   'bg-amber-400',
  completed: 'bg-blue-500',
  cancelled: 'bg-red-400',
};

const STATUSES = ['draft', 'active', 'on_hold', 'completed', 'cancelled'];
const money = (n: number, c = 'GHS') =>
  `${c} ${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const EMPTY_FORM = {
  name: '', customer_id: '', project_type: 'construction',
  contract_value: '', retention_pct: '', payment_terms_days: '30',
  start_date: '', planned_end_date: '', site_address: '', description: '', manager_id: '', report_frequency: 'weekly',
  template_id: '',
};

interface Template { id: string; name: string; description: string; project_type: string; stages: number; tasks: number; length_days: number | null }

export default function ProjectsPage() {
  const { user } = useAuth();
  const canManage = ['business_owner', 'platform_admin', 'branch_manager', 'accountant'].includes(user?.role || '');
  const [projects, setProjects] = useState<Project[]>([]);
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);
  const [typeProfiles, setTypeProfiles] = useState<ProjectTypeProfile[]>([FALLBACK]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [changingStatus, setChangingStatus] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);

  const updateStatus = async (projectId: string, newStatus: string) => {
    setChangingStatus(projectId);
    try {
      await api.put(`/projects/${projectId}`, { status: newStatus });
      setProjects(ps => ps.map(p => (p.id === projectId || p._id === projectId) ? { ...p, status: newStatus } : p));
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not update status');
    } finally {
      setChangingStatus(null);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (status) params.status = status;
      if (search.trim()) params.search = search.trim();
      const r = await api.get('/projects', { params });
      setProjects(r.data.data || []);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not load projects');
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    api.get('/customers').then(r => setCustomers(r.data.data || [])).catch(() => {});
    loadProjectTypes().then(setTypeProfiles);
  }, []);
  useEffect(() => {
    if (!canManage) return;
    api.get('/project-templates').then(r => setTemplates(r.data.data || [])).catch(() => {});
  }, [canManage]);
  const chosenTemplate = templates.find(t => t.id === form.template_id);

  const typeHasRetention =
    typeProfiles.find(t => t.key === form.project_type)?.capabilities.retention !== false;

  const create = async () => {
    if (!form.name.trim()) return toast.error('Give the project a name');
    setSaving(true);
    try {
      const r = await api.post('/projects', {
        ...form,
        contract_value: parseFloat(form.contract_value) || 0,
        // Hiding the field is not the same as clearing it — switching to a type
        // without retention after typing a figure would otherwise store it.
        retention_pct: typeHasRetention ? (parseFloat(form.retention_pct) || 0) : 0,
        payment_terms_days: parseInt(form.payment_terms_days) || 0,
        project_type: form.project_type,
        customer_id: form.customer_id || undefined,
        manager_id: form.manager_id || undefined,
        start_date: form.start_date || undefined,
        planned_end_date: form.planned_end_date || undefined,
        template_id: form.template_id || undefined,
      });
      const made = r.data.data.from_template as { stages: number; tasks: number } | null;
      toast.success(made ? `${r.data.data.code} created with ${made.stages} stage${made.stages === 1 ? '' : 's'} and ${made.tasks} task${made.tasks === 1 ? '' : 's'}` : `${r.data.data.code} created`);
      setShowAdd(false);
      setForm(EMPTY_FORM);
      await load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not create the project');
    } finally {
      setSaving(false);
    }
  };

  const active    = projects.filter(p => p.status === 'active');
  const completed = projects.filter(p => p.status === 'completed');
  const overdue   = projects.filter(p => p.is_overdue);
  const reportsLate = projects.filter(p => p.report_status?.overdue);
  const totalContract = projects.reduce((s, p) => s + (p.contract_value || 0), 0);

  return (
    <AppLayout
      title="Projects"
      subtitle="Track contract work from award to completion"
      allowedRoles={['platform_admin', 'business_owner', 'branch_manager', 'accountant', 'sales_staff', 'warehouse_staff', 'hr_manager', 'procurement_officer', 'employee', 'custom']}
    >
      <div className="space-y-5">
        <ProjectsNav canManage={canManage} />

        {/* Summary strip */}
        <div className={`grid grid-cols-2 gap-3 ${canManage ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
          {[
            { label: 'Total projects',   value: String(projects.length), sub: `${completed.length} completed`,        tone: 'text-gray-900', show: true },
            { label: 'Active',           value: String(active.length),   sub: 'currently running',                    tone: 'text-green-600', show: true },
            { label: 'Reports late',     value: String(reportsLate.length), sub: reportsLate.length ? 'leads to chase' : 'all up to date', tone: reportsLate.length ? 'text-red-600' : 'text-gray-900', show: true },
            { label: 'Past due date',    value: String(overdue.length),  sub: overdue.length ? 'need attention' : 'all on track', tone: overdue.length ? 'text-red-600' : 'text-gray-900', show: true },
            { label: 'Contract value',   value: `GHS ${new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(totalContract)}`, sub: money(totalContract),                  tone: 'text-gray-900', show: canManage },
          ].filter(s => s.show).map(s => (
            <div key={s.label} className="card">
              <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">{s.label}</p>
              <p className={`text-2xl font-extrabold mt-1 ${s.tone}`}>{s.value}</p>
              <p className="text-xs text-gray-400 mt-0.5">{s.sub}</p>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              className="form-input pl-9"
              placeholder="Search by name, code or client…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select className="form-input !w-auto" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map(s => <option key={s} value={s}>{label(s)}</option>)}
          </select>
          <button type="button" onClick={load} className="btn-secondary" disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {canManage && (
            <button type="button" onClick={() => setShowAdd(v => !v)} className="btn-primary">
              <Plus className="w-4 h-4" /> New project
            </button>
          )}
        </div>

        {/* New project modal */}
        {showAdd && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => { setShowAdd(false); setForm(EMPTY_FORM); }} />
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
                <div>
                  <h2 className="font-bold text-gray-900 text-base">New project</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Fill in the details to create a new contract project.</p>
                </div>
                <button onClick={() => { setShowAdd(false); setForm(EMPTY_FORM); }} className="btn-icon">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {templates.length > 0 && (
                  <div className="sm:col-span-2">
                    <label htmlFor="np-template" className="form-label">Start from a template</label>
                    <select id="np-template" className="form-input" value={form.template_id}
                      onChange={e => {
                        const t = templates.find(x => x.id === e.target.value);
                        setForm(f => ({ ...f, template_id: e.target.value, ...(t ? { project_type: t.project_type } : {}) }));
                      }}>
                      <option value="">Blank project</option>
                      {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    {chosenTemplate && (
                      <p className="form-hint">
                        Adds {chosenTemplate.stages} stage{chosenTemplate.stages === 1 ? '' : 's'} and {chosenTemplate.tasks} task{chosenTemplate.tasks === 1 ? '' : 's'}, dated from the start date
                        {chosenTemplate.length_days != null && !form.planned_end_date ? `, finishing ${chosenTemplate.length_days} days later` : ''}. Tasks start unassigned.
                      </p>
                    )}
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="form-label">Kind of work *</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {typeProfiles.map(t => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, project_type: t.key }))}
                        className={`text-left rounded-xl px-3 py-2.5 ring-1 transition-colors ${
                          form.project_type === t.key
                            ? 'ring-[#0D3B6E] bg-blue-50 text-[#0D3B6E]'
                            : 'ring-gray-200 hover:ring-gray-300 text-gray-700'
                        }`}
                      >
                        <span className="block text-sm font-semibold">{t.label}</span>
                      </button>
                    ))}
                  </div>
                  <p className="form-hint">
                    {typeProfiles.find(t => t.key === form.project_type)?.description}
                    {' '}It decides which tabs the project has and what things are called.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="form-label">Project name *</label>
                  <input className="form-input" placeholder="e.g. Tema warehouse construction" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
                <div className="sm:col-span-2">
                  <label className="form-label">Description</label>
                  <textarea rows={2} className="form-input resize-none" placeholder="Brief scope of work…" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Client</label>
                  <select className="form-input" value={form.customer_id} onChange={e => setForm(f => ({ ...f, customer_id: e.target.value }))}>
                    <option value="">Not linked</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <LeadSelect value={form.manager_id} onChange={v => setForm(f => ({ ...f, manager_id: v }))} />
                </div>
                <div>
                  <label className="form-label">Lead reports</label>
                  <select className="form-input" value={form.report_frequency} onChange={e => setForm(f => ({ ...f, report_frequency: e.target.value }))}>
                    {(Object.keys(FREQUENCY) as Frequency[]).map(k => <option key={k} value={k}>{FREQUENCY[k]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label">Contract value (GH₵)</label>
                  <input type="number" className="form-input" placeholder="0.00" value={form.contract_value} onChange={e => setForm(f => ({ ...f, contract_value: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Start date</label>
                  <input type="date" className="form-input" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Planned completion</label>
                  <input type="date" className="form-input" value={form.planned_end_date} onChange={e => setForm(f => ({ ...f, planned_end_date: e.target.value }))} />
                </div>
                {typeHasRetention && (
                  <div>
                    <label className="form-label">Retention (%)</label>
                    <input type="number" className="form-input" placeholder="0" value={form.retention_pct} onChange={e => setForm(f => ({ ...f, retention_pct: e.target.value }))} />
                    <p className="form-hint">Held back by the client until completion.</p>
                  </div>
                )}
                <div>
                  <label className="form-label">Payment terms (days)</label>
                  <input type="number" min={0} className="form-input" placeholder="30" value={form.payment_terms_days} onChange={e => setForm(f => ({ ...f, payment_terms_days: e.target.value }))} />
                  <p className="form-hint">How long the client takes to pay. Drives the cash flow forecast.</p>
                </div>
                <div>
                  <label className="form-label">Site / location</label>
                  <input className="form-input" placeholder="e.g. Tema Industrial Area" value={form.site_address} onChange={e => setForm(f => ({ ...f, site_address: e.target.value }))} />
                </div>
              </div>
              <div className="flex gap-2 px-6 pb-6 pt-2 border-t border-gray-100">
                <button type="button" className="btn-primary" onClick={create} disabled={saving}>
                  {saving ? 'Creating…' : 'Create project'}
                </button>
                <button type="button" className="btn-secondary" onClick={() => { setShowAdd(false); setForm(EMPTY_FORM); }}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Project list */}
        {loading && !projects.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="card animate-pulse space-y-3">
                <div className="flex justify-between">
                  <div className="h-3 bg-gray-100 rounded w-1/4" />
                  <div className="h-5 bg-gray-100 rounded-full w-16" />
                </div>
                <div className="h-4 bg-gray-100 rounded w-3/4" />
                <div className="h-3 bg-gray-100 rounded w-1/2" />
                <div className="h-2 bg-gray-100 rounded-full w-full mt-2" />
                <div className="flex justify-between pt-2 border-t border-gray-50">
                  <div className="h-3 bg-gray-100 rounded w-1/3" />
                  <div className="h-3 bg-gray-100 rounded w-1/4" />
                </div>
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="card text-center py-20">
            <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Briefcase className="w-7 h-7 text-gray-300" />
            </div>
            <p className="font-semibold text-gray-700 text-base">
              {search || status ? 'No projects match' : 'No projects yet'}
            </p>
            <p className="text-sm text-gray-400 mt-1 max-w-xs mx-auto">
              {search || status
                ? 'Try adjusting your search or status filter.'
                : 'Create your first project to start tracking contract work.'}
            </p>
            {!search && !status && (
              <button type="button" className="btn-primary mt-5 mx-auto" onClick={() => setShowAdd(true)}>
                <Plus className="w-4 h-4" /> New project
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {projects.map(p => {
              const pid = p.id || p._id;
              const pct = Math.min(100, Math.max(0, p.progress_pct || 0));
              const daysLeft = p.planned_end_date
                ? Math.ceil((new Date(p.planned_end_date).getTime() - Date.now()) / 86400000)
                : null;

              return (
                <Link
                  key={pid}
                  href={`/projects/${pid}`}
                  className="card hover:shadow-md hover:-translate-y-0.5 transition-all block group"
                >
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-[11px] font-mono text-gray-400 tracking-wide">{p.code}</p>
                        {p.project_type && p.project_type !== 'construction' && (
                          <span className="text-[10px] uppercase tracking-wide font-semibold text-gray-400">
                            {typeProfiles.find(t => t.key === p.project_type)?.label || p.project_type}
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-gray-900 truncate mt-0.5 group-hover:text-[#0D3B6E] transition-colors">
                        {p.name}
                      </h3>
                      {p.customer_name && (
                        <p className="text-xs text-gray-500 truncate mt-0.5 flex items-center gap-1">
                          <User className="w-3 h-3 flex-shrink-0" /> {p.customer_name}
                        </p>
                      )}
                      {p.manager_id?.name && (
                        <p className="text-xs text-gray-500 truncate mt-0.5">Lead: {p.manager_id.name}</p>
                      )}
                      {(p.report_status?.last_health || p.report_status?.overdue) && (
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {p.report_status?.last_health && (
                            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${HEALTH[p.report_status.last_health].chip}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${HEALTH[p.report_status.last_health].dot}`} />{HEALTH[p.report_status.last_health].label}
                            </span>
                          )}
                          {p.report_status?.overdue && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gray-100 text-red-600">Report {dueText(p.report_status)}</span>
                          )}
                        </div>
                      )}
                    </div>
                    <span className={`badge ${PROJECT_STATUS_STYLE[p.status] || PROJECT_STATUS_STYLE.draft} flex-shrink-0 gap-1`}>
                      {PROJECT_STATUS_ICON[p.status]} {label(p.status)}
                    </span>
                  </div>

                  {/* Progress */}
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-gray-400 font-medium">Progress</span>
                      <span className="font-bold text-gray-700">{Math.round(pct)}%</span>
                    </div>
                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${STATUS_BAR[p.status] || STATUS_BAR.draft}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Meta row */}
                  {(p.site_address || p.start_date) && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2.5">
                      {p.site_address && (
                        <span className="text-xs text-gray-400 flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate">{p.site_address}</span>
                        </span>
                      )}
                      {p.start_date && (
                        <span className="text-xs text-gray-400 flex items-center gap-1">
                          <Calendar className="w-3 h-3 flex-shrink-0" />
                          {new Date(p.start_date).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Footer */}
                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
                    <span className="text-sm font-bold text-gray-900">{money(p.contract_value, p.currency)}</span>
                    <div className="flex items-center gap-2">
                      <select
                        className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white text-gray-600 focus:outline-none focus:ring-1 focus:ring-[#0D3B6E]"
                        value={p.status}
                        disabled={changingStatus === (p.id || p._id)}
                        onClick={e => e.preventDefault()}
                        onChange={e => { e.preventDefault(); updateStatus(p.id || p._id!, e.target.value); }}
                      >
                        {STATUSES.map(s => <option key={s} value={s}>{label(s)}</option>)}
                      </select>
                      {p.is_overdue ? (
                        <span className="text-xs font-semibold text-red-600 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Overdue
                        </span>
                      ) : daysLeft !== null && daysLeft <= 14 && daysLeft > 0 ? (
                        <span className="text-xs font-semibold text-amber-600 inline-flex items-center gap-1">
                          <Clock3 className="w-3 h-3" /> {daysLeft}d left
                        </span>
                      ) : p.planned_end_date ? (
                        <span className="text-xs text-gray-400">
                          Due {new Date(p.planned_end_date).toLocaleDateString()}
                        </span>
                      ) : null}
                      <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-[#0D3B6E] transition-colors" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
