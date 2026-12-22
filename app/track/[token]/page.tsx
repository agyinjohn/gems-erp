'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { publicApi } from '@/lib/api';
import { SignoffsWaiting, ClientRequests, signoffNote, type StageSignoff } from '@/components/track/ClientWork';
import {
  Check, Circle, Clock, AlertTriangle, FileText, Download,
  Building2, Phone, Mail, RefreshCw, CreditCard, Upload, Send,
  MessageSquare, ChevronRight, ShieldCheck,
} from 'lucide-react';

/**
 * What a client sees of their own job.
 *
 * Reached by a link rather than a login, so it has to stand on its own — no
 * navigation, no assumed context, and readable on a phone held in a shop.
 * Everything shown comes from the server's whitelist; there is no internal
 * figure here to hide.
 */

interface Tracked {
  kind: 'project' | 'order';
  business: { name: string; phone?: string; email?: string; logo?: string };
  reference: string;
  title: string;
  description?: string;
  status: string;
  currency: string;
  updated_at?: string;

  // Project
  stage_word?: string;
  progress_pct?: number;
  site_address?: string;
  start_date?: string | null;
  planned_end_date?: string | null;
  stages?: { id?: string; name: string; status: string; progress_pct: number; due?: string | null; done_on?: string | null; signoff?: StageSignoff | null }[];
  signoffs_waiting?: number;
  can_request?: boolean;
  billing?: {
    invoiced: number; paid: number; outstanding: number;
    invoices: { number: string; issued: string; due: string; total: number; paid: number; status: string; is_retention_release: boolean }[];
  };

  // Order / service request
  production_stage?: string | null;
  production_label?: string | null;
  // The steps this particular job goes through, in the client's words. Sent by
  // the server rather than listed here, because a repair and a print run do not
  // share a journey and this page has no business knowing either. Not `stages`
  // — a tracked project already uses that for its milestones.
  journey?: { key: string; label: string }[];
  service_type?: string;
  quote_status?: string | null;
  payment_status?: string;
  items?: { name: string; quantity: number; unit_price: number; total: number; spec?: string | null }[];
  files?: { name: string; url: string; size?: number; uploaded_at?: string }[];
  subtotal?: number;
  total?: number;
  paid?: number;
  outstanding?: number;
  notes_for_client?: string;
  placed_at?: string;

  // Project: shared both ways
  documents?: { id: string; name: string; category: string; url: string; size?: number; from_client: boolean; uploaded_at: string }[];
  unread_messages?: number;
  can_message?: boolean;
  can_upload?: boolean;
}

interface Message {
  id: string; body: string; from: 'client' | 'staff';
  author: string; attachments: { name: string; url: string }[]; at: string;
}

