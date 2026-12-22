'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { toast } from '@/components/ui';
import { FolderKanban, ChevronRight } from 'lucide-react';
import type { Task, TaskStatus } from '@/components/projects/types';
import {
  STATUSES, STATUS_LABEL, STATUS_BADGE, PRIORITY_LABEL, PRIORITY_BADGE, dueState, dueText, DUE_TONE,
} from '@/components/projects/tasks/meta';

type MyTask = Task & { project: { id: string; code: string; name: string } };

/**
 * The person's open work on projects, across every project they are on, so it
 * sits beside their day-to-day tasks rather than inside each project page.
 * Soonest due first; anything without a date after.
 */
export default function ProjectWork() {
  const [rows, setRows] = useState<MyTask[] | null>(null);

  useEffect(() => {
    let live = true;
    // Businesses without projects (or people not on any) simply see nothing.
    api.get('/project-tasks/mine')
      .then(r => { if (live) setRows(r.data.data || []); })
      .catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, []);

  const setStatus = async (t: MyTask, status: TaskStatus) => {
    const before = rows;
    setRows(list => (list || []).map(x => (x.id === t.id ? { ...x, status } : x)));
    try {
      await api.put(`/projects/${t.project.id}/tasks/${t.id}`, { status });
      if (status === 'done') toast.success('Marked done');
    } catch (e) {
      setRows(before);
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not update the task');
    }
  };

  if (!rows || rows.length === 0) return null;
  const open = rows.filter(t => t.status !== 'done');
  const late = open.filter(t => dueState(t) === 'late').length;

  return (
    <section aria-labelledby="project-work-h" className="bg-white rounded-xl border border-gray-100 shadow-sm">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
        <FolderKanban className="w-4 h-4 text-gray-400" />
        <h3 id="project-work-h" className="text-sm font-bold text-gray-800">Project work</h3>
        <span className="text-xs text-gray-400">
          {open.length} open{late > 0 && <span className="text-red-600 font-semibold"> · {late} overdue</span>}
        </span>
      </div>
      <ul className="divide-y divide-gray-50">
        {rows.map(t => {
          const due = dueState(t);
          const pri = t.priority || 'normal';
          return (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <Link href={`/projects/${t.project.id}?tab=progress&task=${t.id}`} className="min-w-0 flex-1 group">
                <span className={`block text-sm font-medium truncate group-hover:text-[#0D3B6E] ${t.status === 'done' ? 'line-through text-gray-400' : 'text-gray-900'}`}>{t.name}</span>
                <span className="block text-xs text-gray-500 truncate mt-0.5">
                  <span className="font-mono text-gray-400">{t.project.code}</span> · {t.project.name}
                  {t.due_date && <> · <span className={due ? DUE_TONE[due] : ''}>{dueText(t)}</span></>}
                </span>
              </Link>
              {pri !== 'normal' && <span className={`hidden sm:inline text-[10px] font-semibold rounded px-1.5 py-0.5 ${PRIORITY_BADGE[pri]}`}>{PRIORITY_LABEL[pri]}</span>}
              <select
                aria-label={`Status of ${t.name}`}
                className={`text-xs font-semibold rounded-lg border-0 py-1 pl-2 pr-7 ${STATUS_BADGE[t.status]}`}
                value={t.status}
                onChange={e => setStatus(t, e.target.value as TaskStatus)}
              >
                {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
              <Link href={`/projects/${t.project.id}?tab=progress&task=${t.id}`} aria-label={`Open ${t.name}`} className="text-gray-300 hover:text-[#0D3B6E]">
                <ChevronRight className="w-4 h-4" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
