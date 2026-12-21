'use client';
import { useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { toast } from '@/components/ui';
import { Download, Loader2, ShieldCheck, FileSpreadsheet, Database } from 'lucide-react';
import api from '@/lib/api';

/**
 * The business's own copy of its data, and (below) bringing data in.
 * Only the owner sees this page: an export is every record the business holds.
 */
export default function DataPage() {
  const [exporting, setExporting] = useState(false);

  const download = async () => {
    setExporting(true);
    try {
      const res = await api.get('/company-data/export', { responseType: 'blob', timeout: 10 * 60_000 });
      const name = /filename="([^"]+)"/.exec(res.headers['content-disposition'] || '')?.[1] || 'gems-export.zip';
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success('Export downloaded');
    } catch (e: unknown) {
      // An error comes back as a blob too; read the message out of it.
      let message = 'The export could not be made. Please try again.';
      const data = (e as { response?: { data?: Blob } })?.response?.data;
      if (data instanceof Blob) { try { message = JSON.parse(await data.text()).message || message; } catch { /* keep the default */ } }
      toast.error(message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <AppLayout title="Import & export" subtitle="Your own copy of your business data" allowedRoles={['business_owner']}>
      <div className="max-w-3xl space-y-5">
        <div className="card">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
              <Database className="w-5 h-5 text-blue-600" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-bold text-gray-900">Export everything</h2>
              <p className="text-sm text-gray-500 mt-1">
                Download a zip of every record your business holds in GEMS — sales, stock, customers, accounts, staff,
                payroll, projects and the rest. Keep it somewhere safe; it is yours whatever happens.
              </p>
              <ul className="mt-4 space-y-2 text-sm text-gray-600">
                <li className="flex gap-2"><FileSpreadsheet className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />Customers, products, staff, suppliers, invoices, sales and expenses as spreadsheets (CSV) that open in Excel.</li>
                <li className="flex gap-2"><Database className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />Every table in full as JSON, so nothing is lost.</li>
                <li className="flex gap-2"><ShieldCheck className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />Passwords, sign-in codes, saved-card tokens and provider keys are left out.</li>
              </ul>
              <button className="btn-primary mt-5" onClick={download} disabled={exporting}>
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {exporting ? 'Preparing your export…' : 'Download export'}
              </button>
              <p className="text-xs text-gray-400 mt-2">A large business can take a minute. Each download is recorded in the Activity Log.</p>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
