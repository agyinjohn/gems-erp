'use client';
import { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import ProjectsNav from '@/components/projects/ProjectsNav';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toast, ConfirmDialog } from '@/components/ui';
import { LayoutTemplate, Trash2 } from 'lucide-react';

interface Template {
  id: string; name: string; description: string; project_type: string; length_days: number | null;
  stages: number; tasks: number; used_count: number; stage_names: string[]; created_by_name: string; createdAt: string;
}

export default function TemplatesPage() {
  const { user } = useAuth();
  const canManage = ['business_owner', 'platform_admin', 'branch_manager', 'accountant'].includes(user?.role || '');
  const [rows, setRows] = useState<Template[] | null>(null);
  const [gone, setGone] = useState<Template | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    api.get('/project-templates').then(r => { if (live) setRows(r.data.data || []); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [tick]);

  const remove = async () => {
    if (!gone) return;
    try {
      await api.delete(`/project-templates/${gone.id}`);
      toast.success(`${gone.name} deleted`);
      setTick(t => t + 1);
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not delete it');
    } finally { setGone(null); }
  };

  return (
    <AppLayout title="Projects" subtitle="Start new projects from ones that went well"
      allowedRoles={['platform_admin', 'business_owner', 'branch_manager', 'accountant']}>
      <div className="space-y-5">
        <ProjectsNav canManage={canManage} />
        <p className="text-sm text-gray-500">
          To make one, open a project and choose <strong>Save as template</strong>. Its stages and tasks are kept with their timing, then used under
          <strong> Start from a template</strong> when you create a new project.
        </p>
        {!rows ? <p className="text-sm text-gray-400">Loading…</p> : rows.length === 0 ? (
          <div className="card text-sm text-gray-500 flex items-center gap-3"><LayoutTemplate className="w-5 h-5 text-gray-300" aria-hidden />No templates yet.</div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2" aria-label="Templates">
            {rows.map(t => (
              <li key={t.id} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold text-gray-900">{t.name}</h2>
                    {t.description && <p className="text-sm text-gray-600 mt-0.5">{t.description}</p>}
                  </div>
                  <button type="button" className="btn-icon text-red-600" onClick={() => setGone(t)} aria-label={`Delete ${t.name}`}><Trash2 className="w-4 h-4" /></button>
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  {t.project_type[0].toUpperCase() + t.project_type.slice(1)} · {t.stages} stage{t.stages === 1 ? '' : 's'} · {t.tasks} task{t.tasks === 1 ? '' : 's'}
                  {t.length_days != null ? ` · ${t.length_days} days long` : ''} · used {t.used_count} time{t.used_count === 1 ? '' : 's'}
                </p>
                {t.stage_names.length > 0 && <p className="text-xs text-gray-400 mt-1 truncate">{t.stage_names.join(' → ')}</p>}
                <p className="text-xs text-gray-400 mt-1">Saved by {t.created_by_name || 'someone'} on {new Date(t.createdAt).toLocaleDateString()}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog open={!!gone} title={`Delete ${gone?.name}?`} message="Projects already made from it keep their stages and tasks." onConfirm={remove} onClose={() => setGone(null)} danger />
    </AppLayout>
  );
}
