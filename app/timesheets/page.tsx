'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import api from '@/lib/api';
import MyWeek from '@/components/timesheets/MyWeek';
import Approvals from '@/components/timesheets/Approvals';

type Tab = 'week' | 'approvals';

// A notification opens a tab or a week directly: ?view=approvals, ?week=YYYY-MM-DD.
export default function TimesheetsPage() {
  return <Suspense fallback={null}><FromAddress /></Suspense>;
}

function FromAddress() {
  const q = useSearchParams();
  const view = q.get('view') === 'approvals' ? 'approvals' : 'week';
  const week = q.get('week') || undefined;
  return <Timesheets key={`${view}|${week || ''}`} initialTab={view} initialWeek={week} />;
}

function Timesheets({ initialTab, initialWeek }: { initialTab: Tab; initialWeek?: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [canApprove, setCanApprove] = useState(initialTab === 'approvals');
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    let live = true;
    api.get('/timesheets/approvals', { params: { status: 'submitted' } })
      .then(r => { if (!live) return; setCanApprove(!!r.data.can_approve || r.data.data.length > 0); setWaiting(r.data.data.length); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  const onCount = useCallback((n: number) => setWaiting(n), []);
  const pick = (t: Tab) => {
    setTab(t);
    router.replace(t === 'approvals' ? '/timesheets?view=approvals' : '/timesheets', { scroll: false });
  };

  return (
    <AppLayout title="Timesheets" subtitle="Hours on projects, and their approval">
      <div className="max-w-5xl mx-auto space-y-4">
        {canApprove && (
          <div role="tablist" aria-label="Timesheets" className="flex bg-white border border-gray-200 rounded-xl p-1 shadow-sm w-fit">
            {([['week', 'My week'], ['approvals', 'To approve']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => pick(k)}
                className={`px-4 py-2 text-sm font-medium rounded-lg flex items-center gap-2 ${tab === k ? 'bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
                {l}
                {k === 'approvals' && waiting > 0 && (
                  <span className={`text-xs rounded-full px-1.5 ${tab === k ? 'bg-white/20' : 'bg-amber-100 text-amber-800'}`}>{waiting}</span>
                )}
              </button>
            ))}
          </div>
        )}
        {tab === 'approvals' && canApprove ? <Approvals onCount={onCount} /> : <MyWeek initialWeek={initialWeek} />}
      </div>
    </AppLayout>
  );
}
