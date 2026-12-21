'use client';
import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import api from '@/lib/api';
import {
  Bell, ShoppingCart, Package, Truck, Users, ClipboardCheck, CreditCard, Briefcase, Wallet, ShieldCheck, Megaphone, type LucideIcon,
} from 'lucide-react';

export interface AppNotification {
  id: string;
  _id?: string;
  event: string;
  category: string;
  title: string;
  message: string;
  link: string;
  actor_name?: string;
  read_at?: string | null;
  createdAt: string;
}

export const CATEGORIES: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  sales:       { label: 'Sales',       icon: ShoppingCart,   tone: 'bg-emerald-50 text-emerald-700' },
  stock:       { label: 'Stock',       icon: Package,        tone: 'bg-amber-50 text-amber-700' },
  procurement: { label: 'Procurement', icon: Truck,          tone: 'bg-sky-50 text-sky-700' },
  hr:          { label: 'People',      icon: Users,          tone: 'bg-violet-50 text-violet-700' },
  work:        { label: 'Tasks',       icon: ClipboardCheck, tone: 'bg-blue-50 text-[#0D3B6E]' },
  projects:    { label: 'Projects',    icon: Briefcase,      tone: 'bg-indigo-50 text-indigo-700' },
  finance:     { label: 'Money',       icon: Wallet,         tone: 'bg-teal-50 text-teal-700' },
  billing:     { label: 'Billing',     icon: CreditCard,     tone: 'bg-rose-50 text-rose-700' },
  security:    { label: 'Your account', icon: ShieldCheck,   tone: 'bg-slate-100 text-slate-700' },
  team:        { label: 'Team',        icon: Megaphone,      tone: 'bg-orange-50 text-orange-700' },
};
export const categoryOf = (c: string) => CATEGORIES[c] || { label: 'General', icon: Bell, tone: 'bg-gray-100 text-gray-600' };

/** "just now", "5 min ago", "3 h ago", "yesterday", or a date. */
export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const normalise = (n: AppNotification): AppNotification => ({ ...n, id: n.id || String(n._id) });

// Tells every open bell and list in this tab that read state changed.
export const CHANGED = 'gems:notifications-changed';
export const ARRIVED = 'gems:notification-arrived';
export const announceChange = () => window.dispatchEvent(new Event(CHANGED));

export async function markRead(n: AppNotification) {
  if (n.read_at) return;
  await api.patch(`/notifications/${n.id}/read`).catch(() => {});
  announceChange();
}
export async function markAllRead() {
  await api.post('/notifications/read-all');
  announceChange();
}

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:5000';

/**
 * The latest few notifications and the unread count, kept current: new ones
 * arrive over the socket the moment they are sent, and a slow poll covers a
 * dropped connection.
 */
export function useNotifications({ limit = 8, onNew }: { limit?: number; onNew?: (n: AppNotification) => void } = {}) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/notifications', { params: { limit } });
      setItems((r.data.data || []).map(normalise));
      setUnread(r.data.unread || 0);
    } catch { /* offline: keep what we have */ }
    finally { setLoading(false); }
  }, [limit]);

  useEffect(() => {
    load();
    const poll = setInterval(load, 120_000);
    window.addEventListener(CHANGED, load);
    return () => { clearInterval(poll); window.removeEventListener(CHANGED, load); };
  }, [load]);

  useEffect(() => {
    const token = localStorage.getItem('gems_token');
    if (!token) return;
    const socket = io(SOCKET_URL, { transports: ['websocket'], auth: { token } });
    socket.on('notification', (raw: AppNotification) => {
      const n = normalise(raw);
      setItems(list => [n, ...list.filter(x => x.id !== n.id)].slice(0, limit));
      setUnread(c => c + 1);
      onNew?.(n);
      // Let a full list (the notifications page) pick it up too.
      window.dispatchEvent(new Event(ARRIVED));
    });
    return () => { socket.disconnect(); };
    // onNew is a callback from the caller; reconnecting on each render would drop messages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit]);

  return { items, unread, loading, reload: load };
}
