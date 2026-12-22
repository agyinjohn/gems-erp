'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Search, Plus, Folder, FolderOpen, Download, Eye, CheckCircle2, AlertTriangle, Clock, Pencil, Trash2,
  Upload, Users, Loader2, History, ShieldCheck,
} from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import DocumentForm from '@/components/documents/DocumentForm';
import { Modal, ConfirmDialog, EmptyState, Spinner, toast } from '@/components/ui';
import api from '@/lib/api';
import { errorText, roleName } from '@/lib/team';
import { type Doc, sizeText, typeOf, canPreview, daysUntil, getDocument } from '@/lib/documents';

interface Folder { name: string; count: number }
interface Confirmer { id: string; name: string; role: string; confirmed_at: string | null }

const shortDate = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

function ExpiryBadge({ iso }: { iso: string }) {
  const days = daysUntil(iso);
  if (days < 0) return <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-800 bg-red-100 px-2 py-0.5 rounded-full"><AlertTriangle className="w-3 h-3" />Expired</span>;
  if (days <= 30) return <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full"><Clock className="w-3 h-3" />Expires in {days} {days === 1 ? 'day' : 'days'}</span>;
  return <span className="inline-flex items-center gap-1 text-[11px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full"><Clock className="w-3 h-3" />Until {shortDate(iso)}</span>;
}

