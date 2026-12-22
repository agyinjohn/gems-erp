'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import api, { apiCache } from '@/lib/api';
import PendingPaymentChip, { PendingPayment } from '@/components/pos/PendingPaymentChip';
import PosItemCard from '@/components/pos/PosItemCard';
import { toast } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  newSaleId, isNetworkError, saveCatalogue, loadCatalogue, takeFromCatalogue, saveTaxRate, loadTaxRate,
  saveShift as keepShift, loadShift as savedShift, loadQueue, queueSale, dropFromQueue, markProblem, type QueuedSale,
} from '@/lib/offlineTill';
import {
  Plus, Minus, Trash2, ShoppingCart, Package,
  Banknote, CreditCard, Smartphone, X, PrinterIcon, CheckCircle2, Barcode, RotateCcw,
  Clock, FileText, Loader2, Nfc, Monitor, Maximize2, Minimize2, AlertTriangle, Wrench, WifiOff, CloudUpload,
} from 'lucide-react';

interface Product { id: string; name: string; sku: string; barcode: string | null; price: number; stock_qty: number; category_name: string; images: string[]; item_type?: string; unit_type?: string; duration?: number; pricing_mode?: string; min_price?: number; max_price?: number; track_serials?: boolean; }
// unit_price is set only for open-price items, which are quoted when they are
// rung up. Everything else is priced from the catalog, server-side.
interface CartItem { product: Product; quantity: number; unit_price?: number; serials?: string[]; }
interface Receipt { order_number: string; items: CartItem[]; subtotal: number; tax_amount: number; total: number; payment_method: string; payment_ref?: string; amount_tendered: number; change: number; customer_name: string; customer_phone: string; createdAt: string; }

const PAYMENT_METHODS = [
  { value: 'cash',          label: 'Cash',           icon: Banknote },
  { value: 'momo',          label: 'Mobile Money',   icon: Smartphone },
  { value: 'card',          label: 'Card (QR)',       icon: CreditCard },
  { value: 'card_terminal', label: 'Paystack Terminal', icon: Nfc },
];
 
function paymentMethodLabel(method: string) {
  if (method === 'momo') return 'Mobile Money';
  if (method === 'card') return 'Card (QR)';
  if (method === 'card_terminal') return 'Paystack Terminal';
  return method.charAt(0).toUpperCase() + method.slice(1);
}

function PosModal({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div className="relative z-10">{children}</div>
    </div>,
    document.body,
  );
}

/** A saved catalogue, filtered the way the server would filter it, for a till with no connection. */
function searchSaved(all: Product[], search: string, category: string) {
  const q = search.toLowerCase();
  return all.filter(p => (!category || p.category_name === category)
    && (!q || p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q) || (p.barcode || '').toLowerCase() === q));
}

