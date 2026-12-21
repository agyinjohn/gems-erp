'use client';
import { useEffect, useRef, useState } from 'react';
import { Loader2, Upload, FileText } from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Modal, toast } from '@/components/ui';
import { ROLE_LABELS, errorText } from '@/lib/team';
import { PRESET_FOLDERS, sizeText, type Doc } from '@/lib/documents';

interface Named { id: string; name: string }
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.png,.jpg,.jpeg,.gif,.webp,.tif,.tiff';
const MAX = 20 * 1024 * 1024;

type Form = {
  title: string; folder: string; description: string; tags: string; requires_ack: boolean; expires_at: string;
  audience: 'everyone' | 'custom'; branch_ids: string[]; department_ids: string[]; roles: string[];
};
const blank = (folder: string): Form => ({ title: '', folder: folder || 'General', description: '', tags: '', requires_ack: false, expires_at: '', audience: 'everyone', branch_ids: [], department_ids: [], roles: [] });
const fromDoc = (d: Doc): Form => ({
  title: d.title, folder: d.folder, description: d.description, tags: d.tags.join(', '), requires_ack: d.requires_ack,
  expires_at: d.expires_at ? d.expires_at.slice(0, 10) : '', audience: d.audience, branch_ids: d.branch_ids, department_ids: d.department_ids, roles: d.roles,
});

/** Add a document (`editing` is the folder to start in) or change one's details (`editing` is the document). */
export default function DocumentForm({ editing, folders, onClose, onSaved }: {
  editing: Doc | string | null; folders: string[]; onClose: () => void; onSaved: (d: Doc) => void;
}) {
  const { user } = useAuth();
  const isManager = user?.role === 'branch_manager';
  const isNew = typeof editing === 'string';
  const [form, setForm] = useState<Form>(blank(''));
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [branches, setBranches] = useState<Named[]>([]);
  const [departments, setDepartments] = useState<Named[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const [shownFor, setShownFor] = useState<Doc | string | null>(null);
  if (editing !== shownFor) {
    setShownFor(editing);
    setFile(null);
    if (editing !== null) setForm(typeof editing === 'string' ? blank(editing) : fromDoc(editing));
  }

  useEffect(() => {
    if (editing === null || isManager) return;
    api.get('/branches').then(r => setBranches((r.data.data || []).map((b: Named) => ({ id: b.id, name: b.name })))).catch(() => {});
    api.get('/departments').then(r => setDepartments((r.data.data || []).map((d: Named) => ({ id: d.id, name: d.name })))).catch(() => {});
  }, [editing, isManager]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  const toggle = (k: 'branch_ids' | 'department_ids' | 'roles', v: string) =>
    setForm(f => ({ ...f, [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v] }));

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX) { toast.error('A document can be at most 20 MB.'); return; }
    setFile(f);
    setForm(x => (x.title ? x : { ...x, title: f.name.replace(/\.[^.]+$/, '') }));
  };

  const save = async () => {
    if (isNew && !file) { toast.error('Choose a file to upload.'); return; }
    if (!form.title.trim()) { toast.error('Give the document a title.'); return; }
    const details = {
      title: form.title, folder: form.folder, description: form.description, tags: form.tags,
      requires_ack: form.requires_ack, expires_at: form.expires_at || null,
      audience: form.audience, branch_ids: form.branch_ids, department_ids: form.department_ids, roles: form.roles,
    };
    setSaving(true);
    try {
      let saved: Doc;
      if (isNew) {
        const body = new FormData();
        body.append('file', file as File);
        body.append('meta', JSON.stringify(details));
        saved = (await api.post('/documents', body, { timeout: 300000 })).data.data;
      } else {
        saved = (await api.put(`/documents/${(editing as Doc).id}`, details)).data.data;
      }
      toast.success(isNew ? 'Document added' : 'Details saved');
      onSaved(saved);
    } catch (e) { toast.error(errorText(e, 'Could not save the document')); }
    finally { setSaving(false); }
  };

  const allFolders = [...new Set([...PRESET_FOLDERS, ...folders])].sort();

  return (
    <Modal open={editing !== null} onClose={onClose} title={isNew ? 'Add a document' : 'Document details'} size="lg">
      <div className="space-y-4">
        {isNew && (
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}
            className="border-2 border-dashed border-gray-200 rounded-xl p-5 text-center">
            {file ? (
              <div className="flex items-center justify-center gap-3 text-sm">
                <FileText className="w-5 h-5 text-[#0D3B6E]" />
                <span className="font-medium text-gray-900 truncate max-w-[60%]">{file.name}</span>
                <span className="text-gray-400">{sizeText(file.size)}</span>
                <button type="button" className="text-xs font-semibold text-[#0D3B6E] hover:underline" onClick={() => fileRef.current?.click()}>Change</button>
              </div>
            ) : (
              <>
                <Upload className="w-6 h-6 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-600">Drop a file here, or <button type="button" className="font-semibold text-[#0D3B6E] hover:underline" onClick={() => fileRef.current?.click()}>choose one</button></p>
                <p className="text-xs text-gray-400 mt-1">PDF, Word, Excel, PowerPoint, images or text, up to 20 MB</p>
              </>
            )}
            <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" aria-label="File" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="form-label" htmlFor="doc-title">Title *</label>
            <input id="doc-title" className="form-input" maxLength={150} value={form.title} onChange={e => set('title', e.target.value)} />
          </div>
          <div>
            <label className="form-label" htmlFor="doc-folder">Folder</label>
            <input id="doc-folder" className="form-input" list="doc-folders" maxLength={60} value={form.folder} onChange={e => set('folder', e.target.value)} />
            <datalist id="doc-folders">{allFolders.map(f => <option key={f} value={f} />)}</datalist>
          </div>
        </div>
        <div>
          <label className="form-label" htmlFor="doc-desc">Description (optional)</label>
          <textarea id="doc-desc" className="form-input" rows={2} maxLength={2000} value={form.description} onChange={e => set('description', e.target.value)} />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="form-label" htmlFor="doc-tags">Tags (optional)</label>
            <input id="doc-tags" className="form-input" value={form.tags} onChange={e => set('tags', e.target.value)} placeholder="e.g. leave, safety" />
          </div>
          <div>
            <label className="form-label" htmlFor="doc-expires">Expires on (licences, permits)</label>
            <input id="doc-expires" type="date" className="form-input" value={form.expires_at} onChange={e => set('expires_at', e.target.value)} />
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" className="mt-0.5" checked={form.requires_ack} onChange={e => set('requires_ack', e.target.checked)} />
          <span>Ask everyone who can open it to confirm they have read it <span className="text-gray-400">(for policies and rules)</span></span>
        </label>

        <div>
          <span className="form-label">Who can open it</span>
          {isManager ? <p className="text-sm text-gray-600">Everyone in your branch, and the owner.</p> : (
            <>
              <div className="flex gap-2 mb-3">
                {(['everyone', 'custom'] as const).map(a => (
                  <button key={a} type="button" onClick={() => set('audience', a)}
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
                  <p className="sm:col-span-3 text-xs text-gray-500">Anyone in any ticked group can open it. The owner always can.</p>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Loader2 className="w-4 h-4 animate-spin" />}{isNew ? 'Upload' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
}
