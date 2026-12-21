'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Bell, CheckCheck, Loader, Settings } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { toast } from '@/components/ui';
import api from '@/lib/api';
import {
  type AppNotification, CATEGORIES, CHANGED, ARRIVED, categoryOf, timeAgo, markRead, markAllRead,
} from '@/lib/notifications';

const PAGE = 30;
const normalise = (n: AppNotification): AppNotification => ({ ...n, id: n.id || String(n._id) });

export default function NotificationsPage() {
  const router = useRouter();
  const [show, setShow] = useState<'all' | 'unread'>('all');
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const params = useCallback((before?: string) => ({
    limit: PAGE,
    ...(show === 'unread' && { unread: 'true' }),
    ...(category && { category }),
    ...(before && { before }),
  }), [show, category]);

  // Reloads as many as are on screen, so marking one read doesn't collapse the list.
  const load = useCallback(async (count = PAGE) => {
    try {
      const r = await api.get('/notifications', { params: { ...params(), limit: Math.min(100, Math.max(PAGE, count)) } });
      setItems((r.data.data || []).map(normalise));
      setUnread(r.data.unread || 0);
      setHasMore(!!r.data.has_more);
    } catch {
      toast.error('Could not load notifications');
    } finally { setLoading(false); }
  }, [params]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const refresh = () => load(items.length);
    window.addEventListener(CHANGED, refresh);
    window.addEventListener(ARRIVED, refresh);
    return () => { window.removeEventListener(CHANGED, refresh); window.removeEventListener(ARRIVED, refresh); };
  }, [load, items.length]);

  const loadMore = async () => {
    const last = items[items.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const r = await api.get('/notifications', { params: params(last.createdAt) });
      const more = (r.data.data || []).map(normalise);
      setItems(list => [...list, ...more.filter((m: AppNotification) => !list.some(x => x.id === m.id))]);
      setHasMore(!!r.data.has_more);
    } catch {
      toast.error('Could not load more');
    } finally { setLoadingMore(false); }
  };

  const open = async (n: AppNotification) => {
    await markRead(n);
    if (n.link) router.push(n.link);
  };

  const readAll = async () => {
    try { await markAllRead(); toast.success('All caught up'); }
    catch { toast.error('Could not mark them read'); }
  };

  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${active ? 'bg-[#0D3B6E] text-white' : 'text-gray-600 hover:bg-gray-100'}`;

  return (
    <AppLayout title="Notifications" subtitle={unread ? `${unread} unread` : "You're all caught up"}>
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-white border border-gray-200 rounded-xl p-1 shadow-sm">
            <button className={chip(show === 'all')} onClick={() => { if (show !== 'all') { setLoading(true); setShow('all'); } }}>All</button>
            <button className={chip(show === 'unread')} onClick={() => { if (show !== 'unread') { setLoading(true); setShow('unread'); } }}>
              Unread{unread > 0 && <span className="ml-1.5 text-xs opacity-80">{unread}</span>}
            </button>
          </div>
          <select value={category} onChange={e => { setLoading(true); setCategory(e.target.value); }} aria-label="Category"
            className="h-10 px-3 rounded-xl border border-gray-200 bg-white text-sm text-gray-700 shadow-sm">
            <option value="">All categories</option>
            {Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
          </select>
          <Link href="/account/notifications"
            className="ml-auto inline-flex items-center gap-1.5 h-10 px-3 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-100">
            <Settings className="w-4 h-4" /> Settings
          </Link>
          {unread > 0 && (
            <button onClick={readAll}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl text-sm font-medium text-[#0D3B6E] hover:bg-blue-50">
              <CheckCheck className="w-4 h-4" /> Mark all read
            </button>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-16 flex justify-center"><Loader className="w-5 h-5 text-gray-300 animate-spin" /></div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center">
              <Bell className="w-10 h-10 text-gray-200 mx-auto mb-3" />
              <p className="text-sm font-medium text-gray-600">
                {show === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </p>
              <p className="text-xs text-gray-400 mt-1">Orders, stock alerts, approvals and tasks for you will show up here.</p>
            </div>
          ) : (
            items.map(n => {
              const cat = categoryOf(n.category); const Icon = cat.icon;
              return (
                <button key={n.id} onClick={() => open(n)}
                  className={`w-full text-left flex items-start gap-4 px-5 py-4 border-b border-gray-50 last:border-0 hover:bg-gray-50 ${n.read_at ? '' : 'bg-blue-50/40'}`}>
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${cat.tone}`}><Icon className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={`text-sm ${n.read_at ? 'text-gray-700' : 'text-gray-900 font-semibold'}`}>{n.title}</span>
                      <span className="text-xs text-gray-400 flex-shrink-0">{timeAgo(n.createdAt)}</span>
                    </span>
                    {n.message && <span className="block text-sm text-gray-500 mt-1 leading-relaxed">{n.message}</span>}
                    <span className="block text-xs text-gray-400 mt-1.5">
                      {cat.label}{n.actor_name ? ` · by ${n.actor_name}` : ''}
                    </span>
                  </span>
                  {!n.read_at && <span className="w-2.5 h-2.5 rounded-full bg-[#0D3B6E] mt-1.5 flex-shrink-0" aria-label="Unread" />}
                </button>
              );
            })
          )}
        </div>

        {hasMore && !loading && (
          <div className="flex justify-center">
            <button onClick={loadMore} disabled={loadingMore}
              className="h-10 px-5 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
