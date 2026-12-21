'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Spinner } from '@/components/ui';
import api, { apiCache } from '@/lib/api';
import ReportsShell from '@/components/reports/ReportsShell';
import ReportPanels, { type ReportsBundle } from '@/components/reports/ReportPanels';
import HrReportPanel from '@/components/reports/HrReportPanel';
import { useAuth } from '@/lib/auth';
import {
  type DatePreset, getPresetRange, formatPeriodLabel,
  exportCsv, printReport, buildFullExportRows, buildHrExportRows,
} from '@/lib/reportUtils';

const EMPTY: ReportsBundle = {
  overview: {},
  sales: {},
  inventory: {},
  finance: {},
  procurement: {},
  hr: {},
  crm: {},
};

export default function ReportsPage() {
  const { user, loading: authLoading } = useAuth();
  // The HR manager only sees the people and payroll part of Reports.
  const hrOnly = user?.role === 'hr_manager';
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState<any[]>([]);
  const [data, setData] = useState<ReportsBundle>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const r = getPresetRange('this_month');
    setDateFrom(r.from);
    setDateTo(r.to);
  }, []);

  useEffect(() => {
    api.get('/reports/branches').then((res) => setBranches(res.data.data || [])).catch(() => {});
  }, []);

  const periodLabel = useMemo(() => formatPeriodLabel(dateFrom, dateTo), [dateFrom, dateTo]);

  const params = useMemo(() => ({
    from: dateFrom || undefined,
    to: dateTo || undefined,
    branch_id: branchId || undefined,
  }), [dateFrom, dateTo, branchId]);

  const load = useCallback(async (silent = false) => {
    const cacheKey = `/reports${hrOnly ? '/hr' : ''}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString()}`;
    if (!silent) setLoading(true);
    setError('');
    try {
      if (hrOnly) {
        const hr = (await api.get('/reports/hr', { params })).data.data || {};
        const bundle: ReportsBundle = { ...EMPTY, hr };
        apiCache.set(cacheKey, bundle);
        setData(bundle);
        return;
      }
      const endpoints = [
        '/reports/overview',
        '/reports/sales',
        '/reports/inventory',
        '/reports/finance',
        '/reports/procurement',
        '/reports/hr',
        '/reports/crm',
      ] as const;
      const results = await Promise.all(
        endpoints.map((ep) => api.get(ep, { params }).then((r) => r.data.data || {})),
      );
      const bundle: ReportsBundle = {
        overview: results[0], sales: results[1], inventory: results[2],
        finance: results[3], procurement: results[4], hr: results[5], crm: results[6],
      };
      apiCache.set(cacheKey, bundle);
      setData(bundle);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to load reports.');
      setData(EMPTY);
    } finally {
      setLoading(false);
    }
  }, [params, hrOnly]);

  useEffect(() => {
    if (authLoading) return; // wait to know the role before choosing what to load
    const cacheKey = `/reports${hrOnly ? '/hr' : ''}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString()}`;
    const cached = apiCache.get(cacheKey);
    if (cached) {
      setData(cached as ReportsBundle);
      setLoading(false);
      if (apiCache.isStale(cacheKey, 300_000)) load(true); // revalidate after 5 min
    } else {
      load();
    }
  }, [load, authLoading]);

  const applyPreset = (p: DatePreset) => {
    setPreset(p);
    const r = getPresetRange(p);
    setDateFrom(r.from);
    setDateTo(r.to);
  };

  const handleDateFrom = (v: string) => { setPreset('all'); setDateFrom(v); };
  const handleDateTo = (v: string) => { setPreset('all'); setDateTo(v); };

  return (
    <AppLayout
      title="Reports"
      subtitle={hrOnly ? 'People and payroll for the selected period' : 'Full business analysis for the selected period'}
      allowedRoles={['business_owner', 'super_admin', 'accountant', 'hr_manager']}
    >
      <ReportsShell
        preset={preset}
        onPreset={applyPreset}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFrom={handleDateFrom}
        onDateTo={handleDateTo}
        branchId={branchId}
        onBranchId={setBranchId}
        branches={branches}
        loading={loading}
        onRefresh={load}
        onExport={() => (hrOnly
          ? exportCsv(`gems-hr-report-${Date.now()}.csv`, buildHrExportRows(data.hr, periodLabel))
          : exportCsv(`gems-report-${Date.now()}.csv`, buildFullExportRows(data, periodLabel)))}
        onPrint={() => printReport(`${hrOnly ? 'GEMS People & Payroll Report' : 'GEMS Business Report'} — ${periodLabel}`, 'reports-print-area')}
      >
        {loading ? (
          <div className="py-16"><Spinner /></div>
        ) : error ? (
          <div className="card text-center py-12 text-red-600">{error}</div>
        ) : (
          hrOnly ? <HrReportPanel hr={data.hr} periodLabel={periodLabel} /> : <ReportPanels data={data} periodLabel={periodLabel} />
        )}
      </ReportsShell>
    </AppLayout>
  );
}
