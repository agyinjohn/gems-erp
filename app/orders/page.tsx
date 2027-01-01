'use client';
import { useEffect, useRef, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Modal, EmptyState, Spinner, toast, ConfirmDialog } from '@/components/ui';
import { Plus, Search, Eye, ListChecks, X, FileText, ShoppingCart, BarChart2, Trash2, ExternalLink } from 'lucide-react';
import RowActions from '@/components/ui/RowActions';
import { useAuth } from '@/lib/auth';
import api, { apiCache } from '@/lib/api';
import Link from 'next/link';

interface SaleLine { product_id: string; quantity: number; custom?: boolean; description?: string; unit_price?: string }
interface SaleForm { customer_name: string; customer_email: string; customer_phone: string; delivery_address: string; payment_status: string; payment_method: string; sale_date: string; items: SaleLine[] }
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const emptySale = (): SaleForm => ({ customer_name: '', customer_email: '', customer_phone: '', delivery_address: '', payment_status: 'paid', payment_method: 'cash', sale_date: todayStr(), items: [{ product_id: '', quantity: 1 }] });
import InvoiceModal from '@/components/InvoiceModal';
import ResponsiveTable from '@/components/ui/ResponsiveTable';

const CedisIcon = ({ className }: { className?: string }) => (
  <span className={`font-bold leading-none flex items-center justify-center ${className}`} style={{ fontFamily: 'serif' }}>₵</span>
);

const SOURCE_OPTIONS = [
  { value: '', label: 'All sources' },
  { value: 'storefront', label: 'Storefront' },
  { value: 'internal', label: 'Internal' },
  { value: 'pos', label: 'POS' },
  { value: 'service_request', label: 'Service requests' },
];

const PAGE_SIZE = 100;
type OrdersMeta = { page: number; limit: number; total: number; total_value: number; has_more: boolean };

const STATUS_OPTIONS = ['pending', 'in_progress', 'processing', 'shipped', 'delivered', 'completed', 'cancelled'];

