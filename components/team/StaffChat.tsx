'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Users, MessageSquarePlus, ArrowLeft, Loader2, Trash2, Search, UserPlus, LogOut, Pencil } from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Modal, Spinner, toast } from '@/components/ui';
import { useLiveEvents, errorText, chatTime, roleName } from '@/lib/team';

interface Person { id: string; name: string; role: string; branch: string | null }
interface Conv {
  id: string; kind: 'direct' | 'group'; name: string; members: { id: string; name: string }[]; created_by: string | null;
  last_message_at: string | null; last_message_preview: string; last_sender_name: string; unread: number;
}
interface Msg { id: string; conversation_id: string; sender_id: string; sender_name: string; body: string; deleted: boolean; created_at: string }

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?';
const addOnce = (list: Msg[], m: Msg) => {
  const i = list.findIndex(x => x.id === m.id);
  if (i >= 0) { const copy = [...list]; copy[i] = m; return copy; }  // e.g. a removed message
  return [...list, m];
};

export default function StaffChat({ onUnread }: { onUnread?: (n: number) => void }) {
  const { user } = useAuth();
  const me = user?.id ? String(user.id) : '';
  const [convs, setConvs] = useState<Conv[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [more, setMore] = useState(false);
  const [msgLoading, setMsgLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [picker, setPicker] = useState<'direct' | 'group' | 'add' | null>(null);
  const [search, setSearch] = useState('');
  const [groupName, setGroupName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [renaming, setRenaming] = useState(false);
  // The open chat, for socket handlers that outlive a render.
  const openRef = useRef<string | null>(null);
  useEffect(() => { openRef.current = openId; }, [openId]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const open = convs.find(c => c.id === openId) || null;

  const loadConvs = useCallback(async () => {
    try {
      const r = await api.get('/staff-chat/conversations');
      const list: Conv[] = r.data.data;
      // The open chat is being read as it arrives.
      const shown = list.map(c => (c.id === openRef.current ? { ...c, unread: 0 } : c));
      setConvs(shown);
    } catch (e) { toast.error(errorText(e, 'Could not load your chats')); }
    finally { setLoading(false); }
  }, []);

  // The tab's badge follows the list.
  useEffect(() => { onUnread?.(convs.filter(c => c.unread).length); }, [convs, onUnread]);

  useEffect(() => { loadConvs(); }, [loadConvs]);
  useEffect(() => { api.get('/staff-chat/people').then(r => setPeople(r.data.data)).catch(() => {}); }, []);

  const markRead = (id: string) => api.post(`/staff-chat/conversations/${id}/read`).catch(() => {});

  const openConv = useCallback(async (id: string) => {
    setOpenId(id); openRef.current = id;
    setMessages([]); setMore(false); setMsgLoading(true); stickToBottom.current = true;
    try {
      const r = await api.get(`/staff-chat/conversations/${id}/messages`);
      if (openRef.current === id) { setMessages(r.data.data); setMore(r.data.more); }
      markRead(id);
      setConvs(list => list.map(c => (c.id === id ? { ...c, unread: 0 } : c)));
    } catch (e) { toast.error(errorText(e, 'Could not open the chat')); }
    finally { setMsgLoading(false); }
  }, []);

  const loadOlder = async () => {
    if (!openId || !messages.length) return;
    stickToBottom.current = false;
    const r = await api.get(`/staff-chat/conversations/${openId}/messages`, { params: { before: messages[0].created_at } });
    setMessages(m => [...r.data.data, ...m]); setMore(r.data.more);
  };

  useLiveEvents({
    staff_message: (m: Msg) => {
      if (m.conversation_id === openRef.current) {
        stickToBottom.current = true;
        setMessages(list => addOnce(list, m));
        if (m.sender_id !== me) markRead(m.conversation_id);
      }
      loadConvs();
    },
    staff_conversation: () => loadConvs(),
  }, () => {
    // Back after a dropped connection: catch up on the list and the open chat.
    loadConvs();
    const id = openRef.current;
    if (id) api.get(`/staff-chat/conversations/${id}/messages`).then(r => { if (openRef.current === id) setMessages(list => (r.data.data as Msg[]).reduce(addOnce, list)); }).catch(() => {});
  });

  useEffect(() => { if (stickToBottom.current) bottomRef.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  const send = async () => {
    const body = text.trim();
    if (!body || !openId || sending) return;
    setSending(true); setText('');
    try {
      const r = await api.post(`/staff-chat/conversations/${openId}/messages`, { body });
      stickToBottom.current = true;
      setMessages(list => addOnce(list, r.data.data));
      loadConvs();
    } catch (e) { setText(body); toast.error(errorText(e, 'Message not sent. Check your connection and try again.')); }
    finally { setSending(false); }
  };

  const removeMsg = async (m: Msg) => {
    try { await api.delete(`/staff-chat/messages/${m.id}`); setMessages(list => addOnce(list, { ...m, deleted: true, body: '' })); }
    catch (e) { toast.error(errorText(e, 'Could not remove it')); }
  };

  const startDirect = async (p: Person) => {
    try {
      const r = await api.post('/staff-chat/direct', { user_id: p.id });
      setPicker(null); await loadConvs(); openConv(r.data.data.id);
    } catch (e) { toast.error(errorText(e, 'Could not start the chat')); }
  };

  const createGroup = async () => {
    try {
      const r = await api.post('/staff-chat/groups', { name: groupName, member_ids: picked });
      setPicker(null); await loadConvs(); openConv(r.data.data.id);
    } catch (e) { toast.error(errorText(e, 'Could not make the group')); }
  };

  const changeGroup = async (change: { name?: string; add?: string[]; remove?: string[] }) => {
    if (!open) return;
    try {
      const r = await api.patch(`/staff-chat/groups/${open.id}`, change);
      if (!r.data.data || !r.data.data.members.some((m: { id: string }) => m.id === me)) { setOpenId(null); }
      setPicker(null); setRenaming(false); loadConvs();
    } catch (e) { toast.error(errorText(e, 'Could not change the group')); }
  };

  const openPicker = (kind: 'direct' | 'group' | 'add') => { setSearch(''); setPicked([]); setGroupName(''); setPicker(kind); };
  const matches = people.filter(p => {
    if (picker === 'add' && open?.members.some(m => m.id === p.id)) return false;
    const q = search.trim().toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || (p.branch || '').toLowerCase().includes(q) || roleName(p.role).toLowerCase().includes(q);
  });
  const canRemoveOthers = open && (user?.role === 'business_owner' || open.created_by === me);

  return (
    <div className="card p-0 sm:p-0 overflow-hidden flex h-[calc(100vh-230px)] min-h-[420px]">
      {/* Conversation list */}
      <aside className={`${openId ? 'hidden md:flex' : 'flex'} w-full md:w-80 flex-shrink-0 flex-col border-r border-gray-100`}>
        <div className="p-3 border-b border-gray-100 flex gap-2">
          <button className="btn-primary flex-1 justify-center" onClick={() => openPicker('direct')}><MessageSquarePlus className="w-4 h-4" />New chat</button>
          <button className="btn-secondary" onClick={() => openPicker('group')} title="New group"><Users className="w-4 h-4" />Group</button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? <div className="pt-8"><Spinner /></div> : convs.length === 0 ? (
            <p className="text-sm text-gray-400 text-center px-6 pt-10">No chats yet. Start one with a colleague, or make a group for your team.</p>
          ) : convs.map(c => (
            <button key={c.id} onClick={() => openConv(c.id)}
              className={`w-full text-left px-3 py-3 flex items-center gap-3 border-b border-gray-50 hover:bg-gray-50 ${c.id === openId ? 'bg-blue-50/60' : ''}`}>
              <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${c.kind === 'group' ? 'bg-violet-100 text-violet-700' : 'bg-blue-100 text-[#0D3B6E]'}`}>
                {c.kind === 'group' ? <Users className="w-4 h-4" /> : initials(c.name)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm truncate ${c.unread ? 'font-bold text-gray-900' : 'font-medium text-gray-800'}`}>{c.name}</span>
                  {c.last_message_at && <span className="text-[11px] text-gray-400 flex-shrink-0">{chatTime(c.last_message_at)}</span>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-gray-500 truncate">
                    {c.last_message_preview ? `${c.kind === 'group' && c.last_sender_name ? `${c.last_sender_name}: ` : ''}${c.last_message_preview}` : (c.kind === 'group' ? `${c.members.length} members` : 'Say hello')}
                  </span>
                  {c.unread > 0 && <span className="bg-[#0D3B6E] text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center flex-shrink-0">{c.unread}</span>}
                </div>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Open conversation */}
      <section className={`${openId ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0`}>
        {!open ? (
          <div className="flex-1 flex items-center justify-center text-sm text-gray-400 px-6 text-center">Pick a chat on the left, or start a new one.</div>
        ) : (
          <>
            <header className="px-4 py-3 border-b border-gray-100 flex items-center gap-3">
              <button className="md:hidden p-1 -ml-1 text-gray-500" onClick={() => setOpenId(null)} aria-label="Back to chats"><ArrowLeft className="w-5 h-5" /></button>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-gray-900 truncate">{open.name}</h3>
                {open.kind === 'group' && <p className="text-xs text-gray-400 truncate">{open.members.map(m => (m.id === me ? 'You' : m.name)).join(', ')}</p>}
              </div>
              {open.kind === 'group' && (
                <div className="flex gap-1 flex-shrink-0">
                  <button className="btn-secondary text-xs py-1.5 px-2.5" onClick={() => { setGroupName(open.name); setRenaming(true); }} title="Rename"><Pencil className="w-3.5 h-3.5" /></button>
                  <button className="btn-secondary text-xs py-1.5 px-2.5" onClick={() => openPicker('add')} title="Add people"><UserPlus className="w-3.5 h-3.5" /></button>
                  <button className="btn-secondary text-xs py-1.5 px-2.5" onClick={() => changeGroup({ remove: [me] })} title="Leave group"><LogOut className="w-3.5 h-3.5" /></button>
                </div>
              )}
            </header>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-gray-50/40">
              {more && <div className="text-center"><button className="text-xs text-[#0D3B6E] font-semibold hover:underline" onClick={loadOlder}>Show earlier messages</button></div>}
              {msgLoading ? <Spinner /> : messages.length === 0 ? <p className="text-center text-sm text-gray-400 pt-10">No messages yet.</p> : messages.map((m, i) => {
                const mine = m.sender_id === me;
                const showName = !mine && open.kind === 'group' && messages[i - 1]?.sender_id !== m.sender_id;
                return (
                  <div key={m.id} className={`group flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    {mine && !m.deleted && (
                      <button onClick={() => removeMsg(m)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 self-center mr-1 p-1 text-gray-300 hover:text-red-500" aria-label="Remove message"><Trash2 className="w-3.5 h-3.5" /></button>
                    )}
                    <div className={`max-w-[75%] px-3 py-2 rounded-2xl text-sm ${m.deleted ? 'bg-transparent border border-dashed border-gray-200 text-gray-400 italic' : mine ? 'bg-[#0D3B6E] text-white rounded-br-sm' : 'bg-white border border-gray-100 text-gray-800 rounded-bl-sm'}`}>
                      {showName && <p className="text-xs font-semibold text-[#0D3B6E] mb-0.5">{m.sender_name}</p>}
                      <p className="whitespace-pre-wrap break-words">{m.deleted ? 'Message removed' : m.body}</p>
                      <p className={`text-[10px] mt-0.5 text-right ${mine && !m.deleted ? 'text-blue-200' : 'text-gray-400'}`}>{chatTime(m.created_at)}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
            <form className="p-3 border-t border-gray-100 flex items-end gap-2" onSubmit={e => { e.preventDefault(); send(); }}>
              <textarea className="form-input flex-1 resize-none max-h-32" rows={1} placeholder="Type a message…" value={text} maxLength={4000}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
              <button type="submit" className="btn-primary h-10" disabled={!text.trim() || sending} aria-label="Send">
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </form>
          </>
        )}
      </section>

      {/* Pick people */}
      <Modal open={!!picker} onClose={() => setPicker(null)} title={picker === 'direct' ? 'Message a colleague' : picker === 'group' ? 'New group' : 'Add people'}>
        <div className="space-y-3">
          {picker === 'group' && (
            <div>
              <label className="form-label" htmlFor="group-name">Group name *</label>
              <input id="group-name" className="form-input" maxLength={80} value={groupName} onChange={e => setGroupName(e.target.value)} placeholder="e.g. Branch managers" />
            </div>
          )}
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="form-input pl-9" placeholder="Search by name, role or branch" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <ul className="max-h-72 overflow-y-auto divide-y divide-gray-50 -mx-2">
            {matches.length === 0 && <li className="text-sm text-gray-400 px-2 py-4 text-center">Nobody found.</li>}
            {matches.map(p => (
              <li key={p.id}>
                {picker === 'direct' ? (
                  <button className="w-full text-left px-2 py-2.5 hover:bg-gray-50 rounded-lg flex items-center gap-3" onClick={() => startDirect(p)}>
                    <span className="w-8 h-8 rounded-full bg-blue-100 text-[#0D3B6E] text-xs font-bold flex items-center justify-center">{initials(p.name)}</span>
                    <span className="min-w-0"><span className="block text-sm font-medium text-gray-900 truncate">{p.name}</span><span className="block text-xs text-gray-400">{roleName(p.role)}{p.branch ? ` · ${p.branch}` : ''}</span></span>
                  </button>
                ) : (
                  <label className="px-2 py-2.5 hover:bg-gray-50 rounded-lg flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={picked.includes(p.id)} onChange={() => setPicked(l => (l.includes(p.id) ? l.filter(x => x !== p.id) : [...l, p.id]))} />
                    <span className="min-w-0"><span className="block text-sm font-medium text-gray-900 truncate">{p.name}</span><span className="block text-xs text-gray-400">{roleName(p.role)}{p.branch ? ` · ${p.branch}` : ''}</span></span>
                  </label>
                )}
              </li>
            ))}
          </ul>
          {picker === 'group' && <div className="flex justify-end"><button className="btn-primary" disabled={!groupName.trim() || !picked.length} onClick={createGroup}>Make group ({picked.length})</button></div>}
          {picker === 'add' && (
            <div className="flex justify-between items-center gap-2">
              {canRemoveOthers ? <span className="text-xs text-gray-400">Tap a name under “In the group” to remove them.</span> : <span />}
              <button className="btn-primary" disabled={!picked.length} onClick={() => changeGroup({ add: picked })}>Add {picked.length || ''}</button>
            </div>
          )}
          {picker === 'add' && canRemoveOthers && open && (
            <div className="pt-3 border-t border-gray-100">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">In the group</p>
              <div className="flex flex-wrap gap-2">
                {open.members.filter(m => m.id !== me).map(m => (
                  <button key={m.id} className="text-xs bg-gray-100 hover:bg-red-50 hover:text-red-700 rounded-full px-3 py-1" onClick={() => changeGroup({ remove: [m.id] })} title={`Remove ${m.name}`}>{m.name} ✕</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal open={renaming} onClose={() => setRenaming(false)} title="Rename group" size="sm">
        <div className="space-y-3">
          <input className="form-input" maxLength={80} value={groupName} onChange={e => setGroupName(e.target.value)} />
          <div className="flex justify-end"><button className="btn-primary" disabled={!groupName.trim()} onClick={() => changeGroup({ name: groupName })}>Save</button></div>
        </div>
      </Modal>
    </div>
  );
}
