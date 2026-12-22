'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Briefcase, MapPin, Clock, CheckCircle2, ArrowLeft, Loader2 } from 'lucide-react';
import { publicApi } from '@/lib/api';
import { readDoc, errorText, EMPLOYMENT, type FileData } from '@/lib/people';

interface Job {
  id: string; title: string; department: string; location: string; employment_type: string; description: string;
  requirements: string; salary_text: string; closing_date: string | null; posted_at: string;
}
interface Page { business_name: string; logo: string | null; jobs: Job[] }

const longDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** A business's public job board: open jobs, and an application form with a CV. */
export default function CareersPage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState('');
  const [jobId, setJobId] = useState('');

  useEffect(() => {
    let live = true;
    publicApi.get(`/careers/${slug}`)
      .then(r => { if (live) setPage(r.data.data); })
      .catch(e => { if (live) setError(errorText(e, 'This careers page could not be opened.')); });
    return () => { live = false; };
  }, [slug]);

  const job = page?.jobs.find(j => j.id === jobId) || null;

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100">
        <div className="max-w-3xl mx-auto px-4 py-6 flex items-center gap-3">
          {page?.logo && /^(https:|data:image\/)/.test(page.logo) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={page.logo} alt="" className="w-12 h-12 rounded-lg object-contain bg-white border border-gray-100" />
          )}
          <div>
            <h1 className="text-xl font-semibold text-gray-900">{page ? `Work at ${page.business_name}` : 'Careers'}</h1>
            {page && <p className="text-sm text-gray-500">{page.jobs.length ? `${page.jobs.length} open job${page.jobs.length === 1 ? '' : 's'}` : 'No open jobs right now'}</p>}
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 py-6">
        {error ? (
          <p className="text-center text-gray-600 py-16">{error}</p>
        ) : !page ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
        ) : job ? (
          <JobView slug={slug} job={job} business={page.business_name} onBack={() => setJobId('')} />
        ) : page.jobs.length === 0 ? (
          <div className="text-center text-gray-600 py-16">
            <Briefcase className="w-10 h-10 mx-auto mb-3 text-gray-300" />
            There are no open jobs at {page.business_name} right now. Please check back later.
          </div>
        ) : (
          <ul className="space-y-3">
            {page.jobs.map(j => (
              <li key={j.id}>
                <button onClick={() => { setJobId(j.id); window.scrollTo(0, 0); }} className="w-full text-left bg-white rounded-xl border border-gray-100 p-5 hover:border-gray-300 transition-colors">
                  <div className="font-semibold text-gray-900">{j.title}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-sm text-gray-500">
                    {j.department && <span>{j.department}</span>}
                    {j.location && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{j.location}</span>}
                    <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{EMPLOYMENT[j.employment_type] || 'Full time'}</span>
                    {j.closing_date && <span>Closes {longDate(j.closing_date)}</span>}
                  </div>
                  {j.salary_text && <div className="text-sm text-gray-700 mt-2">{j.salary_text}</div>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

function JobView({ slug, job, business, onBack }: { slug: string; job: Job; business: string; onBack: () => void }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', cover_note: '', website: '' });
  const [cv, setCv] = useState<FileData | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState('');

  const apply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cv) { setFormError('Please attach your CV.'); return; }
    setSaving(true); setFormError('');
    try {
      const r = await publicApi.post(`/careers/${slug}/jobs/${job.id}/apply`, { ...f, cv });
      setSent(r.data.message || 'Thank you. Your application has been sent.');
      window.scrollTo(0, 0);
    } catch (err) { setFormError(errorText(err, 'Your application could not be sent. Please try again.')); }
    finally { setSaving(false); }
  };

  if (sent) {
    return (
      <div className="bg-white rounded-xl border border-gray-100 p-8 text-center">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-gray-900">Application sent</h2>
        <p className="text-gray-600 mt-2">{sent}</p>
        <button className="mt-6 text-sm text-[#0D3B6E] hover:underline" onClick={onBack}>See other jobs</button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <button className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900" onClick={onBack}><ArrowLeft className="w-4 h-4" />All jobs</button>
      <article className="bg-white rounded-xl border border-gray-100 p-5 sm:p-6">
        <h2 className="text-xl font-semibold text-gray-900">{job.title}</h2>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-sm text-gray-500">
          <span>{business}</span>
          {job.location && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{job.location}</span>}
          <span>{EMPLOYMENT[job.employment_type] || 'Full time'}</span>
          {job.closing_date && <span>Closes {longDate(job.closing_date)}</span>}
        </div>
        {job.salary_text && <p className="mt-3 text-gray-800 font-medium">{job.salary_text}</p>}
        {job.description && <><h3 className="mt-5 font-medium text-gray-900">About the job</h3><p className="mt-1 text-gray-700 whitespace-pre-line">{job.description}</p></>}
        {job.requirements && <><h3 className="mt-5 font-medium text-gray-900">What we are looking for</h3><p className="mt-1 text-gray-700 whitespace-pre-line">{job.requirements}</p></>}
      </article>

      <form onSubmit={apply} className="bg-white rounded-xl border border-gray-100 p-5 sm:p-6 space-y-4">
        <h3 className="font-semibold text-gray-900">Apply for this job</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label" htmlFor="ap-name">Full name</label><input id="ap-name" required autoComplete="name" className="form-input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="form-label" htmlFor="ap-email">Email</label><input id="ap-email" required type="email" autoComplete="email" className="form-input" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
          <div><label className="form-label" htmlFor="ap-phone">Phone</label><input id="ap-phone" required type="tel" autoComplete="tel" className="form-input" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
        </div>
        <div>
          <label className="form-label" htmlFor="ap-cv">Your CV (PDF, Word or a photo, up to 2 MB)</label>
          <input id="ap-cv" type="file" accept=".pdf,.doc,.docx,image/*" className="block text-sm w-full" onChange={async e => {
            const file = e.target.files?.[0]; if (!file) { setCv(null); return; }
            const r = await readDoc(file);
            if (typeof r === 'string') { setFormError(r); setCv(null); e.target.value = ''; } else { setCv(r); setFormError(''); }
          }} />
        </div>
        <div><label className="form-label" htmlFor="ap-note">Why you would like this job (optional)</label><textarea id="ap-note" rows={4} className="form-input" value={f.cover_note} onChange={e => setF({ ...f, cover_note: e.target.value })} /></div>
        {/* Left empty by people; robots fill it in. */}
        <div className="hidden" aria-hidden="true"><label htmlFor="ap-site">Website</label><input id="ap-site" tabIndex={-1} autoComplete="off" value={f.website} onChange={e => setF({ ...f, website: e.target.value })} /></div>
        {formError && <p className="text-sm text-red-600" role="alert">{formError}</p>}
        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={saving}>{saving ? 'Sending…' : 'Send my application'}</button>
        <p className="text-xs text-gray-500">Your details go only to {business}&apos;s hiring team.</p>
      </form>
    </div>
  );
}
