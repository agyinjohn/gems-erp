'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Briefcase, Plus, Link2, Copy, Paperclip, Pencil, UserPlus, Users, Trash2 } from 'lucide-react';
import { Modal, EmptyState, Spinner, ConfirmDialog, toast } from '@/components/ui';
import StarRating from '@/components/hr/StarRating';
import api from '@/lib/api';
import { readDoc, openFile, errorText, day, isoDay, EMPLOYMENT, type FileData } from '@/lib/people';

interface Job {
  id: string; title: string; department: string; location: string; employment_type: string; description: string; requirements: string;
  salary_text: string; openings: number; closing_date: string | null; status: 'draft' | 'open' | 'closed';
  branch_id: string | null; branch_name: string; applicants: number; stages: Record<string, number>;
}
interface Applicant {
  id: string; name: string; email: string; phone: string; cover_note: string; has_cv: boolean; cv_name: string; source: string;
  stage: Stage; rating: number; interview_at: string | null; interview_place: string; notes: { at: string; by_name: string; text: string }[];
  hired_employee_id: string | null; applied_at: string;
}
type Stage = 'applied' | 'shortlisted' | 'interview' | 'offer' | 'hired' | 'rejected';
interface Named { id: string; name: string }
interface Template { id: string; kind: string; name: string }

const STAGES: { key: Stage; label: string }[] = [
  { key: 'applied', label: 'Applied' }, { key: 'shortlisted', label: 'Shortlisted' }, { key: 'interview', label: 'Interview' },
  { key: 'offer', label: 'Offer' }, { key: 'hired', label: 'Hired' }, { key: 'rejected', label: 'Not taken' },
];
const STATUS_STYLE = { draft: 'bg-gray-100 text-gray-600', open: 'bg-emerald-50 text-emerald-700', closed: 'bg-gray-100 text-gray-500' };
const STATUS_LABEL = { draft: 'Draft', open: 'Open', closed: 'Closed' };
const SOURCE: Record<string, string> = { careers_page: 'Careers page', manual: 'Added by HR', referral: 'Referral' };

const jobFromUrl = () => new URLSearchParams(window.location.search).get('job') || '';
const noUrl = () => '';
const subscribe = () => () => {};

