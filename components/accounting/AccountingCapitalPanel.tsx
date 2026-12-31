'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, ArrowDownLeft, ArrowUpRight, PiggyBank, TrendingUp, Users, Wallet, CalendarClock, HandCoins, History } from 'lucide-react';
import { EmptyState, Modal, Spinner, StatCard, RowActions, toast } from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';

type ApiError = { response?: { data?: { message?: string } } };
const errMsg = (e: unknown, fallback: string) => (e as ApiError).response?.data?.message || fallback;

function fmt(n: number | string | undefined | null) {
  const v = parseFloat(String(n ?? 0));
  return `GH₵ ${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
/** Whole cedis for the summary cards, so large sums fit. */
const fmtShort = (n: number | undefined | null) => `GH₵ ${Math.round(Number(n || 0)).toLocaleString()}`;
const dateOnly = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const showDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const today = () => new Date().toISOString().slice(0, 10);

interface Option { value: string; label: string }
interface CapitalEntry {
  id: string; type: 'contribution' | 'withdrawal'; contributor_name: string; contributor_kind: string;
  amount: number; method: string; entry_date: string; reference?: string; notes?: string;
  status: 'posted' | 'voided'; void_reason?: string; created_by_name?: string;
}
interface Contributor { name: string; kind: string; put_in: number; taken_out: number; net: number; share_pct: number }
interface CapitalData {
  entries: CapitalEntry[];
  summary: { put_in: number; taken_out: number; net: number; by_contributor: Contributor[] };
  methods: Option[]; contributor_kinds: Option[];
}
interface Movement {
  id: string; type: 'return' | 'cash_out' | 'write_off'; amount: number; principal_part: number; gain_part: number;
  movement_date: string; method: string; notes?: string; status: 'posted' | 'voided'; void_reason?: string;
}
interface Position { outstanding: number; returns: number; gains: number; losses: number; received: number; profit: number; days_to_maturity: number | null }
interface Investment {
  id: string; name: string; kind: string; institution?: string; amount: number; method: string;
  invested_on: string; rate_pct?: number; maturity_date?: string; reference?: string; notes?: string;
  status: 'active' | 'closed' | 'voided'; void_reason?: string; movements: Movement[]; position: Position;
}
interface InvestmentData {
  investments: Investment[];
  summary: { active_count: number; outstanding: number; invested_total: number; returns: number; gains: number; losses: number; profit: number; maturing_soon: { id: string; name: string; days: number; outstanding: number }[] };
  methods: Option[]; kinds: Option[];
}

const FINANCE = ['accountant'];
const MOVEMENT_LABEL: Record<Movement['type'], string> = { return: 'Interest / dividend', cash_out: 'Cashed out', write_off: 'Loss written off' };

const emptyCapital = { type: 'contribution', contributor_name: '', contributor_kind: 'owner', amount: '', method: 'bank_transfer', entry_date: today(), reference: '', notes: '' };
const emptyInvestment = { name: '', kind: 'fixed_deposit', institution: '', amount: '', method: 'bank_transfer', invested_on: today(), rate_pct: '', maturity_date: '', reference: '', notes: '' };
const emptyMovement = { type: 'return', amount: '', movement_date: today(), method: 'bank_transfer', notes: '', close: false };

export default function AccountingCapitalPanel() {
  const { can } = useAuth();
  const mayAdd = can('accounting', 'create', FINANCE);
  const mayEdit = can('accounting', 'edit', FINANCE);
  const mayCancel = can('accounting', 'delete', FINANCE);

  const [tab, setTab] = useState<'capital' | 'investments'>('capital');
  const [cap, setCap] = useState<CapitalData | null>(null);
  const [inv, setInv] = useState<InvestmentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCancelled, setShowCancelled] = useState(false);

  const [capForm, setCapForm] = useState<typeof emptyCapital | null>(null);
  const [capEditing, setCapEditing] = useState<CapitalEntry | null>(null);
  const [invForm, setInvForm] = useState<typeof emptyInvestment | null>(null);
  const [invEditing, setInvEditing] = useState<Investment | null>(null);
  const [moveFor, setMoveFor] = useState<Investment | null>(null);
  const [moveForm, setMoveForm] = useState(emptyMovement);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [cancel, setCancel] = useState<{ title: string; what: string; path: string } | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchAll = () => Promise.all([api.get('/capital'), api.get('/investments')]);
  const load = useCallback(async () => {
    try {
      const [c, i] = await fetchAll();
      setCap(c.data.data);
      setInv(i.data.data);
    } catch (e) {
      toast.error(errMsg(e, 'Could not load capital and investments'));
    }
  }, []);
  useEffect(() => {
    let live = true;
    fetchAll()
      .then(([c, i]) => { if (live) { setCap(c.data.data); setInv(i.data.data); } })
      .catch((e) => toast.error(errMsg(e, 'Could not load capital and investments')))
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  // The history window reads the latest copy, so it stays in step after a change.
  const historyOf = useMemo(() => inv?.investments.find((i) => i.id === historyId) || null, [inv, historyId]);

  const methodLabel = useCallback((v: string) => cap?.methods.find((m) => m.value === v)?.label || v, [cap]);
  const kindLabel = useCallback((v: string) => inv?.kinds.find((k) => k.value === v)?.label || v, [inv]);
  const whoLabel = useCallback((v: string) => cap?.contributor_kinds.find((k) => k.value === v)?.label || v, [cap]);

  const entries = useMemo(() => (cap?.entries || []).filter((e) => showCancelled || e.status !== 'voided'), [cap, showCancelled]);
  const investments = useMemo(() => (inv?.investments || []).filter((i) => showCancelled || i.status !== 'voided'), [inv, showCancelled]);
  const cancelledCount = (cap?.entries || []).filter((e) => e.status === 'voided').length + (inv?.investments || []).filter((i) => i.status === 'voided').length;

  const run = async (fn: () => Promise<unknown>, done: string, close: () => void) => {
    setSaving(true); setError('');
    try {
      await fn();
      await load();
      close();
      toast.success(done);
    } catch (e) {
      setError(errMsg(e, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  // ── capital ──
  const openCapital = (e?: CapitalEntry) => {
    setError('');
    setCapEditing(e || null);
    setCapForm(e ? {
      type: e.type, contributor_name: e.contributor_name, contributor_kind: e.contributor_kind, amount: String(e.amount),
      method: e.method, entry_date: dateOnly(e.entry_date), reference: e.reference || '', notes: e.notes || '',
    } : { ...emptyCapital, entry_date: today() });
  };
  const saveCapital = () => {
    if (!capForm) return;
    run(
      () => (capEditing ? api.put(`/capital/${capEditing.id}`, capForm) : api.post('/capital', capForm)),
      capEditing ? 'Entry updated and the books adjusted' : 'Recorded and posted to the books',
      () => setCapForm(null),
    );
  };

  // ── investments ──
  const openInvestment = (i?: Investment) => {
    setError('');
    setInvEditing(i || null);
    setInvForm(i ? {
      name: i.name, kind: i.kind, institution: i.institution || '', amount: String(i.amount), method: i.method,
      invested_on: dateOnly(i.invested_on), rate_pct: i.rate_pct === undefined || i.rate_pct === null ? '' : String(i.rate_pct),
      maturity_date: dateOnly(i.maturity_date), reference: i.reference || '', notes: i.notes || '',
    } : { ...emptyInvestment, invested_on: today() });
  };
  const saveInvestment = () => {
    if (!invForm) return;
    run(
      () => (invEditing ? api.put(`/investments/${invEditing.id}`, invForm) : api.post('/investments', invForm)),
      invEditing ? 'Investment updated' : 'Investment recorded and posted to the books',
      () => setInvForm(null),
    );
  };
  const openMovement = (i: Investment) => {
    setError('');
    setMoveFor(i);
    setMoveForm({ ...emptyMovement, movement_date: today() });
  };
  const saveMovement = () => {
    if (!moveFor) return;
    run(() => api.post(`/investments/${moveFor.id}/movements`, moveForm), 'Recorded and posted to the books', () => setMoveFor(null));
  };

  const askCancel = (title: string, what: string, path: string) => { setError(''); setReason(''); setCancel({ title, what, path }); };
  const doCancel = () => {
    if (!cancel) return;
    run(() => api.post(cancel.path, { reason }), 'Cancelled and reversed in the books', () => setCancel(null));
  };

  // What the movement form will post, so the owner sees it before saving.
  const movePreview = useMemo(() => {
    if (!moveFor) return '';
    const amt = parseFloat(moveForm.amount) || 0;
    const out = moveFor.position.outstanding;
    if (!amt) return '';
    if (moveForm.type === 'return') return `${fmt(amt)} comes in as investment income. The ${fmt(out)} invested stays in place.`;
    if (moveForm.type === 'write_off') return amt > out ? `Only ${fmt(out)} is still invested.` : `${fmt(amt)} is recorded as a loss; ${fmt(out - amt)} stays invested.`;
    const principal = Math.min(amt, out); const gain = amt - principal; const left = out - principal;
    return [
      `${fmt(principal)} of the sum invested comes back`,
      gain > 0 ? `and ${fmt(gain)} is a gain` : '',
      left > 0 ? (moveForm.close ? `; the remaining ${fmt(left)} is recorded as a loss and the investment is closed.` : `; ${fmt(left)} stays invested.`) : '; the investment is closed.',
    ].filter(Boolean).join(' ').replace(' ;', ';');
  }, [moveFor, moveForm]);

  if (loading) return <div className="flex justify-center py-16"><Spinner /></div>;
  const cs = cap?.summary; const is = inv?.summary;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Capital put in" value={fmtShort(cs?.put_in)} icon={<ArrowDownLeft className="w-5 h-5 text-emerald-700" />} color="bg-emerald-50" />
        <StatCard label="Taken out (drawings)" value={fmtShort(cs?.taken_out)} icon={<ArrowUpRight className="w-5 h-5 text-amber-700" />} color="bg-amber-50" />
        <StatCard label="Currently invested" value={fmtShort(is?.outstanding)} icon={<PiggyBank className="w-5 h-5 text-[#0D3B6E]" />} color="bg-[#0D3B6E]/8" sub={`${is?.active_count || 0} active`} />
        <StatCard label="Earned from investments" value={fmtShort(is?.profit)} icon={<TrendingUp className="w-5 h-5 text-violet-700" />} color="bg-violet-50" sub="Returns and gains, less losses" />
      </div>

      {!!is?.maturing_soon?.length && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex gap-3">
          <CalendarClock className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            {is.maturing_soon.map((m) => (
              <div key={m.id}><strong>{m.name}</strong> {m.days < 0 ? `matured ${-m.days} days ago` : m.days === 0 ? 'matures today' : `matures in ${m.days} days`} ({fmt(m.outstanding)} invested).</div>
            ))}
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 pt-3">
          <div className="flex gap-1" role="tablist">
            {([['capital', 'Capital', Users], ['investments', 'Investments', Wallet]] as const).map(([k, label, Icon]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${tab === k ? 'border-[#0D3B6E] text-[#0D3B6E]' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
                <Icon className="w-4 h-4" />{label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 pb-2">
            {cancelledCount > 0 && (
              <label className="flex items-center gap-2 text-xs text-gray-500">
                <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
                Show cancelled
              </label>
            )}
            {mayAdd && tab === 'capital' && <button type="button" className="btn-primary text-sm" onClick={() => openCapital()}><Plus className="w-4 h-4" />Record capital</button>}
            {mayAdd && tab === 'investments' && <button type="button" className="btn-primary text-sm" onClick={() => openInvestment()}><Plus className="w-4 h-4" />Record investment</button>}
          </div>
        </div>

        {tab === 'capital' && (
          <>
            {!!cs?.by_contributor?.length && (
              <div className="px-4 py-4 border-b border-gray-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Who has put money in</h3>
                <div className="space-y-2.5">
                  {cs.by_contributor.map((c) => (
                    <div key={c.name} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[180px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-gray-900 truncate">{c.name}</div>
                        <div className="text-xs text-gray-400">{whoLabel(c.kind)}</div>
                      </div>
                      <div className="hidden sm:block h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
                        <div className="h-full rounded-full bg-[#0D3B6E]" style={{ width: `${Math.max(2, c.share_pct)}%` }} />
                      </div>
                      <div className="text-right text-sm tabular-nums">
                        <span className="font-semibold text-gray-900">{fmt(c.put_in)}</span>
                        <span className="text-gray-400"> · {c.share_pct}%</span>
                        {c.taken_out > 0 && <div className="text-xs text-amber-700">{fmt(c.taken_out)} taken out</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {!entries.length ? (
              <EmptyState message="No capital recorded yet"
                description="Record money the owners, partners or investors put into the business, and any they take out. It goes to equity on the balance sheet, never to sales."
                icon={<HandCoins />} action={mayAdd ? { label: 'Record capital', onClick: () => openCapital() } : undefined} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="table-header">
                    <tr>{['Date', 'Who', 'What', 'Amount', 'How', 'Reference', ''].map((h) => <th key={h || 'a'} className="px-4 py-3 text-left">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {entries.map((e) => {
                      const off = e.status === 'voided';
                      return (
                        <tr key={e.id} className={off ? 'text-gray-400' : 'hover:bg-gray-50/80'}>
                          <td className="px-4 py-3 whitespace-nowrap">{showDate(e.entry_date)}</td>
                          <td className="px-4 py-3">
                            <div className={`font-medium ${off ? 'line-through' : 'text-gray-900'}`}>{e.contributor_name}</div>
                            <div className="text-xs text-gray-400">{whoLabel(e.contributor_kind)}</div>
                          </td>
                          <td className="px-4 py-3">
                            {off ? <span className="text-xs">Cancelled: {e.void_reason}</span>
                              : e.type === 'contribution'
                                ? <span className="inline-flex items-center gap-1 text-emerald-700"><ArrowDownLeft className="w-3.5 h-3.5" />Put in</span>
                                : <span className="inline-flex items-center gap-1 text-amber-700"><ArrowUpRight className="w-3.5 h-3.5" />Taken out</span>}
                          </td>
                          <td className={`px-4 py-3 font-semibold tabular-nums whitespace-nowrap ${off ? 'line-through' : ''}`}>{fmt(e.amount)}</td>
                          <td className="px-4 py-3 text-gray-500">{methodLabel(e.method)}</td>
                          <td className="px-4 py-3 text-gray-500">{e.reference || '—'}</td>
                          <td className="px-4 py-3">
                            {!off && (
                              <RowActions label={`${e.contributor_name} ${fmt(e.amount)}`} deleteTitle="Cancel"
                                canEdit={mayEdit} canDelete={mayCancel}
                                onEdit={() => openCapital(e)}
                                onDelete={() => askCancel('Cancel this capital entry?', `${e.type === 'contribution' ? 'Capital from' : 'Money taken out by'} ${e.contributor_name}, ${fmt(e.amount)}`, `/capital/${e.id}/void`)} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'investments' && (
          !investments.length ? (
            <EmptyState message="No investments recorded yet"
              description="Record money the business puts into fixed deposits, treasury bills, shares or other investments, then the interest and cash-outs as they come back."
              icon={<PiggyBank />} action={mayAdd ? { label: 'Record investment', onClick: () => openInvestment() } : undefined} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="table-header">
                  <tr>{['Investment', 'Invested', 'Still invested', 'Earned', 'Matures', 'Status', ''].map((h) => <th key={h || 'a'} className="px-4 py-3 text-left">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {investments.map((i) => {
                    const off = i.status === 'voided';
                    const p = i.position;
                    return (
                      <tr key={i.id} className={off ? 'text-gray-400' : 'hover:bg-gray-50/80'}>
                        <td className="px-4 py-3">
                          <div className={`font-medium ${off ? 'line-through' : 'text-gray-900'}`}>{i.name}</div>
                          <div className="text-xs text-gray-400">{kindLabel(i.kind)}{i.institution ? ` · ${i.institution}` : ''}{i.rate_pct ? ` · ${i.rate_pct}%` : ''}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="tabular-nums font-semibold">{fmt(i.amount)}</div>
                          <div className="text-xs text-gray-400">{showDate(i.invested_on)}</div>
                        </td>
                        <td className="px-4 py-3 tabular-nums whitespace-nowrap">{off ? '—' : fmt(p.outstanding)}</td>
                        <td className={`px-4 py-3 tabular-nums whitespace-nowrap ${p.profit < 0 ? 'text-red-600' : p.profit > 0 ? 'text-emerald-700' : 'text-gray-500'}`}>{off ? '—' : fmt(p.profit)}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-500">{showDate(i.maturity_date)}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${i.status === 'active' ? 'bg-emerald-50 text-emerald-700' : i.status === 'closed' ? 'bg-gray-100 text-gray-600' : 'bg-red-50 text-red-600'}`}>
                            {i.status === 'active' ? 'Active' : i.status === 'closed' ? 'Closed' : 'Cancelled'}
                          </span>
                          {off && i.void_reason && <div className="text-xs mt-1">{i.void_reason}</div>}
                        </td>
                        <td className="px-4 py-3">
                          {!off && (
                            <RowActions label={i.name} deleteTitle="Cancel" canEdit={mayEdit} canDelete={mayCancel}
                              onEdit={() => openInvestment(i)}
                              onDelete={() => askCancel('Cancel this investment?', `${i.name}, ${fmt(i.amount)} invested on ${showDate(i.invested_on)}`, `/investments/${i.id}/void`)}>
                              {i.status === 'active' && mayAdd && (
                                <button type="button" onClick={() => openMovement(i)} className="text-xs font-medium text-[#0D3B6E] px-2 py-1 rounded-lg hover:bg-[#0D3B6E]/8 whitespace-nowrap" aria-label={`Record money back from ${i.name}`}>
                                  Money back
                                </button>
                              )}
                              <button type="button" onClick={() => setHistoryId(i.id)} title="History" aria-label={`History of ${i.name}`} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100">
                                <History className="w-4 h-4" />
                              </button>
                            </RowActions>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      <p className="text-xs text-gray-400">
        Capital goes to equity (Capital Contributed 3010, Investor Capital 3020, Owner&apos;s Drawings 3100) and investments to Investments (1310), so neither counts as sales or spending.
        Returns and gains post to Investment Income (4910) and losses to Investment Losses (5910). Changing or cancelling an entry reverses it in the books.
      </p>

      {/* capital form */}
      <Modal open={!!capForm} onClose={() => setCapForm(null)} title={capEditing ? 'Edit capital entry' : 'Record capital'}>
        {capForm && (
          <div className="space-y-3">
            {error && <div className="bg-red-50 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Money in or out">
              {([['contribution', 'Money put in', ArrowDownLeft], ['withdrawal', 'Money taken out', ArrowUpRight]] as const).map(([v, label, Icon]) => (
                <button key={v} type="button" role="radio" aria-checked={capForm.type === v} onClick={() => setCapForm({ ...capForm, type: v })}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium ${capForm.type === v ? 'border-[#0D3B6E] bg-[#0D3B6E]/8 text-[#0D3B6E]' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                  <Icon className="w-4 h-4" />{label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="form-label" htmlFor="cap-name">{capForm.type === 'withdrawal' ? 'Taken out by' : 'From'} *</label>
                <input id="cap-name" className="form-input" value={capForm.contributor_name} onChange={(e) => setCapForm({ ...capForm, contributor_name: e.target.value })} placeholder="e.g. Kofi Mensah" list="cap-people" />
                <datalist id="cap-people">{cs?.by_contributor.map((c) => <option key={c.name} value={c.name} />)}</datalist>
              </div>
              <div>
                <label className="form-label" htmlFor="cap-kind">They are</label>
                <select id="cap-kind" className="form-input" value={capForm.contributor_kind} onChange={(e) => setCapForm({ ...capForm, contributor_kind: e.target.value })}>
                  {cap?.contributor_kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label" htmlFor="cap-amount">Amount (GH₵) *</label>
                <input id="cap-amount" type="number" min="0" step="0.01" className="form-input" value={capForm.amount} onChange={(e) => setCapForm({ ...capForm, amount: e.target.value })} />
              </div>
              <div>
                <label className="form-label" htmlFor="cap-date">Date</label>
                <input id="cap-date" type="date" max={today()} className="form-input" value={capForm.entry_date} onChange={(e) => setCapForm({ ...capForm, entry_date: e.target.value })} />
              </div>
              <div>
                <label className="form-label" htmlFor="cap-method">How</label>
                <select id="cap-method" className="form-input" value={capForm.method} onChange={(e) => setCapForm({ ...capForm, method: e.target.value })}>
                  {cap?.methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label" htmlFor="cap-ref">Reference</label>
                <input id="cap-ref" className="form-input" value={capForm.reference} onChange={(e) => setCapForm({ ...capForm, reference: e.target.value })} placeholder="Bank slip, agreement no." />
              </div>
            </div>
            <div>
              <label className="form-label" htmlFor="cap-notes">Notes</label>
              <textarea id="cap-notes" rows={2} className="form-input" value={capForm.notes} onChange={(e) => setCapForm({ ...capForm, notes: e.target.value })} placeholder="Terms, share agreed, what it is for" />
            </div>
            <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
              {capForm.type === 'withdrawal'
                ? <>Posts <strong>Dr</strong> Owner&apos;s Drawings · <strong>Cr</strong> Cash &amp; Bank</>
                : <>Posts <strong>Dr</strong> Cash &amp; Bank · <strong>Cr</strong> {capForm.contributor_kind === 'investor' ? 'Investor Capital' : 'Capital Contributed'}</>}
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-3 justify-end pt-2">
              <button type="button" className="btn-secondary" onClick={() => setCapForm(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={saveCapital} disabled={saving}>{saving ? 'Saving…' : capEditing ? 'Save changes' : 'Record'}</button>
            </div>
          </div>
        )}
      </Modal>

      {/* investment form */}
      <Modal open={!!invForm} onClose={() => setInvForm(null)} title={invEditing ? 'Edit investment' : 'Record investment'} size="lg">
        {invForm && (
          <div className="space-y-3">
            {error && <div className="bg-red-50 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}
            {invEditing && invEditing.movements.some((m) => m.status === 'posted') && (
              <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Money has already come back from this investment, so its amount and date are fixed. You can still change the other details.</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="form-label" htmlFor="inv-name">Name *</label>
                <input id="inv-name" className="form-input" value={invForm.name} onChange={(e) => setInvForm({ ...invForm, name: e.target.value })} placeholder="e.g. GCB 1-year fixed deposit" />
              </div>
              <div>
                <label className="form-label" htmlFor="inv-kind">Type</label>
                <select id="inv-kind" className="form-input" value={invForm.kind} onChange={(e) => setInvForm({ ...invForm, kind: e.target.value })}>
                  {inv?.kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label" htmlFor="inv-inst">With (bank, broker, company)</label>
                <input id="inv-inst" className="form-input" value={invForm.institution} onChange={(e) => setInvForm({ ...invForm, institution: e.target.value })} />
              </div>
              <div>
                <label className="form-label" htmlFor="inv-amount">Amount invested (GH₵) *</label>
                <input id="inv-amount" type="number" min="0" step="0.01" className="form-input" value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} />
              </div>
              <div>
                <label className="form-label" htmlFor="inv-on">Date invested</label>
                <input id="inv-on" type="date" max={today()} className="form-input" value={invForm.invested_on} onChange={(e) => setInvForm({ ...invForm, invested_on: e.target.value })} />
              </div>
              <div>
                <label className="form-label" htmlFor="inv-rate">Rate (% a year)</label>
                <input id="inv-rate" type="number" min="0" step="0.01" className="form-input" value={invForm.rate_pct} onChange={(e) => setInvForm({ ...invForm, rate_pct: e.target.value })} placeholder="Optional" />
              </div>
              <div>
                <label className="form-label" htmlFor="inv-mat">Matures on</label>
                <input id="inv-mat" type="date" className="form-input" value={invForm.maturity_date} onChange={(e) => setInvForm({ ...invForm, maturity_date: e.target.value })} />
              </div>
              <div>
                <label className="form-label" htmlFor="inv-method">Paid by</label>
                <select id="inv-method" className="form-input" value={invForm.method} onChange={(e) => setInvForm({ ...invForm, method: e.target.value })}>
                  {inv?.methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label" htmlFor="inv-ref">Reference</label>
                <input id="inv-ref" className="form-input" value={invForm.reference} onChange={(e) => setInvForm({ ...invForm, reference: e.target.value })} placeholder="Certificate or account no." />
              </div>
            </div>
            <div>
              <label className="form-label" htmlFor="inv-notes">Notes</label>
              <textarea id="inv-notes" rows={2} className="form-input" value={invForm.notes} onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })} />
            </div>
            <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">Posts <strong>Dr</strong> Investments · <strong>Cr</strong> Cash &amp; Bank</p>
            <div className="flex flex-col-reverse sm:flex-row gap-3 justify-end pt-2">
              <button type="button" className="btn-secondary" onClick={() => setInvForm(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={saveInvestment} disabled={saving}>{saving ? 'Saving…' : invEditing ? 'Save changes' : 'Record'}</button>
            </div>
          </div>
        )}
      </Modal>

      {/* money back */}
      <Modal open={!!moveFor} onClose={() => setMoveFor(null)} title={moveFor ? `Money back from ${moveFor.name}` : ''}>
        {moveFor && (
          <div className="space-y-3">
            {error && <div className="bg-red-50 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}
            <p className="text-sm text-gray-600">Still invested: <strong className="tabular-nums">{fmt(moveFor.position.outstanding)}</strong></p>
            <div className="space-y-2" role="radiogroup" aria-label="What happened">
              {([
                ['return', 'Interest or dividend', 'The investment stays in place.'],
                ['cash_out', 'Cashed out', 'Money back from the sum invested; anything above it is a gain.'],
                ['write_off', 'Lost value', 'Part or all of it will not come back.'],
              ] as const).map(([v, label, hint]) => (
                <label key={v} className={`flex gap-3 rounded-xl border px-3 py-2.5 cursor-pointer ${moveForm.type === v ? 'border-[#0D3B6E] bg-[#0D3B6E]/5' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <input type="radio" name="move-type" className="mt-1" checked={moveForm.type === v} onChange={() => setMoveForm({ ...moveForm, type: v, close: false })} />
                  <span><span className="block text-sm font-medium text-gray-900">{label}</span><span className="block text-xs text-gray-500">{hint}</span></span>
                </label>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="form-label" htmlFor="mv-amount">Amount (GH₵) *</label>
                <input id="mv-amount" type="number" min="0" step="0.01" className="form-input" value={moveForm.amount} onChange={(e) => setMoveForm({ ...moveForm, amount: e.target.value })} />
              </div>
              <div>
                <label className="form-label" htmlFor="mv-date">Date</label>
                <input id="mv-date" type="date" max={today()} className="form-input" value={moveForm.movement_date} onChange={(e) => setMoveForm({ ...moveForm, movement_date: e.target.value })} />
              </div>
              {moveForm.type !== 'write_off' && (
                <div>
                  <label className="form-label" htmlFor="mv-method">Received by</label>
                  <select id="mv-method" className="form-input" value={moveForm.method} onChange={(e) => setMoveForm({ ...moveForm, method: e.target.value })}>
                    {inv?.methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="form-label" htmlFor="mv-notes">Notes</label>
                <input id="mv-notes" className="form-input" value={moveForm.notes} onChange={(e) => setMoveForm({ ...moveForm, notes: e.target.value })} />
              </div>
            </div>
            {moveForm.type === 'cash_out' && (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={moveForm.close} onChange={(e) => setMoveForm({ ...moveForm, close: e.target.checked })} />
                This closes the investment (any shortfall is a loss)
              </label>
            )}
            {movePreview && <p className="text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2">{movePreview}</p>}
            <div className="flex flex-col-reverse sm:flex-row gap-3 justify-end pt-2">
              <button type="button" className="btn-secondary" onClick={() => setMoveFor(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={saveMovement} disabled={saving}>{saving ? 'Saving…' : 'Record'}</button>
            </div>
          </div>
        )}
      </Modal>

      {/* history */}
      <Modal open={!!historyOf} onClose={() => setHistoryId(null)} title={historyOf ? historyOf.name : ''} size="lg">
        {historyOf && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              {[
                ['Invested', historyOf.amount], ['Still invested', historyOf.position.outstanding],
                ['Received back', historyOf.position.received], ['Earned', historyOf.position.profit],
              ].map(([label, v]) => (
                <div key={label as string} className="rounded-xl bg-gray-50 px-3 py-2">
                  <div className="text-xs text-gray-500">{label}</div>
                  <div className="font-semibold tabular-nums">{fmt(v as number)}</div>
                </div>
              ))}
            </div>
            <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
              <li className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <div><div className="font-medium">Invested</div><div className="text-xs text-gray-400">{showDate(historyOf.invested_on)} · {methodLabel(historyOf.method)}</div></div>
                <div className="tabular-nums font-semibold">{fmt(historyOf.amount)}</div>
              </li>
              {historyOf.movements.map((m) => {
                const off = m.status === 'voided';
                return (
                  <li key={m.id} className={`flex items-center justify-between gap-3 px-3 py-2.5 text-sm ${off ? 'text-gray-400' : ''}`}>
                    <div className="min-w-0">
                      <div className={`font-medium ${off ? 'line-through' : ''}`}>{MOVEMENT_LABEL[m.type]}</div>
                      <div className="text-xs text-gray-400">
                        {showDate(m.movement_date)}
                        {m.type === 'cash_out' && m.gain_part > 0 ? ` · ${fmt(m.gain_part)} gain` : ''}
                        {m.notes ? ` · ${m.notes}` : ''}
                        {off ? ` · Cancelled: ${m.void_reason}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`tabular-nums font-semibold ${m.type === 'write_off' && !off ? 'text-red-600' : ''}`}>{m.type === 'write_off' ? '−' : '+'}{fmt(m.amount)}</span>
                      {!off && historyOf.status !== 'voided' && (
                        <RowActions label={`${MOVEMENT_LABEL[m.type]} ${fmt(m.amount)}`} deleteTitle="Cancel" canDelete={mayCancel}
                          onDelete={() => askCancel('Cancel this entry?', `${MOVEMENT_LABEL[m.type]} of ${fmt(m.amount)} on ${historyOf.name}`, `/investments/${historyOf.id}/movements/${m.id}/void`)} />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Modal>

      {/* cancel with a reason */}
      <Modal open={!!cancel} onClose={() => setCancel(null)} title={cancel?.title || ''} size="sm" priority>
        {cancel && (
          <div className="space-y-3">
            {error && <div className="bg-red-50 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}
            <p className="text-sm text-gray-700">{cancel.what}.</p>
            <p className="text-xs text-gray-500">It stays on record marked cancelled, and its entry in the books is reversed.</p>
            <div>
              <label className="form-label" htmlFor="cancel-reason">Why? *</label>
              <input id="cancel-reason" className="form-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered twice" autoFocus />
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-3 justify-end pt-2">
              <button type="button" className="btn-secondary" onClick={() => setCancel(null)}>Keep it</button>
              <button type="button" className="btn-danger" onClick={doCancel} disabled={saving || !reason.trim()}>{saving ? 'Cancelling…' : 'Cancel entry'}</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