const date = (d?: string | null) =>
  (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const label = (s: string) => (s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

/**
 * A step in the life of a job.
 *
 * Vertical rather than a row of chips: on a phone a horizontal track either
 * scrolls out of sight or shrinks past reading, and "where am I" is the one
 * thing this page exists to answer.
 */
function Step({
  title, note, state, last,
}: { title: string; note?: string; state: 'done' | 'now' | 'todo'; last?: boolean }) {
  return (
    <li className="flex gap-4">
      <div className="flex flex-col items-center flex-shrink-0">
        <span className={`w-7 h-7 rounded-full flex items-center justify-center ring-4 ${
          state === 'done' ? 'bg-[#0D3B6E] text-white ring-blue-50'
          : state === 'now' ? 'bg-amber-400 text-white ring-amber-50'
          : 'bg-white text-slate-300 ring-slate-50 border border-slate-200'
        }`}>
          {state === 'done' ? <Check className="w-3.5 h-3.5" strokeWidth={3} />
            : state === 'now' ? <Clock className="w-3.5 h-3.5" />
            : <Circle className="w-2 h-2 fill-current" />}
        </span>
        {!last && <span className={`w-0.5 flex-1 min-h-[18px] ${state === 'done' ? 'bg-[#0D3B6E]/25' : 'bg-slate-100'}`} />}
      </div>
      <div className={last ? 'min-w-0' : 'pb-5 min-w-0'}>
        <p className={`text-sm leading-tight ${
          state === 'now' ? 'font-bold text-slate-900'
          : state === 'done' ? 'font-medium text-slate-600' : 'text-slate-400'
        }`}>{title}</p>
        {note && <p className="text-xs text-slate-400 mt-0.5">{note}</p>}
      </div>
    </li>
  );
}

export default function TrackPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<Tracked | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [responding, setResponding] = useState(false);
  const [paying, setPaying] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

  const money = (n: number) =>
    `${data?.currency || 'GHS'} ${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await publicApi.get(`/track/${token}`);
      setData(r.data.data);
      setError('');
    } catch (e: any) {
      setError(e.response?.data?.message || 'We could not open that link.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const loadMessages = useCallback(async () => {
    try {
      const r = await publicApi.get(`/track/${token}/messages`);
      setMessages(r.data.data || []);
    } catch { /* the thread is not the point of the page — fail quietly */ }
  }, [token]);

  useEffect(() => { if (token) load(); }, [load, token]);
  useEffect(() => { if (token && data?.can_message) loadMessages(); }, [token, data?.can_message, loadMessages]);

  const send = async () => {
    if (!draft.trim()) return;
    setSending(true);
    try {
      await publicApi.post(`/track/${token}/messages`, { body: draft.trim() });
      setDraft('');
      await loadMessages();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Could not send your message.');
    } finally { setSending(false); }
  };

  const sendFile = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      await publicApi.post(`/track/${token}/documents`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Could not send that file.');
    } finally { setUploading(false); }
  };

  const respond = async (decision: 'accepted' | 'declined') => {
    setResponding(true);
    try {
      await publicApi.post(`/track/${token}/quote-response`, { decision });
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message || 'Could not send your answer.');
    } finally {
      setResponding(false);
    }
  };

  /**
   * Pay for the job.
   *
   * The amount is fixed by the server before the popup opens — this page is
   * reachable by anyone holding the link, and an amount set here would be an
   * amount the payer chooses. Paystack is resumed from a code, not started
   * from a figure.
   */
  const pay = async () => {
    setPaying(true);
    setError('');
    try {
      const r = await publicApi.post(`/track/${token}/pay`);
      const { access_code } = r.data.data;

      const open = () => {
        const popup = (window as any).PaystackPop;
        if (!popup?.resumeTransaction) {
          setError('Could not open the payment window. Please try again.');
          setPaying(false);
          return;
        }
        popup.resumeTransaction(access_code, {
          onSuccess: async () => {
            try {
              await publicApi.post(`/track/${token}/confirm-payment`, { reference: r.data.data.reference });
              await load();
            } catch (e: any) {
              // The money may well have left — say so plainly rather than
              // implying it failed, and give them something to quote.
              setError(`We could not confirm the payment automatically. Quote reference ${r.data.data.reference} to ${data?.business.name}.`);
            } finally { setPaying(false); }
          },
          onCancel: () => setPaying(false),
        });
      };

      if ((window as any).PaystackPop) return open();
      const script = document.createElement('script');
      script.src = 'https://js.paystack.co/v2/inline.js';
      script.onload = open;
      script.onerror = () => { setError('Could not load the payment window.'); setPaying(false); };
      document.body.appendChild(script);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Could not start the payment.');
      setPaying(false);
    }
  };

  /* ── Shells ── */

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-slate-50">
        <div className="h-40 bg-gradient-to-br from-[#0D3B6E] to-[#09294c]" />
        <div className="max-w-2xl mx-auto px-5 -mt-16 space-y-4">
          <div className="bg-white rounded-3xl h-48 animate-pulse shadow-sm" />
          <div className="bg-white rounded-3xl h-32 animate-pulse shadow-sm" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl shadow-sm ring-1 ring-slate-200/70 p-9 max-w-sm text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 flex items-center justify-center mx-auto mb-5">
            <AlertTriangle className="w-7 h-7 text-amber-500" />
          </div>
          <p className="font-bold text-slate-900 text-lg">{error}</p>
          <p className="text-sm text-slate-500 mt-2 leading-relaxed">
            The link may have expired or been withdrawn. Ask whoever sent it for a new one.
          </p>
        </div>
      </div>
    );
  }
  if (!data) return null;

  const isProject = data.kind === 'project';
  const journey = data.journey || [];
  const stageIndex = journey.findIndex(s => s.key === data.production_stage);
  const awaitingQuote = !isProject && data.quote_status === 'quoted';
  const owing = !isProject && data.quote_status === 'accepted' && (data.outstanding || 0) > 0;
  const needsAction = awaitingQuote || owing;

  const card = 'bg-white rounded-xl border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
  const heading = 'text-[15px] font-semibold text-slate-900';
  const head = 'px-5 sm:px-6 py-4 border-b border-slate-100';
  const body = 'px-5 sm:px-6 py-5';
  const outstanding = isProject ? (data.billing?.outstanding || 0) : (data.outstanding || 0);
  const statusTone = data.status === 'completed' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
    : data.status === 'on_hold' ? 'bg-amber-50 text-amber-700 ring-amber-200'
    : data.status === 'cancelled' ? 'bg-slate-100 text-slate-600 ring-slate-200'
    : 'bg-blue-50 text-[#0D3B6E] ring-blue-200';

  const contact = (
    <section className={card} aria-labelledby="contact-h">
      <div className={head}><h2 id="contact-h" className={heading}>Contact {data.business.name}</h2></div>
      <div className={`${body} space-y-2`}>
        {data.business.phone && (
          <a href={`tel:${data.business.phone}`} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 hover:bg-slate-50 transition-colors">
            <Phone className="w-4 h-4 text-[#0D3B6E]" aria-hidden />
            <span className="text-sm text-slate-800 flex-1">{data.business.phone}</span>
            <ChevronRight className="w-4 h-4 text-slate-300" aria-hidden />
          </a>
        )}
        {data.business.email && (
          <a href={`mailto:${data.business.email}`} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 hover:bg-slate-50 transition-colors">
            <Mail className="w-4 h-4 text-[#0D3B6E]" aria-hidden />
            <span className="text-sm text-slate-800 flex-1 truncate">{data.business.email}</span>
            <ChevronRight className="w-4 h-4 text-slate-300" aria-hidden />
          </a>
        )}
        {!data.business.phone && !data.business.email && <p className="text-sm text-slate-500">Use Messages to reach the team.</p>}
      </div>
    </section>
  );

  return (
    <div className={`min-h-screen bg-slate-50 ${needsAction ? 'pb-28 lg:pb-14' : 'pb-14'}`}>

      {/* Whose business this is. For many clients this page is the only part of it they see. */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-3">
          {data.business.logo
            ? <img src={data.business.logo} alt="" className="w-9 h-9 rounded-lg object-cover ring-1 ring-slate-200" />
            : <div className="w-9 h-9 rounded-lg bg-[#0D3B6E] flex items-center justify-center"><Building2 className="w-5 h-5 text-white" aria-hidden /></div>}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate leading-tight">{data.business.name}</p>
            <p className="text-xs text-slate-500">Client portal</p>
          </div>
          <div className="ml-auto hidden md:flex items-center gap-2">
            {data.business.phone && (
              <a href={`tel:${data.business.phone}`} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                <Phone className="w-4 h-4" aria-hidden /> {data.business.phone}
              </a>
            )}
            {data.business.email && (
              <a href={`mailto:${data.business.email}`} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                <Mail className="w-4 h-4" aria-hidden /> Email us
              </a>
            )}
          </div>
        </div>
      </header>

      {/* What this is and where it stands */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className="font-mono">{data.reference}</span>
            <span aria-hidden>·</span>
            <span>{isProject ? 'Project' : 'Job'}</span>
            <span className={`ml-1 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${statusTone}`}>{label(data.status)}</span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold text-slate-900 tracking-tight mt-2">{data.title}</h1>
          {data.description && <p className="text-slate-600 mt-2 max-w-3xl leading-relaxed">{data.description}</p>}

          {isProject ? (
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4 mt-6">
              <div className="col-span-2 lg:col-span-1 rounded-xl border border-slate-200 px-4 py-3.5">
                <dt className="text-xs font-medium text-slate-500">Progress</dt>
                <dd className="mt-1">
                  <span className="text-2xl font-bold text-slate-900 tabular-nums">{Math.round(data.progress_pct || 0)}%</span>
                  <div className="h-2 rounded-full bg-slate-100 mt-2" role="progressbar" aria-label="Progress" aria-valuenow={Math.round(data.progress_pct || 0)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-2 rounded-full bg-[#0D3B6E] transition-[width] duration-700" style={{ width: `${Math.min(100, data.progress_pct || 0)}%` }} />
                  </div>
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 px-4 py-3.5">
                <dt className="text-xs font-medium text-slate-500">Due to finish</dt>
                <dd className="text-lg font-semibold text-slate-900 mt-1">{date(data.planned_end_date)}</dd>
              </div>
              <div className="rounded-xl border border-slate-200 px-4 py-3.5">
                <dt className="text-xs font-medium text-slate-500">Started</dt>
                <dd className="text-lg font-semibold text-slate-900 mt-1">{date(data.start_date)}</dd>
              </div>
              <div className="col-span-2 lg:col-span-1 rounded-xl border border-slate-200 px-4 py-3.5">
                <dt className="text-xs font-medium text-slate-500">Outstanding</dt>
                <dd className={`text-lg font-semibold mt-1 tabular-nums ${outstanding > 0 ? 'text-amber-700' : 'text-slate-900'}`}>{money(outstanding)}</dd>
              </div>
            </dl>
          ) : (
            <div className="mt-6 rounded-xl border border-slate-200 px-4 py-4">
              <p className="text-xs font-medium text-slate-500">Right now</p>
              <p className="text-xl font-bold text-[#0D3B6E] mt-0.5">{data.production_label}</p>
              {data.production_stage !== 'cancelled' && journey.length > 0 && (
                <>
                  {/* Down the page on a phone, across it on a wide screen. */}
                  <ol className="mt-5 md:hidden">
                    {journey.map((s, i) => (
                      <Step key={s.key} title={s.label} state={stageIndex > i ? 'done' : stageIndex === i ? 'now' : 'todo'} last={i === journey.length - 1} />
                    ))}
                  </ol>
                  <ol className="hidden md:flex mt-6" aria-label="Steps">
                    {journey.map((s, i) => {
                      const st = stageIndex > i ? 'done' : stageIndex === i ? 'now' : 'todo';
                      return (
                        <li key={s.key} className="flex-1 min-w-0" aria-current={st === 'now' ? 'step' : undefined}>
                          <div className="flex items-center">
                            <span className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${
                              st === 'done' ? 'bg-[#0D3B6E] text-white' : st === 'now' ? 'bg-amber-400 text-white' : 'bg-white border border-slate-300 text-slate-400'}`} aria-hidden>
                              {st === 'done' ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : st === 'now' ? <Clock className="w-3.5 h-3.5" /> : <span className="text-xs font-semibold">{i + 1}</span>}
                            </span>
                            {i < journey.length - 1 && <span className={`h-0.5 flex-1 mx-2 ${stageIndex > i ? 'bg-[#0D3B6E]/40' : 'bg-slate-200'}`} aria-hidden />}
                          </div>
                          <p className={`text-sm mt-2 pr-3 ${st === 'now' ? 'font-semibold text-slate-900' : st === 'done' ? 'text-slate-700' : 'text-slate-400'}`}>
                            {s.label}<span className="sr-only">{st === 'done' ? ' (done)' : st === 'now' ? ' (now)' : ''}</span>
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
            </div>
          )}
          {isProject && data.site_address && <p className="text-sm text-slate-500 mt-3">{data.site_address}</p>}
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 lg:mt-8 grid gap-6 lg:grid-cols-3 lg:items-start">

        {/* ── The work: what needs the client, what's happening, what they asked ── */}
        <div className="lg:col-span-2 space-y-6 min-w-0">
          {error && data && (
            <div className="flex items-start gap-3 bg-amber-50 text-amber-900 rounded-xl px-5 py-4 text-sm border border-amber-200" role="alert">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* Kept mounted once there are stages, so its thank-you outlives the request it answered. */}
          {isProject && !!data.stages?.length && (
            <SignoffsWaiting token={token} stages={data.stages || []} stageWord={data.stage_word || 'Stages'} onChanged={load} />
          )}

          {isProject && !!data.stages?.length && (
            <section className={card} aria-labelledby="stages-h">
              <div className={`${head} flex items-center justify-between gap-3`}>
                <h2 id="stages-h" className={heading}>{data.stage_word || 'Stages'}</h2>
                <span className="text-sm text-slate-500">{data.stages.filter(s => s.status === 'completed').length} of {data.stages.length} complete</span>
              </div>
              <ol className="divide-y divide-slate-100">
                {data.stages.map((s, i) => {
                  const state = s.status === 'completed' ? 'done' : s.status === 'in_progress' ? 'now' : 'todo';
                  const so = signoffNote(s.signoff);
                  return (
                    <li key={i} className="flex items-center gap-4 px-5 sm:px-6 py-3.5">
                      <span className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${
                        state === 'done' ? 'bg-[#0D3B6E] text-white' : state === 'now' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-400'}`} aria-hidden>
                        {state === 'done' ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : state === 'now' ? <Clock className="w-3.5 h-3.5" /> : <span className="text-xs font-semibold">{i + 1}</span>}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm ${state === 'todo' ? 'text-slate-600' : 'font-medium text-slate-900'}`}>{s.name}</p>
                        {so && <p className={`text-xs mt-0.5 ${s.signoff?.status === 'requested' ? 'text-amber-700 font-medium' : 'text-slate-500'}`}>{so}</p>}
                      </div>
                      {state === 'now' && (
                        <div className="hidden sm:block w-32">
                          <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-amber-400" style={{ width: `${Math.min(100, s.progress_pct)}%` }} /></div>
                        </div>
                      )}
                      <span className="text-xs text-slate-500 text-right flex-shrink-0 w-28">
                        {state === 'done' ? (s.done_on ? `Done ${date(s.done_on)}` : 'Done')
                          : state === 'now' ? `${Math.round(s.progress_pct)}% done`
                          : s.due ? `Due ${date(s.due)}` : '—'}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {!isProject && !!data.items?.length && (
            <section className={card} aria-labelledby="items-h">
              <div className={head}><h2 id="items-h" className={heading}>What we&apos;re doing</h2></div>
              <ul className="divide-y divide-slate-100">
                {data.items.map((i, n) => (
                  <li key={n} className="flex items-start justify-between gap-4 px-5 sm:px-6 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{i.name}</p>
                      {i.spec && <p className="text-xs text-slate-500 mt-0.5">{i.spec}</p>}
                      <p className="text-xs text-slate-400 mt-0.5 tabular-nums">{i.quantity} &times; {money(i.unit_price)}</p>
                    </div>
                    <span className="text-sm font-semibold text-slate-900 tabular-nums flex-shrink-0">
                      {i.total > 0 ? money(i.total) : <span className="text-amber-600 font-medium">To quote</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between items-baseline px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50/60 rounded-b-xl">
                <span className="font-semibold text-slate-900">Total</span>
                <span className="font-bold text-slate-900 text-lg tabular-nums">{money(data.total || 0)}</span>
              </div>
            </section>
          )}

          {isProject && <ClientRequests token={token} canRequest={data.can_request !== false} />}

          {isProject && data.can_message && (
            <section className={card} aria-labelledby="msg-h">
              <div className={head}>
                <h2 id="msg-h" className={`${heading} flex items-center gap-2`}><MessageSquare className="w-4 h-4 text-slate-400" aria-hidden /> Messages</h2>
                <p className="text-sm text-slate-500 mt-0.5">Anything you ask here stays with the project, so it can be found later.</p>
              </div>
              <div className={body}>
                {messages.length === 0 ? (
                  <p className="text-sm text-slate-400 mb-4">No messages yet.</p>
                ) : (
                  <ul className="space-y-3 mb-5 max-h-[28rem] overflow-y-auto pr-1">
                    {messages.map(m => (
                      <li key={m.id} className={m.from === 'client' ? 'flex justify-end' : ''}>
                        <div className={`max-w-[80%] px-4 py-2.5 rounded-xl ${m.from === 'client' ? 'bg-[#0D3B6E] text-white' : 'bg-slate-100 text-slate-900'}`}>
                          <p className={`text-[11px] mb-0.5 font-medium ${m.from === 'client' ? 'text-white/70' : 'text-slate-500'}`}>
                            {m.author} &middot; {new Date(m.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </p>
                          <p className="text-sm whitespace-pre-wrap leading-relaxed">{m.body}</p>
                          {m.attachments?.map((a, i) => (
                            <a key={i} href={a.url} target="_blank" rel="noreferrer" className={`block text-xs underline mt-1.5 ${m.from === 'client' ? 'text-white/90' : 'text-[#0D3B6E]'}`}>{a.name}</a>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex items-end gap-2">
                  <label htmlFor="msg-draft" className="sr-only">Your message</label>
                  <textarea id="msg-draft" rows={2}
                    className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm resize-none focus:border-[#0D3B6E] focus:ring-2 focus:ring-[#0D3B6E]/20 focus:outline-none"
                    placeholder="Write a message…" value={draft} onChange={e => setDraft(e.target.value)} />
                  <button type="button" onClick={send} disabled={sending || !draft.trim()} aria-label="Send message"
                    className="rounded-lg bg-[#0D3B6E] text-white h-11 px-4 inline-flex items-center gap-1.5 text-sm font-semibold disabled:opacity-40 flex-shrink-0">
                    <Send className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Send</span>
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* ── Alongside: money, files, who to call ── */}
        <aside className="space-y-6 min-w-0 lg:sticky lg:top-6">
          {awaitingQuote && (
            <section className="bg-white rounded-xl border-2 border-amber-300 shadow-sm overflow-hidden" aria-labelledby="quote-h">
              <div className="bg-amber-50 px-5 py-2.5 border-b border-amber-200">
                <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide">Waiting on you</p>
              </div>
              <div className="p-5">
                <h2 id="quote-h" className="text-base font-semibold text-slate-900">Your quote is ready</h2>
                <p className="text-sm text-slate-500 mt-1">Nothing is started until you say yes.</p>
                {data.notes_for_client && <p className="text-sm text-slate-700 mt-3 bg-slate-50 rounded-lg px-3.5 py-2.5">{data.notes_for_client}</p>}
                <p className="text-3xl font-bold text-slate-900 mt-4 tabular-nums">{money(data.total || 0)}</p>
                <div className="flex gap-2 mt-4">
                  <button type="button" disabled={responding} onClick={() => respond('accepted')}
                    className="flex-1 rounded-lg bg-[#0D3B6E] text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
                    {responding ? 'Sending…' : 'Accept and go ahead'}
                  </button>
                  <button type="button" disabled={responding} onClick={() => respond('declined')}
                    className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Decline</button>
                </div>
              </div>
            </section>
          )}

          {owing && (
            <section className={card} aria-labelledby="pay-h">
              <div className={head}><h2 id="pay-h" className={heading}>To pay</h2></div>
              <div className={body}>
                <p className="text-3xl font-bold text-slate-900 tabular-nums">{money(data.outstanding || 0)}</p>
                <p className="text-sm text-slate-500 mt-1.5">Card or mobile money now, or settle at the counter when you collect.</p>
                <button type="button" onClick={pay} disabled={paying}
                  className="w-full mt-4 rounded-lg bg-[#0D3B6E] text-white px-5 py-2.5 text-sm font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2">
                  <CreditCard className="w-4 h-4" aria-hidden /> {paying ? 'Opening…' : 'Pay now'}
                </button>
                <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 mt-2.5"><ShieldCheck className="w-3.5 h-3.5" aria-hidden /> Secured by Paystack</p>
              </div>
            </section>
          )}

          {!isProject && data.payment_status === 'paid' && (
            <div className="flex items-center gap-3 bg-emerald-50 text-emerald-900 rounded-xl px-5 py-4 border border-emerald-200">
              <Check className="w-4 h-4 text-emerald-600" strokeWidth={3} aria-hidden />
              <span className="text-sm font-semibold">Paid in full. Thank you.</span>
            </div>
          )}

          {isProject && data.billing && (
            <section className={card} aria-labelledby="inv-h">
              <div className={head}><h2 id="inv-h" className={heading}>Invoices</h2></div>
              <dl className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100">
                {[
                  ['Invoiced', data.billing.invoiced, 'text-slate-900'],
                  ['Paid', data.billing.paid, 'text-emerald-700'],
                  ['Due', data.billing.outstanding, data.billing.outstanding > 0 ? 'text-amber-700' : 'text-slate-900'],
                ].map(([l, v, tone]) => (
                  <div key={l as string} className="px-4 py-3">
                    <dt className="text-xs text-slate-500">{l as string}</dt>
                    <dd className={`font-semibold mt-0.5 text-sm tabular-nums ${tone as string}`}>{money(v as number)}</dd>
                  </div>
                ))}
              </dl>
              {data.billing.invoices.length === 0 ? (
                <p className="text-sm text-slate-400 px-5 sm:px-6 py-4">Nothing invoiced yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.billing.invoices.map(i => (
                    <li key={i.number} className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3">
                      <div className="min-w-0">
                        <p className="text-sm text-slate-900 font-mono">{i.number}</p>
                        <p className="text-xs text-slate-500 mt-0.5">Due {date(i.due)}{i.is_retention_release && ' · retention'}</p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-semibold text-slate-900 tabular-nums">{money(i.total)}</p>
                        <p className={`text-xs font-medium mt-0.5 ${i.status === 'paid' ? 'text-emerald-700' : 'text-amber-700'}`}>{label(i.status)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {isProject && (
            <section className={card} aria-labelledby="docs-h">
              <div className={head}>
                <h2 id="docs-h" className={heading}>Documents</h2>
                <p className="text-sm text-slate-500 mt-0.5">Shared with you, and anything you send.</p>
              </div>
              <div className={body}>
                {!data.documents?.length ? (
                  <p className="text-sm text-slate-400 mb-4">Nothing shared yet.</p>
                ) : (
                  <ul className="mb-4 -mx-2">
                    {data.documents.map(d => (
                      <li key={d.id}>
                        <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 transition-colors">
                          <FileText className={`w-4 h-4 flex-shrink-0 ${d.from_client ? 'text-[#0D3B6E]' : 'text-slate-400'}`} aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm text-slate-800 truncate">{d.name}</span>
                            <span className="block text-xs text-slate-500">{d.from_client ? 'Sent by you' : label(d.category)} &middot; {date(d.uploaded_at)}</span>
                          </span>
                          <Download className="w-4 h-4 text-slate-400 flex-shrink-0" aria-hidden />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {data.can_upload && (
                  <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 cursor-pointer hover:border-[#0D3B6E]/50 hover:bg-slate-50 transition-colors">
                    <Upload className="w-4 h-4 text-slate-500" aria-hidden />
                    <span className="text-sm font-semibold text-[#0D3B6E]">{uploading ? 'Sending…' : 'Send a file'}</span>
                    <input type="file" className="hidden" accept="image/*,application/pdf" disabled={uploading}
                      onChange={e => { const f = e.target.files?.[0]; if (f) sendFile(f); e.target.value = ''; }} />
                  </label>
                )}
              </div>
            </section>
          )}

          {!isProject && !!data.files?.length && (
            <section className={card} aria-labelledby="files-h">
              <div className={head}><h2 id="files-h" className={heading}>Files you sent</h2></div>
              <ul className={`${body} -mx-2 !py-3`}>
                {data.files.map((f, i) => (
                  <li key={i}>
                    <a href={f.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50">
                      <FileText className="w-4 h-4 text-slate-400" aria-hidden />
                      <span className="text-sm text-slate-800 truncate flex-1">{f.name}</span>
                      <Download className="w-4 h-4 text-slate-400" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {contact}

          <p className="text-xs text-slate-500 text-center lg:text-left">
            Updated {data.updated_at ? new Date(data.updated_at).toLocaleString() : 'just now'} &middot;{' '}
            <button onClick={load} className="underline inline-flex items-center gap-1">
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Refresh
            </button>
          </p>
        </aside>
      </main>

      {/* On a phone a decision shouldn't need scrolling to; on a desktop it's already in view. */}
      {needsAction && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 px-5 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
          <div className="max-w-2xl mx-auto flex items-center gap-4">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">{awaitingQuote ? 'Quoted' : 'To pay'}</p>
              <p className="font-bold text-slate-900 text-lg tabular-nums leading-tight">{money(awaitingQuote ? (data.total || 0) : (data.outstanding || 0))}</p>
            </div>
            <button type="button" onClick={() => (awaitingQuote ? respond('accepted') : pay())} disabled={responding || paying}
              className="ml-auto rounded-lg bg-[#0D3B6E] text-white px-6 py-3 text-sm font-semibold disabled:opacity-60 flex-shrink-0">
              {responding || paying ? 'Working…' : awaitingQuote ? 'Accept' : 'Pay now'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
