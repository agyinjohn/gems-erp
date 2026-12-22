'use client';
import { useMemo, useRef, useState } from 'react';
import { Upload, Download, Loader2, CheckCircle2, AlertCircle, ArrowLeft, FileSpreadsheet } from 'lucide-react';
import api from '@/lib/api';
import { Modal, toast } from '@/components/ui';
import { errorText } from '@/lib/team';
import { readSheet, toCsv, downloadText, normalHeading, type Sheet } from '@/lib/spreadsheet';

export interface ImportField { key: string; label: string; required: boolean; aliases: string[]; example: string; help: string }
export interface ImportKind { key: string; label: string; hint: string; balances: boolean; together: boolean; fields: ImportField[] }
type Status = 'new' | 'update' | 'same' | 'error' | 'skip';
interface RowResult { row: number; status: Status; label: string; messages?: string[]; amount?: number }
interface Checked {
  results: RowResult[]; warnings: string[];
  summary: { new: number; update: number; same: number; error: number; skip: number; total?: number; debit?: number; credit?: number; equity_text?: string };
}
interface Done { created: number; updated: number; skipped: number; failed: { row: number; label: string; message: string }[] }

const STATUS: Record<Status, { label: string; tone: string }> = {
  new: { label: 'New', tone: 'bg-green-100 text-green-800' },
  update: { label: 'Update', tone: 'bg-blue-100 text-blue-800' },
  same: { label: 'No change', tone: 'bg-gray-100 text-gray-600' },
  error: { label: 'Problem', tone: 'bg-red-100 text-red-800' },
  skip: { label: 'Empty', tone: 'bg-gray-100 text-gray-500' },
};
const money = (n: number) => `GH₵ ${n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);

/** Match each field to the column whose heading means the same. */
function autoMatch(fields: ImportField[], headers: string[]): Record<string, number> {
  const taken = new Set<number>();
  const out: Record<string, number> = {};
  const norm = headers.map(normalHeading);
  for (const f of fields) {
    const names = [f.key.replace(/_/g, ' '), f.label, ...f.aliases].map(normalHeading);
    const at = norm.findIndex((h, i) => !taken.has(i) && names.includes(h));
    if (at >= 0) { out[f.key] = at; taken.add(at); }
  }
  return out;
}

/** Bring one kind of record in from a spreadsheet: choose the file, match columns, check, import. */
export default function ImportWizard({ kind, onClose, onDone }: { kind: ImportKind | null; onClose: () => void; onDone: () => void }) {
  const [step, setStep] = useState<'file' | 'match' | 'check' | 'done'>('file');
  const [fileName, setFileName] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [asOf, setAsOf] = useState(today());
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [done, setDone] = useState<Done | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const [shownFor, setShownFor] = useState<ImportKind | null>(null);
  if (kind !== shownFor) {
    setShownFor(kind);
    setStep('file'); setFileName(''); setSheet(null); setMap({}); setChecked(null); setDone(null); setFilter('all'); setAsOf(today());
  }

  const rows = useMemo(() => {
    if (!sheet || !kind) return [];
    return sheet.rows.map(cells => Object.fromEntries(kind.fields.filter(f => map[f.key] !== undefined).map(f => [f.key, cells[map[f.key]] ?? ''])));
  }, [sheet, kind, map]);

  if (!kind) return null;
  const missing = kind.fields.filter(f => f.required && map[f.key] === undefined);

  const template = () => {
    downloadText(`${kind.key}-template.csv`, toCsv([kind.fields.map(f => f.label), kind.fields.map(f => f.example)]));
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    try {
      const s = await readSheet(file);
      if (!s.rows.length) { toast.error('The file has headings but no rows under them.'); return; }
      setSheet(s); setFileName(file.name); setMap(autoMatch(kind.fields, s.headers)); setStep('match');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'The file could not be read.'); }
  };

  const body = () => ({ rows, ...(kind.balances ? { as_of: asOf } : {}), file_name: fileName });
  const check = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/imports/${kind.key}/check`, body(), { timeout: 5 * 60_000 });
      setChecked(r.data.data); setFilter(r.data.data.summary.error ? 'error' : 'all'); setStep('check');
    } catch (e) { toast.error(errorText(e, 'The rows could not be checked')); }
    finally { setBusy(false); }
  };
  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/imports/${kind.key}/run`, body(), { timeout: 10 * 60_000 });
      setDone(r.data.data); setStep('done'); onDone();
    } catch (e) { toast.error(errorText(e, 'The import did not run')); }
    finally { setBusy(false); }
  };
  const problems = () => {
    if (!checked || !sheet) return;
    const bad = checked.results.filter(r => r.status === 'error');
    downloadText(`${kind.key}-problems.csv`, toCsv([[...sheet.headers, 'Problem'], ...bad.map(r => [...sheet.rows[r.row - 2], (r.messages || []).join(' ')])]));
  };

  const s = checked?.summary;
  const toApply = s ? s.new + s.update : 0;
  const shown = checked?.results.filter(r => filter === 'all' ? r.status !== 'skip' : r.status === filter) || [];

  return (
    <Modal open={!!kind} onClose={onClose} title={`Import: ${kind.label}`} size="xl">
      {step === 'file' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">{kind.hint}</p>
          {kind.balances && (
            <div className="max-w-xs">
              <label className="form-label" htmlFor="imp-asof">Opening date</label>
              <input id="imp-asof" type="date" className="form-input" max={today()} value={asOf} onChange={e => setAsOf(e.target.value)} />
              <p className="text-xs text-gray-500 mt-1">The day your books on GEMS start. The balances are what was owed or held at the end of the day before.</p>
            </div>
          )}
          <div
            onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files[0]); }}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition-colors ${dragging ? 'border-[#0D3B6E] bg-blue-50' : 'border-gray-200'}`}>
            <FileSpreadsheet className="w-10 h-10 text-gray-300 mx-auto" />
            <p className="text-sm text-gray-600 mt-2">Drop an Excel (.xlsx) or CSV file here</p>
            <button className="btn-primary mt-3" onClick={() => input.current?.click()}><Upload className="w-4 h-4" />Choose file</button>
            <input ref={input} type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" aria-label="Spreadsheet file"
              onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <div className="text-sm text-gray-500 flex flex-wrap items-center gap-2">
            <span>Not sure how to lay it out?</span>
            <button className="text-[#0D3B6E] font-medium hover:underline inline-flex items-center gap-1" onClick={template}><Download className="w-4 h-4" />Download a template</button>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-gray-600 font-medium">Columns this import reads</summary>
            <ul className="mt-2 grid sm:grid-cols-2 gap-x-6 gap-y-1">
              {kind.fields.map(f => <li key={f.key}><span className="font-medium">{f.label}</span>{f.required && <span className="text-red-600"> *</span>}{f.help && <span className="text-gray-500"> · {f.help}</span>}</li>)}
            </ul>
          </details>
        </div>
      )}

      {step === 'match' && sheet && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600"><span className="font-medium">{fileName}</span>: {sheet.rows.length.toLocaleString()} rows. Check each field points at the right column.</p>
          <div className="border border-gray-100 rounded-xl divide-y divide-gray-50">
            {kind.fields.map(f => {
              const at = map[f.key];
              const sample = at === undefined ? [] : sheet.rows.slice(0, 3).map(r => r[at]).filter(Boolean);
              return (
                <div key={f.key} className="grid sm:grid-cols-[200px_220px_1fr] gap-2 items-center px-3 py-2 text-sm">
                  <label htmlFor={`map-${f.key}`} className="font-medium text-gray-800">{f.label}{f.required && <span className="text-red-600"> *</span>}</label>
                  <select id={`map-${f.key}`} className={`form-input ${f.required && at === undefined ? 'border-red-300' : ''}`} value={at ?? ''}
                    onChange={e => setMap(m => { const next = { ...m }; if (e.target.value === '') delete next[f.key]; else next[f.key] = Number(e.target.value); return next; })}>
                    <option value="">Not in my file</option>
                    {sheet.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                  </select>
                  <span className="text-xs text-gray-400 truncate">{sample.length ? sample.join(' · ') : ''}</span>
                </div>
              );
            })}
          </div>
          {missing.length > 0 && <p className="text-sm text-red-700">Choose a column for {missing.map(f => f.label).join(', ')}.</p>}
          <div className="flex justify-between gap-2">
            <button className="btn-secondary" onClick={() => setStep('file')}><ArrowLeft className="w-4 h-4" />Another file</button>
            <button className="btn-primary" disabled={!!missing.length || busy} onClick={check}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}Check the rows</button>
          </div>
        </div>
      )}

      {step === 'check' && checked && s && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {([['all', 'All', s.new + s.update + s.same + s.error], ['new', 'New', s.new], ['update', 'Updates', s.update], ['same', 'No change', s.same], ['error', 'Problems', s.error]] as const).map(([key, label, n]) => (
              <button key={key} onClick={() => setFilter(key)} disabled={!n && key !== 'all'}
                className={`px-3 py-1.5 rounded-full text-sm font-medium border disabled:opacity-40 ${filter === key ? 'bg-[#0D3B6E] text-white border-[#0D3B6E]' : 'border-gray-200 text-gray-700'}`}>{label} {n}</button>
            ))}
          </div>
          {s.total !== undefined && <p className="text-sm">Total of the new balances: <span className="font-semibold">{money(s.total)}</span></p>}
          {s.equity_text && <p className="text-sm">Debits {money(s.debit || 0)}, credits {money(s.credit || 0)}. {s.equity_text}</p>}
          {checked.warnings.map(w => <p key={w} className="text-sm bg-amber-50 text-amber-900 rounded-lg px-3 py-2 flex gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />{w}</p>)}
          <div className="border border-gray-100 rounded-xl max-h-[45vh] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white"><tr className="text-left text-xs text-gray-500 uppercase tracking-wide border-b border-gray-100">
                <th className="px-3 py-2 font-semibold w-14">Row</th><th className="px-3 py-2 font-semibold">Record</th><th className="px-3 py-2 font-semibold w-28">Result</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {shown.slice(0, 500).map(r => (
                  <tr key={r.row} className="align-top">
                    <td className="px-3 py-2 text-gray-400 tabular-nums">{r.row}</td>
                    <td className="px-3 py-2">
                      <p className="font-medium text-gray-900">{r.label}{r.amount !== undefined && <span className="font-normal text-gray-500"> · {money(r.amount)}</span>}</p>
                      {r.messages && r.messages.length > 0 && <p className={`text-xs ${r.status === 'error' ? 'text-red-700' : 'text-gray-500'}`}>{r.messages.join(' · ')}</p>}
                    </td>
                    <td className="px-3 py-2"><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS[r.status].tone}`}>{STATUS[r.status].label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length > 500 && <p className="text-xs text-gray-500 px-3 py-2">Showing the first 500 of {shown.length.toLocaleString()}.</p>}
          </div>
          {s.error > 0 && (
            <p className="text-sm text-gray-600">
              {kind.together ? 'Fix the rows with problems first: these go in together or not at all.' : `Rows with problems are left out. You can fix them and import them afterwards.`}{' '}
              <button className="text-[#0D3B6E] font-medium hover:underline" onClick={problems}>Download the rows with problems</button>
            </p>
          )}
          <div className="flex justify-between gap-2 flex-wrap">
            <button className="btn-secondary" onClick={() => setStep('match')}><ArrowLeft className="w-4 h-4" />Back to columns</button>
            <button className="btn-primary" disabled={busy || !toApply || (kind.together && s.error > 0)} onClick={run}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {toApply ? `Import ${s.new ? `${s.new} new` : ''}${s.new && s.update ? ' and ' : ''}${s.update ? `${s.update} update${s.update === 1 ? '' : 's'}` : ''}` : 'Nothing to import'}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && done && (
        <div className="space-y-4 text-center py-4">
          <CheckCircle2 className="w-12 h-12 text-green-600 mx-auto" />
          <p className="text-lg font-semibold text-gray-900">Imported</p>
          <p className="text-sm text-gray-600">{done.created} new, {done.updated} updated{done.skipped ? `, ${done.skipped} left out` : ''}.</p>
          {done.failed.length > 0 && (
            <div className="text-left text-sm bg-red-50 text-red-900 rounded-lg px-3 py-2">
              <p className="font-medium">{done.failed.length} could not be saved:</p>
              <ul className="list-disc pl-5">{done.failed.slice(0, 10).map(f => <li key={f.row}>Row {f.row}, {f.label}: {f.message}</li>)}</ul>
            </div>
          )}
          <button className="btn-primary" onClick={onClose}>Done</button>
        </div>
      )}
    </Modal>
  );
}