export default function Recruitment() {
  const urlJob = useSyncExternalStore(subscribe, jobFromUrl, noUrl);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [slug, setSlug] = useState('');
  const [picked, setPicked] = useState('');
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Job | 'new' | null>(null);
  const [branches, setBranches] = useState<Named[]>([]);

  useEffect(() => {
    let live = true;
    api.get('/hr/jobs').then(r => { if (live) { setJobs(r.data.data); setSlug(r.data.careers_slug); } })
      .catch(e => { if (live) { setJobs([]); toast.error(errorText(e, 'Could not load jobs')); } });
    return () => { live = false; };
  }, [reload]);
  useEffect(() => {
    api.get('/branches').then(r => setBranches((r.data.data || []).map((b: Named) => ({ id: b.id, name: b.name })))).catch(() => {});
  }, []);

  const current = jobs?.find(j => j.id === (picked || urlJob)) || jobs?.find(j => j.status === 'open') || jobs?.[0] || null;
  const careersUrl = typeof window !== 'undefined' && slug ? `${window.location.origin}/careers/${slug}` : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {careersUrl ? (
          <div className="flex items-center gap-2 text-sm text-gray-600 min-w-0">
            <Link2 className="w-4 h-4 shrink-0 text-gray-400" />
            <span className="shrink-0">Careers page:</span>
            <a href={careersUrl} target="_blank" rel="noreferrer" className="text-[#0D3B6E] hover:underline truncate">{careersUrl}</a>
            <button className="p-1 text-gray-400 hover:text-gray-700 shrink-0" aria-label="Copy careers page link"
              onClick={() => navigator.clipboard?.writeText(careersUrl).then(() => toast.success('Link copied'), () => {})}><Copy className="w-4 h-4" /></button>
          </div>
        ) : <span />}
        <button className="btn-primary inline-flex items-center gap-2" onClick={() => setEditing('new')}><Plus className="w-4 h-4" />New job</button>
      </div>

      {jobs === null ? <Spinner /> : jobs.length === 0 ? (
        <EmptyState icon={<Briefcase className="w-10 h-10 text-gray-300" />} message="No jobs yet"
          description="Open a job and share your careers page. Applications arrive here with the CV." action={{ label: 'New job', onClick: () => setEditing('new') }} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-5">
          <ul className="space-y-2">
            {jobs.map(j => (
              <li key={j.id}>
                <button onClick={() => setPicked(j.id)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors ${current?.id === j.id ? 'border-[#0D3B6E] bg-[#0D3B6E]/5' : 'border-gray-100 bg-white hover:border-gray-300'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-gray-800">{j.title}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${STATUS_STYLE[j.status]}`}>{STATUS_LABEL[j.status]}</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1">{[j.department, j.branch_name || j.location, EMPLOYMENT[j.employment_type]].filter(Boolean).join(' · ')}</div>
                  <div className="text-xs text-gray-500 mt-1">{j.applicants} applicant{j.applicants === 1 ? '' : 's'}{j.stages.interview ? ` · ${j.stages.interview} to interview` : ''}</div>
                </button>
              </li>
            ))}
          </ul>
          {current && <Pipeline key={current.id} job={current} onEdit={() => setEditing(current)} onChanged={() => setReload(n => n + 1)}
            onDeleted={() => { setPicked(''); setReload(n => n + 1); }} />}
        </div>
      )}

      {editing && <JobEditor job={editing === 'new' ? null : editing} branches={branches} onClose={() => setEditing(null)}
        onSaved={(id) => { setEditing(null); setPicked(id); setReload(n => n + 1); }} />}
    </div>
  );
}

function JobEditor({ job, branches, onClose, onSaved }: { job: Job | null; branches: Named[]; onClose: () => void; onSaved: (id: string) => void }) {
  const [f, setF] = useState({
    title: job?.title || '', department: job?.department || '', branch_id: job?.branch_id || '', location: job?.location || '',
    employment_type: job?.employment_type || 'full_time', openings: String(job?.openings || 1), closing_date: job?.closing_date ? job.closing_date.slice(0, 10) : '',
    salary_text: job?.salary_text || '', description: job?.description || '', requirements: job?.requirements || '', status: job?.status || 'open',
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setSaving(true);
    try {
      const r = job ? await api.put(`/hr/jobs/${job.id}`, f) : await api.post('/hr/jobs', f);
      toast.success(job ? 'Saved' : f.status === 'open' ? 'Job opened' : 'Job saved as a draft');
      onSaved(r.data.data.id || r.data.data._id);
    } catch (e) { toast.error(errorText(e, 'Could not save the job')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={job ? `Edit ${job.title}` : 'New job'} size="lg">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2"><label className="form-label" htmlFor="j-title">Job title</label><input id="j-title" className="form-input" value={f.title} onChange={set('title')} /></div>
        <div><label className="form-label" htmlFor="j-dept">Department</label><input id="j-dept" className="form-input" value={f.department} onChange={set('department')} /></div>
        <div><label className="form-label" htmlFor="j-branch">Branch</label>
          <select id="j-branch" className="form-input" value={f.branch_id} onChange={set('branch_id')}><option value="">Any</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div><label className="form-label" htmlFor="j-loc">Location shown</label><input id="j-loc" className="form-input" placeholder="e.g. Accra, Kumasi" value={f.location} onChange={set('location')} /></div>
        <div><label className="form-label" htmlFor="j-type">Type</label>
          <select id="j-type" className="form-input" value={f.employment_type} onChange={set('employment_type')}>{Object.entries(EMPLOYMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="form-label" htmlFor="j-open">People needed</label><input id="j-open" type="number" min="1" className="form-input" value={f.openings} onChange={set('openings')} /></div>
        <div><label className="form-label" htmlFor="j-close">Closing date</label><input id="j-close" type="date" className="form-input" value={f.closing_date} onChange={set('closing_date')} /></div>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="j-pay">Pay, as shown to applicants</label><input id="j-pay" className="form-input" placeholder="e.g. GH₵ 2,000 – 2,500 a month" value={f.salary_text} onChange={set('salary_text')} /></div>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="j-desc">About the job</label><textarea id="j-desc" rows={4} className="form-input" value={f.description} onChange={set('description')} /></div>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="j-req">What we are looking for</label><textarea id="j-req" rows={3} className="form-input" value={f.requirements} onChange={set('requirements')} /></div>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="j-status">Status</label>
          <select id="j-status" className="form-input" value={f.status} onChange={set('status')}>
            <option value="open">Open: on the careers page</option><option value="draft">Draft: not shown yet</option><option value="closed">Closed</option>
          </select></div>
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving || !f.title.trim()} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}

function Pipeline({ job, onEdit, onChanged, onDeleted }: { job: Job; onEdit: () => void; onChanged: () => void; onDeleted: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const removeJob = async () => {
    try {
      await api.delete(`/hr/jobs/${job.id}`);
      setConfirmDelete(false);
      onDeleted();
      toast.success('Job deleted');
    } catch (e) { setConfirmDelete(false); toast.error(errorText(e, 'Could not delete the job')); }
  };
  const [rows, setRows] = useState<Applicant[] | null>(null);
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const [open, setOpen] = useState<Applicant | null>(null);
  const [adding, setAdding] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api.get(`/hr/jobs/${job.id}/applicants`).then(r => { if (live) setRows(r.data.data); })
      .catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not load applicants')); } });
    return () => { live = false; };
  }, [job.id, reload]);
  const shown = (rows || []).filter(a => stage === 'all' || a.stage === stage);
  const count = (s: Stage) => (rows || []).filter(a => a.stage === s).length;
  const changed = (a: Applicant) => { setRows(rs => rs?.map(x => x.id === a.id ? a : x) || rs); setOpen(a); onChanged(); };

  return (
    <section className="bg-white rounded-xl border border-gray-100 min-w-0">
      <div className="p-4 border-b border-gray-100 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-gray-900">{job.title}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{job.openings} needed{job.closing_date ? ` · closes ${day(job.closing_date)}` : ''}{job.salary_text ? ` · ${job.salary_text}` : ''}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary text-sm inline-flex items-center gap-1.5" onClick={() => setAdding(true)}><UserPlus className="w-4 h-4" />Add applicant</button>
          <button className="btn-secondary text-sm inline-flex items-center gap-1.5" onClick={onEdit}><Pencil className="w-4 h-4" />Edit job</button>
          {job.applicants === 0 && (
            <button className="btn-secondary text-sm inline-flex items-center gap-1.5 text-red-600" aria-label={`Delete ${job.title}`} onClick={() => setConfirmDelete(true)}><Trash2 className="w-4 h-4" />Delete</button>
          )}
        </div>
        <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={removeJob} title="Delete job?"
          message={`Delete "${job.title}"? Nobody has applied yet. A job with applicants can only be closed.`} confirmLabel="Delete" danger />
      </div>
      <div className="px-4 pt-3 flex flex-wrap gap-1.5">
        <button onClick={() => setStage('all')} className={`px-2.5 py-1 rounded-lg text-xs font-medium ${stage === 'all' ? 'bg-[#0D3B6E] text-white' : 'bg-gray-100 text-gray-600'}`}>All {rows?.length ?? ''}</button>
        {STAGES.map(s => (
          <button key={s.key} onClick={() => setStage(s.key)} className={`px-2.5 py-1 rounded-lg text-xs font-medium ${stage === s.key ? 'bg-[#0D3B6E] text-white' : 'bg-gray-100 text-gray-600'}`}>
            {s.label} {count(s.key) || ''}
          </button>
        ))}
      </div>
      {rows === null ? <Spinner /> : shown.length === 0 ? (
        <div className="p-10 text-center text-sm text-gray-500"><Users className="w-8 h-8 mx-auto mb-2 text-gray-300" />{rows.length ? 'Nobody at this stage.' : 'No applicants yet. Share your careers page, or add someone.'}</div>
      ) : (
        <ul className="divide-y divide-gray-50 mt-2">
          {shown.map(a => (
            <li key={a.id}>
              <button className="w-full text-left px-4 py-3 hover:bg-gray-50 flex flex-wrap items-center justify-between gap-2" onClick={() => setOpen(a)}>
                <div className="min-w-0">
                  <div className="font-medium text-gray-800">{a.name}</div>
                  <div className="text-xs text-gray-500 break-words">{[a.phone, a.email, SOURCE[a.source], `applied ${day(a.applied_at)}`].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {a.rating > 0 && <span className="text-xs text-amber-600">{'★'.repeat(a.rating)}</span>}
                  {a.has_cv && <Paperclip className="w-4 h-4 text-gray-400" aria-label="Has a CV" />}
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">{STAGES.find(s => s.key === a.stage)?.label}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <ApplicantModal applicant={open} job={job} onClose={() => setOpen(null)} onChanged={changed} />}
      {adding && <AddApplicant job={job} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); setReload(n => n + 1); onChanged(); }} />}
    </section>
  );
}

function AddApplicant({ job, onClose, onAdded }: { job: Job; onClose: () => void; onAdded: () => void }) {
  const [f, setF] = useState({ name: '', phone: '', email: '', source: 'manual', cover_note: '' });
  const [cv, setCv] = useState<FileData | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try { await api.post(`/hr/jobs/${job.id}/applicants`, { ...f, cv }); toast.success('Applicant added'); onAdded(); }
    catch (e) { toast.error(errorText(e, 'Could not add the applicant')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Add an applicant for ${job.title}`}>
      <div className="space-y-3">
        <div><label className="form-label" htmlFor="a-name">Name</label><input id="a-name" className="form-input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label className="form-label" htmlFor="a-phone">Phone</label><input id="a-phone" className="form-input" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
          <div><label className="form-label" htmlFor="a-email">Email</label><input id="a-email" className="form-input" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
        </div>
        <div><label className="form-label" htmlFor="a-src">How they came</label>
          <select id="a-src" className="form-input" value={f.source} onChange={e => setF({ ...f, source: e.target.value })}><option value="manual">Walked in or sent a CV</option><option value="referral">Referred by someone</option></select></div>
        <div><label className="form-label" htmlFor="a-cv">CV</label>
          <input id="a-cv" type="file" accept=".pdf,.doc,.docx,image/*" className="block text-sm" onChange={async e => {
            const file = e.target.files?.[0]; if (!file) return;
            const r = await readDoc(file); if (typeof r === 'string') { toast.error(r); e.target.value = ''; } else setCv(r);
          }} /></div>
        <div><label className="form-label" htmlFor="a-note">Notes</label><textarea id="a-note" rows={2} className="form-input" value={f.cover_note} onChange={e => setF({ ...f, cover_note: e.target.value })} /></div>
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving || !f.name.trim()} onClick={save}>{saving ? 'Adding…' : 'Add'}</button>
      </div>
    </Modal>
  );
}

const localInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function ApplicantModal({ applicant: a, job, onClose, onChanged }: { applicant: Applicant; job: Job; onClose: () => void; onChanged: (a: Applicant) => void }) {
  const [note, setNote] = useState('');
  const [when, setWhen] = useState(localInput(a.interview_at));
  const [place, setPlace] = useState(a.interview_place);
  const [saving, setSaving] = useState(false);
  const [hiring, setHiring] = useState(false);
  const save = async (body: Record<string, unknown>, done = 'Saved') => {
    setSaving(true);
    try { const r = await api.put(`/hr/applicants/${a.id}`, body); onChanged(r.data.data); toast.success(done); setNote(''); }
    catch (e) { toast.error(errorText(e, 'Could not save')); }
    finally { setSaving(false); }
  };
  const cv = async () => {
    try { const r = await api.get(`/hr/applicants/${a.id}/cv`); openFile(r.data.data); }
    catch (e) { toast.error(errorText(e, 'Could not open the CV')); }
  };
  if (hiring) return <HireForm applicant={a} job={job} onClose={() => setHiring(false)} onHired={() => { onChanged({ ...a, stage: 'hired' }); onClose(); }} />;
  const hired = a.stage === 'hired';
  return (
    <Modal open onClose={onClose} title={a.name} size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
          {a.phone && <a className="text-[#0D3B6E] hover:underline" href={`tel:${a.phone}`}>{a.phone}</a>}
          {a.email && <a className="text-[#0D3B6E] hover:underline break-all" href={`mailto:${a.email}`}>{a.email}</a>}
          <span>{SOURCE[a.source]}, {day(a.applied_at)}</span>
          {a.has_cv && <button className="inline-flex items-center gap-1 text-[#0D3B6E] hover:underline" onClick={cv}><Paperclip className="w-4 h-4" />{a.cv_name || 'CV'}</button>}
        </div>
        {a.cover_note && <p className="text-sm text-gray-700 whitespace-pre-line bg-gray-50 rounded-lg p-3">{a.cover_note}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="form-label" htmlFor="ap-stage">Stage</label>
            <select id="ap-stage" className="form-input" disabled={hired || saving} value={a.stage}
              onChange={e => save({ stage: e.target.value }, 'Moved')}>
              {STAGES.filter(s => s.key !== 'hired' || hired).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <span className="form-label block">Your rating</span>
            <StarRating value={a.rating} readOnly={saving} onChange={v => save({ rating: v === a.rating ? 0 : v }, 'Rated')} />
          </div>
          <div><label className="form-label" htmlFor="ap-when">Interview</label><input id="ap-when" type="datetime-local" className="form-input" value={when} onChange={e => setWhen(e.target.value)} /></div>
          <div><label className="form-label" htmlFor="ap-where">Where</label><input id="ap-where" className="form-input" value={place} onChange={e => setPlace(e.target.value)} /></div>
        </div>
        {(when !== localInput(a.interview_at) || place !== a.interview_place) && (
          <div className="flex justify-end"><button className="btn-secondary text-sm" disabled={saving}
            onClick={() => save({ interview_at: when ? new Date(when).toISOString() : null, interview_place: place, ...(when && ['applied', 'shortlisted'].includes(a.stage) ? { stage: 'interview' } : {}) }, 'Interview saved')}>Save interview</button></div>
        )}

        <div>
          <label className="form-label" htmlFor="ap-note">Add a note</label>
          <div className="flex gap-2">
            <input id="ap-note" className="form-input flex-1" value={note} onChange={e => setNote(e.target.value)} placeholder="How the interview went, references…" />
            <button className="btn-secondary" disabled={!note.trim() || saving} onClick={() => save({ note }, 'Note added')}>Add</button>
          </div>
          {a.notes.length > 0 && (
            <ul className="mt-3 space-y-2">
              {a.notes.map((n, i) => <li key={i} className="text-sm"><span className="text-gray-800">{n.text}</span> <span className="text-xs text-gray-400">· {n.by_name}, {day(n.at)}</span></li>)}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap justify-between gap-3 border-t border-gray-100 pt-4">
          {!hired && a.stage !== 'rejected'
            ? <button className="btn-secondary text-red-600" disabled={saving} onClick={() => save({ stage: 'rejected' }, 'Marked as not taken')}>Not taking forward</button>
            : <span className="text-sm text-gray-500 self-center">{hired ? 'Hired: see Employees.' : 'Not taken forward.'}</span>}
          {!hired && <button className="btn-primary inline-flex items-center gap-2" onClick={() => setHiring(true)}><UserPlus className="w-4 h-4" />Hire</button>}
        </div>
      </div>
    </Modal>
  );
}

function HireForm({ applicant: a, job, onClose, onHired }: { applicant: Applicant; job: Job; onClose: () => void; onHired: () => void }) {
  const [salary, setSalary] = useState('');
  const [start, setStart] = useState(() => isoDay(new Date(Date.now() + 7 * 86400000)));
  const [title, setTitle] = useState(job.title);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tpl, setTpl] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get('/hr/checklist-templates').then(r => {
      const list = (r.data.data as Template[]).filter(t => t.kind === 'onboarding');
      setTemplates(list); setTpl(list[0]?.id || '');
    }).catch(() => {});
  }, []);
  const hire = async () => {
    setSaving(true);
    try {
      await api.post(`/hr/applicants/${a.id}/hire`, { gross_salary: salary, start_date: start, job_title: title, checklist_template_id: tpl || null });
      toast.success(`${a.name} hired${tpl ? ', with the joining checklist started' : ''}`);
      onHired();
    } catch (e) { toast.error(errorText(e, 'Could not hire')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Hire ${a.name}`}>
      <p className="text-sm text-gray-600 mb-4">This adds {a.name} to Employees. Bank, SSNIT and other details can be filled in there.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2"><label className="form-label" htmlFor="h-title">Job title</label><input id="h-title" className="form-input" value={title} onChange={e => setTitle(e.target.value)} /></div>
        <div><label className="form-label" htmlFor="h-sal">Monthly salary (GH₵)</label><input id="h-sal" type="number" min="0" className="form-input" value={salary} onChange={e => setSalary(e.target.value)} /></div>
        <div><label className="form-label" htmlFor="h-start">Start date</label><input id="h-start" type="date" className="form-input" value={start} onChange={e => setStart(e.target.value)} /></div>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="h-tpl">Joining checklist</label>
          <select id="h-tpl" className="form-input" value={tpl} onChange={e => setTpl(e.target.value)}>
            {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="">None</option>
          </select></div>
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <button className="btn-secondary" onClick={onClose}>Back</button>
        <button className="btn-primary" disabled={saving || salary === '' || !start} onClick={hire}>{saving ? 'Hiring…' : 'Hire'}</button>
      </div>
    </Modal>
  );
}