export default function PosTerminal({ standalone = false }: { standalone?: boolean }) {
  const { tenant, user } = useAuth();
  const tid = tenant?.id;
  const uid = user?.id;
  // Offline when the browser says so, or when a request failed to reach the server.
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [unreachable, setUnreachable] = useState(false);
  const offline = !online || unreachable;
  const [queue, setQueue] = useState<QueuedSale[]>([]);
  const [queueFor, setQueueFor] = useState('');
  if (tid && uid && queueFor !== `${tid}:${uid}`) {
    setQueueFor(`${tid}:${uid}`);
    setQueue(loadQueue(tid, uid));
  }
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    // Keep the till's page on this device, so it opens even with no connection.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/pos-sw.js', { scope: '/pos' })
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          const files = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('/_next/static/'));
          reg.active?.postMessage({ type: 'keep', urls: [window.location.pathname, ...files] });
        })
        .catch(() => {});
    }
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  const [products, setProducts]       = useState<Product[]>([]);
  const [categories, setCategories]   = useState<string[]>([]);
  const [productCategories, setProductCategories] = useState<string[]>([]);
  const [serviceCategories, setServiceCategories] = useState<string[]>([]);
  // Debounced form of `query`. A hardware scanner types a whole code in a few
  // milliseconds, so filtering on every keystroke would fire a request per
  // character — the grid follows this instead.
  const [search, setSearch]           = useState('');
  const [filterCat, setFilterCat]     = useState('');
  const [filterType, setFilterType]   = useState<''|'product'|'service'>('');
  const [quoting, setQuoting] = useState<{ product: Product; amount: string } | null>(null);

  // One source of truth for what the grid shows — the count bar, the sections
  // and the empty state all read from this, so they can't disagree.
  const visibleItems = filterType
    ? products.filter(p => (p.item_type || 'product') === filterType)
    : products;
  const visibleServices = visibleItems.filter(p => p.item_type === 'service');
  const visibleProducts = visibleItems.filter(p => p.item_type !== 'service');
  const SECTIONS = [
    { key: 'products', label: 'Products', items: visibleProducts },
    { key: 'services', label: 'Services', items: visibleServices },
  ];
  // A shop that sells only one of the two has nothing to filter between, and a
  // "Products" button on a list with no products is just something to press by
  // mistake. Read from the whole catalogue, not the filtered view, or choosing
  // a type would hide the way back.
  const sellsWork = products.some(p => p.item_type === 'service');
  const sellsGoods = products.some(p => (p.item_type || 'product') !== 'service');
  const mixedCatalog = sellsWork && sellsGoods;
  const [loading, setLoading]         = useState(true);
  const [fetchError, setFetchError]   = useState('');
  const [cart, setCart]               = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [amountTendered, setAmountTendered] = useState('');
  const [vtConfigured, setVtConfigured] = useState<boolean | null>(null);
  const [vtName, setVtName] = useState('');
  const [customerName, setCustomerName]   = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showPayModal, setShowPayModal]   = useState(false);
  const [processing, setProcessing]       = useState(false);
  const [receipt, setReceipt]             = useState<Receipt | null>(null);
  const [error, setError]                 = useState('');
  const barcodeRef = useRef<HTMLInputElement>(null);
  const [query, setQuery]                 = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);
  const [barcodeFlash, setBarcodeFlash]   = useState<'success'|'error'|null>(null);
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundOrderNumber, setRefundOrderNumber] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundProcessing, setRefundProcessing] = useState(false);
  const [refundMessage, setRefundMessage] = useState('');
  const [currentShift, setCurrentShift] = useState<any>(null);
  const [showOpenShift, setShowOpenShift] = useState(false);
  const [showCloseShift, setShowCloseShift] = useState(false);
  const [openingFloat, setOpeningFloat] = useState('0');
  const [cashierName, setCashierName] = useState('');
  const [actualCash, setActualCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [zReport, setZReport] = useState<any>(null);
  const [shiftProcessing, setShiftProcessing] = useState(false);
  const [shiftMessage, setShiftMessage] = useState('');
  const [pendingPayments, setPendingPayments] = useState<PendingPayment[]>([]);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [displayingId, setDisplayingId] = useState<string | null>(null);
  const [pendingBarOpen, setPendingBarOpen] = useState(false);
  const notifiedCompleteRef = useRef<Set<string>>(new Set());
  const [openingPaystack, setOpeningPaystack] = useState(false);
  const [pendingToCancel, setPendingToCancel] = useState<PendingPayment | null>(null);
  const [cancelProcessing, setCancelProcessing] = useState(false);
  const [taxRate, setTaxRate] = useState(0);

  const loadShift = useCallback(async () => {
    try {
      const r = await api.get('/pos/shifts/current');
      setCurrentShift(r.data.data);
      if (tid && uid) keepShift(tid, uid, r.data.data);
      setUnreachable(false);
    } catch (e) {
      // No connection: carry on with the shift this till last knew was open.
      if (isNetworkError(e)) { setUnreachable(true); setCurrentShift(savedShift(tid, uid)); }
      else setCurrentShift(null);
    }
  }, [tid, uid]);

  const loadProducts = useCallback(async (silent = false) => {
    const cacheKey = `/pos/products?search=${search}&cat=${filterCat}`;
    if (!silent) setLoading(true);
    setFetchError('');
    try {
      const params: any = {};
      if (search) params.search = search;
      if (filterCat) params.category = filterCat;
      const r = await api.get('/pos/products', { params });
      const data: Product[] = r.data.data;
      apiCache.set(cacheKey, data);
      setProducts(data);
      if (!search && !filterCat && tid && uid) saveCatalogue(tid, uid, data);
    } catch (e: any) {
      const saved = isNetworkError(e) ? loadCatalogue<Product>(tid, uid) : null;
      if (saved) {
        setUnreachable(true);
        setProducts(searchSaved(saved.products, search, filterCat));
      } else {
        setFetchError(e.response?.data?.message || 'Failed to load products. Check your connection.');
      }
    } finally { setLoading(false); }
  }, [search, filterCat, tid, uid]);

  // Load categories once on mount
  useEffect(() => {
    const sortCategories = (all: Product[]) => {
      const prodCats = [...new Set(all.filter(p => (p.item_type || 'product') !== 'service').map(p => p.category_name).filter(Boolean))].sort() as string[];
      const svcCats  = [...new Set(all.filter(p => p.item_type === 'service').map(p => p.category_name).filter(Boolean))].sort() as string[];
      const allCats  = [...new Set(all.map(p => p.category_name).filter(Boolean))].sort() as string[];
      setCategories(allCats);
      setProductCategories(prodCats);
      setServiceCategories(svcCats);
    };
    api.get('/pos/products').then(r => sortCategories(r.data.data as Product[]))
      .catch(() => { const saved = loadCatalogue<Product>(tid, uid); if (saved) sortCategories(saved.products); });
    setTimeout(() => barcodeRef.current?.focus(), 300);
    loadShift();
    api.get('/storefront/settings').then(r => {
      const rate = Number(r.data.data?.tax_rate || 0);
      setTaxRate(rate);
      if (tid) saveTaxRate(tid, rate);
    }).catch(() => { if (tid) setTaxRate(loadTaxRate(tid)); });
  }, [loadShift, tid, uid]);

  useEffect(() => {
    api.get('/pos/paystack/terminal').then(r => {
      setVtConfigured(!!r.data.data?.configured);
      setVtName(r.data.data?.name || '');
    }).catch(() => setVtConfigured(null));
  }, []);

  useEffect(() => {
    const cacheKey = `/pos/products?search=${search}&cat=${filterCat}`;
    const cached = apiCache.get(cacheKey);
    if (cached) {
      setProducts(cached);
      setLoading(false);
      loadProducts(true);
    } else {
      loadProducts();
    }
  }, [loadProducts]);

  const loadPendingPayments = useCallback(async () => {
    try {
      const r = await api.get('/pos/paystack/pending');
      const list: PendingPayment[] = r.data.data || [];
      const events: Array<{
        type: string;
        order_id: string;
        order_number?: string;
        customer_name: string;
        total: number;
        message?: string;
        reason?: string;
      }> = r.data.events || [];

      for (const ev of events) {
        if (ev.type === 'completed') {
          if (!notifiedCompleteRef.current.has(ev.order_id)) {
            notifiedCompleteRef.current.add(ev.order_id);
            toast.success(`Payment received — ${ev.customer_name} · GH₵ ${Number(ev.total).toFixed(2)}${ev.order_number ? ` (${ev.order_number})` : ''}`);
          }
        } else if (ev.type === 'expired') {
          const key = `expired-${ev.order_id}`;
          if (!notifiedCompleteRef.current.has(key)) {
            notifiedCompleteRef.current.add(key);
            toast.error(`${ev.customer_name}: Payment expired — stock released.`);
          }
        } else if (ev.type === 'failed') {
          const key = `failed-${ev.order_id}`;
          if (!notifiedCompleteRef.current.has(key)) {
            notifiedCompleteRef.current.add(key);
            const msg = ev.reason === 'insufficient_stock'
              ? 'Payment received but items sold out — refund customer on Paystack.'
              : (ev.message || 'Payment failed.');
            toast.error(`${ev.customer_name}: ${msg}`);
          }
        }
      }

      setPendingPayments(list);
      if (events.some((e) => e.type === 'completed')) {
        loadProducts();
        loadShift();
      }
    } catch { /* ignore */ }
  }, [loadProducts, loadShift]);

  useEffect(() => {
    loadPendingPayments();
    const id = setInterval(() => { void loadPendingPayments(); }, 3000);
    return () => clearInterval(id);
  }, [loadPendingPayments]);

  // Barcode scan handler
  const exactMatch = (list: Product[], code: string) => list.find(p =>
    (p.barcode && p.barcode === code) || p.sku.toUpperCase() === code.toUpperCase()
  );

  /**
   * One field does both jobs. Typing filters the grid; Enter tries to ring
   * something up.
   *
   * A scan is just a fast burst of keystrokes ending in Enter, so an exact
   * barcode or SKU is added straight away. Otherwise, if the text has narrowed
   * the grid to a single item, Enter takes that — which is how searching by
   * name gets you to a sale without reaching for the mouse.
   */
  const handleSubmit = useCallback((raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    const flash = (kind: 'success' | 'error') => {
      setBarcodeFlash(kind);
      setTimeout(() => setBarcodeFlash(null), 1200);
    };
    const take = (p: Product) => { addToCart(p); setQuery(''); flash('success'); };

    const local = exactMatch(products, trimmed);
    if (local) return take(local);

    // Exactly one thing on screen — Enter means that one.
    if (visibleItems.length === 1) return take(visibleItems[0]);

    // Might be a code for something outside the current filter.
    api.get('/pos/products', { params: { search: trimmed } }).then(r => {
      const found = exactMatch(r.data.data as Product[], trimmed);
      if (found) return take(found);
      // Nothing matched at all — say so. If the grid still has results the
      // text is a search in progress, so leave it be rather than crying error.
      if (visibleItems.length === 0) flash('error');
    }).catch(() => { if (visibleItems.length === 0) flash('error'); });
  }, [products, visibleItems]);

  // Cart helpers

  /**
   * Only a plain product can run out. A service is work, and a solution is a
   * package of other things whose own count is always zero — treating either as
   * stock is what made them unsellable at the till.
   */
  const tracksStock = (p: Product) => (p.item_type || 'product') === 'product';

  const addToCart = (product: Product, quotedPrice?: number) => {
    if (tracksStock(product) && product.stock_qty <= 0) return;

    // Open-price items have no amount until someone quotes one, so ask first
    // rather than adding a line at a price that doesn't exist. Re-tapping a
    // quoted line reopens the prompt with the current amount.
    if (product.pricing_mode === 'open' && quotedPrice === undefined) {
      const existing = cart.find(i => i.product.id === product.id);
      setQuoting({ product, amount: existing?.unit_price != null ? String(existing.unit_price) : '' });
      return;
    }

    setCart(prev => {
      const existing = prev.find(i => i.product.id === product.id);
      if (existing) {
        // A fresh quote on a line already in the cart corrects its price —
        // re-quoting means fixing the amount, not selling a second bespoke job.
        // Quantity is adjusted with the +/- controls instead.
        if (quotedPrice !== undefined) {
          return prev.map(i => i.product.id === product.id ? { ...i, unit_price: quotedPrice } : i);
        }
        if (tracksStock(product) && existing.quantity >= product.stock_qty) return prev;
        return prev.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { product, quantity: 1, ...(quotedPrice !== undefined && { unit_price: quotedPrice }) }];
    });
  };

  const updateQty = (id: string, delta: number) => {
    setCart(prev => prev.map(i => {
      if (i.product.id !== id) return i;
      const q = i.quantity + delta;
      if (q <= 0) return i;
      if (tracksStock(i.product) && q > i.product.stock_qty) return i;
      return { ...i, quantity: q };
    }));
  };

  const removeFromCart = (id: string) => setCart(prev => prev.filter(i => i.product.id !== id));
  const clearCart = () => {
    setCart([]); setCustomerName(''); setCustomerPhone(''); setAmountTendered('');
    setTimeout(() => barcodeRef.current?.focus(), 100);
  };

  const lineUnitPrice = (i: CartItem) => i.unit_price ?? i.product.price;
  const cartSubtotal = cart.reduce((s, i) => s + lineUnitPrice(i) * i.quantity, 0);
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const taxAmount = taxRate > 0 ? Math.round(cartSubtotal * taxRate / 100 * 100) / 100 : 0;
  const cartTotal = cartSubtotal + taxAmount;
  const change = paymentMethod === 'cash' && amountTendered ? Math.max(0, parseFloat(amountTendered) - cartTotal) : 0;

  const requireShift = useCallback(() => {
    if (currentShift) return true;
    toast.error('Open a shift before making sales.');
    setShiftMessage('');
    setShowOpenShift(true);
    return false;
  }, [currentShift]);

  /** Send the sales made offline, oldest first, stopping as soon as the connection fails again. */
  const syncQueue = useCallback(async () => {
    if (syncingRef.current || !tid || !uid) return;
    const pending = loadQueue(tid, uid).filter(s => !s.problem);
    if (!pending.length) return;
    syncingRef.current = true; setSyncing(true);
    let sent = 0;
    const checks: string[] = [];
    try {
      for (const s of pending) {
        try {
          const r = await api.post('/pos/offline-sales', {
            client_sale_id: s.client_sale_id, sold_at: s.sold_at, shift_id: s.shift_id, payment_method: 'cash',
            items: s.items.map(i => ({ product_id: i.product_id, quantity: i.quantity, till_price: i.till_price, ...(i.unit_price !== undefined && { unit_price: i.unit_price }) })),
            total: s.total, amount_tendered: s.amount_tendered, customer_name: s.customer_name, customer_phone: s.customer_phone,
          });
          dropFromQueue(tid, uid, s.client_sale_id);
          sent++;
          if (r.data.notes?.length) checks.push(r.data.data?.order_number);
          setUnreachable(false);
        } catch (e) {
          if (isNetworkError(e)) { setUnreachable(true); break; }
          const msg = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
          markProblem(tid, uid, s.client_sale_id, msg || 'The server would not take this sale.');
        }
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      setQueue(loadQueue(tid, uid));
    }
    if (sent) {
      toast.success(`Sent ${sent} sale${sent === 1 ? '' : 's'} made offline.${checks.length ? ` A manager has been asked to check ${checks.length === 1 ? 'one' : checks.length}.` : ''}`);
      apiCache.invalidate('/pos/products');
      loadProducts(true);
      loadShift();
    }
  }, [tid, uid, loadProducts, loadShift]);

  // Send when the connection comes back, and keep trying while anything waits.
  useEffect(() => {
    if (!online) return;
    const t0 = setTimeout(() => { void syncQueue(); }, 500);
    const t = setInterval(() => {
      if (unreachable) void loadShift();
      void syncQueue();
    }, 20000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [online, unreachable, syncQueue, loadShift]);

  const retryProblems = () => {
    for (const s of loadQueue(tid, uid)) if (s.problem) markProblem(tid, uid, s.client_sale_id, undefined);
    setQueue(loadQueue(tid, uid));
    void syncQueue();
  };

  const openPayModal = () => {
    if (!requireShift()) return;
    setError('');
    if (offline) setPaymentMethod('cash');
    setAmountTendered(cartTotal.toFixed(2));
    setShowPayModal(true);
  };

  const closePayModal = () => {
    if (processing || openingPaystack) return;
    setShowPayModal(false);
  };

  const finalizePaystackOrder = useCallback(async (
    order_id: string,
    reference: string,
    method: string,
    opts?: { fromCart?: boolean; saleItems?: CartItem[]; saleTotal?: number; saleCustomerName?: string; saleCustomerPhone?: string },
  ) => {
    const r = await api.post('/pos/paystack/verify', { reference, order_id });
    const data = r.data.data;

    if (r.data.already_fulfilled) {
      return;
    }

    if (opts?.fromCart && opts.saleItems?.length) {
      setReceipt({
        order_number: data.order_number,
        items: opts.saleItems,
        subtotal: opts.saleTotal ?? data.total,
        tax_amount: 0,
        total: opts.saleTotal ?? data.total,
        payment_method: method,
        payment_ref: data.payment_ref || reference,
        amount_tendered: opts.saleTotal ?? data.total,
        change: 0,
        customer_name: opts.saleCustomerName || 'Walk-in Customer',
        customer_phone: opts.saleCustomerPhone || '',
        createdAt: new Date().toISOString(),
      });
      clearCart();
    } else if (!notifiedCompleteRef.current.has(order_id)) {
      notifiedCompleteRef.current.add(order_id);
      toast.success(`Payment received — ${data.customer_name || 'Customer'} · GH₵ ${Number(data.total).toFixed(2)} (${data.order_number})`);
    }

    setShowPayModal(false);
    loadProducts();
    loadShift();
    loadPendingPayments();
  }, [loadProducts, loadShift, loadPendingPayments]);

  const verifyOnePending = async (p: PendingPayment) => {
    setVerifyingId(p.order_id);
    try {
      await finalizePaystackOrder(p.order_id, p.reference, p.payment_method);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Payment not received yet.');
    } finally {
      setVerifyingId(null);
    }
  };

  const showPendingOnDisplay = async (p: PendingPayment) => {
    setDisplayingId(p.order_id);
    try {
      await api.post('/pos/display/show', { order_id: p.order_id });
      toast.info(`Showing ${p.customer_name} on customer screen`);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not update customer screen.');
    } finally {
      setDisplayingId(null);
    }
  };

  const requestCancelPending = (p: PendingPayment) => {
    setPendingToCancel(p);
  };

  const confirmCancelPending = async () => {
    if (!pendingToCancel) return;
    setCancelProcessing(true);
    try {
      await api.post('/pos/paystack/cancel', { order_id: pendingToCancel.order_id });
      toast.info(`Cancelled ${pendingToCancel.order_number}`);
      setPendingToCancel(null);
      loadPendingPayments();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not cancel.');
    } finally {
      setCancelProcessing(false);
    }
  };

  const openCustomerDisplay = () => {
    window.open('/pos/customer-display', 'gems-customer-display', 'noopener,noreferrer');
  };

  const openShift = async () => {
    setShiftProcessing(true); setShiftMessage('');
    try {
      const payload: { opening_float: number; cashier_name?: string } = {
        opening_float: parseFloat(openingFloat) || 0,
      };
      const trimmedCashier = cashierName.trim();
      if (trimmedCashier) payload.cashier_name = trimmedCashier;
      const r = await api.post('/pos/shifts/open', payload);
      setCurrentShift(r.data.data);
      setShowOpenShift(false);
      setOpeningFloat('0');
      setCashierName('');
    } catch (e: any) {
      setShiftMessage(e.response?.data?.message || 'Could not open shift.');
    } finally { setShiftProcessing(false); }
  };

  const closeShift = async () => {
    if (!actualCash) { setShiftMessage('Enter actual cash in drawer.'); return; }
    const unsent = loadQueue(tid, uid).length;
    if (unsent) { setShiftMessage(`${unsent} sale${unsent === 1 ? ' was' : 's were'} made offline and ${unsent === 1 ? 'is' : 'are'} not sent yet. Send ${unsent === 1 ? 'it' : 'them'} first, so the cash counts match.`); return; }
    setShiftProcessing(true); setShiftMessage('');
    try {
      const r = await api.post('/pos/shifts/close', { actual_cash: parseFloat(actualCash), notes: closeNotes });
      setZReport(r.data.data.z_report);
      setCurrentShift(null);
      setShowCloseShift(false);
      setActualCash('');
      setCloseNotes('');
    } catch (e: any) {
      setShiftMessage(e.response?.data?.message || 'Could not close shift.');
    } finally { setShiftProcessing(false); }
  };

  const completeMomoSale = async (initData: any) => {
    const { order_id, reference, amount, email, paystack_public_key, subaccount, transaction_charge } = initData;
    if (!paystack_public_key) {
      throw new Error('Paystack is not configured. Set PAYSTACK_PUBLIC_KEY on the server.');
    }
    if (!email) {
      throw new Error('No valid email for Paystack checkout. Use a staff account with a valid email.');
    }

    const amountKobo = Math.round((Number(amount) || cartTotal) * 100);
    if (!amountKobo || amountKobo < 100) {
      throw new Error('Transaction amount must be at least GH₵ 1.00.');
    }

    setShowPayModal(false);
    setOpeningPaystack(true);

    return new Promise<void>((resolve, reject) => {
      const saleItems = [...cart];
      const saleTotal = cartTotal;
      const saleCustomerName = customerName || 'Walk-in Customer';
      const saleCustomerPhone = customerPhone;

      const verifyAndComplete = async (paymentReference: string) => {
        try {
          await finalizePaystackOrder(order_id, paymentReference, 'momo', {
            fromCart: true,
            saleItems,
            saleTotal,
            saleCustomerName,
            saleCustomerPhone,
          });
          resolve();
        } catch (e: any) {
          toast.info(`MoMo pending — ${saleCustomerName} · GH₵ ${Number(amount).toFixed(2)}`);
          loadPendingPayments();
          reject(new Error(e.response?.data?.message || 'Payment verification failed.'));
        }
      };

      const run = () => {
        setOpeningPaystack(false);

        const onClose = function () {
          toast.info(`MoMo pending — ${saleCustomerName} · GH₵ ${Number(amount).toFixed(2)}`);
          loadPendingPayments();
          resolve();
        };
        const callback = function (response: { reference: string }) {
          void verifyAndComplete(response.reference);
        };

        const handler = (window as any).PaystackPop.setup({
          key: paystack_public_key,
          email,
          amount: amountKobo,
          currency: 'GHS',
          ref: reference,
          channels: ['mobile_money'],
          // Split-enabled tenants: settles straight to their own subaccount.
          ...(subaccount && { subaccount, transaction_charge: transaction_charge ?? 0, bearer: 'account' }),
          onClose,
          callback,
        });
        handler.openIframe();
      };
      if ((window as any).PaystackPop) run();
      else {
        const script = document.createElement('script');
        script.src = 'https://js.paystack.co/v1/inline.js';
        script.onload = run;
        script.onerror = () => {
          setOpeningPaystack(false);
          reject(new Error('Could not load Paystack checkout.'));
        };
        document.body.appendChild(script);
      }
    });
  };

  // What is sent for each line, with the serial of every unit for a product that keeps them.
  const saleItems = () => cart.map(i => ({
    product_id: i.product.id, quantity: i.quantity,
    ...(i.unit_price !== undefined && { unit_price: i.unit_price }),
    ...(i.product.track_serials && { serials: (i.serials || []).slice(0, i.quantity).map(s => s.trim()).filter(Boolean) }),
  }));

  const completeSale = async () => {
    if (cart.length === 0) return;
    if (!requireShift()) return;
    const unnamed = cart.find(i => i.product.track_serials && (i.serials || []).slice(0, i.quantity).filter(s => s.trim()).length < i.quantity);
    if (unnamed) { setError(`Enter the serial number of each ${unnamed.product.name}.`); return; }
    if (paymentMethod === 'cash' && parseFloat(amountTendered) < cartTotal) {
      setError('Amount tendered is less than total.'); return;
    }
    if (offline && paymentMethod !== 'cash') { setError('With no connection, only cash can be taken.'); return; }
    if (offline && cart.some(i => i.product.track_serials)) {
      setError('Items with serial numbers need a connection, to check the serial is in stock.'); return;
    }
    setProcessing(true); setError('');
    try {
      if (paymentMethod === 'momo') {
        const initRes = await api.post('/pos/paystack/init', {
          items: saleItems(),
          payment_method: paymentMethod,
          customer_name: customerName || 'Walk-in Customer',
          customer_phone: customerPhone,
        });
        setProcessing(false);
        await completeMomoSale(initRes.data.data);
        return;
      }
      if (paymentMethod === 'card' || paymentMethod === 'card_terminal') {
        const saleCustomerName = customerName || 'Walk-in Customer';
        const initRes = await api.post('/pos/paystack/init', {
          items: saleItems(),
          payment_method: paymentMethod,
          customer_name: saleCustomerName,
          customer_phone: customerPhone,
        });
        const data = initRes.data.data;
        if (!data.authorization_url) {
          throw new Error('Could not generate payment link.');
        }
        toast.info(`GH₵ ${Number(data.amount).toFixed(2)} on customer screen — ${saleCustomerName}`);
        clearCart();
        setShowPayModal(false);
        loadPendingPayments();
        return;
      }
      // The till's own id: if the answer is lost, sending it again cannot sell twice.
      const clientSaleId = newSaleId();
      const tendered = parseFloat(amountTendered) || cartTotal;
      let data: { order_number: string; payment_ref?: string; change?: number } | null = null;
      if (!offline) {
        try {
          const r = await api.post('/pos/sale', {
            items: saleItems(),
            payment_method: paymentMethod,
            amount_tendered: tendered,
            customer_name: customerName || 'Walk-in Customer',
            customer_phone: customerPhone,
            client_sale_id: clientSaleId,
          });
          data = r.data.data;
        } catch (e) {
          if (!isNetworkError(e)) throw e;
          setUnreachable(true);
        }
      }
      const madeOffline = !data;
      if (!data) {
        const kept = queueSale(tid, uid, {
          client_sale_id: clientSaleId,
          sold_at: new Date().toISOString(),
          shift_id: currentShift?._id || currentShift?.id || null,
          items: cart.map(i => ({
            product_id: i.product.id, name: i.product.name, quantity: i.quantity, till_price: lineUnitPrice(i),
            ...(i.unit_price !== undefined && { unit_price: i.unit_price }),
          })),
          total: cartTotal,
          amount_tendered: tendered,
          customer_name: customerName || 'Walk-in Customer',
          customer_phone: customerPhone,
        });
        if (!kept) throw new Error('This device has no room left to keep offline sales. Reconnect to send the ones waiting.');
        const sold = cart.map(i => ({ product_id: i.product.id, quantity: i.quantity }));
        takeFromCatalogue(tid, uid, sold);
        setProducts(ps => ps.map(p => {
          const line = sold.find(l => l.product_id === p.id);
          return line && tracksStock(p) ? { ...p, stock_qty: Math.max(0, p.stock_qty - line.quantity) } : p;
        }));
        setQueue(loadQueue(tid, uid));
        const shiftNow = currentShift && {
          ...currentShift,
          sales_count: (currentShift.sales_count || 0) + 1,
          sales_total: Number(currentShift.sales_total || 0) + cartTotal,
          expected_cash: Number(currentShift.expected_cash ?? currentShift.opening_float ?? 0) + cartTotal,
        };
        setCurrentShift(shiftNow);
        keepShift(tid, uid, shiftNow);
        data = { order_number: `POS-OFF-${clientSaleId}`, change: Math.max(0, tendered - cartTotal) };
        toast.info('No connection. The sale is kept on this till and will be sent when the connection is back.');
      }
      setReceipt({
        order_number: data.order_number,
        items: [...cart],
        subtotal: cartSubtotal,
        tax_amount: taxAmount,
        total: cartTotal,
        payment_method: paymentMethod,
        payment_ref: data.payment_ref || undefined,
        amount_tendered: paymentMethod === 'cash' ? (parseFloat(amountTendered) || cartTotal) : cartTotal,
        change: data.change || 0,
        customer_name: customerName || 'Walk-in Customer',
        customer_phone: customerPhone,
        createdAt: new Date().toISOString(),
      });
      setShowPayModal(false);
      clearCart();
      if (!madeOffline) {
        apiCache.invalidate('/pos/products');
        loadProducts();
        loadShift();
      }
    } catch (e: any) {
      setError(e.response?.data?.message || e.message || 'Sale failed. Please try again.');
    } finally { setProcessing(false); }
  };

  const printReceipt = () => window.print();

  const processRefund = async () => {
    if (!requireShift()) return;
    if (!refundOrderNumber.trim()) { setRefundMessage('Enter the sale receipt number (e.g. POS-...).'); return; }
    setRefundProcessing(true); setRefundMessage('');
    try {
      const r = await api.post('/pos/refund', { order_number: refundOrderNumber.trim(), reason: refundReason || undefined });
      setRefundMessage(r.data.message || 'Refund processed.');
      setRefundOrderNumber('');
      setRefundReason('');
      apiCache.invalidate('/pos/products');
      loadProducts();
    } catch (e: any) {
      setRefundMessage(e.response?.data?.message || 'Refund failed.');
    } finally { setRefundProcessing(false); }
  };

  return (
      <div className={`flex flex-col overflow-hidden flex-1 min-h-0 ${
        standalone
          ? 'h-full'
          : 'h-[calc(100dvh-8.5rem)] min-h-[28rem] -mx-4 sm:-mx-6 -mb-4 sm:-mb-6'
      }`}>
      <div className={`relative z-20 shrink-0 border-b border-gray-100 bg-white/80 ${
        standalone ? 'px-3 py-2' : 'px-4 sm:px-6 py-2'
      }`}>
        <div className="flex items-center gap-3 min-h-9">
          <div className="flex items-center gap-2 text-sm min-w-0 flex-1">
            {standalone && (
              <span className="font-bold text-[#0D3B6E] truncate max-w-[100px] sm:max-w-[160px] shrink-0">
                {tenant?.business_name || 'POS'}
              </span>
            )}
            <Clock className="w-4 h-4 text-gray-400 shrink-0" />
            {currentShift ? (
              <span className="text-gray-700 truncate">
                <span className="font-mono font-semibold">{currentShift.shift_number}</span>
                {currentShift.cashier_name && (
                  <span className="text-gray-500"> · {currentShift.cashier_name}</span>
                )}
                <span className="text-gray-400 hidden sm:inline">
                  {' '}· {currentShift.sales_count || 0} sales · GH₵ {parseFloat(currentShift.sales_total || 0).toFixed(2)}
                </span>
              </span>
            ) : (
              <span className="text-amber-700 font-medium truncate">No open shift — sales blocked</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto max-w-[min(100%,28rem)] sm:max-w-none scrollbar-thin">
            {!currentShift ? (
              <button className="btn-secondary text-xs py-1.5 whitespace-nowrap" onClick={() => { setShiftMessage(''); setShowOpenShift(true); }}>Open Shift</button>
            ) : (
              <button className="btn-secondary text-xs py-1.5 whitespace-nowrap" onClick={() => { setShiftMessage(''); setActualCash(String(currentShift.expected_cash ?? currentShift.opening_float ?? '')); setShowCloseShift(true); }}>Close Shift</button>
            )}
            {standalone ? (
              <Link
                href="/pos"
                className="btn-secondary text-xs py-1.5 inline-flex items-center gap-1 whitespace-nowrap"
                title="Return to main app layout"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Exit</span>
              </Link>
            ) : (
              <Link
                href="/pos/terminal"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary text-xs py-1.5 inline-flex items-center gap-1 whitespace-nowrap"
                title="Open POS in fullscreen window"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Fullscreen</span>
              </Link>
            )}
            <button type="button" className="btn-secondary text-xs py-1.5 inline-flex items-center gap-1 whitespace-nowrap" onClick={openCustomerDisplay}>
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Customer screen</span>
            </button>
            <button type="button" className="btn-secondary text-xs py-1.5 inline-flex items-center gap-1 whitespace-nowrap" onClick={() => { if (!requireShift()) return; setRefundMessage(''); setShowRefundModal(true); }}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Refund</span>
            </button>
          </div>
        </div>
      </div>

      {(offline || queue.length > 0) && (() => {
        const waiting = queue.filter(s => !s.problem);
        const stuck = queue.filter(s => s.problem);
        return (
          <div role="status" className={`relative z-20 shrink-0 border-b px-3 sm:px-4 py-1.5 text-xs flex flex-wrap items-center gap-x-3 gap-y-1 ${
            offline ? 'bg-amber-50 border-amber-200 text-amber-900' : stuck.length ? 'bg-red-50 border-red-100 text-red-800' : 'bg-blue-50 border-blue-100 text-blue-900'}`}>
            {offline ? (
              <span className="inline-flex items-center gap-1.5 font-semibold"><WifiOff className="w-3.5 h-3.5 shrink-0" />No connection</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold">{syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <CloudUpload className="w-3.5 h-3.5 shrink-0" />}Back online</span>
            )}
            <span className="min-w-0">
              {offline
                ? `Cash sales are kept on this till and sent when the connection is back.${waiting.length ? ` ${waiting.length} waiting.` : ''} Card and MoMo need a connection.`
                : waiting.length ? `${syncing ? 'Sending' : 'Waiting to send'} ${waiting.length} sale${waiting.length === 1 ? '' : 's'} made offline.` : ''}
            </span>
            {!offline && waiting.length > 0 && !syncing && (
              <button type="button" className="font-semibold underline" onClick={() => void syncQueue()}>Send now</button>
            )}
            {stuck.length > 0 && (
              <span className="w-full sm:w-auto text-red-800">
                {stuck.length} sale{stuck.length === 1 ? '' : 's'} could not be sent: {stuck[0].problem}
                {!offline && <button type="button" className="ml-2 font-semibold underline" onClick={retryProblems}>Try again</button>}
              </span>
            )}
          </div>
        );
      })()}

      {pendingPayments.length > 0 && (
        <div className="relative z-20 shrink-0 border-b border-amber-100 bg-amber-50/70 px-3 sm:px-4 py-1">
          <button
            type="button"
            onClick={() => setPendingBarOpen(o => !o)}
            className="flex items-center gap-1.5 w-full text-left min-h-[26px]"
          >
            <Loader2 className="w-3 h-3 animate-spin text-amber-600 shrink-0" />
            <span className="text-[11px] font-semibold text-amber-900">
              {pendingPayments.length} pending
            </span>
            <span className="text-[10px] text-amber-700/80 truncate hidden sm:inline">
              — keep serving; tap to {pendingBarOpen ? 'hide' : 'show'}
            </span>
            <span className="ml-auto text-[10px] text-amber-600 font-medium shrink-0">
              {pendingBarOpen ? '▲' : '▼'}
            </span>
          </button>
          {pendingBarOpen && (
            <div className="flex gap-1.5 overflow-x-auto pb-1 pt-0.5 scrollbar-thin">
              {pendingPayments.map(p => (
                <PendingPaymentChip
                  key={p.order_id}
                  payment={p}
                  verifying={verifyingId === p.order_id}
                  displaying={displayingId === p.order_id}
                  onShowDisplay={() => showPendingOnDisplay(p)}
                  onVerify={() => verifyOnePending(p)}
                  onCancel={() => requestCancelPending(p)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          #pos-receipt-print, #pos-receipt-print * { visibility: visible !important; }
          #pos-receipt-print {
            position: fixed; left: 0; top: 0; width: 72mm; padding: 4mm;
            font-family: 'Courier New', Courier, monospace; font-size: 11px; color: #000; background: #fff;
          }
          #pos-receipt-print .no-print { display: none !important; }
        }
      `}</style>
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">

        {/* ══ LEFT: Product Panel ══ */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-gray-50 border-r border-gray-200">

          {/* Top bar: barcode + search + category tabs */}
          <div className="bg-white border-b border-gray-200 px-4 pt-3 pb-0">

            {/* Barcode + type filter + search, one row on wider screens.
                Stacks below md so nothing is squeezed on a small tablet. */}
            <div className="flex flex-col md:flex-row md:items-center gap-2 mb-3">

              {/* One field for both jobs: typing filters, Enter rings up.
                  A scanner is just a fast burst ending in Enter. */}
              <div className={`relative h-10 flex-1 rounded-xl border-2 transition-all ${
                barcodeFlash === 'success' ? 'border-green-400 bg-green-50' :
                barcodeFlash === 'error'   ? 'border-red-400 bg-red-50' :
                'border-[#0D3B6E] bg-blue-50'
              }`}>
                <Barcode className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${
                  barcodeFlash === 'success' ? 'text-green-500' :
                  barcodeFlash === 'error'   ? 'text-red-500' :
                  'text-[#0D3B6E]'
                }`} />
                <input
                  ref={barcodeRef}
                  className="w-full h-full pl-9 pr-28 text-sm bg-transparent focus:outline-none"
                  placeholder="Scan barcode, or search by name or SKU…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleSubmit(query);
                    if (e.key === 'Escape') setQuery('');
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  {barcodeFlash === 'success' && <span className="text-xs font-bold text-green-600">✓ Added!</span>}
                  {barcodeFlash === 'error'   && <span className="text-xs font-bold text-red-500">Not found</span>}
                  {!barcodeFlash && query && (
                    <button
                      type="button"
                      onClick={() => { setQuery(''); barcodeRef.current?.focus(); }}
                      className="p-0.5 rounded hover:bg-white/70 text-gray-400 hover:text-gray-600"
                      title="Clear"
                    ><X className="w-3.5 h-3.5" /></button>
                  )}
                  {!barcodeFlash && <kbd className="text-[10px] bg-white border border-gray-200 text-gray-400 px-1.5 py-0.5 rounded font-mono">Enter</kbd>}
                </div>
              </div>

              <div className={`h-10 rounded-xl border border-gray-200 overflow-hidden shrink-0 ${mixedCatalog ? 'flex' : 'hidden'}`}>
                <button
                  onClick={() => { setFilterType(''); setFilterCat(''); }}
                  className={`px-3 h-full text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1 ${
                    filterType === '' ? 'bg-[#0D3B6E] text-white' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                >All</button>
                <button
                  onClick={() => { setFilterType('product'); setFilterCat(''); }}
                  className={`px-3 h-full text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1 border-l border-gray-200 ${
                    filterType === 'product' ? 'bg-[#0D3B6E] text-white' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                  title="Products"
                ><Package className="w-3.5 h-3.5" /></button>
                <button
                  onClick={() => { setFilterType('service'); setFilterCat(''); }}
                  className={`px-3 h-full text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1 border-l border-gray-200 ${
                    filterType === 'service' ? 'bg-[#1D5FA8] text-white' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                  title="Services"
                ><Wrench className="w-3.5 h-3.5" /></button>
              </div>
            </div>
            {/* Category tabs */}
            <div className="flex gap-0 overflow-x-auto">
              {['', ...(filterType === 'service' ? serviceCategories : filterType === 'product' ? productCategories : categories)].map(c => (
                <button
                  key={c}
                  onClick={() => setFilterCat(c)}
                  className={`flex-shrink-0 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                    filterCat === c
                      ? filterType === 'service' ? 'border-[#1D5FA8] text-[#1D5FA8]' : 'border-[#0D3B6E] text-[#0D3B6E]'
                      : 'border-transparent text-gray-500 hover:text-gray-800 hover:border-gray-300'
                  }`}
                >
                  {c === '' ? 'All' : c}
                </button>
              ))}
            </div>
          </div>

          {/* Item count bar */}
          {!loading && !fetchError && (
            <div className="px-4 py-2 bg-gray-50 border-b border-gray-100">
              <p className="text-xs text-gray-400">
                {visibleItems.length} {filterType === 'service' ? 'service' : filterType === 'product' ? 'product' : 'item'}{visibleItems.length !== 1 ? 's' : ''}
                {filterCat && <span> in <strong className="text-gray-600">{filterCat}</strong></span>}
                {search && <span> matching <strong className="text-gray-600">&ldquo;{search}&rdquo;</strong></span>}
              </p>
            </div>
          )}

          {/* Product grid */}
          <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 p-4">
              {[...Array(10)].map((_, i) => (
                <div key={i} className="bg-white rounded-xl overflow-hidden border border-gray-100 animate-pulse">
                  {/* Mirrors PosItemCard so the grid doesn't shift on load */}
                  <div className="h-36 bg-gray-200" />
                  <div className="p-3.5 space-y-2">
                    <div className="h-2.5 bg-gray-200 rounded w-1/3" />
                    <div className="h-3.5 bg-gray-200 rounded w-4/5" />
                    <div className="h-3.5 bg-gray-200 rounded w-3/5" />
                    <div className="h-5 bg-gray-200 rounded w-2/5 mt-1" />
                  </div>
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="flex flex-col items-center justify-center text-center p-8 h-full">
              <Package className="w-14 h-14 mb-3 text-red-200" />
              <p className="font-semibold text-red-500 mb-1">Failed to load products</p>
              <p className="text-xs text-gray-400 mb-4">{fetchError}</p>
              <button onClick={() => loadProducts()} className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors">Retry</button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center p-8 h-full">
              <Package className="w-14 h-14 mb-3 text-gray-200" />
              <p className="font-semibold text-gray-500">
                {products.length === 0
                  ? 'Nothing to sell yet'
                  : `No ${filterType === 'service' ? 'services' : filterType === 'product' ? 'products' : 'items'} match`}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {products.length === 0 ? 'Add items to your catalog to start selling.' : 'Try a different search or category.'}
              </p>
            </div>
          ) : (
            <div className="p-4 space-y-6">
              {/* Grouped when showing everything, so a mixed catalog stays
                  scannable; a single flat grid when a type is already chosen. */}
              {SECTIONS.map(({ key, label, items }) => {
                if (!items.length) return null;
                const sectioned = !filterType && visibleProducts.length > 0 && visibleServices.length > 0;
                return (
                  <section key={key}>
                    {sectioned && (
                      <div className="flex items-center gap-2 mb-3">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">{label}</h2>
                        <span className="text-xs text-gray-400">{items.length}</span>
                        <span className="flex-1 h-px bg-gray-100" />
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
                      {items.map(p => (
                        <PosItemCard
                          key={p.id}
                          item={p}
                          inCartQty={cart.find(i => i.product.id === p.id)?.quantity || 0}
                          onSelect={addToCart}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
          </div>
        </div>

        {/* Quote prompt for open-price items */}
        {quoting && (() => {
          const p = quoting.product;
          const value = parseFloat(quoting.amount);
          const lo = Number(p.min_price) || 0;
          const hi = Number(p.max_price) || 0;
          const invalid = !Number.isFinite(value) || value <= 0;
          const belowMin = !invalid && lo > 0 && value < lo;
          const aboveMax = !invalid && hi > 0 && value > hi;
          const blocked = invalid || belowMin || aboveMax;
          const commit = () => { if (blocked) return; addToCart(p, Math.round(value * 100) / 100); setQuoting(null); };
          return (
            <PosModal onClose={() => setQuoting(null)}>
              <div className="bg-white rounded-2xl shadow-2xl w-[min(92vw,380px)] p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-[#1D5FA8] mb-1">Price on request</p>
                <h3 className="text-lg font-bold text-gray-900 mb-1">{p.name}</h3>
                <p className="text-sm text-gray-500 mb-5">Enter the amount agreed with the customer.</p>

                <label className="form-label">Amount (GH₵)</label>
                <input
                  autoFocus
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  className="form-input text-lg font-bold"
                  value={quoting.amount}
                  onChange={e => setQuoting(q => q && ({ ...q, amount: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setQuoting(null); }}
                />
                {(lo > 0 || hi > 0) && (
                  <p className="text-xs text-gray-400 mt-1.5">
                    {lo > 0 && hi > 0 ? `Between GH₵ ${lo.toFixed(2)} and GH₵ ${hi.toFixed(2)}`
                      : lo > 0 ? `Minimum GH₵ ${lo.toFixed(2)}`
                      : `Maximum GH₵ ${hi.toFixed(2)}`}
                  </p>
                )}
                {belowMin && <p className="text-xs text-red-500 mt-1.5">Below the minimum of GH₵ {lo.toFixed(2)}.</p>}
                {aboveMax && <p className="text-xs text-red-500 mt-1.5">Above the maximum of GH₵ {hi.toFixed(2)}.</p>}

                <div className="flex gap-2 mt-5">
                  <button type="button" onClick={() => setQuoting(null)} className="flex-1 px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-semibold transition-colors">Cancel</button>
                  <button type="button" onClick={commit} disabled={blocked} className="flex-1 px-4 py-2.5 rounded-xl bg-[#0D3B6E] hover:bg-[#1A5294] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors">Add to cart</button>
                </div>
              </div>
            </PosModal>
          );
        })()}

        {/* ══ RIGHT: Cart Panel ══ */}
        <div className="w-full lg:w-[340px] xl:w-[380px] flex flex-col bg-white border-l border-gray-200 flex-shrink-0">

          {/* Cart header */}
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-[#0D3B6E]">
            <div className="flex items-center gap-2.5">
              <ShoppingCart className="w-5 h-5 text-white" />
              <span className="font-bold text-white text-base">Current Sale</span>
              {cartCount > 0 && (
                <span className="bg-yellow-400 text-gray-900 text-xs font-extrabold px-2 py-0.5 rounded-full">{cartCount}</span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => { setShowRefundModal(true); setRefundMessage(''); }}
                className="flex items-center gap-1 text-white/70 hover:text-white text-xs font-medium transition-colors px-2 py-1 rounded-lg hover:bg-white/10"
                title="Refund a previous sale"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Refund
              </button>
              {cart.length > 0 && (
                <button
                  onClick={clearCart}
                  className="flex items-center gap-1.5 text-white/60 hover:text-white text-xs font-medium transition-colors px-2 py-1 rounded-lg hover:bg-white/10"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear all
                </button>
              )}
            </div>
          </div>

          {/* Customer info */}
          <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Customer (optional)</p>
            <div className="space-y-2">
              <input
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white placeholder-gray-400"
                placeholder="Customer name"
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
              />
              <input
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white placeholder-gray-400"
                placeholder="Phone number"
                value={customerPhone}
                onChange={e => setCustomerPhone(e.target.value)}
              />
            </div>
          </div>

          {/* Cart items */}
          <div className="flex-1 overflow-y-auto">
            {cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full py-16 text-center px-6">
                <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mb-4">
                  <ShoppingCart className="w-8 h-8 text-gray-300" />
                </div>
                <p className="font-semibold text-gray-400 text-sm">No items yet</p>
                <p className="text-xs text-gray-300 mt-1">Click a product to add it to the sale</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {cart.map((i, idx) => (
                  <div key={i.product.id} className="px-4 py-3 hover:bg-gray-50 transition-colors">
                    <div className="flex items-start gap-3">
                      {/* Index number */}
                      <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-400 text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">{idx + 1}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold text-gray-800 leading-snug truncate">{i.product.name}</p>
                          {i.product.item_type === 'service' && (
                            <span className="text-[9px] font-bold text-[#1D5FA8] bg-[#0D3B6E]/8 px-1.5 py-0.5 rounded-full flex-shrink-0">SVC</span>
                          )}
                          {i.product.item_type === 'bundle' && (
                            <span className="text-[9px] font-bold text-blue-600 bg-blue-100 px-1.5 py-0.5 rounded-full flex-shrink-0">BUNDLE</span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400 mt-0.5">
                          GH₵ {lineUnitPrice(i).toFixed(2)} each
                          {i.unit_price !== undefined && <span className="text-[#1D5FA8] font-medium"> · quoted</span>}
                        </p>
                        {/* Qty controls */}
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={() => updateQty(i.product.id, -1)}
                            className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors"
                          >
                            <Minus className="w-3 h-3 text-gray-600" />
                          </button>
                          <span className="text-sm font-bold text-gray-900 w-7 text-center tabular-nums">{i.quantity}</span>
                          <button
                            onClick={() => updateQty(i.product.id, 1)}
                            className="w-7 h-7 rounded-lg bg-[#0D3B6E] hover:bg-[#1A5294] flex items-center justify-center transition-colors"
                          >
                            <Plus className="w-3 h-3 text-white" />
                          </button>
                        </div>
                        {i.product.track_serials && (
                          <SerialFields productId={i.product.id} count={i.quantity} values={i.serials || []}
                            onChange={serials => setCart(prev => prev.map(x => x.product.id === i.product.id ? { ...x, serials } : x))} />
                        )}
                      </div>
                      {/* Subtotal + remove */}
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        <button
                          onClick={() => removeFromCart(i.product.id)}
                          className="text-gray-300 hover:text-red-400 transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <span className="text-sm font-extrabold text-gray-900 tabular-nums">
                          GH₵ {(lineUnitPrice(i) * i.quantity).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && !showPayModal && (
            <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}

          {/* Totals + Charge */}
          <div className="border-t border-gray-200 bg-white">
            {/* Summary rows */}
            <div className="px-5 py-3 space-y-1.5 border-b border-gray-100">
              <div className="flex justify-between text-sm text-gray-500">
                <span>Items ({cartCount})</span>
                <span className="tabular-nums">GH₵ {cartSubtotal.toFixed(2)}</span>
              </div>
              {taxAmount > 0 && (
                <div className="flex justify-between text-sm text-gray-500">
                  <span>Tax ({taxRate}%)</span>
                  <span className="tabular-nums">GH₵ {taxAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold text-gray-900 pt-1">
                <span>Total</span>
                <span className="tabular-nums text-[#0D3B6E]">GH₵ {cartTotal.toFixed(2)}</span>
              </div>
            </div>
            {/* Charge button */}
            <div className="px-4 py-4">
              <button
                onClick={openPayModal}
                disabled={cart.length === 0}
                className="w-full bg-[#0D3B6E] hover:bg-[#1A5294] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold py-4 rounded-2xl text-base transition-all flex items-center justify-center gap-2.5 shadow-md"
              >
                {!currentShift ? (
                  'Open shift to charge'
                ) : (
                  <>
                    <Banknote className="w-5 h-5" />
                    {cart.length === 0 ? 'Add items to charge' : `Charge  GH₵ ${cartTotal.toFixed(2)}`}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ══ Payment Modal ══ */}
      {showPayModal && (
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={closePayModal}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden">

            {/* Header */}
            <div className="bg-[#0D3B6E] px-4 sm:px-6 py-3 flex items-center justify-between shrink-0">
              <div>
                <p className="text-white/60 text-[10px] sm:text-xs font-medium uppercase tracking-widest">Amount Due</p>
                <p className="text-white font-extrabold text-2xl sm:text-3xl tabular-nums">GH₵ {cartTotal.toFixed(2)}</p>
              </div>
              <button
                type="button"
                onClick={closePayModal}
                className="text-white/50 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0 p-4 sm:p-5 space-y-3">
              {error && <div className="bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-2.5 rounded-xl">{error}</div>}

              {/* Payment method */}
              <div>
                <p className="text-[10px] sm:text-xs font-bold text-gray-400 uppercase tracking-widest mb-1.5">Payment Method</p>
                <div className="grid grid-cols-4 sm:grid-cols-2 gap-1.5 sm:gap-2">
                  {PAYMENT_METHODS.map(m => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        disabled={offline && m.value !== 'cash'}
                        title={offline && m.value !== 'cash' ? 'Needs a connection' : undefined}
                        onClick={() => setPaymentMethod(m.value)}
                        className={`flex flex-col items-center gap-1 sm:gap-2 py-2 sm:py-3 rounded-xl border-2 text-[10px] sm:text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                          paymentMethod === m.value
                            ? 'border-[#0D3B6E] bg-blue-50 text-[#0D3B6E]'
                            : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-600'
                        }`}
                      >
                        <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                        <span className="leading-tight text-center">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
                {paymentMethod === 'card' && (
                  <p className="text-[11px] text-gray-500 mt-1.5 leading-snug">
                    QR on customer screen — use <strong>Customer screen</strong> in the toolbar.
                  </p>
                )}
                {paymentMethod === 'card_terminal' && (
                  <p className="text-[11px] text-gray-500 mt-1.5 leading-snug">
                    QR on customer screen. Serve next customer while payment completes.
                    {vtConfigured === false && (
                      <span className="block text-amber-700 mt-1">VT not configured in Platform Settings.</span>
                    )}
                  </p>
                )}
                {paymentMethod === 'momo' && (
                  <p className="text-[11px] text-gray-500 mt-1.5 leading-snug">Customer pays via Paystack MoMo.</p>
                )}
              </div>

              {/* Cash numpad */}
              {paymentMethod === 'cash' && (
                <div>
                  <p className="text-[10px] sm:text-xs font-bold text-gray-400 uppercase tracking-widest mb-1.5">Amount Tendered</p>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-right mb-2">
                    <p className="text-xl sm:text-2xl font-extrabold text-gray-900 tabular-nums">
                      GH₵ {amountTendered || '0.00'}
                    </p>
                    {parseFloat(amountTendered) >= cartTotal && (
                      <p className="text-xs sm:text-sm font-semibold text-green-600 mt-0.5">
                        Change: GH₵ {(parseFloat(amountTendered) - cartTotal).toFixed(2)}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1 mb-2">
                    {[cartTotal, Math.ceil(cartTotal / 10) * 10, Math.ceil(cartTotal / 50) * 50, Math.ceil(cartTotal / 100) * 100]
                      .filter((v, i, a) => a.indexOf(v) === i)
                      .map(amt => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setAmountTendered(amt.toFixed(2))}
                          className={`py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                            parseFloat(amountTendered) === amt
                              ? 'border-[#0D3B6E] bg-blue-50 text-[#0D3B6E]'
                              : 'border-gray-200 text-gray-600 hover:border-blue-300'
                          }`}
                        >
                          {amt % 1 === 0 ? amt.toFixed(0) : amt.toFixed(2)}
                        </button>
                      ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {['1','2','3','4','5','6','7','8','9','.','0','⌫'].map(k => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          if (k === '⌫') {
                            setAmountTendered(p => p.slice(0, -1) || '');
                          } else if (k === '.' && amountTendered.includes('.')) {
                            return;
                          } else {
                            const next = amountTendered + k;
                            const parts = next.split('.');
                            if (parts[1]?.length > 2) return;
                            setAmountTendered(next);
                          }
                        }}
                        className={`py-2 sm:py-2.5 rounded-lg text-sm font-bold transition-all active:scale-95 ${
                          k === '⌫'
                            ? 'bg-red-50 text-red-500 hover:bg-red-100'
                            : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                        }`}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Complete button — pinned below scroll area */}
            <div className="shrink-0 border-t border-gray-100 bg-white p-4 pt-3">
              <button
                type="button"
                onClick={completeSale}
                disabled={processing || (paymentMethod === 'cash' && (!amountTendered || parseFloat(amountTendered) < cartTotal))}
                className="w-full bg-green-600 hover:bg-green-500 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold py-3 sm:py-3.5 rounded-xl text-sm sm:text-base transition-all flex items-center justify-center gap-2 shadow-md"
              >
                <CheckCircle2 className="w-5 h-5" />
                {processing
                  ? 'Processing…'
                  : paymentMethod === 'card'
                    ? 'Send to customer screen'
                    : paymentMethod === 'momo'
                      ? 'Pay with Mobile Money'
                      : paymentMethod === 'card_terminal'
                        ? 'Send to customer screen'
                        : 'Complete Sale'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ Receipt Modal ══ */}
      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">

            {/* Success header */}
            <div className="bg-green-600 px-6 py-6 text-center no-print">
              <div className="w-14 h-14 bg-white rounded-full flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-8 h-8 text-green-600" />
              </div>
              <h2 className="font-extrabold text-white text-xl">Sale Complete!</h2>
              <p className="text-green-100 text-sm mt-1 font-mono">{receipt.order_number}</p>
            </div>

            {/* Receipt — thermal print target */}
            <div id="pos-receipt-print" className="p-5 max-h-[50vh] overflow-y-auto">
              {/* Store info */}
              <div className="text-center mb-4 pb-4 border-b border-dashed border-gray-200">
                <p className="font-extrabold text-gray-900 text-sm">GEMS Store</p>
                <p className="text-xs text-gray-500 mt-1 font-mono">{receipt.order_number}</p>
                <p className="text-xs text-gray-400 mt-0.5">{new Date(receipt.createdAt).toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                {receipt.customer_name !== 'Walk-in Customer' && (
                  <p className="text-xs text-gray-500 mt-1">Customer: <strong>{receipt.customer_name}</strong></p>
                )}
              </div>

              {/* Items */}
              <div className="space-y-2 mb-4">
                {receipt.items.map(i => (
                  <div key={i.product.id} className="flex justify-between items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-800 font-medium truncate">{i.product.name}</p>
                      <p className="text-xs text-gray-400">{i.quantity} &times; GH₵ {parseFloat(String(i.product.price)).toFixed(2)}</p>
                    </div>
                    <span className="text-sm font-bold text-gray-900 tabular-nums flex-shrink-0">
                      GH₵ {(i.product.price * i.quantity).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Totals */}
              <div className="border-t border-dashed border-gray-200 pt-3 space-y-1.5">
                {receipt.tax_amount > 0 && (
                  <>
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Subtotal</span>
                      <span className="tabular-nums">GH₵ {receipt.subtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Tax</span>
                      <span className="tabular-nums">GH₵ {receipt.tax_amount.toFixed(2)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between font-extrabold text-gray-900 text-base">
                  <span>Total Paid</span>
                  <span className="tabular-nums">GH₵ {receipt.total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Payment Method</span>
                  <span className="font-medium">{paymentMethodLabel(receipt.payment_method)}</span>
                </div>
                {receipt.payment_method === 'cash' && (
                  <>
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Cash Tendered</span>
                      <span className="tabular-nums">GH₵ {receipt.amount_tendered.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-green-600">
                      <span>Change</span>
                      <span className="tabular-nums">GH₵ {receipt.change.toFixed(2)}</span>
                    </div>
                  </>
                )}
              </div>
              <p className="text-center text-xs text-gray-400 mt-4">Thank you for your purchase!</p>
            </div>

            {/* Actions */}
            <div className="flex gap-3 px-5 pb-5 pt-2 border-t border-gray-100 no-print">
              <button
                onClick={printReceipt}
                className="flex-1 flex items-center justify-center gap-2 border-2 border-gray-200 text-gray-600 hover:bg-gray-50 font-semibold py-3 rounded-xl text-sm transition-colors"
              >
                <PrinterIcon className="w-4 h-4" /> Print Receipt
              </button>
              <button
                onClick={() => setReceipt(null)}
                className="flex-1 bg-[#0D3B6E] hover:bg-[#1A5294] text-white font-extrabold py-3 rounded-xl text-sm transition-colors"
              >
                New Sale
              </button>
            </div>
          </div>
        </div>
      )}

      {showOpenShift && (
        <PosModal onClose={() => setShowOpenShift(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h2 className="font-bold text-lg mb-4 flex items-center gap-2"><Clock className="w-5 h-5" /> Open Shift</h2>
            <label className="form-label">Cashier name</label>
            <input
              className="form-input mb-3"
              type="text"
              placeholder={user?.name || 'Cashier name'}
              value={cashierName}
              onChange={e => setCashierName(e.target.value)}
            />
            <p className="text-xs text-gray-500 mb-4">
              Leave blank to use {user?.name || 'your account name'}.
            </p>
            <label className="form-label">Opening float (cash in drawer)</label>
            <input className="form-input mb-4" type="number" min="0" step="0.01" value={openingFloat} onChange={e => setOpeningFloat(e.target.value)} />
            {shiftMessage && <p className="text-sm text-red-600 mb-3">{shiftMessage}</p>}
            <button className="btn-primary w-full" onClick={openShift} disabled={shiftProcessing}>{shiftProcessing ? 'Opening…' : 'Start Shift'}</button>
          </div>
        </PosModal>
      )}

      {showCloseShift && (
        <PosModal onClose={() => setShowCloseShift(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 className="font-bold text-lg mb-4 flex items-center gap-2"><FileText className="w-5 h-5" /> Close Shift</h2>
            <p className="text-sm text-gray-500 mb-3">Expected cash: GH₵ {parseFloat(currentShift?.expected_cash ?? currentShift?.opening_float ?? 0).toFixed(2)}</p>
            <label className="form-label">Actual cash counted</label>
            <input className="form-input mb-3" type="number" min="0" step="0.01" value={actualCash} onChange={e => setActualCash(e.target.value)} />
            <label className="form-label">Notes (optional)</label>
            <input className="form-input mb-4" value={closeNotes} onChange={e => setCloseNotes(e.target.value)} />
            {shiftMessage && <p className="text-sm text-red-600 mb-3">{shiftMessage}</p>}
            <button className="btn-primary w-full" onClick={closeShift} disabled={shiftProcessing}>{shiftProcessing ? 'Closing…' : 'Close & Print Z-Report'}</button>
          </div>
        </PosModal>
      )}

      {zReport && (
        <PosModal onClose={() => setZReport(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
            <h2 className="font-bold text-lg mb-4">Z-Report — {zReport.shift_number}</h2>
            {zReport.cashier_name && (
              <p className="text-sm text-gray-500 mb-3">Cashier: {zReport.cashier_name}</p>
            )}
            <div className="space-y-2 text-sm font-mono">
              {[
                ['Sales count', zReport.sales_count],
                ['Sales total', `GH₵ ${parseFloat(zReport.sales_total || 0).toFixed(2)}`],
                ['Refunds', `GH₵ ${parseFloat(zReport.refunds_total || 0).toFixed(2)}`],
                ['Cash sales', `GH₵ ${parseFloat(zReport.cash_sales || 0).toFixed(2)}`],
                ['Card', `GH₵ ${parseFloat(zReport.card_total || 0).toFixed(2)}`],
                ['Mobile money', `GH₵ ${parseFloat(zReport.momo_total || 0).toFixed(2)}`],
                ['Opening float', `GH₵ ${parseFloat(zReport.opening_float || 0).toFixed(2)}`],
                ['Expected cash', `GH₵ ${parseFloat(zReport.expected_cash || 0).toFixed(2)}`],
                ['Actual cash', `GH₵ ${parseFloat(zReport.actual_cash || 0).toFixed(2)}`],
                ['Variance', `GH₵ ${parseFloat(zReport.cash_variance || 0).toFixed(2)}`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-gray-50 py-1"><span className="text-gray-500">{k}</span><span className="font-semibold">{v}</span></div>
              ))}
            </div>
            <button className="btn-secondary w-full mt-4" onClick={() => window.print()}>Print</button>
            <button className="btn-primary w-full mt-2" onClick={() => setZReport(null)}>Done</button>
          </div>
        </PosModal>
      )}

      {pendingToCancel && (
        <PosModal onClose={() => !cancelProcessing && setPendingToCancel(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-11 h-11 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h2 className="font-bold text-lg text-gray-900">Cancel pending payment?</h2>
                <p className="text-sm text-gray-500 mt-1">
                  This will cancel the unpaid order and release reserved stock. Only cancel if the customer is not paying.
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-gray-50 border border-gray-100 p-3 text-sm mb-5 space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Customer</span>
                <span className="font-medium text-gray-900 text-right">{pendingToCancel.customer_name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Order</span>
                <span className="font-mono font-medium text-gray-900">{pendingToCancel.order_number}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Amount</span>
                <span className="font-bold text-[#0D3B6E] tabular-nums">GH₵ {Number(pendingToCancel.total).toFixed(2)}</span>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-secondary flex-1"
                disabled={cancelProcessing}
                onClick={() => setPendingToCancel(null)}
              >
                Keep waiting
              </button>
              <button
                type="button"
                className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl"
                disabled={cancelProcessing}
                onClick={confirmCancelPending}
              >
                {cancelProcessing ? 'Cancelling…' : 'Yes, cancel payment'}
              </button>
            </div>
          </div>
        </PosModal>
      )}

      {/* Refund modal */}
      {showRefundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowRefundModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-extrabold text-gray-900 text-lg flex items-center gap-2"><RotateCcw className="w-5 h-5" /> Refund Sale</h2>
              <button onClick={() => setShowRefundModal(false)} className="p-1 rounded-lg hover:bg-gray-100"><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <p className="text-sm text-gray-500 mb-4">Enter the receipt number from a completed POS sale. Stock and ledger entries will be reversed.</p>
            <div className="space-y-3">
              <div>
                <label className="form-label">Receipt / Order Number</label>
                <input className="form-input font-mono" placeholder="POS-1739..." value={refundOrderNumber} onChange={e => setRefundOrderNumber(e.target.value)} />
              </div>
              <div>
                <label className="form-label">Reason (optional)</label>
                <input className="form-input" placeholder="Wrong item, customer return…" value={refundReason} onChange={e => setRefundReason(e.target.value)} />
              </div>
              {refundMessage && (
                <p className={`text-sm px-3 py-2 rounded-lg ${refundMessage.includes('failed') || refundMessage.includes('Enter') ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
                  {refundMessage}
                </p>
              )}
              <button onClick={processRefund} disabled={refundProcessing} className="w-full bg-[#0D3B6E] hover:bg-[#1A5294] disabled:opacity-50 text-white font-bold py-3 rounded-xl">
                {refundProcessing ? 'Processing…' : 'Process Full Refund'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
  );
}

/** One box per unit for a product sold by serial number, suggesting the units in stock. */
function SerialFields({ productId, count, values, onChange }: { productId: string; count: number; values: string[]; onChange: (v: string[]) => void }) {
  const [inStock, setInStock] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    api.get('/serials', { params: { product_id: productId, status: 'in_stock' } })
      .then(r => { if (live) setInStock((r.data.data || []).map((u: { serial: string }) => u.serial)); })
      .catch(() => {});
    return () => { live = false; };
  }, [productId]);
  const listId = `serials-${productId}`;
  const taken = new Set(values.map(v => v.trim()).filter(Boolean));
  return (
    <div className="mt-2 space-y-1">
      <datalist id={listId}>{inStock.filter(s => !taken.has(s)).map(s => <option key={s} value={s} />)}</datalist>
      {Array.from({ length: count }, (_, n) => (
        <input key={n} list={listId} value={values[n] || ''} placeholder={count > 1 ? `Serial no. ${n + 1}` : 'Serial no.'}
          aria-label={`Serial number ${n + 1}`}
          onChange={e => { const next = [...values]; next[n] = e.target.value; onChange(next); }}
          className="w-full rounded-md border border-gray-200 px-2 py-1 text-xs font-mono focus:border-[#0D3B6E] focus:outline-none" />
      ))}
    </div>
  );
}
