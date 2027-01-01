'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Upload, FileText, X, Plus, Minus, Building2, CheckCircle2, Check,
  AlertTriangle, RefreshCw, Copy, Phone, Mail, Search, Paperclip, ArrowRight,
  ClipboardList, Clock, ShieldCheck, Package as PackageIcon,
} from 'lucide-react';
import {
  UNIT_WORD, estimateFor, fetchServiceOffers, requestProblem, submitServiceRequest,
  type PickedLine, type RequestReceipt, type ServiceOffer, type ServiceShop,
} from '@/lib/serviceOffers';

/**
 * Asking a business to do something.
 *
 * Written for a phone held in a shop: one column, large targets, and no
 * account. A client scans a code on the counter, ticks what they want, sends
 * anything needed with it, and leaves with a reference — the shop prices it
 * afterwards.
 *
 * What is on offer is whatever the business has published as a service, so this
 * one form covers printing, repairs, design and site work without knowing
 * anything about any of them. Only some of that work needs a file, which is why
 * the choosing comes first and the attachment second: what to ask for depends
 * on what was picked.
 *
 * Prices shown here are the shop's list price and are labelled as an estimate,
 * because the quote is what binds and it comes after somebody has looked.
 */

// The shape of an offering, the running total, what makes a request invalid
// and how one is sent all live in lib/serviceOffers, because the shop front's
// request drawer does exactly the same things and two copies of "what is wrong
// with this request" is one copy too many.
type Service = ServiceOffer;
type Store = ServiceShop;
type ApiError = { response?: { data?: { message?: string } } };
const errText = (e: unknown, fallback: string) => (e as ApiError)?.response?.data?.message || fallback;

function Brand({ store }: { store: Store | null }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {store?.logo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={store.logo} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5" />
        : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0D3B6E] text-white"><Building2 className="h-5 w-5" aria-hidden /></div>}
      <span className="truncate text-base font-semibold text-slate-900">{store?.name}</span>
    </div>
  );
}

