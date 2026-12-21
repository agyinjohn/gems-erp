'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Edit2, Trash2, Eye, EyeOff, MessageSquare, Settings2, ListChecks, Share2, Send, Check, Search,
} from 'lucide-react';
import { ConfirmDialog, Modal, toast } from '@/components/ui';
import api from '@/lib/api';
import { type Priority, type Status, dueLabel, initials, localDay, PRIORITY } from './shared';

export interface TodoComment { _id: string; body: string; author_id: string; author_name: string; created_at: string }
export interface Todo {
  id: string;
  title: string;
  notes?: string;
  due_date: string | null;
  priority: Priority;
  status: Status;
  completed_at?: string;
  overdue: boolean;
  mine: boolean;
  owner_id: string;
  owner_name: string;
  viewers: { id: string; name: string }[];
  comments: TodoComment[];
}
interface Person { id: string; name: string; role: string }
interface People {
  people: Person[];
  supervisor: { id: string; name: string } | null;
  settings: { share_with_supervisor: boolean; default_viewer_ids: string[] };
}
interface Form { title: string; notes: string; due_date: string; priority: Priority; viewer_ids: string[] }

const errorOf = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

/** Who sees a new todo before the person changes anything. */
function defaultViewers(p: People | null) {
  if (!p) return [];
  const list = [...p.settings.default_viewer_ids];
  if (p.settings.share_with_supervisor && p.supervisor) list.push(p.supervisor.id);
  return [...new Set(list)];
}

/**
 * The person's own todos (mode "mine") or the ones colleagues share with them
 * (mode "shared"). Viewers can read and comment; only the owner changes.
 */