function AckBadge({ d }: { d: Doc }) {
  if (!d.requires_ack) return null;
  if (d.can_manage) return <span className="inline-flex items-center gap-1 text-[11px] text-gray-600 bg-gray-100 px-2 py-0.5 rounded-full"><ShieldCheck className="w-3 h-3" />{d.ack_count ?? 0} confirmed</span>;
  return d.acknowledged_at
    ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-800 bg-green-100 px-2 py-0.5 rounded-full"><CheckCircle2 className="w-3 h-3" />Confirmed</span>
    : <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white bg-[#0D3B6E] px-2 py-0.5 rounded-full">Please confirm</span>;
}

export default function DocumentsPage() {
  // /documents?open=<id> (from a notification) opens that document.
  const linked = useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get('open'), () => null);

  const [docs, setDocs] = useState<Doc[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [toConfirm, setToConfirm] = useState(0);
  const [canUpload, setCanUpload] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [folder, setFolder] = useState<string>('');
  const [query, setQuery] = useState('');
  const [onlyToConfirm, setOnlyToConfirm] = useState(false);

  const [form, setForm] = useState<Doc | string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Doc | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmers, setConfirmers] = useState<Confirmer[] | null>(null);
  const [removing, setRemoving] = useState<Doc | null>(null);
  const [versionFor, setVersionFor] = useState<Doc | null>(null);
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionNote, setVersionNote] = useState('');

  const refresh = () => setReload(n => n + 1);

  useEffect(() => {
    let live = true;
    api.get('/documents')
      .then(r => {
        if (!live) return;
        setDocs(r.data.data); setFolders(r.data.folders); setToConfirm(r.data.to_confirm); setCanUpload(r.data.can_upload);
      })
      .catch(e => { if (live) toast.error(errorText(e, 'Could not load the library')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [reload]);

  const shownId = openId ?? linked;
  useEffect(() => {
    if (!shownId) return;
    let live = true;
    api.get(`/documents/${shownId}`)
      .then(r => { if (live) setDetail(r.data.data); })
      .catch(e => { if (live) { toast.error(errorText(e, 'That document could not be opened')); setOpenId(null); } });
    return () => { live = false; };
  }, [shownId, reload]);
  const closeDetail = () => {
    setOpenId(null); setDetail(null); setConfirmers(null);
    if (linked) window.history.replaceState(null, '', '/documents');
  };

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter(d => (!folder || d.folder === folder)
      && (!onlyToConfirm || (d.requires_ack && !d.acknowledged_at && !d.can_manage))
      && (!q || [d.title, d.description, d.folder, d.file.name, ...d.tags].some(s => s.toLowerCase().includes(q))));
  }, [docs, folder, query, onlyToConfirm]);

  const fetchFile = async (d: Doc, opts: { version?: number; preview?: boolean } = {}) => {
    const key = `${d.id}:${opts.version ?? ''}:${opts.preview ? 'p' : 'd'}`;
    setBusy(key);
    try { await getDocument(d, opts); } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const confirmRead = async (d: Doc) => {
    try { await api.post(`/documents/${d.id}/acknowledge`); toast.success('Thank you. Your confirmation is recorded.'); refresh(); }
    catch (e) { toast.error(errorText(e, 'Could not record it')); }
  };

  const showConfirmers = async (d: Doc) => {
    setConfirmers([]);
    try { setConfirmers((await api.get(`/documents/${d.id}/acknowledgements`)).data.data); }
    catch (e) { toast.error(errorText(e, 'Could not load the list')); setConfirmers(null); }
  };

  const uploadVersion = async () => {
    if (!versionFor || !versionFile) return;
    const body = new FormData();
    body.append('file', versionFile); body.append('note', versionNote);
    setBusy('version');
    try {
      await api.post(`/documents/${versionFor.id}/versions`, body, { timeout: 300000 });
      toast.success('New version uploaded'); setVersionFor(null); refresh();
    } catch (e) { toast.error(errorText(e, 'Could not upload it')); }
    finally { setBusy(null); }
  };

  const remove = async () => {
    if (!removing) return;
    try { await api.delete(`/documents/${removing.id}`); toast.success('Document removed'); closeDetail(); refresh(); }
    catch (e) { toast.error(errorText(e, 'Could not remove it')); }
    finally { setRemoving(null); }
  };

  const total = folders.reduce((s, f) => s + f.count, 0);

  return (
    <AppLayout title="Documents" subtitle="Policies, forms, templates and certificates for the team">
      {toConfirm > 0 && (
        <button onClick={() => { setOnlyToConfirm(true); setFolder(''); }}
          className="w-full text-left mb-4 flex items-center gap-3 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 text-sm text-[#0D3B6E] hover:bg-blue-100/60">
          <ShieldCheck className="w-5 h-5 flex-shrink-0" />
          <span><strong>{toConfirm} {toConfirm === 1 ? 'document asks' : 'documents ask'}</strong> you to confirm you have read {toConfirm === 1 ? 'it' : 'them'}. Show {toConfirm === 1 ? 'it' : 'them'}</span>
        </button>
      )}

      <div className="grid lg:grid-cols-[220px_1fr] gap-4">
        <nav aria-label="Folders" className="card p-2 sm:p-2 self-start">
          <div className="flex lg:flex-col gap-1 overflow-x-auto">
            {[{ name: '', count: total }, ...folders].map(f => {
              const active = folder === f.name && !onlyToConfirm;
              const Icon = active ? FolderOpen : Folder;
              return (
                <button key={f.name || 'all'} onClick={() => { setFolder(f.name); setOnlyToConfirm(false); }}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm whitespace-nowrap ${active ? 'bg-blue-50 text-[#0D3B6E] font-semibold' : 'text-gray-600 hover:bg-gray-50'}`}>
                  <Icon className="w-4 h-4 flex-shrink-0" /><span className="truncate flex-1 text-left">{f.name || 'All documents'}</span>
                  <span className="text-xs text-gray-400">{f.count}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <section className="min-w-0">
          <div className="flex gap-2 mb-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input className="form-input pl-9" placeholder="Search titles, tags and file names" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search documents" />
            </div>
            {canUpload && <button className="btn-primary" onClick={() => setForm(folder)}><Plus className="w-4 h-4" /><span className="hidden sm:inline">Add document</span></button>}
          </div>
          {onlyToConfirm && <p className="text-sm text-gray-500 mb-3">Showing documents waiting for your confirmation. <button className="text-[#0D3B6E] font-semibold hover:underline" onClick={() => setOnlyToConfirm(false)}>Show all</button></p>}

          {loading ? <Spinner /> : list.length === 0 ? (
            <EmptyState icon="📁" message={docs.length ? 'Nothing matches' : 'The library is empty'}
              description={docs.length ? 'Try another folder or search.' : canUpload ? 'Add your policies, forms and templates so the team always has the latest copy.' : 'Documents shared with you will appear here.'} />
          ) : (
            <ul className="card p-0 sm:p-0 divide-y divide-gray-100">
              {list.map(d => (
                <li key={d.id} className="flex items-center gap-3 px-3 sm:px-4 py-3 hover:bg-gray-50/60">
                  <span className="w-11 h-11 rounded-xl bg-gray-100 text-gray-600 text-[10px] font-bold flex items-center justify-center flex-shrink-0">{typeOf(d.file)}</span>
                  <button className="flex-1 min-w-0 text-left" onClick={() => { setOpenId(d.id); setDetail(null); }}>
                    <p className="text-sm font-semibold text-gray-900 truncate">{d.title}</p>
                    <p className="text-xs text-gray-400 truncate">
                      {d.folder} · {sizeText(d.file.size)}{d.version_count > 1 ? ` · version ${d.file.version}` : ''} · updated {shortDate(d.file.uploaded_at)}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-1 empty:hidden">
                      <AckBadge d={d} />
                      {d.expires_at && <ExpiryBadge iso={d.expires_at} />}
                    </div>
                  </button>
                  <div className="flex gap-1 flex-shrink-0">
                    {canPreview(d.file.mime) && (
                      <button className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" onClick={() => fetchFile(d, { preview: true })} aria-label={`Open ${d.title}`} title="Open">
                        {busy === `${d.id}::p` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                      </button>
                    )}
                    <button className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" onClick={() => fetchFile(d)} aria-label={`Download ${d.title}`} title="Download">
                      {busy === `${d.id}::d` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Modal open={!!shownId} onClose={closeDetail} title={detail?.title || 'Document'} size="lg">
        {!detail ? <Spinner /> : (
          <div className="space-y-4 text-sm text-gray-700">
            <div className="flex flex-wrap gap-1.5">
              <span className="text-[11px] font-semibold text-gray-600 bg-gray-100 px-2 py-0.5 rounded-full">{detail.folder}</span>
              {detail.tags.map(t => <span key={t} className="text-[11px] text-gray-500 bg-gray-50 border border-gray-100 px-2 py-0.5 rounded-full">#{t}</span>)}
              <AckBadge d={detail} />
              {detail.expires_at && <ExpiryBadge iso={detail.expires_at} />}
            </div>
            {detail.description && <p className="whitespace-pre-wrap break-words">{detail.description}</p>}
            <p className="text-xs text-gray-400">
              Added by {detail.created_by_name} · {detail.audience === 'everyone' ? 'Everyone can open it' : 'Shared with selected groups'}
            </p>

            <div className="flex flex-wrap gap-2">
              {canPreview(detail.file.mime) && <button className="btn-secondary" onClick={() => fetchFile(detail, { preview: true })}><Eye className="w-4 h-4" />Open</button>}
              <button className="btn-secondary" onClick={() => fetchFile(detail)}><Download className="w-4 h-4" />Download</button>
              {detail.requires_ack && !detail.can_manage && !detail.acknowledged_at && (
                <button className="btn-primary" onClick={() => confirmRead(detail)}><CheckCircle2 className="w-4 h-4" />I have read this</button>
              )}
            </div>
            {detail.requires_ack && !detail.can_manage && detail.acknowledged_at && (
              <p className="text-green-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />You confirmed reading this on {shortDate(detail.acknowledged_at)}.</p>
            )}

            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2 flex items-center gap-1.5"><History className="w-3.5 h-3.5" />Versions</p>
              <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
                {(detail.versions || []).map((v, i) => (
                  <li key={v.version} className="flex items-center gap-3 px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">Version {v.version}{i === 0 && <span className="text-xs text-green-700 font-semibold ml-2">Current</span>}</p>
                      <p className="text-xs text-gray-400 truncate">{v.name} · {sizeText(v.size)} · {v.uploaded_by_name}, {shortDate(v.uploaded_at)}{v.note ? ` · ${v.note}` : ''}</p>
                    </div>
                    <button className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Download version ${v.version}`} onClick={() => fetchFile(detail, { version: v.version })}><Download className="w-4 h-4" /></button>
                  </li>
                ))}
              </ul>
            </div>

            {detail.can_manage && (
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-gray-100">
                {detail.requires_ack && <button className="btn-secondary" onClick={() => showConfirmers(detail)}><Users className="w-4 h-4" />Who has confirmed</button>}
                <button className="btn-secondary" onClick={() => { setVersionFor(detail); setVersionFile(null); setVersionNote(''); }}><Upload className="w-4 h-4" />New version</button>
                <button className="btn-secondary" onClick={() => setForm(detail)}><Pencil className="w-4 h-4" />Details</button>
                <button className="btn-secondary text-red-600" onClick={() => setRemoving(detail)}><Trash2 className="w-4 h-4" />Remove</button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={confirmers !== null} onClose={() => setConfirmers(null)} title="Who has confirmed the current version" priority>
        {!confirmers?.length ? <Spinner /> : (
          <ul className="divide-y divide-gray-100">
            {confirmers.map(p => (
              <li key={p.id} className="flex items-center justify-between py-2.5 gap-3">
                <div className="min-w-0"><p className="text-sm font-medium text-gray-900 truncate">{p.name}</p><p className="text-xs text-gray-400">{roleName(p.role)}</p></div>
                {p.confirmed_at
                  ? <span className="text-xs text-green-700 flex items-center gap-1 flex-shrink-0"><CheckCircle2 className="w-3.5 h-3.5" />{shortDate(p.confirmed_at)}</span>
                  : <span className="text-xs text-gray-400 flex-shrink-0">Not yet</span>}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <Modal open={!!versionFor} onClose={() => setVersionFor(null)} title="Upload a new version" priority>
        <div className="space-y-3">
          <p className="text-sm text-gray-500">The new file becomes the current one. Earlier versions stay in the history.{versionFor?.requires_ack ? ' Everyone will be asked to confirm it again.' : ''}</p>
          <input type="file" aria-label="New version file" className="form-input" onChange={e => setVersionFile(e.target.files?.[0] || null)} />
          <input className="form-input" maxLength={300} placeholder="What changed (optional)" value={versionNote} onChange={e => setVersionNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setVersionFor(null)}>Cancel</button>
            <button className="btn-primary" disabled={!versionFile || busy === 'version'} onClick={uploadVersion}>{busy === 'version' && <Loader2 className="w-4 h-4 animate-spin" />}Upload</button>
          </div>
        </div>
      </Modal>

      <DocumentForm editing={form} folders={folders.map(f => f.name)} onClose={() => setForm(null)}
        onSaved={() => { setForm(null); refresh(); }} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} danger
        title="Remove this document?" message={`“${removing?.title}” and all its versions will be deleted for everyone.`} />
    </AppLayout>
  );
}
