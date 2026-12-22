'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { toast, Modal } from '@/components/ui';
import { projectPeople } from '@/components/projects/tasks/meta';
import { Bug, Lightbulb, HelpCircle, Flag, Inbox, ListPlus, X, MessageSquareReply } from 'lucide-react';

type Kind = 'bug' | 'change' | 'question';
interface Req {
  id: string; ref: string; kind: Kind; title: string; details: string; urgent: boolean;
  client_name: string; sent_at: string; status: 'new' | 'accepted' | 'declined' | 'answered'; reply: string;
  decided_by_name: string; decided_at: string | null;
  task: { id: string; name: string; status: string; assignee: string | null } | null;
  client_sees: string;
}
interface Props {
  projectId: string;
  project: { manager_id?: unknown; team?: unknown[]; track_token?: string } | null;
  milestones: { id: string; name: string }[];
  canDecide: boolean;
  onTaskMade: () => void | Promise<void>;
  /** How many are still new, for the tab's label. */
  onNewCount?: (n: number) => void;
}

const KIND: Record<Kind, { label: string; icon: typeof Bug; tone: string }> = {
  bug: { label: 'Problem', icon: Bug, tone: 'bg-red-50 text-red-700' },
  change: { label: 'Change', icon: Lightbulb, tone: 'bg-violet-50 text-violet-700' },
  question: { label: 'Question', icon: HelpCircle, tone: 'bg-sky-50 text-sky-700' },
};
const STATUS_LABEL: Record<Req['status'], string> = { new: 'New', accepted: 'Taken on', declined: 'Declined', answered: 'Answered' };
const when = (d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const errText = (e: unknown, f: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || f;

export default function RequestsTab({ projectId, project, milestones, canDecide, onTaskMade, onNewCount }: Props) {
  const people = projectPeople(project as Parameters<typeof projectPeople>[0]);
  const [rows, setRows] = useState<Req[] | null>(null);
  const [tick, setTick] = useState(0);
  const [taking, setTaking] = useState<Req | null>(null);
  const [replying, setReplying] = useState<{ req: Req; action: 'decline' | 'answer' } | null>(null);
  const [form, setForm] = useState({ name: '', assignee_id: '', due_date: '', milestone_id: '', reply: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.get(`/projects/${projectId}/client-requests`).then(r => { if (live) { setRows(r.data.data); onNewCount?.(r.data.counts?.new || 0); } }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [projectId, tick, onNewCount]);

  const take = async () => {
    if (!taking) return;
    setBusy(true);
    try {
      const r = (await api.post(`/projects/${projectId}/client-requests/${taking.id}/accept`, {
        name: form.name.trim() || undefined, assignee_id: form.assignee_id || undefined,
        due_date: form.due_date || undefined, milestone_id: form.milestone_id || undefined, reply: form.reply.trim() || undefined,
      })).data.data;
      toast.success(`${taking.ref} is now a task: ${r.task.name}`);
      setTaking(null);
      setTick(t => t + 1);
      await onTaskMade();
    } catch (e) { toast.error(errText(e, 'Could not make the task')); } finally { setBusy(false); }
  };
  const reply = async () => {
    if (!replying) return;
    if (!form.reply.trim()) return toast.error(replying.action === 'decline' ? 'Tell the client why' : 'Write the answer');
    setBusy(true);
    try {
      await api.post(`/projects/${projectId}/client-requests/${replying.req.id}/reply`, { action: replying.action, reply: form.reply.trim() });
      toast.success(replying.action === 'decline' ? `${replying.req.ref} declined` : `${replying.req.ref} answered`);
      setReplying(null);
      setTick(t => t + 1);
    } catch (e) { toast.error(errText(e, 'Could not send it')); } finally { setBusy(false); }
  };
  const openTake = (r: Req) => { setForm({ name: r.title, assignee_id: '', due_date: '', milestone_id: '', reply: '' }); setTaking(r); };
  const openReply = (r: Req, action: 'decline' | 'answer') => { setForm(f => ({ ...f, reply: r.reply || '' })); setReplying({ req: r, action }); };

  const fresh = (rows || []).filter(r => r.status === 'new');
  const rest = (rows || []).filter(r => r.status !== 'new');

  const Row = ({ r }: { r: Req }) => {
    const K = KIND[r.kind]; const Icon = K.icon;
    return (
      <li className="py-3">
        <div className="flex flex-wrap items-start gap-3">
          <span className={`shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${K.tone}`}><Icon className="w-3.5 h-3.5" aria-hidden />{K.label}</span>
          <div className="flex-1 min-w-[200px]">
            <p className="text-sm">
              <span className="font-mono text-xs text-gray-400 mr-1.5">{r.ref}</span>
              <span className="font-semibold text-gray-900">{r.title}</span>
              {r.urgent && <span className="ml-2 inline-flex items-center gap-0.5 text-xs font-semibold text-red-600"><Flag className="w-3 h-3" aria-hidden />Urgent</span>}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">From {r.client_name || 'the client'} on {when(r.sent_at)}
              {r.status !== 'new' && ` · ${STATUS_LABEL[r.status].toLowerCase()}${r.decided_by_name ? ` by ${r.decided_by_name}` : ''}`}
              {r.status !== 'new' && ` · the client sees “${r.client_sees}”`}
            </p>
            {r.details && <p className="text-sm text-gray-700 mt-1 whitespace-pre-line">{r.details}</p>}
            {r.task && (
              <p className="text-sm mt-1">
                <Link href={`/projects/${projectId}?tab=progress&task=${r.task.id}`} className="text-[#0D3B6E] hover:underline">Task: {r.task.name}</Link>
                <span className="text-gray-500"> · {r.task.status.replace('_', ' ')}{r.task.assignee ? ` · ${r.task.assignee}` : ' · unassigned'}</span>
              </p>
            )}
            {r.reply && <p className="text-sm text-gray-600 mt-1"><span className="text-gray-400">Reply: </span>{r.reply}</p>}
          </div>
          {canDecide && r.status !== 'accepted' && (
            <div className="flex flex-wrap gap-1.5 ml-auto">
              {/* A question is usually answered; anything else is usually a task. */}
              {r.kind === 'question' && r.status !== 'declined' && (
                <button type="button" className={`${r.status === 'new' ? 'btn-primary' : 'btn-secondary'} !py-1.5 text-sm`} onClick={() => openReply(r, 'answer')}>
                  <MessageSquareReply className="w-4 h-4" /> {r.status === 'answered' ? 'Edit answer' : 'Answer'}
                </button>
              )}
              {r.status === 'new' && (
                <button type="button" className={`${r.kind === 'question' ? 'btn-secondary' : 'btn-primary'} !py-1.5 text-sm`} onClick={() => openTake(r)}>
                  <ListPlus className="w-4 h-4" /> Make a task
                </button>
              )}
              {r.status !== 'answered' && (
                <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => openReply(r, 'decline')}>
                  <X className="w-4 h-4" /> {r.status === 'declined' ? 'Edit reason' : 'Decline'}
                </button>
              )}
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <section className="card" aria-labelledby="creq-h">
        <h2 id="creq-h" className="font-semibold text-gray-900">Client requests</h2>
        <p className="text-sm text-gray-500">
          Problems, changes and questions the client sent from their project page. Make one a task, answer it, or decline it with a reason; the client sees which.
        </p>
        {!project?.track_token && <p className="text-sm text-amber-700 mt-2">The client has no link yet. Use Client link at the top to give them one.</p>}
        {!rows ? <p className="text-sm text-gray-400 mt-4">Loading…</p> : rows.length === 0 ? (
          <p className="text-sm text-gray-500 mt-4 flex items-center gap-2"><Inbox className="w-4 h-4 text-gray-300" aria-hidden />Nothing from the client yet.</p>
        ) : (
          <>
            {fresh.length > 0 && (
              <>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mt-4">New · {fresh.length}</h3>
                <ul className="divide-y divide-gray-100" aria-label="New requests">{fresh.map(r => <Row key={r.id} r={r} />)}</ul>
              </>
            )}
            {rest.length > 0 && (
              <>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mt-4">Dealt with · {rest.length}</h3>
                <ul className="divide-y divide-gray-100" aria-label="Requests dealt with">{rest.map(r => <Row key={r.id} r={r} />)}</ul>
              </>
            )}
          </>
        )}
      </section>

      <Modal open={!!taking} onClose={() => setTaking(null)} title={`Make ${taking?.ref} a task`}>
        <div className="space-y-3">
          <div>
            <label htmlFor="cr-name" className="form-label">Task name</label>
            <input id="cr-name" className="form-input" maxLength={200} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            <p className="form-hint">The client&apos;s words go into the task&apos;s description.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cr-who" className="form-label">Assigned to</label>
              <select id="cr-who" className="form-input" value={form.assignee_id} onChange={e => setForm(f => ({ ...f, assignee_id: e.target.value }))}>
                <option value="">Nobody yet</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="cr-due" className="form-label">Due</label>
              <input id="cr-due" type="date" className="form-input" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
              <p className="form-hint">The client sees this date.</p>
            </div>
          </div>
          {milestones.length > 0 && (
            <div>
              <label htmlFor="cr-stage" className="form-label">Phase</label>
              <select id="cr-stage" className="form-input" value={form.milestone_id} onChange={e => setForm(f => ({ ...f, milestone_id: e.target.value }))}>
                <option value="">None</option>
                {milestones.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="cr-note" className="form-label">Note to the client <span className="font-normal text-gray-400">(optional)</span></label>
            <input id="cr-note" className="form-input" maxLength={2000} value={form.reply} onChange={e => setForm(f => ({ ...f, reply: e.target.value }))} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-secondary" onClick={() => setTaking(null)}>Cancel</button>
            <button type="button" className="btn-primary" onClick={take} disabled={busy}>{busy ? 'Making…' : 'Make the task'}</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!replying} onClose={() => setReplying(null)} title={replying ? `${replying.action === 'decline' ? 'Decline' : 'Answer'} ${replying.req.ref}` : ''} size="sm">
        <label htmlFor="cr-reply" className="form-label">{replying?.action === 'decline' ? 'Why (the client sees this)' : 'Your answer (the client sees this)'}</label>
        <textarea id="cr-reply" rows={3} className="form-input resize-none" maxLength={2000} value={form.reply} onChange={e => setForm(f => ({ ...f, reply: e.target.value }))} />
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="btn-secondary" onClick={() => setReplying(null)}>Cancel</button>
          <button type="button" className="btn-primary" onClick={reply} disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
        </div>
      </Modal>
    </div>
  );
}