export default function TodosPanel({ mode, onCounts }: { mode: 'mine' | 'shared'; onCounts?: (open: number) => void }) {
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [people, setPeople] = useState<People | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [saving, setSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleting, setDeleting] = useState<Todo | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    api.get(mode === 'mine' ? '/todos/mine' : '/todos/shared')
      .then((r) => { if (live) setTodos(r.data.data || []); })
      .catch((e) => { if (live) { setTodos([]); toast.error(errorOf(e, 'Could not load todos')); } });
    return () => { live = false; };
  }, [mode, reload]);

  useEffect(() => {
    if (mode !== 'mine') return;
    api.get('/todos/people').then((r) => setPeople(r.data.data)).catch(() => {});
  }, [mode, reload]);

  useEffect(() => { if (todos) onCounts?.(todos.filter((t) => t.status !== 'done').length); }, [todos, onCounts]);

  const refresh = () => setReload((n) => n + 1);
  const replace = (t: Todo) => setTodos((list) => (list || []).map((x) => (x.id === t.id ? t : x)));

  const openNew = () => {
    setEditing(null);
    setForm({ title: '', notes: '', due_date: localDay(), priority: 'normal', viewer_ids: defaultViewers(people) });
  };
  const openEdit = (t: Todo) => {
    setEditing(t);
    setForm({ title: t.title, notes: t.notes || '', due_date: t.due_date ? t.due_date.slice(0, 10) : '', priority: t.priority, viewer_ids: t.viewers.map((v) => v.id) });
  };

  const save = async () => {
    if (!form) return;
    if (!form.title.trim()) { toast.error('Give the todo a title'); return; }
    setSaving(true);
    try {
      const body = { ...form, due_date: form.due_date || null };
      if (editing) replace((await api.put(`/todos/${editing.id}`, body)).data.data);
      else { await api.post('/todos', body); refresh(); }   // reload so it lands in its place
      toast.success(editing ? 'Todo updated' : 'Todo added');
      setForm(null);
    } catch (e) {
      toast.error(errorOf(e, 'Could not save the todo'));
    } finally { setSaving(false); }
  };

  const toggle = async (t: Todo) => {
    const status: Status = t.status === 'done' ? 'todo' : 'done';
    replace({ ...t, status, overdue: status === 'done' ? false : t.overdue });
    try { replace((await api.patch(`/todos/${t.id}/status`, { status })).data.data); }
    catch (e) { replace(t); toast.error(errorOf(e, 'Could not update the todo')); }
  };

  const remove = async (t: Todo) => {
    try { await api.delete(`/todos/${t.id}`); setTodos((list) => (list || []).filter((x) => x.id !== t.id)); toast.success('Todo deleted'); }
    catch (e) { toast.error(errorOf(e, 'Could not delete')); }
  };

  const comment = async (t: Todo, body: string) => {
    const r = await api.post(`/todos/${t.id}/comments`, { body });
    replace(r.data.data);
  };

  const list = todos || [];
  const open = list.filter((t) => t.status !== 'done');
  const done = list.filter((t) => t.status === 'done');
  const byOwner = useMemo(() => {
    const groups = new Map<string, Todo[]>();
    for (const t of open) groups.set(t.owner_name, [...(groups.get(t.owner_name) || []), t]);
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [open]);

  const sharing = people && mode === 'mine'
    ? describeDefault(people)
    : null;

  return (
    <div className="space-y-4">
      {mode === 'mine' && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-gray-500 flex items-center gap-1.5 min-w-0">
            <Eye className="w-4 h-4 shrink-0" /> <span className="truncate">{sharing || 'Loading…'}</span>
          </p>
          <button type="button" className="btn-secondary py-1.5 text-sm" onClick={() => setSettingsOpen(true)} disabled={!people}>
            <Settings2 className="w-4 h-4" /> Who sees my todos
          </button>
          <button type="button" className="btn-primary !bg-[#0D3B6E] hover:!bg-[#0a2f58] ml-auto" onClick={openNew}>
            <Plus className="w-4 h-4" /> New todo
          </button>
        </div>
      )}

      {todos === null ? (
        <div className="py-12 text-center text-sm text-gray-400">Loading…</div>
      ) : !list.length ? (
        <div className="text-center py-14 px-6 bg-white rounded-2xl border border-dashed border-gray-200">
          <div className="w-14 h-14 rounded-2xl bg-[#0D3B6E]/5 text-[#0D3B6E] flex items-center justify-center mx-auto mb-4">
            {mode === 'mine' ? <ListChecks className="w-7 h-7" /> : <Share2 className="w-7 h-7" />}
          </div>
          <p className="font-semibold text-gray-800">{mode === 'mine' ? 'No todos yet' : 'Nothing shared with you'}</p>
          <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
            {mode === 'mine'
              ? 'Note down what you plan to do. The people you choose can follow along and comment.'
              : 'When a colleague shares a todo with you, or you are their supervisor, it appears here.'}
          </p>
        </div>
      ) : mode === 'mine' ? (
        <>
          <Group title="To do" count={open.length}>
            {open.map((t) => <TodoCard key={t.id} t={t} onToggle={toggle} onEdit={openEdit} onDelete={setDeleting} onComment={comment} />)}
          </Group>
          {done.length > 0 && (
            <Group title="Done in the last 30 days" count={done.length}>
              {done.map((t) => <TodoCard key={t.id} t={t} onToggle={toggle} onEdit={openEdit} onDelete={setDeleting} onComment={comment} />)}
            </Group>
          )}
        </>
      ) : (
        <>
          {byOwner.map(([owner, items]) => (
            <Group key={owner} title={owner} count={items.length}>
              {items.map((t) => <TodoCard key={t.id} t={t} onComment={comment} />)}
            </Group>
          ))}
          {done.length > 0 && (
            <Group title="Finished in the last 30 days" count={done.length}>
              {done.map((t) => <TodoCard key={t.id} t={t} onComment={comment} showOwner />)}
            </Group>
          )}
        </>
      )}

      {form && (
        <Modal open onClose={() => setForm(null)} title={editing ? 'Edit todo' : 'New todo'}>
          <div className="space-y-4">
            <div>
              <label htmlFor="todo-title" className="form-label">What needs doing</label>
              <input id="todo-title" className="form-input" value={form.title} maxLength={200} autoFocus
                onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Call the supplier about the late delivery" />
            </div>
            <div>
              <label htmlFor="todo-notes" className="form-label">Notes <span className="text-gray-400 font-normal">(optional)</span></label>
              <textarea id="todo-notes" className="form-input min-h-[72px]" value={form.notes} maxLength={4000}
                onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="todo-due" className="form-label">Due <span className="text-gray-400 font-normal">(optional)</span></label>
                <input id="todo-due" type="date" className="form-input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
              </div>
              <div>
                <label htmlFor="todo-priority" className="form-label">Priority</label>
                <select id="todo-priority" className="form-input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}>
                  <option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
                </select>
              </div>
            </div>
            <PeoplePicker
              label="Who can see this todo"
              hint="They can read it and comment. Leave everyone unticked to keep it private."
              people={people}
              selected={form.viewer_ids}
              onChange={(viewer_ids) => setForm({ ...form, viewer_ids })}
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : editing ? 'Save' : 'Add todo'}</button>
            </div>
          </div>
        </Modal>
      )}

      {settingsOpen && people && (
        <SharingSettings people={people} onClose={() => setSettingsOpen(false)} onSaved={() => { setSettingsOpen(false); refresh(); }} />
      )}

      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && remove(deleting)}
        title="Delete todo" message={`Delete “${deleting?.title}”? The people it is shared with will no longer see it.`} danger />
    </div>
  );
}

