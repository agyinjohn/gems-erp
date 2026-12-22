// What the till keeps on the device so it can go on selling with no connection:
// the catalogue, the open shift, and the cash sales it has not sent yet.
//
// Everything is stored per business and per person, so a shared tablet never
// sends one cashier's sales under another's login.

export interface QueuedLine { product_id: string; name: string; quantity: number; till_price: number; unit_price?: number }
export interface QueuedSale {
  client_sale_id: string;
  sold_at: string;
  shift_id: string | null;
  items: QueuedLine[];
  total: number;
  amount_tendered: number;
  customer_name: string;
  customer_phone: string;
  /** Set when the server refused it: it stays here for a manager to look at. */
  problem?: string;
}

const scope = (tenantId?: string | null, userId?: string | null) => `${tenantId || 'none'}:${userId || 'none'}`;
const key = (what: string, tenantId?: string | null, userId?: string | null) => `gems_till_${what}:${scope(tenantId, userId)}`;

function read<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; }
}
function write(k: string, v: unknown): boolean {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
}

/** An id for a sale, made on the till: 16 letters and digits. */
export function newSaleId(): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

/** True when a request never reached the server, as opposed to the server saying no. */
export const isNetworkError = (e: unknown) => {
  const err = e as { response?: unknown; code?: string; message?: string };
  return !err?.response && (err?.code === 'ERR_NETWORK' || err?.code === 'ECONNABORTED' || /network|timeout/i.test(err?.message || '') || (typeof navigator !== 'undefined' && !navigator.onLine));
};

// ── Catalogue ────────────────────────────────────────────────────────────────

export interface Catalogue<P> { products: P[]; savedAt: string }

export function saveCatalogue<P>(tenantId: string | undefined, userId: string | undefined, products: P[]) {
  write(key('catalogue', tenantId, userId), { products, savedAt: new Date().toISOString() });
}
export const saveTaxRate = (tenantId: string | undefined, rate: number) => write(key('tax', tenantId, ''), rate);
export const loadTaxRate = (tenantId: string | undefined) => read<number>(key('tax', tenantId, ''), 0);
export function loadCatalogue<P>(tenantId: string | undefined, userId: string | undefined): Catalogue<P> | null {
  return read<Catalogue<P> | null>(key('catalogue', tenantId, userId), null);
}
/** Take sold units off the saved catalogue, so an offline till does not sell what it has already sold. */
export function takeFromCatalogue(tenantId: string | undefined, userId: string | undefined, lines: { product_id: string; quantity: number }[]) {
  const c = loadCatalogue<{ id: string; stock_qty: number; item_type?: string }>(tenantId, userId);
  if (!c) return;
  for (const l of lines) {
    const p = c.products.find((x) => x.id === l.product_id);
    if (p && (p.item_type || 'product') === 'product') p.stock_qty = Math.max(0, p.stock_qty - l.quantity);
  }
  write(key('catalogue', tenantId, userId), c);
}

// ── Shift ────────────────────────────────────────────────────────────────────

export function saveShift(tenantId: string | undefined, userId: string | undefined, shift: unknown) {
  if (shift) write(key('shift', tenantId, userId), shift);
  else { try { localStorage.removeItem(key('shift', tenantId, userId)); } catch { /* nothing kept */ } }
}
export function loadShift<S>(tenantId: string | undefined, userId: string | undefined): S | null {
  return read<S | null>(key('shift', tenantId, userId), null);
}

// ── Unsent sales ─────────────────────────────────────────────────────────────

export const loadQueue = (tenantId?: string, userId?: string) => read<QueuedSale[]>(key('queue', tenantId, userId), []);
const saveQueue = (tenantId: string | undefined, userId: string | undefined, q: QueuedSale[]) => write(key('queue', tenantId, userId), q);

/** Keep a sale to send later. False when the device has no room left, so the cashier can be told. */
export function queueSale(tenantId: string | undefined, userId: string | undefined, sale: QueuedSale): boolean {
  return saveQueue(tenantId, userId, [...loadQueue(tenantId, userId), sale]);
}
export function dropFromQueue(tenantId: string | undefined, userId: string | undefined, id: string) {
  saveQueue(tenantId, userId, loadQueue(tenantId, userId).filter((s) => s.client_sale_id !== id));
}
export function markProblem(tenantId: string | undefined, userId: string | undefined, id: string, problem: string | undefined) {
  saveQueue(tenantId, userId, loadQueue(tenantId, userId).map((s) => (s.client_sale_id === id ? { ...s, problem } : s)));
}
