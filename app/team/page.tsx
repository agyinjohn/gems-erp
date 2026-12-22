'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Megaphone, MessagesSquare } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import NoticeBoard from '@/components/team/NoticeBoard';
import StaffChat from '@/components/team/StaffChat';
import api from '@/lib/api';

type Tab = 'notices' | 'chat';

/** The team's own space: the notice board and chat between colleagues. */
export default function TeamPage() {
  const router = useRouter();
  // A link such as /team?tab=chat opens straight onto the messages.
  const linked = useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get('tab'), () => null);
  const [picked, setPicked] = useState<Tab | null>(null);
  const tab: Tab = picked ?? (linked === 'chat' ? 'chat' : 'notices');
  const [unread, setUnread] = useState<{ notices: number; chat: number }>({ notices: 0, chat: 0 });

  useEffect(() => {
    api.get('/announcements/unread-count').then(r => setUnread(u => ({ ...u, notices: r.data.data.count }))).catch(() => {});
    api.get('/staff-chat/unread').then(r => setUnread(u => ({ ...u, chat: r.data.data.count }))).catch(() => {});
  }, []);

  const pick = (t: Tab) => { setPicked(t); router.replace(t === 'chat' ? '/team?tab=chat' : '/team'); };
  const noticesSeen = useCallback((n: number) => setUnread(u => ({ ...u, notices: n })), []);
  const chatUnread = useCallback((n: number) => setUnread(u => ({ ...u, chat: n })), []);

  return (
    <AppLayout title="Team" subtitle="Notices and messages between colleagues">
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit mb-5">
        {([
          { key: 'notices' as const, label: 'Notice board', icon: Megaphone, count: unread.notices },
          { key: 'chat' as const, label: 'Messages', icon: MessagesSquare, count: unread.chat },
        ]).map(t => (
          <button key={t.key} onClick={() => pick(t.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === t.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
            <t.icon className="w-4 h-4" />{t.label}
            {t.count > 0 && <span className="bg-[#0D3B6E] text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">{t.count}</span>}
          </button>
        ))}
      </div>
      {tab === 'notices' ? <div className="max-w-3xl"><NoticeBoard onUnread={noticesSeen} /></div> : <StaffChat onUnread={chatUnread} />}
    </AppLayout>
  );
}
