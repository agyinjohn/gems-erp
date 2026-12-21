'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Users, AlertTriangle, Wallet, CalendarCheck } from 'lucide-react';
import { StatCard } from '@/components/ui';
import { fmtGhs, type HrReport } from '@/lib/reportUtils';
import { CHART_TOOLTIP, ChartEmpty, DataTable, MetricGrid, ReportBlock, ReportSection } from './shared';

/** The people and payroll part of Reports, on its own, for the HR manager. */
export default function HrReportPanel({ hr, periodLabel }: { hr: HrReport; periodLabel: string }) {
  const depts = hr.by_department || [];
  const height = Math.max(160, depts.length * 36 + 40);

  return (
    <ReportSection id="people" title="People & payroll" subtitle={periodLabel}>
      <MetricGrid>
        <StatCard label="Employees" value={String(hr.total_employees ?? 0)} icon={<Users className="w-6 h-6 text-gray-500" />} color="bg-gray-50" sub={`${hr.active ?? 0} active`} />
        <StatCard label="On leave today" value={String(hr.on_leave ?? 0)} icon={<AlertTriangle className="w-6 h-6 text-gray-500" />} color="bg-gray-50" />
        <StatCard label="Approved payroll" value={fmtGhs(hr.payroll_total)} icon={<Wallet className="w-6 h-6 text-gray-500" />} color="bg-gray-50" sub="In this period" />
        <StatCard label="Payroll runs" value={String(hr.payroll_runs ?? 0)} icon={<CalendarCheck className="w-6 h-6 text-gray-500" />} color="bg-gray-50" sub="Approved" />
      </MetricGrid>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-6">
        <ReportBlock title="Headcount by department" subtitle="Active employees">
          {depts.length === 0 ? <ChartEmpty message="No active employees yet" /> : (
            <ResponsiveContainer width="100%" height={height}>
              <BarChart data={depts} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis dataKey="department" type="category" tick={{ fontSize: 11 }} width={110} />
                <Tooltip {...CHART_TOOLTIP} formatter={(v) => [String(v), 'Employees']} />
                <Bar dataKey="count" fill="#1A6BB5" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ReportBlock>

        {depts.length > 0 && (
          <ReportBlock title="Departments" subtitle="Share of active staff">
            <DataTable
              headers={['Department', 'Employees', 'Share']}
              rows={depts.map((d) => [d.department, d.count, `${Math.round((d.count / Math.max(1, hr.active || 0)) * 100)}%`])}
            />
          </ReportBlock>
        )}
      </div>
    </ReportSection>
  );
}