export default function ServiceRequestPage() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const [store, setStore] = useState<Store | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [files, setFiles] = useState<File[]>([]);
  const [picked, setPicked] = useState<Record<string, PickedLine>>({});
  const [contact, setContact] = useState({ customer_name: '', customer_phone: '', customer_email: '' });
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<RequestReceipt | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [copied, setCopied] = useState(false);

  const money = (n: number) => `GHS ${(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  useEffect(() => {
    if (!tenantSlug) return;
    fetchServiceOffers(tenantSlug)
      .then(r => { setStore(r.shop); setServices(r.offers); })
      .catch(e => setError(errText(e, 'We could not load this shop.')))
      .finally(() => setLoading(false));
  }, [tenantSlug]);

  const toggle = (s: Service) => setPicked(p => {
    const next = { ...p };
    if (next[s.id]) delete next[s.id];
    else next[s.id] = { quantity: 1, spec: '' };
    return next;
  });

  const setQty = (id: string, delta: number) => setPicked(p => ({
    ...p, [id]: { ...p[id], quantity: Math.max(1, (p[id]?.quantity || 1) + delta) },
  }));

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setFiles(f => [...f, ...Array.from(list)].slice(0, 10));
  };

  const categories = Array.from(new Set(services.map(s => s.category_name).filter(Boolean))).sort();
  const q = query.trim().toLowerCase();
  const shown = services.filter(s =>
    (!category || s.category_name === category) &&
    (!q || `${s.name} ${s.short_description} ${s.description} ${s.category_name}`.toLowerCase().includes(q)));
  const chosen = services.filter(s => picked[s.id]);
  const { total: estimate, anyToQuote } = estimateFor(chosen, picked);
  // Printing cannot start without artwork; a call-out has nothing to attach.
  // The services themselves say which, so the form asks only when it matters.
  const needFiles = chosen.filter(s => s.requires_file);

  const submit = async () => {
    const problem = requestProblem({
      chosen,
      name: contact.customer_name,
      phone: contact.customer_phone,
      fileCount: files.length,
    });
    if (problem) { setError(problem); document.getElementById('request')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }

    setError('');
    setSubmitting(true);
    try {
      setDone(await submitServiceRequest({ tenantSlug, chosen, picked, files, contact, notes }));
    } catch (e) {
      setError(errText(e, 'We could not send your request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const priceOf = (s: Service) => s.priced
    ? <><span className="text-base font-semibold text-slate-900">{money(s.price || 0)}</span> <span className="text-xs text-slate-500">{UNIT_WORD[s.unit_type] || 'each'}</span></>
    : <span className="text-sm font-medium text-slate-700">Priced on request</span>;

  const input = 'w-full h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D3B6E] focus:outline-none focus:ring-2 focus:ring-[#0D3B6E]/15';
  const lbl = 'mb-1.5 block text-sm font-medium text-slate-700';

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <RefreshCw className="h-6 w-6 animate-spin text-slate-300" aria-label="Loading" />
      </div>
    );
  }

  if (!store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-center">
        <div>
          <Building2 className="mx-auto mb-3 h-10 w-10 text-slate-300" aria-hidden />
          <h1 className="text-lg font-semibold text-slate-900">This page is not available</h1>
          <p className="mt-1 text-sm text-slate-500">{error || 'Check the link you were given, or contact the business directly.'}</p>
        </div>
      </div>
    );
  }

  /* ── Sent ── */
  if (done) {
    const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/track/${done.track_token}`;
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8"><Brand store={store} /></div>
        </header>
        <main className="mx-auto max-w-lg px-5 py-14">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-50"><CheckCircle2 className="h-7 w-7 text-green-600" aria-hidden /></div>
            <h1 className="mt-4 text-xl font-semibold text-slate-900">Request received</h1>
            <p className="mt-1.5 text-sm text-slate-500">
              {store.name} has your request{files.length ? ` and your file${files.length > 1 ? 's' : ''}` : ''}.
              {done.needs_quote ? ' Some items are priced by hand, so you will get a quote shortly.' : ' They will confirm the price shortly.'}
            </p>
            <div className="mt-6 rounded-xl bg-slate-50 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Your reference</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{done.reference}</p>
            </div>
            <a href={`/track/${done.track_token}`} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0D3B6E] text-sm font-semibold text-white hover:bg-[#0a2f58]">
              Track this request <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); }}
              className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50">
              {copied ? <><Check className="h-4 w-4 text-green-600" aria-hidden /> Link copied</> : <><Copy className="h-4 w-4" aria-hidden /> Copy the tracking link</>}
            </button>
            <p className="mt-4 text-xs text-slate-500">Keep this link. You use it to follow the work and approve the price.</p>
          </div>
        </main>
      </div>
    );
  }

  const count = chosen.length;

  /* ── Showcase and request ── */
  return (
    <div className="min-h-screen bg-white pb-24 lg:pb-0">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5 sm:px-8">
          <Brand store={store} />
          <nav className="ml-auto hidden items-center gap-5 text-sm text-slate-600 md:flex">
            {store.phone && <a href={`tel:${store.phone}`} className="inline-flex items-center gap-1.5 hover:text-[#0D3B6E]"><Phone className="h-4 w-4" aria-hidden />{store.phone}</a>}
            {store.email && <a href={`mailto:${store.email}`} className="inline-flex items-center gap-1.5 hover:text-[#0D3B6E]"><Mail className="h-4 w-4" aria-hidden />{store.email}</a>}
          </nav>
          <a href="#request" className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0D3B6E] px-4 text-sm font-semibold text-white hover:bg-[#0a2f58] md:ml-0">
            <ClipboardList className="h-4 w-4" aria-hidden />Request{count ? ` (${count})` : ''}
          </a>
        </div>
      </header>

      {/* Intro */}
      <section className="border-b border-slate-200 bg-gradient-to-b from-slate-50 to-white">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
          <p className="text-sm font-medium text-[#0D3B6E]">Services</p>
          <h1 className="mt-2 max-w-2xl text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">What we can do for you</h1>
          <p className="mt-3 max-w-2xl text-base text-slate-600">
            Choose the services you need and send one request. {store.name} reviews it and confirms the price before any work starts.
          </p>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
            <li className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#0D3B6E]" aria-hidden />No account needed</li>
            <li className="inline-flex items-center gap-2"><Clock className="h-4 w-4 text-[#0D3B6E]" aria-hidden />Price confirmed before work starts</li>
            <li className="inline-flex items-center gap-2"><ClipboardList className="h-4 w-4 text-[#0D3B6E]" aria-hidden />Track your request online</li>
          </ul>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_380px]">
        {/* Services */}
        <main aria-label="Services">
          {services.length > 0 && (
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input aria-label="Search services" className={`${input} pl-9`} placeholder="Search services" value={query} onChange={e => setQuery(e.target.value)} />
              </div>
              {categories.length > 1 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
                  {['', ...categories].map(c => (
                    <button key={c || 'all'} type="button" onClick={() => setCategory(c)} aria-pressed={category === c}
                      className={`h-9 rounded-full border px-3.5 text-sm font-medium ${category === c ? 'border-[#0D3B6E] bg-[#0D3B6E] text-white' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                      {c || 'All'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {services.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 px-6 py-16 text-center">
              <p className="font-medium text-slate-900">No services listed yet</p>
              <p className="mt-1 text-sm text-slate-500">Contact {store.name}{store.phone ? ` on ${store.phone}` : ''} to ask about their work.</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">No services match your search.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {shown.map(s => {
                const on = !!picked[s.id];
                const blurb = s.short_description || s.description;
                return (
                  <article key={s.id} className={`flex flex-col overflow-hidden rounded-2xl border bg-white transition ${on ? 'border-[#0D3B6E] ring-1 ring-[#0D3B6E]' : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'}`}>
                    {s.images?.[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.images[0]} alt="" className="h-40 w-full object-cover" />
                    )}
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {s.category_name && <span className="font-medium text-slate-500">{s.category_name}</span>}
                        {s.is_solution && <span className="inline-flex items-center gap-1 rounded-full bg-[#0D3B6E]/10 px-2 py-0.5 font-medium text-[#0D3B6E]"><PackageIcon className="h-3 w-3" aria-hidden />Package</span>}
                        {s.requires_file && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600"><Paperclip className="h-3 w-3" aria-hidden />File needed</span>}
                      </div>
                      <h2 className="mt-1.5 text-lg font-semibold text-slate-900">{s.name}</h2>
                      {blurb && <p className="mt-1 text-sm text-slate-600">{blurb}</p>}
                      {s.short_description && s.description && s.description !== s.short_description && (
                        <p className="mt-2 text-sm text-slate-500">{s.description}</p>
                      )}
                      {s.highlights?.length > 0 && (
                        <ul className="mt-3 space-y-1.5">
                          {s.highlights.slice(0, 4).map(h => (
                            <li key={h} className="flex items-start gap-2 text-sm text-slate-600"><Check className="mt-0.5 h-4 w-4 shrink-0 text-green-600" aria-hidden />{h}</li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-auto pt-5">
                        <div className="flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
                          <div>{priceOf(s)}</div>
                          <button type="button" onClick={() => toggle(s)} aria-pressed={on} aria-label={on ? `Remove ${s.name} from request` : `Add ${s.name} to request`}
                            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold ${on ? 'bg-green-50 text-green-700 ring-1 ring-green-200' : 'bg-[#0D3B6E] text-white hover:bg-[#0a2f58]'}`}>
                            {on ? <><Check className="h-4 w-4" aria-hidden />Added</> : <><Plus className="h-4 w-4" aria-hidden />Add</>}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>

        {/* Request panel */}
        <aside id="request" aria-label="Your request" className="scroll-mt-20 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-semibold text-slate-900">Your request</h2>
              <p className="text-sm text-slate-500">{count ? `${count} service${count > 1 ? 's' : ''} selected` : 'Add services from the list to begin.'}</p>
            </div>

            <div className="max-h-none space-y-5 px-5 py-5 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto">
              {count > 0 && (
                <ul className="space-y-3">
                  {chosen.map(s => (
                    <li key={s.id} className="rounded-xl bg-slate-50 p-3">
                      <div className="flex items-start gap-2">
                        <p className="flex-1 text-sm font-medium text-slate-900">{s.name}</p>
                        <button type="button" onClick={() => toggle(s)} aria-label={`Remove ${s.name}`} className="text-slate-400 hover:text-red-600"><X className="h-4 w-4" aria-hidden /></button>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                          <button type="button" onClick={() => setQty(s.id, -1)} aria-label={`Fewer ${s.name}`} className="flex h-8 w-8 items-center justify-center text-slate-600"><Minus className="h-3.5 w-3.5" aria-hidden /></button>
                          <span className="w-8 text-center text-sm font-semibold tabular-nums">{picked[s.id].quantity}</span>
                          <button type="button" onClick={() => setQty(s.id, 1)} aria-label={`More ${s.name}`} className="flex h-8 w-8 items-center justify-center text-slate-600"><Plus className="h-3.5 w-3.5" aria-hidden /></button>
                        </div>
                        <span className="ml-auto text-sm text-slate-700">{s.priced ? money((s.price || 0) * picked[s.id].quantity) : 'On request'}</span>
                      </div>
                      <input aria-label={`Details for ${s.name}`} className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm placeholder:text-slate-400 focus:border-[#0D3B6E] focus:outline-none"
                        placeholder="Details, e.g. size, colour, deadline" value={picked[s.id].spec}
                        onChange={e => setPicked(p => ({ ...p, [s.id]: { ...p[s.id], spec: e.target.value } }))} />
                    </li>
                  ))}
                </ul>
              )}

              <div>
                <p className={lbl}>{needFiles.length ? 'Files (needed)' : 'Files (optional)'}</p>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 px-3 py-3 text-sm hover:border-[#0D3B6E]/50">
                  <Upload className="h-4 w-4 text-slate-400" aria-hidden />
                  <span className="text-slate-600">{needFiles.length ? `Needed for ${needFiles.map(s => s.name).join(', ')}` : 'Attach a photo or document'}</span>
                  <input type="file" multiple className="hidden" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,image/*"
                    onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
                </label>
                <p className="mt-1 text-xs text-slate-500">PDF, Office files or images. Up to 10 files, 25 MB each.</p>
                {files.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {files.map((f, i) => (
                      <li key={i} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                        <span className="flex-1 truncate text-slate-800">{f.name}</span>
                        <span className="text-xs text-slate-400">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
                        <button type="button" onClick={() => setFiles(x => x.filter((_, n) => n !== i))} aria-label={`Remove ${f.name}`} className="text-slate-400 hover:text-red-600"><X className="h-4 w-4" aria-hidden /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="c-name" className={lbl}>Your name</label>
                  <input id="c-name" className={input} autoComplete="name" value={contact.customer_name} onChange={e => setContact(c => ({ ...c, customer_name: e.target.value }))} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  <div>
                    <label htmlFor="c-phone" className={lbl}>Phone</label>
                    <input id="c-phone" type="tel" className={input} autoComplete="tel" placeholder="024 000 0000" value={contact.customer_phone} onChange={e => setContact(c => ({ ...c, customer_phone: e.target.value }))} />
                  </div>
                  <div>
                    <label htmlFor="c-email" className={lbl}>Email <span className="font-normal text-slate-400">(optional)</span></label>
                    <input id="c-email" type="email" className={input} autoComplete="email" value={contact.customer_email} onChange={e => setContact(c => ({ ...c, customer_email: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label htmlFor="c-notes" className={lbl}>Notes <span className="font-normal text-slate-400">(optional)</span></label>
                  <textarea id="c-notes" rows={3} className={`${input} h-auto resize-none py-2.5`} placeholder="When you need it, where, anything else"
                    value={notes} onChange={e => setNotes(e.target.value)} />
                </div>
              </div>

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 px-5 py-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-slate-600">{anyToQuote ? 'Estimate so far' : 'Estimated total'}</span>
                <span className="text-xl font-bold text-slate-900">{estimate === 0 && anyToQuote ? 'To be quoted' : money(estimate)}</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">{anyToQuote ? 'Some items are priced after review.' : 'Final price is confirmed in your quote.'}</p>
              <button type="button" onClick={submit} disabled={submitting}
                className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0D3B6E] text-sm font-semibold text-white hover:bg-[#0a2f58] disabled:opacity-60">
                {submitting ? <><RefreshCw className="h-4 w-4 animate-spin" aria-hidden />Sending…</> : 'Send request'}
              </button>
            </div>
          </div>
        </aside>
      </div>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:px-8">
          <span className="font-medium text-slate-700">{store.name}</span>
          {store.phone && <a href={`tel:${store.phone}`} className="inline-flex items-center gap-1.5 hover:text-[#0D3B6E]"><Phone className="h-4 w-4" aria-hidden />{store.phone}</a>}
          {store.email && <a href={`mailto:${store.email}`} className="inline-flex items-center gap-1.5 hover:text-[#0D3B6E]"><Mail className="h-4 w-4" aria-hidden />{store.email}</a>}
          <span className="sm:ml-auto">Powered by GEMS</span>
        </div>
      </footer>

      {/* Phone: keep the request one tap away */}
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-5 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.04)] lg:hidden">
          <div className="flex items-center gap-4">
            <div>
              <p className="text-xs text-slate-500">{count} selected</p>
              <p className="font-bold text-slate-900">{estimate === 0 && anyToQuote ? 'To be quoted' : money(estimate)}</p>
            </div>
            <a href="#request" className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-lg bg-[#0D3B6E] px-5 text-sm font-semibold text-white">Review request <ArrowRight className="h-4 w-4" aria-hidden /></a>
          </div>
        </div>
      )}
    </div>
  );
}