function describeDefault(p: People) {
  const names = p.settings.default_viewer_ids.map((id) => p.people.find((x) => x.id === id)?.name).filter(Boolean) as string[];
  if (p.settings.share_with_supervisor && p.supervisor && !names.includes(p.supervisor.name)) names.unshift(`${p.supervisor.name} (your supervisor)`);
  if (!names.length) return 'New todos are private unless you share them';
  return `New todos are shared with ${names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ')}`;
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex items-center gap-2 mb-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">{title}</h3>
        <span className="text-xs text-gray-400 font-medium">{count}</span>
        <span className="flex-1 h-px bg-gray-100" />
      </div>
      <ul className="space-y-2.5">{children}</ul>
    </section>
  );
}

function TodoCard({ t, onToggle, onEdit, onDelete, onComment, showOwner }: {
  t: Todo;
  onToggle?: (t: Todo) => void;
  onEdit?: (t: Todo) => void;
  onDelete?: (t: Todo) => void;
  onComment: (t: Todo, body: string) => Promise<void>;
  showOwner?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const done = t.status === 'done';

  const send = async () => {
    if (!draft.trim()) return;
    setSending(true);
    try { await onComment(t, draft.trim()); setDraft(''); }
    catch (e) { toast.error(errorOf(e, 'Could not post the comment')); }
    finally { setSending(false); }
  };

  return (
    <li className={`bg-white rounded-xl border shadow-sm ${t.overdue ? 'border-red-200' : 'border-gray-100'}`}>
      <div className="flex items-start gap-3 p-3.5">
        {t.mine ? (
          <button type="button" onClick={() => onToggle?.(t)} aria-label={done ? `Mark “${t.title}” not done` : `Mark “${t.title}” done`}
            className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${done ? 'bg-[#0D3B6E] border-[#0D3B6E] text-white' : 'border-gray-300 hover:border-[#0D3B6E]'}`}>
            {done && <Check className="w-3.5 h-3.5" />}
          </button>
        ) : (
          <span className="mt-0.5 w-7 h-7 rounded-full bg-[#0D3B6E] text-white text-[11px] font-bold flex items-center justify-center shrink-0" aria-hidden>{initials(t.owner_name)}</span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <p className={`font-medium leading-snug break-words ${done ? 'line-through text-gray-400' : 'text-gray-900'}`}>{t.title}</p>
            {t.priority !== 'normal' && <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${PRIORITY[t.priority].dot}`} title={`${PRIORITY[t.priority].label} priority`} />}
          </div>
          {t.notes && <p className="text-sm text-gray-500 mt-0.5 whitespace-pre-line break-words">{t.notes}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-gray-500">
            {showOwner && <span>{t.owner_name}</span>}
            {t.due_date && <span className={t.overdue ? 'text-red-600 font-medium' : ''}>{t.overdue ? 'Overdue · ' : 'Due '}{dueLabel(t.due_date)}</span>}
            {!t.mine && t.status === 'in_progress' && <span className="text-[#0D3B6E]">In progress</span>}
            {done && t.completed_at && <span>Done {new Date(t.completed_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>}
            {t.mine && (t.viewers.length
              ? <span className="inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5" />{t.viewers.map((v) => v.name).join(', ')}</span>
              : <span className="inline-flex items-center gap-1"><EyeOff className="w-3.5 h-3.5" />Private</span>)}
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-1 text-[#0D3B6E] hover:underline">
              <MessageSquare className="w-3.5 h-3.5" />{t.comments.length ? `${t.comments.length} comment${t.comments.length === 1 ? '' : 's'}` : 'Comment'}
            </button>
          </div>
        </div>
        {t.mine && (
          <div className="flex shrink-0">
            <button type="button" title="Edit" aria-label={`Edit “${t.title}”`} onClick={() => onEdit?.(t)} className="p-1.5 rounded-md text-gray-400 hover:text-[#0D3B6E] hover:bg-gray-50"><Edit2 className="w-4 h-4" /></button>
            <button type="button" title="Delete" aria-label={`Delete “${t.title}”`} onClick={() => onDelete?.(t)} className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-gray-50"><Trash2 className="w-4 h-4" /></button>
          </div>
        )}
      </div>
      {open && (
        <div className="border-t border-gray-100 px-3.5 py-3 space-y-2.5 bg-gray-50/60 rounded-b-xl">
          {t.comments.map((c) => (
            <div key={c._id} className="text-sm">
              <span className="font-medium text-gray-800">{c.author_name}</span>
              <span className="text-xs text-gray-400 ml-2">{new Date(c.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
              <p className="text-gray-600 whitespace-pre-line break-words">{c.body}</p>
            </div>
          ))}
          <div className="flex gap-2">
            <input className="form-input py-1.5 text-sm" value={draft} maxLength={2000} placeholder={t.mine ? 'Reply…' : 'Add a comment…'} aria-label="Comment"
              onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(); }} />
            <button type="button" className="btn-primary py-1.5" onClick={send} disabled={sending || !draft.trim()} aria-label="Post comment"><Send className="w-4 h-4" /></button>
          </div>
        </div>
      )}
    </li>
  );
}

function PeoplePicker({ label, hint, people, selected, onChange }: {
  label: string; hint?: string; people: People | null; selected: string[]; onChange: (ids: string[]) => void;
}) {
  const [q, setQ] = useState('');
  if (!people) return <p className="text-sm text-gray-400">Loading people…</p>;
  const sup = people.supervisor?.id;
  const list = [...people.people]
    .sort((a, b) => (b.id === sup ? 1 : 0) - (a.id === sup ? 1 : 0) || (selected.includes(b.id) ? 1 : 0) - (selected.includes(a.id) ? 1 : 0) || a.name.localeCompare(b.name))
    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  const flip = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <fieldset>
      <legend className="form-label">{label}</legend>
      {hint && <p className="text-xs text-gray-500 -mt-1 mb-2">{hint}</p>}
      {people.people.length > 8 && (
        <div className="relative mb-2">
          <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input className="form-input pl-8 py-1.5 text-sm" placeholder="Find a person" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a person" />
        </div>
      )}
      <div className="max-h-52 overflow-y-auto rounded-lg border border-gray-100 divide-y divide-gray-50">
        {list.map((p) => (
          <label key={p.id} className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50">
            <input type="checkbox" checked={selected.includes(p.id)} onChange={() => flip(p.id)} className="rounded" />
            <span className="flex-1 min-w-0 truncate">{p.name}</span>
            {p.id === sup && <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#0D3B6E]/10 text-[#0D3B6E]">Supervisor</span>}
          </label>
        ))}
        {!list.length && <p className="px-3 py-3 text-sm text-gray-400">No one matches.</p>}
      </div>
      <p className="text-xs text-gray-400 mt-1.5">{selected.length ? `${selected.length} can see it` : 'Private'}</p>
    </fieldset>
  );
}

function SharingSettings({ people, onClose, onSaved }: { people: People; onClose: () => void; onSaved: () => void }) {
  const [withSup, setWithSup] = useState(people.settings.share_with_supervisor);
  const [others, setOthers] = useState(people.settings.default_viewer_ids.filter((id) => id !== people.supervisor?.id));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api.put('/todos/settings', { share_with_supervisor: withSup, default_viewer_ids: others });
      toast.success('Saved. New todos will use this.');
      onSaved();
    } catch (e) { toast.error(errorOf(e, 'Could not save')); }
    finally { setSaving(false); }
  };
  const rest: People = { ...people, people: people.people.filter((p) => p.id !== people.supervisor?.id), supervisor: null };
  return (
    <Modal open onClose={onClose} title="Who sees my todos">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">This is who each new todo is shared with. You can still change it on any todo, and existing todos keep their own list.</p>
        {people.supervisor ? (
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-gray-100 cursor-pointer">
            <input type="checkbox" className="mt-0.5 rounded" checked={withSup} onChange={(e) => setWithSup(e.target.checked)} />
            <span className="text-sm"><span className="font-medium">Share with my supervisor, {people.supervisor.name}</span>
              <span className="block text-xs text-gray-500">The person you report to on your staff record.</span></span>
          </label>
        ) : <p className="text-sm text-gray-500 p-3 rounded-lg bg-gray-50">No supervisor is set on your staff record, so nobody sees your todos unless you add them below.</p>}
        <PeoplePicker label="Also share with" people={rest} selected={others} onChange={setOthers} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
}
