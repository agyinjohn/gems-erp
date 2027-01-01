'use client';
import { useEffect, useState } from 'react';
import { AlertTriangle, Download, Loader2, Trash2 } from 'lucide-react';
import api from '@/lib/api';
import { Modal, toast } from '@/components/ui';
import { errorText } from '@/lib/team';

interface Category { key: string; label: string; detail: string }
interface Preview { counts: Record<string, number>; total: number; closed_periods: { name: string }[] }

const today = () => new Date().toISOString().slice(0, 10);
const dayText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Lets the owner clear a kind of record, for all time or for dates they pick.
 * Nothing is deleted until they have seen how many records go, typed the
 * confirm word and their password.
 */
export default function ClearData({ onBackup, backingUp }: { onBackup: () => void; backingUp: boolean }) {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [word, setWord] = useState('CLEAR');
  const [chosen, setChosen] = useState<string[]>([]);
  const [period, setPeriod] = useState<'all' | 'range'>('range');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(today());
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let live = true;
    api.get('/company-data/clear/options')
      .then(r => { if (live) { setCategories(r.data.data.categories); setWord(r.data.data.confirm_word); } })
      .catch(e => toast.error(errorText(e, 'Could not load what can be cleared')));
    return () => { live = false; };
  }, []);

  const choice = () => ({ categories: chosen, period, ...(period === 'range' ? { from, to } : {}) });
  const label = (k: string) => categories?.find(c => c.key === k)?.label || k;
  const when = period === 'all' ? 'all time' : `${dayText(from)} to ${dayText(to)}`;

  const toggle = (k: string) => setChosen(c => (c.includes(k) ? c.filter(x => x !== k) : [...c, k]));

  const review = async () => {
    if (!chosen.length) { toast.error('Choose what to clear.'); return; }
    if (period === 'range' && (!from || !to)) { toast.error('Choose the first and last day.'); return; }
    if (period === 'range' && from > to) { toast.error('The period ends before it starts.'); return; }
    setChecking(true);
    try {
      const r = await api.post('/company-data/clear/preview', choice());
      setPreview(r.data.data); setTyped(''); setPassword('');
    } catch (e) {
      toast.error(errorText(e, 'Could not count the records'));
    } finally { setChecking(false); }
  };

  const close = () => { if (!clearing) { setPreview(null); setTyped(''); setPassword(''); } };

  const clear = async () => {
    setClearing(true);
    try {
      const r = await api.post('/company-data/clear', { ...choice(), confirm: typed, password });
      toast.success(`Cleared ${r.data.data.total} records`);
      setPreview(null); setChosen([]); setTyped(''); setPassword('');
    } catch (e) {
      toast.error(errorText(e, 'The data was not cleared'));
    } finally { setClearing(false); }
  };

  const blocked = !!preview?.closed_periods.length;
  const ready = typed === word && password.length > 0 && !blocked && (preview?.total || 0) > 0;

  return (
    <div className="card border border-red-100">
      <div className="flex items-start gap-4">
        <div className="w-11 h-11 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0">
          <Trash2 className="w-5 h-5 text-red-600" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-bold text-gray-900">Clear data</h2>
          <p className="text-sm text-gray-500 mt-1">
            Delete records you no longer want, such as test sales or an old year. Choose what to clear and for when.
            Records that went into the accounts take their entries with them, so the books stay balanced.
            Products, customers, staff and stock on hand are not touched.
          </p>

          {!categories ? <Loader2 className="w-5 h-5 animate-spin text-gray-400 mt-4" /> : (
            <>
              <fieldset className="mt-4">
                <legend className="text-sm font-semibold text-gray-900 mb-2">What to clear</legend>
                <div className="grid sm:grid-cols-2 gap-2">
                  {categories.map(c => (
                    <label key={c.key} className={`flex gap-3 border rounded-xl p-3 cursor-pointer transition-colors ${chosen.includes(c.key) ? 'border-red-300 bg-red-50/50' : 'border-gray-100 hover:bg-gray-50'}`}>
                      <input type="checkbox" className="mt-1 accent-red-600" checked={chosen.includes(c.key)} onChange={() => toggle(c.key)} />
                      <span><span className="block font-semibold text-sm text-gray-900">{c.label}</span><span className="block text-xs text-gray-500">{c.detail}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-gray-900 mb-2">For when</legend>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="clear-period" className="accent-red-600" checked={period === 'range'} onChange={() => setPeriod('range')} /> A period</label>
                  <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="clear-period" className="accent-red-600" checked={period === 'all'} onChange={() => setPeriod('all')} /> All time</label>
                </div>
                {period === 'range' && (
                  <div className="flex flex-wrap gap-3 mt-3">
                    <label className="text-sm text-gray-600">From
                      <input id="clear-from" type="date" className="form-input mt-1 block" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
                    </label>
                    <label className="text-sm text-gray-600">To
                      <input id="clear-to" type="date" className="form-input mt-1 block" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
                    </label>
                  </div>
                )}
              </fieldset>

              <button type="button" className="btn-danger mt-5" onClick={review} disabled={checking}>
                {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Review what will be cleared
              </button>
            </>
          )}
        </div>
      </div>

      <Modal open={!!preview} onClose={close} title="Clear this data?">
        {preview && (
          <div className="space-y-4">
            <div className="flex gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <p>These records will be <b>deleted for good</b>, with their entries in the accounts. This cannot be undone.</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">For {when}:</p>
              <ul className="mt-2 divide-y divide-gray-100 text-sm">
                {Object.entries(preview.counts).map(([k, n]) => (
                  <li key={k} className="flex justify-between py-1.5"><span className="text-gray-700">{label(k)}</span><span className="font-semibold text-gray-900">{n.toLocaleString()} records</span></li>
                ))}
              </ul>
            </div>

            {blocked ? (
              <p className="text-sm rounded-xl bg-amber-50 text-amber-800 p-3">
                This reaches into a closed accounting period ({preview.closed_periods.map(p => p.name).join(', ')}).
                Reopen it under Accounting first, or pick dates outside it.
              </p>
            ) : preview.total === 0 ? (
              <p className="text-sm text-gray-500">There is nothing to clear for these dates.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-100 p-3">
                  <p className="text-sm text-gray-600 flex-1 min-w-[180px]">Keep a copy first: the backup holds every record, in case you need one back.</p>
                  <button type="button" className="btn-secondary" onClick={onBackup} disabled={backingUp}>
                    {backingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download backup
                  </button>
                </div>
                <label className="block text-sm text-gray-700">
                  Type <b className="font-mono">{word}</b> to confirm
                  <input id="clear-confirm" className="form-input mt-1 w-full font-mono" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
                </label>
                <label className="block text-sm text-gray-700">
                  Your password
                  <input id="clear-password" type="password" className="form-input mt-1 w-full" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
                </label>
              </>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={close} disabled={clearing}>Cancel</button>
              {!blocked && preview.total > 0 && (
                <button type="button" onClick={clear} disabled={!ready || clearing}
                  className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2">
                  {clearing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Clear {preview.total.toLocaleString()} records
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
