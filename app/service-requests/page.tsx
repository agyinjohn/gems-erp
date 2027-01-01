'use client';
import { useCallback, useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import ShareServicesPage from '@/components/services/ShareServicesPage';
import { toast, Modal, ConfirmDialog } from '@/components/ui';
import RowActions from '@/components/ui/RowActions';
import {
  RefreshCw, FileText, ClipboardList, ExternalLink, Copy, Filter, Clock, Hammer, AlertTriangle,
} from 'lucide-react';

/**
 * The work queue: everything clients have asked the business to do.
 *
 * Requests arrive priced only where the list could price them, so the job here
 * is: look at what was sent, put a number on it, send it back. Work can't start
 * until the client has agreed — the server enforces that, and this reflects it.
 *
 * A job's stages come with the job rather than being listed here, because they
 * are not the same for every trade. The server knows a repair does not go on a
 * press; this page draws whatever steps it is given.
 */

interface Stage { key: string; label: string; client: string }
interface Item {
  _id?: string; product_name: string; quantity: number;
  unit_price: number; total: number; spec?: string;
}
interface Req {
  id: string; order_number: string; customer_name: string; customer_phone: string;
  customer_email?: string; items: Item[]; files: { name: string; url: string; size?: number }[];
  subtotal: number; total: number; notes?: string; quote_note?: string;
  quote_status: string | null; production_stage: string | null;
  service_type: string; stages: Stage[];
  payment_status: string; track_token?: string; createdAt: string;
  /** The internal job this became, once the client accepted the quote. */
  job_id?: string | null;
  job?: { id: string; code: string; title: string } | null;
}
interface TypeProfile { key: string; label: string; stages: Stage[] }

/**
 * Colour by what the stage means, not what it is called. A stage is either
 * waiting on us, moving, finished or off — and every trade has all four under
 * different names, so they are matched by position in the job's own list.
 */
const toneFor = (r: Req, stage: string) => {
  if (stage === 'awaiting_quote') return 'bg-amber-50 text-amber-700';
  if (stage === 'quoted') return 'bg-blue-50 text-blue-700';
  if (stage === 'cancelled') return 'bg-red-50 text-red-600';
  const steps = r.stages || [];
  const at = steps.findIndex(s => s.key === stage);
  if (at < 0) return 'bg-gray-100 text-gray-600';
  if (at === steps.length - 1) return 'bg-gray-100 text-gray-400';   // handed over
  if (at === steps.length - 2) return 'bg-green-50 text-green-700';  // ready
  return 'bg-[#0D3B6E]/10 text-[#0D3B6E]';                           // under way
};

const stageName = (r: Req, key: string | null) =>
  (r.stages || []).find(s => s.key === key)?.label || label(key || 'new');

const label = (s: string) => (s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const money = (n: number) => `GHS ${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ServiceRequestsPage() {
  const { user, tenant, can } = useAuth();
  const mayEdit = can('orders', 'edit', ['branch_manager', 'sales_staff']);
  const mayDelete = can('orders', 'delete', ['branch_manager']);
  const [editing, setEditing] = useState<Req | null>(null);
  const [editForm, setEditForm] = useState({ customer_name: '', customer_phone: '', customer_email: '', notes: '', specs: {} as Record<string, string> });
  const [removing, setRemoving] = useState<Req | null>(null);
  const [rows, setRows] = useState<Req[]>([]);
  const [profiles, setProfiles] = useState<TypeProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [openOnly, setOpenOnly] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get('/service-requests', {
        params: { ...(openOnly ? { open: 'true' } : {}), ...(typeFilter ? { type: typeFilter } : {}) },
      });
      setRows(r.data.data || []);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not load service requests');
    } finally {
      setLoading(false);
    }
  }, [openOnly, typeFilter]);

  useEffect(() => { load(); }, [load]);

  // The kinds of work this business takes on, for the filter. Only worth
  // showing once there is more than one.
  useEffect(() => {
    api.get('/service-requests/types')
      .then(r => setProfiles(r.data.data || []))
      .catch(() => { /* the filter is a convenience, not the page */ });
  }, []);

  const openRow = (r: Req) => {
    if (open === r.id) { setOpen(null); return; }
    setOpen(r.id);
    setDraft(Object.fromEntries(r.items.map(i => [String(i._id), String(i.unit_price || '')])));
    setNote(r.quote_note || '');
  };

  const sendQuote = async (r: Req) => {
    setBusy(true);
    try {
      await api.post(`/service-requests/${r.id}/quote`, {
        lines: r.items.map(i => ({ id: String(i._id), unit_price: parseFloat(draft[String(i._id)]) || 0 })),
        note,
      });
      toast.success(`Quote sent for ${r.order_number}`);
      setOpen(null);
      await load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not send the quote');
    } finally { setBusy(false); }
  };

  const openEdit = (r: Req) => {
    setEditing(r);
    setEditForm({
      customer_name: r.customer_name, customer_phone: r.customer_phone, customer_email: r.customer_email || '', notes: r.notes || '',
      specs: Object.fromEntries(r.items.map(i => [String(i._id), i.spec || ''])),
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await api.put(`/service-requests/${editing.id}`, {
        customer_name: editForm.customer_name, customer_phone: editForm.customer_phone,
        customer_email: editForm.customer_email, notes: editForm.notes,
        specs: Object.entries(editForm.specs).map(([id, spec]) => ({ id, spec })),
      });
      await load();
      setEditing(null);
      toast.success('Request updated');
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not save the request');
    } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!removing) return;
    try {
      const r = await api.delete(`/service-requests/${removing.id}`);
      if (open === removing.id) setOpen(null);
      await load();
      toast.success(r.data?.message || 'Request deleted');
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not delete the request');
    } finally { setRemoving(null); }
  };

  /** Deleting is for requests nobody has committed to yet. */
  const deletable = (r: Req) => r.payment_status !== 'paid' && !r.job_id && r.quote_status !== 'accepted';

  const moveTo = async (r: Req, stage: string) => {
    try {
      await api.patch(`/service-requests/${r.id}/stage`, { stage });
      await load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not update the stage');
    }
  };

  const copyLink = (r: Req) => {
    const link = `${window.location.origin}/track/${r.track_token}`;
    navigator.clipboard?.writeText(link);
    toast.success('Tracking link copied');
  };

  // "Under way" and "ready" are read off each job's own stage list rather than
  // a fixed set of names, so a repair in progress counts the same as a print
  // job on the press.
  const positionOf = (r: Req) => (r.stages || []).findIndex(s => s.key === r.production_stage);
  const awaiting = rows.filter(r => r.quote_status === 'awaiting_quote').length;
  const quoted = rows.filter(r => r.quote_status === 'quoted').length;
  const underWay = rows.filter(r => { const at = positionOf(r); return at >= 0 && at < (r.stages.length - 2); }).length;
  const ready = rows.filter(r => positionOf(r) === r.stages.length - 2).length;

  return (
    <AppLayout
      title="Service requests"
      subtitle="Work clients have asked for"
      allowedRoles={['platform_admin', 'business_owner', 'branch_manager', 'sales_staff']}
    >
      <div className="space-y-5">

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-500">Clients send requests from your services page. Share its link or QR code to get more.</p>
          <ShareServicesPage slug={tenant?.slug} businessName={tenant?.business_name} />
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            ['To price', awaiting, awaiting ? 'text-amber-700' : 'text-gray-900'],
            ['Awaiting the client', quoted, 'text-blue-700'],
            ['Under way', underWay, 'text-gray-900'],
            ['Ready', ready, ready ? 'text-green-600' : 'text-gray-900'],
          ].map(([l, v, tone]) => (
            <div key={l as string} className="card">
              <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold">{l as string}</p>
              <p className={`text-2xl font-extrabold mt-1 ${tone as string}`}>{v as number}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={openOnly ? 'btn-primary' : 'btn-secondary'} onClick={() => setOpenOnly(v => !v)}>
            <Filter className="w-4 h-4" /> {openOnly ? 'Open jobs' : 'Everything'}
          </button>
          {profiles.length > 1 && (
            <select className="form-input !py-1.5 !w-auto text-sm" value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}>
              <option value="">All kinds of work</option>
              {profiles.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          )}
          <button type="button" onClick={load} className="btn-secondary ml-auto" disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {loading && !rows.length ? (
          <div className="space-y-2">{[...Array(4)].map((_, i) => <div key={i} className="card animate-pulse h-24" />)}</div>
        ) : rows.length === 0 ? (
          <div className="card text-center py-16">
            <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <ClipboardList className="w-7 h-7 text-gray-300" />
            </div>
            <p className="font-semibold text-gray-700">Nothing waiting</p>
            <p className="text-sm text-gray-400 mt-1 max-w-sm mx-auto">
              Requests clients send from your services page land here.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {rows.map(r => {
              const isOpen = open === r.id;
              const draftTotal = r.items.reduce((s, i) => s + (parseFloat(draft[String(i._id)]) || 0) * i.quantity, 0);
              return (
                <div key={r.id} className="card !p-0 overflow-hidden">
                  <div className="flex items-start hover:bg-gray-50 transition-colors">
                  <button type="button" onClick={() => openRow(r)}
                    className="flex-1 min-w-0 text-left px-4 py-3">
                    <div className="flex items-start gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs text-gray-500">{r.order_number}</span>
                          <span className={`badge ${toneFor(r, r.production_stage || '')}`}>
                            {stageName(r, r.production_stage)}
                          </span>
                          {r.payment_status === 'paid' && <span className="badge bg-green-50 text-green-700">Paid</span>}
                        </div>
                        <p className="font-semibold text-gray-900 text-sm mt-0.5">{r.customer_name}</p>
                        <p className="text-xs text-gray-500">
                          {r.customer_phone} · {r.files.length} file{r.files.length === 1 ? '' : 's'} ·
                          {' '}{new Date(r.createdAt).toLocaleDateString()}
                        </p>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {r.items.map((i, n) => (
                            <span key={n} className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                              {i.quantity} × {i.product_name}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="font-bold text-gray-900">{r.total > 0 ? money(r.total) : '—'}</p>
                        {r.quote_status === 'awaiting_quote' && <p className="text-xs text-amber-700">needs a price</p>}
                      </div>
                    </div>
                  </button>
                  <div className="pr-3 pt-3">
                    <RowActions label={r.order_number} canEdit={mayEdit} canDelete={mayDelete && deletable(r)}
                      onEdit={() => openEdit(r)} onDelete={() => setRemoving(r)} />
                  </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-gray-100 px-4 py-4 bg-gray-50/60 space-y-4">
                      {/* Whatever they sent in, if anything. Not every kind of
                          work has something to attach. */}
                      {r.files.length > 0 && (
                      <div>
                        <p className="form-label">Files</p>
                        <ul className="space-y-1.5">
                          {r.files.map((f, i) => (
                            <li key={i}>
                              <a href={f.url} target="_blank" rel="noreferrer"
                                className="flex items-center gap-3 bg-white rounded-xl px-4 py-2.5 ring-1 ring-gray-100 hover:ring-gray-200">
                                <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                <span className="text-sm text-gray-800 truncate flex-1">{f.name}</span>
                                <ExternalLink className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                      )}

                      {r.notes && (
                        <div>
                          <p className="form-label">What they said</p>
                          <p className="text-sm text-gray-700 bg-white rounded-xl px-4 py-2.5 ring-1 ring-gray-100">{r.notes}</p>
                        </div>
                      )}

                      {/* Pricing */}
                      {r.quote_status !== 'accepted' && (
                        <div>
                          <p className="form-label">Price the job</p>
                          <div className="space-y-2">
                            {r.items.map(i => (
                              <div key={String(i._id)} className="grid grid-cols-[1fr_110px] gap-2 items-center">
                                <div className="min-w-0">
                                  <p className="text-sm text-gray-800 truncate">{i.quantity} × {i.product_name}</p>
                                  {i.spec && <p className="text-xs text-gray-500 truncate">{i.spec}</p>}
                                </div>
                                <input type="number" min={0} step="0.01" className="form-input !py-1.5 text-sm"
                                  placeholder="unit price"
                                  value={draft[String(i._id)] ?? ''}
                                  onChange={e => setDraft(d => ({ ...d, [String(i._id)]: e.target.value }))} />
                              </div>
                            ))}
                          </div>
                          <input className="form-input mt-2" placeholder="A note for the client (optional)"
                            value={note} onChange={e => setNote(e.target.value)} />
                          <div className="flex flex-wrap items-center gap-3 mt-3">
                            <button type="button" className="btn-primary !py-1.5 text-xs" disabled={busy || draftTotal <= 0}
                              onClick={() => sendQuote(r)}>
                              {busy ? 'Sending…' : r.quote_status === 'quoted' ? 'Re-send quote' : 'Send quote'}
                            </button>
                            <span className="text-sm font-semibold text-gray-900">{money(draftTotal)}</span>
                            {r.quote_status === 'quoted' && (
                              <span className="text-xs text-blue-700 inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" /> waiting on the client
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Shop floor */}
                      <div>
                        <p className="form-label">Stage</p>
                        {r.quote_status !== 'accepted' ? (
                          <p className="text-xs text-gray-500">
                            The client hasn&apos;t accepted the quote yet, so the job can&apos;t be started.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {(r.stages || []).map(s => (
                              <button key={s.key} type="button" onClick={() => moveTo(r, s.key)}
                                className={`text-xs px-3 py-1.5 rounded-full transition-colors ${
                                  r.production_stage === s.key
                                    ? 'bg-[#0D3B6E] text-white font-semibold'
                                    : 'bg-white ring-1 ring-gray-200 text-gray-600 hover:ring-gray-300'
                                }`}>{s.label}</button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {r.track_token && (
                          <button type="button" onClick={() => copyLink(r)} className="btn-ghost text-xs">
                            <Copy className="w-3.5 h-3.5" /> Copy the client&apos;s tracking link
                          </button>
                        )}
                        {/* Accepting raises the job automatically. Saying so —
                            and linking to it — is what stops somebody creating
                            a second one for the same work. */}
                        {r.job ? (
                          <span className="text-xs text-gray-500 inline-flex items-center gap-1.5">
                            <Hammer className="w-3.5 h-3.5 text-gray-400" />
                            Raised as <span className="font-mono text-gray-700">{r.job.code}</span>
                          </span>
                        ) : r.quote_status === 'accepted' ? (
                          <span className="text-xs text-amber-700 inline-flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" /> No job was raised for this
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit request ${editing?.order_number || ''}`} size="lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label" htmlFor="sr-name">Client name *</label><input id="sr-name" className="form-input" value={editForm.customer_name} onChange={e => setEditForm({ ...editForm, customer_name: e.target.value })} /></div>
          <div><label className="form-label" htmlFor="sr-phone">Phone *</label><input id="sr-phone" className="form-input" inputMode="tel" value={editForm.customer_phone} onChange={e => setEditForm({ ...editForm, customer_phone: e.target.value })} /></div>
          <div><label className="form-label" htmlFor="sr-email">Email</label><input id="sr-email" type="email" className="form-input" value={editForm.customer_email} onChange={e => setEditForm({ ...editForm, customer_email: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="form-label" htmlFor="sr-notes">Notes</label><textarea id="sr-notes" rows={3} className="form-input" value={editForm.notes} onChange={e => setEditForm({ ...editForm, notes: e.target.value })} /></div>
        </div>
        {editing && editing.items.length > 0 && (
          <div className="mt-4 space-y-3">
            <p className="form-label">Details for each service</p>
            {editing.items.map(i => (
              <div key={String(i._id)}>
                <label className="text-xs text-gray-600" htmlFor={`sr-spec-${i._id}`}>{i.quantity} × {i.product_name}</label>
                <input id={`sr-spec-${i._id}`} className="form-input" value={editForm.specs[String(i._id)] || ''}
                  onChange={e => setEditForm({ ...editForm, specs: { ...editForm.specs, [String(i._id)]: e.target.value } })} />
              </div>
            ))}
            <p className="text-xs text-gray-500">Prices are set in the quote, so the client always sees what they agree to.</p>
          </div>
        )}
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
          <button type="button" className="btn-primary" onClick={saveEdit} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </Modal>

      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} danger confirmLabel="Delete"
        title={`Delete ${removing?.order_number || 'this request'}?`}
        message={`The request from ${removing?.customer_name || 'this client'} is removed for good, with its tracking link. Use this for tests, duplicates and spam; to turn down real work, move it to Cancelled.`} />
    </AppLayout>
  );
}
