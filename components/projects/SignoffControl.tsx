'use client';
import { useState } from 'react';
import api from '@/lib/api';
import { toast, Modal } from '@/components/ui';
import { BadgeCheck, Hourglass, PenLine, Send } from 'lucide-react';

export interface Signoff {
  status: 'requested' | 'approved' | 'changes';
  requested_at?: string; requested_by_name?: string; note?: string;
  decided_at?: string; client_name?: string; client_note?: string;
  history?: { status: string; at: string; by: string; note?: string }[];
}
const day = (d?: string) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
const errText = (e: unknown, f: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || f;

/** A phase's client sign-off: where it stands, and asking for it. */
export default function SignoffControl({ projectId, milestone, canAsk, onChanged }: {
  projectId: string;
  milestone: { id: string; name: string; signoff?: Signoff | null };
  canAsk: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const s = milestone.signoff?.status ? milestone.signoff : null;
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const ask = async () => {
    setBusy(true);
    try {
      await api.post(`/projects/${projectId}/milestones/${milestone.id}/signoff`, { note });
      toast.success(`The client has been asked to sign off ${milestone.name}`);
      setAsking(false); setNote('');
      await onChanged();
    } catch (e) { toast.error(errText(e, 'Could not ask the client')); } finally { setBusy(false); }
  };
  const takeBack = async () => {
    try {
      await api.delete(`/projects/${projectId}/milestones/${milestone.id}/signoff`);
      toast.success('Request taken back');
      await onChanged();
    } catch (e) { toast.error(errText(e, 'Could not take it back')); }
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      {s?.status === 'approved' && (
        <span className="inline-flex items-center gap-1 rounded-full bg-green-50 text-green-800 ring-1 ring-green-200 px-2 py-0.5 font-semibold">
          <BadgeCheck className="w-3.5 h-3.5" aria-hidden /> Signed off by {s.client_name} on {day(s.decided_at)}
        </span>
      )}
      {s?.status === 'requested' && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 ring-1 ring-amber-200 px-2 py-0.5 font-semibold">
          <Hourglass className="w-3.5 h-3.5" aria-hidden /> Waiting for the client since {day(s.requested_at)}
        </span>
      )}
      {s?.status === 'changes' && (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 text-orange-800 ring-1 ring-orange-200 px-2 py-0.5 font-semibold">
          <PenLine className="w-3.5 h-3.5" aria-hidden /> {s.client_name} asked for changes on {day(s.decided_at)}
        </span>
      )}
      {s?.status === 'changes' && s.client_note && <span className="text-gray-600 w-full">&ldquo;{s.client_note}&rdquo;</span>}
      {s?.status === 'approved' && s.client_note && <span className="text-gray-600 w-full">&ldquo;{s.client_note}&rdquo;</span>}
      {canAsk && s?.status !== 'approved' && s?.status !== 'requested' && (
        <button type="button" className="inline-flex items-center gap-1 text-[#0D3B6E] font-semibold hover:underline" onClick={() => setAsking(true)}>
          <Send className="w-3.5 h-3.5" aria-hidden /> {s?.status === 'changes' ? 'Ask again' : 'Ask client to sign off'}
        </button>
      )}
      {canAsk && s?.status === 'requested' && (
        <button type="button" className="text-gray-500 hover:text-gray-800 hover:underline" onClick={takeBack}>Take back</button>
      )}
      <Modal open={asking} onClose={() => setAsking(false)} title={`Ask the client to sign off ${milestone.name}`} size="sm">
        <p className="text-sm text-gray-600 mb-3">It shows at the top of the client&apos;s project page. They approve it or ask for changes, and you are told either way.</p>
        <label htmlFor={`so-note-${milestone.id}`} className="form-label">What should they check?</label>
        <textarea id={`so-note-${milestone.id}`} rows={3} className="form-input resize-none" maxLength={2000} value={note} onChange={e => setNote(e.target.value)}
          placeholder="e.g. The designs are in Files. Please check the booking screens." />
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>Cancel</button>
          <button type="button" className="btn-primary" onClick={ask} disabled={busy}>{busy ? 'Sending…' : 'Ask the client'}</button>
        </div>
      </Modal>
    </div>
  );
}
