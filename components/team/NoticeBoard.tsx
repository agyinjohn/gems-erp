'use client';
import { useEffect, useState } from 'react';
import { Pin, AlertTriangle, Plus, Eye, Pencil, Trash2, Megaphone, Loader2, CheckCircle2, Clock } from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Modal, ConfirmDialog, EmptyState, Spinner, toast } from '@/components/ui';
import { ROLE_LABELS, NOTICE_POSTERS, roleName, errorText, chatTime } from '@/lib/team';
import { timeAgo } from '@/lib/notifications';

interface Notice {
  id: string; title: string; body: string; author_id: string; author_name: string;
  audience: 'everyone' | 'custom'; branch_ids: string[]; department_ids: string[]; roles: string[];
  pinned: boolean; important: boolean; expires_at: string | null; created_at: string;
  read: boolean; can_manage: boolean; read_count?: number; recipients?: number;
}
interface Named { id: string; name: string }
interface Reader { id: string; name: string; role: string; branch: string | null; read_at: string | null }

const blank = { title: '', body: '', audience: 'everyone' as 'everyone' | 'custom', branch_ids: [] as string[], department_ids: [] as string[], roles: [] as string[], pinned: false, important: false, expires_at: '' };

export default function NoticeBoard({ onUnread }: { onUnread?: (n: number) => void }) {
  const { user } = useAuth();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState<Named[]>([]);
  const [departments, setDepartments] = useState<Named[]>([]);
  const [editing, setEditing] = useState<Notice | 'new' | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [readers, setReaders] = useState<{ notice: Notice; list: Reader[] | null } | null>(null);
  const [removing, setRemoving] = useState<Notice | null>(null);

  const canPost = !!user && NOTICE_POSTERS.includes(user.role);
  const isManager = user?.role === 'branch_manager';

  const [reload, setReload] = useState(0);
  const load = () => setReload(n => n + 1);

  useEffect(() => {
    let live = true;
    api.get('/announcements')
      .then(r => {
        if (!live) return;
        const list: Notice[] = r.data.data;
        setNotices(list);
        // Being on the board is reading it.
        onUnread?.(0);
        const unread = list.filter(n => !n.read);
        if (unread.length) Promise.all(unread.map(n => api.post(`/announcements/${n.id}/read`).catch(() => {})));
      })
      .catch(e => { if (live) toast.error(errorText(e, 'Could not load the notice board')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [reload, onUnread]);
  useEffect(() => {
    if (!canPost || isManager) return;
    api.get('/branches').then(r => setBranches((r.data.data || []).map((b: Named) => ({ id: b.id, name: b.name })))).catch(() => {});
    api.get('/departments').then(r => setDepartments((r.data.data || []).map((d: Named) => ({ id: d.id, name: d.name })))).catch(() => {});
  }, [canPost, isManager]);

  const openNew = () => { setForm(blank); setEditing('new'); };
  const openEdit = (n: Notice) => {
    setForm({ title: n.title, body: n.body, audience: n.audience, branch_ids: n.branch_ids, department_ids: n.department_ids, roles: n.roles, pinned: n.pinned, important: n.important, expires_at: n.expires_at ? n.expires_at.slice(0, 10) : '' });
    setEditing(n);
  };
  const toggle = (k: 'branch_ids' | 'department_ids' | 'roles', v: string) =>
    setForm(f => ({ ...f, [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v] }));

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...form, expires_at: form.expires_at || null };
      if (editing === 'new') await api.post('/announcements', payload);
      else if (editing) await api.put(`/announcements/${editing.id}`, payload);
      toast.success(editing === 'new' ? 'Notice posted' : 'Notice updated');
      setEditing(null); load();
    } catch (e) { toast.error(errorText(e, 'Could not save the notice')); }
    finally { setSaving(false); }
  };

  const togglePin = async (n: Notice) => {
    try { await api.put(`/announcements/${n.id}`, { pinned: !n.pinned }); load(); }
    catch (e) { toast.error(errorText(e, 'Could not change it')); }
  };

  const showReaders = async (n: Notice) => {
    setReaders({ notice: n, list: null });
    try { const r = await api.get(`/announcements/${n.id}/readers`); setReaders({ notice: n, list: r.data.data }); }
    catch (e) { toast.error(errorText(e, 'Could not load who read it')); setReaders(null); }
  };

  const remove = async () => {
    if (!removing) return;
    try { await api.delete(`/announcements/${removing.id}`); toast.success('Notice removed'); load(); }
    catch (e) { toast.error(errorText(e, 'Could not remove it')); }
    finally { setRemoving(null); }
  };

  const audienceText = (n: Notice) => {
    if (n.audience === 'everyone') return 'Everyone';
    const parts = [
      ...n.branch_ids.map(id => branches.find(b => b.id === id)?.name || (isManager ? 'Your branch' : 'A branch')),
      ...n.department_ids.map(id => departments.find(d => d.id === id)?.name || 'A department'),
      ...n.roles.map(r => ROLE_LABELS[r] || r),
    ];
    return parts.join(', ') || 'Selected people';
  };

  return (
    <div className="space-y-4">
      {canPost && (
        <div className="flex justify-end">
          <button className="btn-primary" onClick={openNew}><Plus className="w-4 h-4" />New notice</button>
        </div>
      )}

      {loading ? <Spinner /> : notices.length === 0 ? (
        <EmptyState icon="📌" message="Nothing on the board" description={canPost ? 'Post a notice for your team: closures, reminders, news.' : 'Notices from management will appear here.'} />
      ) : notices.map(n => (
        <article key={n.id} className={`card ${n.important ? 'border-amber-300 bg-amber-50/40' : ''}`}>
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${n.important ? 'bg-amber-100 text-amber-700' : 'bg-blue-50 text-[#0D3B6E]'}`}>
              {n.important ? <AlertTriangle className="w-5 h-5" /> : <Megaphone className="w-5 h-5" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start gap-2 flex-wrap">
                <h3 className="font-bold text-gray-900 break-words">{n.title}</h3>
                {n.pinned && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0D3B6E] bg-blue-50 px-2 py-0.5 rounded-full"><Pin className="w-3 h-3" />Pinned</span>}
                {n.important && <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">Important</span>}
                {!n.read && <span className="text-[11px] font-semibold text-white bg-[#0D3B6E] px-2 py-0.5 rounded-full">New</span>}
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                {n.author_name} · {timeAgo(n.created_at)} · To {audienceText(n)}
                {n.expires_at && <> · <Clock className="w-3 h-3 inline -mt-0.5" /> until {new Date(n.expires_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</>}
              </p>
              <p className="text-sm text-gray-700 mt-3 whitespace-pre-wrap break-words">{n.body}</p>
              {n.can_manage && (
                <div className="flex items-center gap-1 mt-4 flex-wrap">
                  <button className="btn-secondary text-xs py-1.5" onClick={() => showReaders(n)}>
                    <Eye className="w-3.5 h-3.5" />Seen by {n.read_count} of {n.recipients}
                  </button>
                  <button className="btn-secondary text-xs py-1.5" onClick={() => togglePin(n)}><Pin className="w-3.5 h-3.5" />{n.pinned ? 'Unpin' : 'Pin'}</button>
                  <button className="btn-secondary text-xs py-1.5" onClick={() => openEdit(n)}><Pencil className="w-3.5 h-3.5" />Edit</button>
                  <button className="btn-secondary text-xs py-1.5 text-red-600" onClick={() => setRemoving(n)}><Trash2 className="w-3.5 h-3.5" />Remove</button>
                </div>
              )}
            </div>
          </div>
        </article>
      ))}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New notice' : 'Edit notice'} size="lg">
        <div className="space-y-4">
          <div>
            <label className="form-label" htmlFor="notice-title">Title *</label>
            <input id="notice-title" className="form-input" maxLength={150} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Office closed on Friday" />
          </div>
          <div>
            <label className="form-label" htmlFor="notice-body">Notice *</label>
            <textarea id="notice-body" className="form-input" rows={6} maxLength={10000} value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} />
          </div>
          <div>
            <span className="form-label">Who sees it</span>
            {isManager ? (
              <p className="text-sm text-gray-600">Everyone in your branch.</p>
            ) : (
              <>
                <div className="flex gap-2 mb-3">
                  {(['everyone', 'custom'] as const).map(a => (
                    <button key={a} type="button" onClick={() => setForm(f => ({ ...f, audience: a }))}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${form.audience === a ? 'bg-[#0D3B6E] text-white border-[#0D3B6E]' : 'border-gray-200 text-gray-600'}`}>
                      {a === 'everyone' ? 'Everyone' : 'Choose who'}
                    </button>
                  ))}
                </div>
                {form.audience === 'custom' && (
                  <div className="grid sm:grid-cols-3 gap-4 bg-gray-50 rounded-xl p-3">
                    {[
                      { k: 'branch_ids' as const, label: 'Branches', items: branches.map(b => ({ v: b.id, l: b.name })) },
                      { k: 'department_ids' as const, label: 'Departments', items: departments.map(d => ({ v: d.id, l: d.name })) },
                      { k: 'roles' as const, label: 'Roles', items: Object.entries(ROLE_LABELS).filter(([r]) => r !== 'business_owner').map(([v, l]) => ({ v, l })) },
                    ].map(g => (
                      <div key={g.k}>
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">{g.label}</p>
                        {g.items.length === 0 ? <p className="text-xs text-gray-400">None yet</p> : g.items.map(i => (
                          <label key={i.v} className="flex items-center gap-2 text-sm text-gray-700 py-0.5">
                            <input type="checkbox" checked={form[g.k].includes(i.v)} onChange={() => toggle(g.k, i.v)} />{i.l}
                          </label>
                        ))}
                      </div>
                    ))}
                    <p className="sm:col-span-3 text-xs text-gray-500">Anyone in any of the ticked groups sees it.</p>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="grid sm:grid-cols-3 gap-3 items-end">
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={form.pinned} onChange={e => setForm(f => ({ ...f, pinned: e.target.checked }))} />Pin to the top</label>
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={form.important} onChange={e => setForm(f => ({ ...f, important: e.target.checked }))} />Important (also emailed)</label>
            <div>
              <label className="form-label" htmlFor="notice-expires">Show until (optional)</label>
              <input id="notice-expires" type="date" className="form-input" value={form.expires_at} onChange={e => setForm(f => ({ ...f, expires_at: e.target.value }))} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}{editing === 'new' ? 'Post notice' : 'Save'}</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!readers} onClose={() => setReaders(null)} title={readers ? `Who has seen “${readers.notice.title}”` : ''}>
        {!readers?.list ? <Spinner /> : readers.list.length === 0 ? <p className="text-sm text-gray-500">It has not reached anyone yet.</p> : (
          <ul className="divide-y divide-gray-100">
            {readers.list.map(p => (
              <li key={p.id} className="flex items-center justify-between py-2.5 gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{p.name}</p>
                  <p className="text-xs text-gray-400">{roleName(p.role)}{p.branch ? ` · ${p.branch}` : ''}</p>
                </div>
                {p.read_at
                  ? <span className="text-xs text-green-700 flex items-center gap-1 flex-shrink-0"><CheckCircle2 className="w-3.5 h-3.5" />{chatTime(p.read_at)}</span>
                  : <span className="text-xs text-gray-400 flex-shrink-0">Not yet</span>}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} danger
        title="Remove this notice?" message={`“${removing?.title}” will be taken off the board for everyone.`} />
    </div>
  );
}
