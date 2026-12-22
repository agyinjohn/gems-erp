'use client';
import { useCallback, useEffect, useState } from 'react';
import { publicApi } from '@/lib/api';
import { Check, PenLine, Bug, Lightbulb, HelpCircle, Send, Flag } from 'lucide-react';

/**
 * What a client does on their project page beyond reading it: sign off a
 * phase the team asked about, and send in problems, changes and questions.
 * Styled to match the tracking page it sits on.
 */

export interface StageSignoff {
  status: 'requested' | 'approved' | 'changes';
  asked_on: string | null; asked_by: string; note: string;
  decided_on: string | null; signed_by: string; client_note: string;
}
export interface TrackedStage { id?: string; name: string; signoff?: StageSignoff | null }

const card = 'bg-white rounded-xl border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const heading = 'text-[15px] font-semibold text-slate-900';
const date = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const errText = (e: unknown, f: string) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || f;

// The client's name, remembered on this device so they don't retype it.
const NAME_KEY = 'gems-track-name';
const savedName = () => { try { return window.localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const rememberName = (n: string) => { try { window.localStorage.setItem(NAME_KEY, n); } catch { /* fine without */ } };

/** One line under a stage on the timeline, saying where its sign-off stands. */
export function signoffNote(s?: StageSignoff | null) {
  if (!s) return '';
  if (s.status === 'approved') return `Signed off by ${s.signed_by} on ${date(s.decided_on)}`;
  if (s.status === 'changes') return `Changes asked by ${s.signed_by} on ${date(s.decided_on)}`;
  return 'Waiting for your sign-off';
}

function SignoffForm({ token, stage, onDone }: { token: string; stage: TrackedStage; onDone: (msg: string) => void }) {
  const [name, setName] = useState(savedName);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'' | 'approve' | 'changes'>('');
  const [err, setErr] = useState('');
  const go = async (decision: 'approve' | 'changes') => {
    setErr('');
    if (!name.trim()) return setErr('Type your name, so the team knows who signed.');
    if (decision === 'changes' && !note.trim()) return setErr('Say what you would like changed.');
    setBusy(decision);
    try {
      await publicApi.post(`/track/${token}/stages/${stage.id}/signoff`, { decision, name: name.trim(), note: note.trim() });
      rememberName(name.trim());
      onDone(decision === 'approve' ? `Thank you. ${stage.name} is signed off.` : 'Thank you. The team has your changes.');
    } catch (e) { setErr(errText(e, 'That did not go through. Please try again.')); } finally { setBusy(''); }
  };
  const id = `so-${stage.id}`;
  return (
    <div className="rounded-xl bg-amber-50/60 ring-1 ring-amber-200 p-4" role="group" aria-labelledby={`${id}-h`}>
      <p id={`${id}-h`} className="text-sm font-bold text-slate-900">{stage.name}</p>
      <p className="text-xs text-slate-500 mt-0.5">
        Asked {date(stage.signoff?.asked_on)}{stage.signoff?.asked_by ? ` by ${stage.signoff.asked_by}` : ''}
      </p>
      {stage.signoff?.note && <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">{stage.signoff.note}</p>}
      <div className="grid gap-3 mt-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-name`} className="block text-xs font-semibold text-slate-600 mb-1">Your name</label>
          <input id={`${id}-name`} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" value={name} maxLength={120} onChange={e => setName(e.target.value)} autoComplete="name" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-note`} className="block text-xs font-semibold text-slate-600 mb-1">Comments <span className="font-normal text-slate-400">(needed if you ask for changes)</span></label>
          <textarea id={`${id}-note`} rows={2} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm resize-none" value={note} maxLength={2000} onChange={e => setNote(e.target.value)} />
        </div>
      </div>
      {err && <p className="text-sm text-red-600 mt-2" role="alert">{err}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" onClick={() => go('approve')} disabled={!!busy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D3B6E] text-white text-sm font-semibold px-4 py-2.5 disabled:opacity-60">
          <Check className="w-4 h-4" /> {busy === 'approve' ? 'Signing…' : 'Approve and sign off'}
        </button>
        <button type="button" onClick={() => go('changes')} disabled={!!busy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white ring-1 ring-slate-300 text-slate-800 text-sm font-semibold px-4 py-2.5 disabled:opacity-60">
          <PenLine className="w-4 h-4" /> {busy === 'changes' ? 'Sending…' : 'Ask for changes'}
        </button>
      </div>
    </div>
  );
}

/** Phases the team has asked the client to sign off. Shown near the top. */
export function SignoffsWaiting({ token, stages, stageWord, onChanged }: { token: string; stages: TrackedStage[]; stageWord: string; onChanged: () => void }) {
  const waiting = stages.filter(s => s.signoff?.status === 'requested' && s.id);
  const [done, setDone] = useState('');
  if (!waiting.length && !done) return null;
  return (
    <section className={`${card} p-6 !ring-amber-300 !ring-2`} aria-labelledby="signoff-h">
      <h2 id="signoff-h" className={heading}>Waiting for your sign-off</h2>
      {done && <p className="mt-3 text-sm font-medium text-emerald-700" role="status">{done}</p>}
      {waiting.length > 0 && (
        <>
          <p className="text-sm text-slate-600 mt-2">
            The team has finished {waiting.length === 1 ? `this ${stageWord.toLowerCase().replace(/s$/, '')}` : `these ${stageWord.toLowerCase()}`} and would like you to check {waiting.length === 1 ? 'it' : 'them'}.
          </p>
          <div className="space-y-3 mt-4">
            {waiting.map(s => <SignoffForm key={s.id} token={token} stage={s} onDone={msg => { setDone(msg); onChanged(); }} />)}
          </div>
        </>
      )}
    </section>
  );
}

// ── Requests ───────────────────────────────────────────────────────────────

type Kind = 'bug' | 'change' | 'question';
interface ClientRequest {
  id: string; ref: string; kind: Kind; title: string; details: string; urgent: boolean; sent_at: string;
  status: { key: string; label: string }; reply: string; expected: string | null;
}
const KINDS: { key: Kind; label: string; hint: string; icon: typeof Bug }[] = [
  { key: 'bug', label: 'Something is wrong', hint: 'A fault or a mistake', icon: Bug },
  { key: 'change', label: 'A change', hint: 'Something new or different', icon: Lightbulb },
  { key: 'question', label: 'A question', hint: 'Something you want to know', icon: HelpCircle },
];
const TONE: Record<string, string> = {
  received: 'bg-slate-100 text-slate-700', planned: 'bg-blue-50 text-blue-800', working: 'bg-amber-50 text-amber-800',
  done: 'bg-emerald-50 text-emerald-800', declined: 'bg-slate-100 text-slate-600', answered: 'bg-emerald-50 text-emerald-800',
};

export function ClientRequests({ token, canRequest }: { token: string; canRequest: boolean }) {
  const [rows, setRows] = useState<ClientRequest[] | null>(null);
  const [kind, setKind] = useState<Kind>('bug');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick(t => t + 1), []);

  useEffect(() => {
    let live = true;
    publicApi.get(`/track/${token}/requests`).then(r => { if (live) setRows(r.data.data || []); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [token, tick]);

  const send = async () => {
    setMsg(null);
    if (!title.trim()) return setMsg({ ok: false, text: 'Give it a short title.' });
    setBusy(true);
    try {
      const r = (await publicApi.post(`/track/${token}/requests`, { kind, title: title.trim(), details: details.trim(), urgent, name: savedName() })).data.data as ClientRequest;
      setTitle(''); setDetails(''); setUrgent(false);
      setMsg({ ok: true, text: `Sent as ${r.ref}. You can follow it below.` });
      refresh();
    } catch (e) { setMsg({ ok: false, text: errText(e, 'That did not go through. Please try again.') }); } finally { setBusy(false); }
  };

  if (!canRequest && rows && rows.length === 0) return null;

  return (
    <section className={`${card} p-6`} aria-labelledby="req-h">
      <h2 id="req-h" className={heading}>Requests</h2>
      {canRequest && (
        <div className="mt-4">
          <p className="text-sm text-slate-600">Report a problem, ask for a change or ask a question. The team will tell you what happens to it here.</p>
          <div role="radiogroup" aria-label="What is it?" className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
            {KINDS.map(k => {
              const Icon = k.icon; const on = kind === k.key;
              return (
                <label key={k.key} className={`cursor-pointer rounded-xl px-3 py-2.5 ring-1 flex items-start gap-2 ${on ? 'ring-[#0D3B6E] bg-blue-50/60' : 'ring-slate-200'}`}>
                  <input type="radio" name="req-kind" className="sr-only" checked={on} onChange={() => setKind(k.key)} />
                  <Icon className={`w-4 h-4 mt-0.5 ${on ? 'text-[#0D3B6E]' : 'text-slate-400'}`} aria-hidden />
                  <span><span className="block text-sm font-semibold text-slate-900">{k.label}</span><span className="block text-xs text-slate-500">{k.hint}</span></span>
                </label>
              );
            })}
          </div>
          <label htmlFor="req-title" className="block text-xs font-semibold text-slate-600 mt-3 mb-1">Title</label>
          <input id="req-title" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" maxLength={200} value={title} onChange={e => setTitle(e.target.value)}
            placeholder={kind === 'bug' ? 'e.g. The booking page goes blank on my phone' : kind === 'change' ? 'e.g. Add a dark mode' : 'e.g. Can we export bookings?'} />
          <label htmlFor="req-details" className="block text-xs font-semibold text-slate-600 mt-3 mb-1">Details</label>
          <textarea id="req-details" rows={3} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm resize-none" maxLength={4000} value={details} onChange={e => setDetails(e.target.value)}
            placeholder={kind === 'bug' ? 'What did you do, what happened, and what did you expect?' : ''} />
          <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={urgent} onChange={e => setUrgent(e.target.checked)} /> <Flag className="w-3.5 h-3.5 text-red-500" aria-hidden /> Urgent
            </label>
            <button type="button" onClick={send} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D3B6E] text-white text-sm font-semibold px-4 py-2.5 disabled:opacity-60">
              <Send className="w-4 h-4" /> {busy ? 'Sending…' : 'Send'}
            </button>
          </div>
          {msg && <p className={`text-sm mt-2 ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        </div>
      )}
      {rows && rows.length > 0 && (
        <ul className="mt-5 divide-y divide-slate-100 border-t border-slate-100" aria-label="Your requests">
          {rows.map(r => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm min-w-0">
                  <span className="text-xs text-slate-400 tabular-nums mr-1.5">{r.ref}</span>
                  <span className="font-semibold text-slate-900">{r.title}</span>
                  {r.urgent && <span className="ml-1.5 text-xs font-semibold text-red-600">Urgent</span>}
                </p>
                <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${TONE[r.status.key] || TONE.received}`}>{r.status.label}</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {KINDS.find(k => k.key === r.kind)?.label} · sent {date(r.sent_at)}{r.expected ? ` · expected by ${date(r.expected)}` : ''}
              </p>
              {r.reply && <p className="text-sm text-slate-700 mt-1.5 rounded-lg bg-slate-50 px-3 py-2"><span className="text-slate-500">The team: </span>{r.reply}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
