'use client';
import { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { toast } from '@/components/ui';
import { Download, Loader2, ShieldCheck, FileSpreadsheet, Database, Upload, Package, Users, Truck, UserCog, HandCoins, Receipt, Landmark } from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/team';
import ImportWizard, { type ImportKind } from '@/components/data/ImportWizard';
import ClearData from '@/components/data/ClearData';

const ICONS: Record<string, typeof Package> = {
  products: Package, customers: Users, suppliers: Truck, employees: UserCog,
  customer_balances: HandCoins, supplier_balances: Receipt, account_balances: Landmark,
};
interface ImportRun { id: string; kind: string; label: string; file_name: string; status: string; rows: number; created: number; updated: number; skipped: number; failed: number; message: string; by_name: string; createdAt: string }

/**
 * The business's own copy of its data, and (below) bringing data in.
 * Only the owner sees this page: an export is every record the business holds.
 */
export default function DataPage() {
  const { user } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [kinds, setKinds] = useState<ImportKind[] | null>(null);
  const [history, setHistory] = useState<ImportRun[]>([]);
  const [importing, setImporting] = useState<ImportKind | null>(null);
  const [reload, setReload] = useState(0);
  const owner = user?.role === 'business_owner';

  useEffect(() => {
    let live = true;
    api.get('/imports').then(r => { if (live) setKinds(r.data.data.kinds); }).catch(e => toast.error(errorText(e, 'Could not load the imports')));
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    api.get('/imports/history').then(r => { if (live) setHistory(r.data.data); }).catch(() => {});
    return () => { live = false; };
  }, [reload]);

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
    <AppLayout title="Import & export" subtitle="Bring your records in, keep your own copy, or clear old data" allowedRoles={['business_owner', 'accountant', 'hr_manager']}>
      <div className="max-w-4xl space-y-5">
        <div className="card">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-green-50 flex items-center justify-center flex-shrink-0">
              <Upload className="w-5 h-5 text-green-700" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-bold text-gray-900">Import from a spreadsheet</h2>
              <p className="text-sm text-gray-500 mt-1">Moving to GEMS from Excel, QuickBooks, Tally or paper? Bring your records in from an Excel or CSV file. Every row is checked and shown to you first; nothing is saved until you say so.</p>
              {!kinds ? <Loader2 className="w-5 h-5 animate-spin text-gray-400 mt-4" /> : (
                <div className="grid sm:grid-cols-2 gap-2 mt-4">
                  {kinds.map(k => {
                    const Icon = ICONS[k.key] || FileSpreadsheet;
                    return (
                      <button key={k.key} onClick={() => setImporting(k)} className="text-left border border-gray-100 rounded-xl p-3 hover:border-[#0D3B6E]/30 hover:bg-gray-50 transition-colors flex gap-3">
                        <Icon className="w-5 h-5 text-[#0D3B6E] flex-shrink-0 mt-0.5" />
                        <span><span className="block font-semibold text-sm text-gray-900">{k.label}</span><span className="block text-xs text-gray-500 line-clamp-2">{k.hint}</span></span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {history.length > 0 && (
          <div className="card p-0 sm:p-0 overflow-x-auto">
            <p className="font-semibold text-gray-900 px-4 pt-4 pb-2">Past imports</p>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-50">
                {history.map(h => (
                  <tr key={h.id}>
                    <td className="px-4 py-2 whitespace-nowrap text-gray-500">{new Date(h.createdAt).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td className="px-4 py-2"><p className="font-medium text-gray-900">{h.label}</p><p className="text-xs text-gray-400 truncate max-w-[220px]">{h.file_name || '—'} · {h.by_name}</p></td>
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">
                      {h.status === 'done' ? `${h.created} new, ${h.updated} updated${h.skipped ? `, ${h.skipped} left out` : ''}` : h.status === 'running' ? 'Running…' : <span className="text-red-700">Did not run: {h.message}</span>}
                      {h.failed > 0 && <span className="text-red-700"> · {h.failed} failed</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {owner && <div className="card">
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
        </div>}

        {owner && <ClearData onBackup={download} backingUp={exporting} />}
      </div>
      <ImportWizard kind={importing} onClose={() => setImporting(null)} onDone={() => setReload(n => n + 1)} />
    </AppLayout>
  );
}