type OrderRow = {
  id?: string; _id?: string; order_number: string; source?: string; status?: string; payment_status?: string;
  customer_name?: string; customer_email?: string; customer_phone?: string; delivery_address?: string;
  total?: number; refund_amount?: number; items?: { product_id: string | null; product_name?: string; unit_price?: number; quantity: number }[];
};
type ProductOpt = { id: string; name: string; price: number };
type EditLine = { product_id: string; quantity: number; custom?: boolean; description?: string; unit_price?: string };
type EditForm = { customer_name: string; customer_email: string; customer_phone: string; delivery_address: string; items: EditLine[] | null };
const errText = (e: unknown, fallback: string) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export default function OrdersPage() {
  const { can } = useAuth();
  const mayEdit = can('orders', 'edit', ['sales_staff', 'branch_manager']);
  const mayVoid = can('orders', 'delete', ['branch_manager']);
  const [editing, setEditing] = useState<OrderRow | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ customer_name: '', customer_email: '', customer_phone: '', delivery_address: '', items: null });
  const [voiding, setVoiding] = useState<OrderRow | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [orders, setOrders]         = useState<any[]>(() => apiCache.get('/orders')?.data || []);
  // What the server says about everything that matches, not just the page here.
  const [meta, setMeta]             = useState<OrdersMeta | null>(() => apiCache.get('/orders')?.meta || null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [products, setProducts]     = useState<any[]>(() => apiCache.get('/products?is_active=true') || []);
  const [loading, setLoading]       = useState(() => !apiCache.get('/orders'));
  const [search, setSearch]         = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSource, setFilterSource] = useState('');
  const [dateFrom, setDateFrom]     = useState('');
  const [dateTo, setDateTo]         = useState('');
  const [modal, setModal]           = useState<'add'|'view'|'status'|'invoice'|null>(null);
  const [selected, setSelected]     = useState<any>(null);
  const [saving, setSaving]         = useState(false);
  const [error, setError]           = useState('');
  const [newStatus, setNewStatus]   = useState('');
  const [invoiceData, setInvoiceData] = useState<{ order: any; business: any } | null>(null);
  const [payModal, setPayModal] = useState<any>(null);
  const [payMethod, setPayMethod] = useState('cash');
  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false);
  const [form, setForm]             = useState<SaleForm>(emptySale());

  // Filters change faster than answers arrive; only the latest one may land.
  const requestSeq = useRef(0);

  const params = (page: number) => {
    const p: Record<string, string> = { page: String(page), limit: String(PAGE_SIZE) };
    if (filterStatus) p.status = filterStatus;
    if (filterSource) p.source = filterSource;
    if (dateFrom)     p.from   = dateFrom;
    if (dateTo)       p.to     = dateTo;
    if (search.trim()) p.search = search.trim();
    return p;
  };
  const unfiltered = !filterStatus && !filterSource && !dateFrom && !dateTo && !search.trim();

  const load = async (silent = false) => {
    const seq = ++requestSeq.current;
    if (!silent && !apiCache.get('/orders')) setLoading(true);
    try {
      const o = await api.get('/orders', { params: params(1) });
      if (seq !== requestSeq.current) return;
      setOrders(o.data.data);
      setMeta(o.data.meta || null);
      if (unfiltered) apiCache.set('/orders', { data: o.data.data, meta: o.data.meta });
    } catch (e: any) {
      if (seq === requestSeq.current) toast.error(e.response?.data?.message || 'Could not load orders');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  const loadMore = async () => {
    if (!meta?.has_more || loadingMore) return;
    const seq = requestSeq.current;
    setLoadingMore(true);
    try {
      const o = await api.get('/orders', { params: params(meta.page + 1) });
      if (seq !== requestSeq.current) return;
      setOrders(prev => [...prev, ...o.data.data]);
      setMeta(o.data.meta || null);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not load more orders');
    } finally {
      setLoadingMore(false);
    }
  };

  // Products only feed the new-order form, so they are fetched once rather
  // than with every search.
  useEffect(() => {
    api.get('/products?is_active=true')
      .then(p => { setProducts(p.data.data); apiCache.set('/products?is_active=true', p.data.data); })
      .catch(() => {});
  }, []);

  // One load per change. Typing waits for a pause; a filter or the first
  // visit goes at once. (Two effects used to fire together on opening.)
  const firstLoad = useRef(true);
  const lastSearch = useRef(search);
  useEffect(() => {
    const typed = lastSearch.current !== search;
    lastSearch.current = search;
    const wait = firstLoad.current || !typed ? 0 : 300;
    firstLoad.current = false;
    const t = setTimeout(() => load(), wait);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStatus, filterSource, dateFrom, dateTo, search]);

  const filtered = orders;

  const clearFilters = () => {
    setSearch('');
    setFilterStatus('');
    setFilterSource('');
    setDateFrom('');
    setDateTo('');
  };
  const hasFilters = search || filterStatus || filterSource || dateFrom || dateTo;

  const openNewOrder = () => {
    setForm(emptySale());
    setError('');
    setModal('add');
  };

  const openInvoice = async (o: any) => {
    try {
      const r = await api.get(`/orders/${o._id || o.id}/invoice`);
      setInvoiceData(r.data.data);
      setModal('invoice');
    } catch { toast.error('Could not load invoice'); }
  };

  const openView = async (o: any) => {
    try {
      const r = await api.get(`/orders/${o._id || o.id}`);
      setSelected(r.data.data); setModal('view');
    } catch { toast.error('Could not load order details'); }
  };

  const openStatus = (o: any) => { setSelected(o); setNewStatus(o.status); setModal('status'); };

  const addItem    = () => setForm({ ...form, items: [...form.items, { product_id:'', quantity:1 }] });
  const addOther   = () => setForm({ ...form, items: [...form.items, { product_id:'', quantity:1, custom: true, description: '', unit_price: '' }] });
  const removeItem = (i: number) => setForm({ ...form, items: form.items.filter((_,idx) => idx !== i) });
  const updateItem = (i: number, key: string, val: any) => {
    const items = [...form.items]; items[i] = { ...items[i], [key]: val }; setForm({ ...form, items });
  };
  const getTotal = () => form.items.reduce((sum, item) => {
    if (item.custom) return sum + (Number(item.unit_price) || 0) * (item.quantity || 0);
    const p = products.find((pr:any) => pr.id == item.product_id);
    return sum + (p ? p.price * item.quantity : 0);
  }, 0);

  const createOrder = async () => {
    setSaving(true); setError('');
    try {
      const items = form.items
        .filter(i => (i.custom ? i.description?.trim() : i.product_id))
        .map(i => (i.custom ? { description: i.description?.trim(), unit_price: Number(i.unit_price), quantity: i.quantity } : { product_id: i.product_id, quantity: i.quantity }));
      if (!items.length) { toast.error('Add at least one item.'); return; }
      const { items: _drop, ...rest } = form; void _drop;
      await api.post('/orders', { ...rest, customer_name: form.customer_name.trim() || 'Walk-in customer', items });
      toast.success('Sale recorded'); setModal(null); load();
    } catch(e:any) { toast.error(e.response?.data?.message || 'Could not record the sale'); }
    finally { setSaving(false); }
  };

  const updateStatus = async () => {
    setSaving(true);
    try {
      await api.patch(`/orders/${selected.id}/status`, { status: newStatus });
      toast.success('Status updated');
      setModal(null);
      setStatusConfirmOpen(false);
      load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const markOrderPaid = async () => {
    if (!payModal) return;
    setSaving(true);
    try {
      await api.patch(`/orders/${payModal.id}/pay`, { payment_method: payMethod });
      toast.success('Order marked as paid');
      setPayModal(null);
      load();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed');
    } finally {
      setSaving(false);
    }
  };

  const itemsEditable = (o: OrderRow | null) => !!o && o.source === 'internal' && o.payment_status === 'pending' && o.status === 'pending';

  const openEdit = (o: OrderRow) => {
    setEditing(o);
    setEditForm({
      customer_name: o.customer_name || '', customer_email: o.customer_email || '',
      customer_phone: o.customer_phone || '', delivery_address: o.delivery_address || '',
      items: itemsEditable(o) ? (o.items || []).map(i => (i.product_id ? { product_id: String(i.product_id), quantity: i.quantity } : { product_id: '', quantity: i.quantity, custom: true, description: i.product_name || '', unit_price: String(i.unit_price ?? '') })) : null,
    });
  };

  const saveEdit = async () => {
    if (!editForm.customer_name.trim()) { toast.error('Customer name is required'); return; }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        customer_name: editForm.customer_name, customer_email: editForm.customer_email,
        customer_phone: editForm.customer_phone, delivery_address: editForm.delivery_address,
      };
      if (editForm.items) body.items = editForm.items.filter(i => (i.custom ? i.description?.trim() : i.product_id) && i.quantity > 0).map(i => (i.custom ? { description: i.description?.trim(), unit_price: Number(i.unit_price), quantity: i.quantity } : { product_id: i.product_id, quantity: i.quantity }));
      await api.put(`/orders/${editing?.id || editing?._id}`, body);
      await load(true);
      setEditing(null);
      toast.success('Order updated');
    } catch (e) { toast.error(errText(e, 'Could not update the order')); }
    finally { setSaving(false); }
  };

  const confirmVoid = async () => {
    if (!voidReason.trim()) { toast.error('Say why the order is being voided'); return; }
    setSaving(true);
    try {
      const r = await api.post(`/orders/${voiding?.id || voiding?._id}/void`, { reason: voidReason.trim() });
      await load(true);
      setVoiding(null); setVoidReason('');
      toast.success(r.data?.message || 'Order voided');
    } catch (e) { toast.error(errText(e, 'Could not void the order')); }
    finally { setSaving(false); }
  };

  const editTotal = (editForm.items || []).reduce((sum, i) => {
    if (i.custom) return sum + (Number(i.unit_price) || 0) * i.quantity;
    const p = (products as ProductOpt[]).find(pr => String(pr.id) === String(i.product_id));
    return sum + (p ? p.price * i.quantity : 0);
  }, 0);

  const sourceLabel: Record<string,string> = { storefront: 'Storefront', internal: 'Internal', pos: 'POS', service_request: 'Service request' };

  return (
    <AppLayout title="Sales & Orders" subtitle="Manage customer orders and track payments" allowedRoles={['business_owner','branch_manager','sales_staff']}>

      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="form-input pl-9 w-full"
            placeholder="Search order # or customer…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="form-input w-32 shrink-0"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          title="Filter by status"
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <select
          className="form-input w-32 shrink-0"
          value={filterSource}
          onChange={(e) => setFilterSource(e.target.value)}
          title="Filter by source"
          aria-label="Filter by source"
        >
          {SOURCE_OPTIONS.map((s) => (
            <option key={s.value || 'all'} value={s.value}>{s.label}</option>
          ))}
        </select>
        <input
          type="date"
          className="form-input w-36 shrink-0"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          title="From date"
          aria-label="From date"
        />
        <input
          type="date"
          className="form-input w-36 shrink-0"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          title="To date"
          aria-label="To date"
        />
        {hasFilters && (
          <button type="button" className="btn-secondary shrink-0 p-2" onClick={clearFilters} title="Clear filters" aria-label="Clear filters">
            <X className="w-4 h-4" />
          </button>
        )}
        <button type="button" className="btn-primary shrink-0 p-2" onClick={openNewOrder} title="Record sale" aria-label="Record sale">
          <Plus className="w-4 h-4" />
        </button>
        <Link href="/daily-sales" className="btn-secondary shrink-0 flex items-center gap-1.5 text-xs py-2 px-3" title="Daily Sales Report">
          <BarChart2 className="w-4 h-4" />
          <span className="hidden sm:inline">Daily Report</span>
        </Link>
      </div>

      <div className="card p-0 overflow-hidden">
        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState
            message={orders.length === 0 ? 'No orders yet' : 'No orders match your filters'}
            icon={<ShoppingCart className="w-8 h-8 text-gray-300" />}
          />
        ) : (
          <>
            <ResponsiveTable
              headers={['Order #', 'Customer', 'Source', 'Total', 'Payment', 'Method', 'Status', 'Date', '']}
              data={filtered}
              renderRow={(o) => ([
                <span className="font-mono text-xs font-medium text-[#0D3B6E]">{o.order_number}</span>,
                <div>
                  <div className="font-medium text-gray-900">{o.customer_name}</div>
                  <div className="text-xs text-gray-400">{o.customer_email || '—'}</div>
                </div>,
                <span className="text-xs text-gray-600">
                  {sourceLabel[o.source] || o.source || '—'}
                </span>,
                <span className="font-semibold">GH₵ {parseFloat(o.total).toFixed(2)}</span>,
                <span className="text-xs text-gray-600 capitalize">{o.payment_status ? o.payment_status.replace(/_/g, ' ') : '—'}</span>,
                <span className="text-xs text-gray-600 capitalize">{o.payment_method ? o.payment_method.replace(/_/g, ' ') : '—'}</span>,
                o.status === 'cancelled' && o.void_reason
                  ? <span className="text-xs font-medium text-red-700" title={`Voided: ${o.void_reason}`}>Void</span>
                  : <span className="text-xs text-gray-600 capitalize">{o.status || '—'}</span>,
                <span className="text-gray-500 text-xs whitespace-nowrap">{new Date(o.created_at || o.createdAt).toLocaleDateString('en-GH', { day: '2-digit', month: 'short', year: 'numeric' })}</span>,
                <div className="flex gap-1">
                  <button type="button" onClick={() => openInvoice(o)} className="p-1.5 hover:bg-[#0D3B6E]/8 rounded text-[#0D3B6E]" title="View invoice">
                    <FileText className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => openView(o)} className="p-1.5 hover:bg-[#0D3B6E]/8 rounded text-[#0D3B6E]" title="View order">
                    <Eye className="w-4 h-4" />
                  </button>
                  {o.status !== 'cancelled' && o.source !== 'service_request' && (
                    <button type="button" onClick={() => openStatus(o)} className="p-1.5 hover:bg-[#0D3B6E]/8 rounded text-[#0D3B6E]" title="Update status" aria-label={`Update status of ${o.order_number}`}>
                      <ListChecks className="w-4 h-4" />
                    </button>
                  )}
                  {o.payment_status === 'pending' && o.source === 'internal' && (
                    <button
                      type="button"
                      title="Mark as paid"
                      onClick={() => { setPayModal(o); setPayMethod('cash'); }}
                      className="p-1.5 hover:bg-[#0D3B6E]/8 rounded text-[#0D3B6E]"
                    >
                      <CedisIcon className="w-4 h-4 text-sm" />
                    </button>
                  )}
                  {o.source === 'service_request' ? (
                    <Link href="/service-requests" className="p-1.5 hover:bg-[#0D3B6E]/8 rounded text-[#0D3B6E]" title="Manage in Service requests" aria-label={`Manage ${o.order_number} in Service requests`}>
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                  ) : o.status !== 'cancelled' && (
                    <RowActions label={o.order_number} canEdit={mayEdit} canDelete={mayVoid} deleteTitle="Void"
                      onEdit={() => openEdit(o)} onDelete={() => { setVoiding(o); setVoidReason(''); }} />
                  )}
                </div>
              ])}
            />
            <div className="px-3 sm:px-4 py-3 border-t border-gray-100 bg-gray-50 text-xs text-gray-500">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {meta && meta.total > filtered.length
                    ? <>Showing {filtered.length} of {meta.total} orders</>
                    : <>{filtered.length} order{filtered.length !== 1 ? 's' : ''}</>}
                  {' · '}Total: <strong className="text-gray-800">GH₵ {(meta ? meta.total_value : filtered.reduce((s, o) => s + (o.status === 'cancelled' ? 0 : parseFloat(o.total || 0) - (o.refund_amount || 0)), 0)).toFixed(2)}</strong>
                </span>
                {meta?.has_more && (
                  <button type="button" className="btn-secondary text-xs" onClick={loadMore} disabled={loadingMore}>
                    {loadingMore ? 'Loading…' : `Load ${Math.min(PAGE_SIZE, meta.total - filtered.length)} more`}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Edit order */}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit order ${editing?.order_number || ''}`} size="lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label" htmlFor="eo-name">Customer name *</label><input id="eo-name" className="form-input" value={editForm.customer_name} onChange={e => setEditForm({ ...editForm, customer_name: e.target.value })} /></div>
          <div><label className="form-label" htmlFor="eo-email">Email</label><input id="eo-email" type="email" className="form-input" value={editForm.customer_email} onChange={e => setEditForm({ ...editForm, customer_email: e.target.value })} /></div>
          <div><label className="form-label" htmlFor="eo-phone">Phone</label><input id="eo-phone" className="form-input" value={editForm.customer_phone} onChange={e => setEditForm({ ...editForm, customer_phone: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="form-label" htmlFor="eo-addr">Delivery address</label><input id="eo-addr" className="form-input" value={editForm.delivery_address} onChange={e => setEditForm({ ...editForm, delivery_address: e.target.value })} /></div>
        </div>
        {editForm.items ? (
          <div className="mt-5">
            <p className="form-label">Items</p>
            <div className="space-y-2">
              {editForm.items.map((it, idx) => (
                <div key={idx} className="flex gap-2">
                  {it.custom ? (
                    <>
                      <input aria-label={`Item ${idx + 1}`} placeholder="What was sold" className="form-input flex-1" value={it.description || ''}
                        onChange={e => setEditForm(f => ({ ...f, items: (f.items || []).map((x, n) => n === idx ? { ...x, description: e.target.value } : x) }))} />
                      <input aria-label={`Price of item ${idx + 1}`} placeholder="Price" inputMode="decimal" className="form-input w-28" value={it.unit_price || ''}
                        onChange={e => setEditForm(f => ({ ...f, items: (f.items || []).map((x, n) => n === idx ? { ...x, unit_price: e.target.value } : x) }))} />
                    </>
                  ) : (
                  <select aria-label={`Item ${idx + 1}`} className="form-input flex-1" value={it.product_id}
                    onChange={e => setEditForm(f => ({ ...f, items: (f.items || []).map((x, n) => n === idx ? { ...x, product_id: e.target.value } : x) }))}>
                    <option value="">Choose a product</option>
                    {(products as ProductOpt[]).map(p => <option key={p.id} value={p.id}>{p.name} — GH₵ {Number(p.price).toFixed(2)}</option>)}
                  </select>
                  )}
                  <input aria-label={`Quantity of item ${idx + 1}`} type="number" min={1} className="form-input w-24" value={it.quantity}
                    onChange={e => setEditForm(f => ({ ...f, items: (f.items || []).map((x, n) => n === idx ? { ...x, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) } : x) }))} />
                  <button type="button" aria-label={`Remove item ${idx + 1}`} className="p-2 text-red-500 hover:bg-red-50 rounded-lg" disabled={(editForm.items || []).length === 1}
                    onClick={() => setEditForm(f => ({ ...f, items: (f.items || []).filter((_, n) => n !== idx) }))}><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <div className="flex gap-2">
                <button type="button" className="btn-secondary text-sm" onClick={() => setEditForm(f => ({ ...f, items: [...(f.items || []), { product_id: '', quantity: 1 }] }))}><Plus className="w-4 h-4" /> Add item</button>
                <button type="button" className="btn-secondary text-sm" onClick={() => setEditForm(f => ({ ...f, items: [...(f.items || []), { product_id: '', quantity: 1, custom: true, description: '', unit_price: '' }] }))}><Plus className="w-4 h-4" /> Other item</button>
              </div>
              <span className="text-sm font-semibold">Total: GH₵ {editTotal.toFixed(2)}</span>
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
            The items can no longer change because this order is paid or already under way. To change what was sold, void it and raise a new order.
          </p>
        )}
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
          <button type="button" className="btn-primary" onClick={saveEdit} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </Modal>

      {/* Void order */}
      <Modal open={!!voiding} onClose={() => setVoiding(null)} title={`Void order ${voiding?.order_number || ''}`}>
        <p className="text-sm text-gray-600">
          {voiding?.payment_status === 'paid'
            ? <>This order is paid. Voiding it puts the items back in stock, records the refund of <strong>GH₵ {Number((voiding?.total || 0) - (voiding?.refund_amount || 0)).toFixed(2)}</strong> and reverses the sale in the accounts. The order stays on record, marked void.</>
            : 'This order is unpaid, so nothing left the shelf. It will be cancelled and kept on record, marked void.'}
        </p>
        <label htmlFor="void-reason" className="form-label mt-4">Reason *</label>
        <textarea id="void-reason" rows={3} className="form-input" placeholder="e.g. Customer changed their mind, entered twice" value={voidReason} onChange={e => setVoidReason(e.target.value)} />
        <div className="flex justify-end gap-3 mt-5">
          <button type="button" className="btn-secondary" onClick={() => setVoiding(null)}>Keep order</button>
          <button type="button" className="btn-danger" onClick={confirmVoid} disabled={saving}>{saving ? 'Voiding…' : 'Void order'}</button>
        </div>
      </Modal>

      {/* New Order Modal */}
      <Modal open={modal === 'add'} onClose={() => setModal(null)} title="Record a sale" size="lg">
        {error && <div className="bg-red-50 text-red-700 px-3 py-2 rounded-lg text-sm mb-4">{error}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div><label className="form-label" htmlFor="sale-customer">Customer name</label><input id="sale-customer" className="form-input" placeholder="Walk-in customer" value={form.customer_name} onChange={e => setForm({...form,customer_name:e.target.value})} /></div>
          <div><label className="form-label" htmlFor="sale-date">Date of sale</label><input id="sale-date" type="date" className="form-input" max={todayStr()} value={form.sale_date} onChange={e => setForm({...form,sale_date:e.target.value})} /></div>
          <div><label className="form-label">Email</label><input className="form-input" type="email" value={form.customer_email} onChange={e => setForm({...form,customer_email:e.target.value})} /></div>
          <div><label className="form-label">Phone</label><input className="form-input" value={form.customer_phone} onChange={e => setForm({...form,customer_phone:e.target.value})} /></div>
          <div className="sm:col-span-2"><label className="form-label">Delivery Address</label><input className="form-input" value={form.delivery_address} onChange={e => setForm({...form,delivery_address:e.target.value})} /></div>
        </div>

        {/* Payment section */}
        <div className="border border-gray-100 rounded-xl p-4 mb-4 bg-gray-50">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Payment</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="form-label">Payment Status *</label>
              <select className="form-input" value={form.payment_status} onChange={e => setForm({...form, payment_status: e.target.value})}>
                <option value="paid">Paid — collected now</option>
                <option value="pending">Pending — pay later (credit)</option>
              </select>
            </div>
            {form.payment_status === 'paid' && (
              <div>
                <label className="form-label">Payment Method *</label>
                <select className="form-input" value={form.payment_method} onChange={e => setForm({...form, payment_method: e.target.value})}>
                  <option value="cash">Cash</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>
            )}
          </div>
          {form.payment_status === 'pending' && (
            <p className="text-xs text-[#0D3B6E] mt-2 bg-[#0D3B6E]/8 border border-[#0D3B6E]/15 rounded-lg px-3 py-2">⏳ Order will appear in Accounts Receivable until payment is collected.</p>
          )}
        </div>
        <div className="border-t pt-4">
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-medium text-gray-800">Items sold</h4>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary py-1 text-xs" onClick={addItem}><Plus className="w-3 h-3" />From products</button>
              <button type="button" className="btn-secondary py-1 text-xs" onClick={addOther}><Plus className="w-3 h-3" />Other item</button>
            </div>
          </div>
          <div className="space-y-2">
            {form.items.map((item, i) => item.custom ? (
              <div key={i} className="flex gap-2 items-center">
                <input className="form-input flex-1" placeholder="What was sold, e.g. Banner printing" aria-label={`Item ${i + 1} name`} value={item.description || ''} onChange={e => updateItem(i, 'description', e.target.value)} />
                <input className="form-input w-28" inputMode="decimal" placeholder="Price" aria-label={`Item ${i + 1} price`} value={item.unit_price ?? ''} onChange={e => updateItem(i, 'unit_price', e.target.value)} />
                <input type="number" className="form-input w-20" min={1} aria-label={`Item ${i + 1} quantity`} value={item.quantity} onChange={e => updateItem(i,'quantity',parseInt(e.target.value))} />
                {form.items.length > 1 && <button type="button" onClick={() => removeItem(i)} className="text-red-400 hover:text-red-600 px-1" aria-label={`Remove item ${i + 1}`}>✕</button>}
              </div>
            ) : (
              <div key={i} className="flex gap-2 items-center">
                <select className="form-input flex-1" value={item.product_id} onChange={e => updateItem(i,'product_id',e.target.value)}>
                  <option value="">Select product or service</option>
                  {products.map((p:any) => <option key={p.id} value={p.id}>{p.name}{p.item_type === 'service' ? ' [Service]' : ''} — GH₵ {p.price}{p.item_type !== 'service' ? ` (stock: ${p.stock_qty})` : ''}</option>)}
                </select>
                <input type="number" className="form-input w-20" min={1} value={item.quantity} onChange={e => updateItem(i,'quantity',parseInt(e.target.value))} />
                {form.items.length > 1 && <button onClick={() => removeItem(i)} className="text-red-400 hover:text-red-600 px-1">✕</button>}
              </div>
            ))}
          </div>
          <div className="mt-4 text-right font-semibold text-gray-900">Total: GH₵ {getTotal().toFixed(2)}</div>
        </div>
        <div className="flex gap-3 justify-end mt-6">
          <button className="btn-secondary" onClick={() => setModal(null)}>Cancel</button>
          <button className="btn-primary" onClick={createOrder} disabled={saving}>{saving ? 'Saving…' : 'Record sale'}</button>
        </div>
      </Modal>

      {/* View Order Modal */}
      <Modal open={modal === 'view'} onClose={() => setModal(null)} title={`Order — ${selected?.order_number}`} size="lg">
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div><span className="text-gray-500">Customer:</span> <strong>{selected.customer_name}</strong></div>
              <div><span className="text-gray-500">Email:</span> {selected.customer_email || '—'}</div>
              <div><span className="text-gray-500">Phone:</span> {selected.customer_phone || '—'}</div>
              <div><span className="text-gray-500">Source:</span> <span className="text-sm text-gray-700">{sourceLabel[selected.source] || selected.source}</span></div>
              <div><span className="text-gray-500">Payment:</span> <span className="text-sm text-gray-700 capitalize">{selected.payment_status?.replace(/_/g, ' ') || '—'}</span></div>
              <div><span className="text-gray-500">Status:</span> <span className="text-sm text-gray-700 capitalize">{selected.status || '—'}</span></div>
              <div><span className="text-gray-500">Date:</span> {new Date(selected.created_at || selected.createdAt).toLocaleString()}</div>
              {selected.delivery_address && <div className="sm:col-span-2"><span className="text-gray-500">Address:</span> {selected.delivery_address}</div>}
            </div>
            {selected.sold_offline && (
              <div className={`rounded-lg px-3 py-2 text-sm ${selected.offline_note ? 'bg-amber-50 text-amber-900' : 'bg-gray-50 text-gray-700'}`}>
                Made at the till with no connection, and sent when it came back.{selected.offline_note ? ` To check: ${selected.offline_note}` : ''}
              </div>
            )}
            <div className="border-t pt-4">
              <h4 className="font-medium text-gray-800 mb-3">Items</h4>
              <table className="w-full text-sm">
                <thead className="table-header"><tr><th className="px-3 py-2 text-left">Product</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Price</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
                <tbody>{selected.items?.map((item:any) => (
                  <tr key={item._id || item.product_id} className="border-t">
                    <td className="px-3 py-2">
                      <span>{item.product_name}</span>
                      {item.item_type === 'service' && <span className="ml-1.5 text-xs bg-[#0D3B6E]/8 text-[#0D3B6E] px-1.5 py-0.5 rounded-full">Service</span>}
                      {(item.serials?.length > 0 || (selected.payment_status === 'paid' && products.find((p: { id?: string; track_serials?: boolean }) => String(p.id) === String(item.product_id))?.track_serials)) && (
                        <LineSerials orderId={selected.id || selected._id} productId={String(item.product_id)}
                          open={selected.payment_status === 'paid' ? item.quantity - (item.refunded_qty || 0) - (item.serials?.length || 0) : 0}
                          serials={item.serials || []}
                          onSaved={(serials) => setSelected({ ...selected, items: selected.items.map((x: { _id?: string; product_id: string }) => (x._id || x.product_id) === (item._id || item.product_id) ? { ...x, serials } : x) })} />
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{item.quantity}</td>
                    <td className="px-3 py-2 text-right">GH₵ {parseFloat(item.unit_price).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-semibold">GH₵ {parseFloat(item.total).toFixed(2)}</td>
                  </tr>
                ))}</tbody>
              </table>
              <div className="text-right font-bold text-gray-900 mt-3 text-lg">Total: GH₵ {parseFloat(selected.total).toFixed(2)}</div>
            </div>
          </div>
        )}
      </Modal>

      {/* Update Status Modal */}
      <Modal open={modal === 'status'} onClose={() => setModal(null)} title="Update Order Status" size="sm">
        <div><label className="form-label">New Status</label>
          <select className="form-input" value={newStatus} onChange={e => setNewStatus(e.target.value)}>
            {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
        <div className="flex gap-3 justify-end mt-6">
          <button className="btn-secondary" onClick={() => setModal(null)}>Cancel</button>
          <button className="btn-primary" onClick={() => setStatusConfirmOpen(true)} disabled={saving || newStatus === selected?.status}>
            {saving ? 'Saving…' : 'Update Status'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={statusConfirmOpen}
        onClose={() => setStatusConfirmOpen(false)}
        onConfirm={updateStatus}
        title="Update order status?"
        message={`Change ${selected?.order_number} from "${selected?.status}" to "${newStatus}"?`}
      />

      <Modal open={!!payModal} onClose={() => setPayModal(null)} title="Mark Order as Paid" size="sm">
        {payModal && (
          <>
            <p className="text-sm text-gray-600 mb-4">
              Record payment for <strong>{payModal.order_number}</strong> — GH₵ {parseFloat(payModal.total).toFixed(2)}
            </p>
            <div>
              <label className="form-label">Payment Method</label>
              <select className="form-input" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <div className="flex gap-3 justify-end mt-6">
              <button type="button" className="btn-secondary" onClick={() => setPayModal(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={markOrderPaid} disabled={saving}>
                {saving ? 'Saving…' : 'Confirm payment'}
              </button>
            </div>
          </>
        )}
      </Modal>

      <InvoiceModal
        open={modal === 'invoice'}
        onClose={() => { setModal(null); setInvoiceData(null); }}
        order={invoiceData?.order}
        business={invoiceData?.business}
      />
    </AppLayout>
  );
}

/** The serial numbers on an order line, and a box to record the rest. */
function LineSerials({ orderId, productId, open, serials, onSaved }: { orderId: string; productId: string; open: number; serials: string[]; onSaved: (s: string[]) => void }) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const r = await api.post(`/orders/${orderId}/serials`, { product_id: productId, serials: value });
      onSaved(r.data.data.serials); setValue(''); toast.success('Serial recorded');
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      toast.error(err.response?.data?.message || 'Could not record the serial');
    } finally { setSaving(false); }
  };
  return (
    <div className="mt-1 space-y-1">
      {serials.length > 0 && <div className="text-xs text-gray-500 font-mono break-all">{serials.join(', ')}</div>}
      {open > 0 && (
        <div className="flex gap-1.5">
          <input className="form-input text-xs py-1 font-mono flex-1 min-w-0" placeholder={`Serial no.${open > 1 ? ` (${open} to go)` : ''}`} value={value}
            onChange={e => setValue(e.target.value)} aria-label="Serial number" />
          <button className="btn-secondary text-xs px-2 py-1" disabled={!value.trim() || saving} onClick={save}>Add</button>
        </div>
      )}
    </div>
  );
}
