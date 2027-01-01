'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AppLayout from '@/components/layout/AppLayout';
import { Spinner, toast } from '@/components/ui';
import {
  Building2, Store, Users, CreditCard, MessageSquare, ShoppingBag, Database, Activity,
  Network, ChevronRight, Upload, Trash2, Mail, Phone, MapPin, ImageIcon, ShieldCheck, Bell,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { isNavAllowed } from '@/lib/productMode';
import api from '@/lib/api';

type ApiError = { response?: { data?: { message?: string } } };
const errText = (e: unknown, fallback: string) => (e as ApiError)?.response?.data?.message || fallback;

type Company = { business_name: string; email: string; phone: string; address: string; logo: string };
type MyTenant = Company & { plan?: string; subscription_status?: string; user_count?: number; branches?: unknown[] };

const EMPTY: Company = { business_name: '', email: '', phone: '', address: '', logo: '' };

const field = 'w-full h-11 rounded-lg border border-gray-200 bg-white pl-10 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#0D3B6E] focus:outline-none focus:ring-2 focus:ring-[#0D3B6E]/15 disabled:bg-gray-50';
const label = 'mb-1.5 block text-sm font-medium text-gray-700';
const icon = 'pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400';

/** Everything else the owner sets up, grouped. Each opens its existing page. */
const SECTIONS: { title: string; items: { href: string; label: string; text: string; icon: typeof Store; module?: string }[] }[] = [
  {
    title: 'Organisation',
    items: [
      { href: '/branches', label: 'Branches', text: 'Shops, offices and warehouses, with their managers', icon: Store },
      { href: '/departments', label: 'Departments', text: 'Teams your staff belong to', icon: Network },
      { href: '/users', label: 'Users and roles', text: 'Who can sign in, and what each role may create, edit or delete', icon: Users },
    ],
  },
  {
    title: 'Communication and sales',
    items: [
      { href: '/messaging', label: 'Messaging', text: 'SMS sender name and email settings', icon: MessageSquare },
      { href: '/store-settings', label: 'Online store', text: 'Your shop page, delivery fees and store logo', icon: ShoppingBag, module: 'online_storefront' },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/billing', label: 'Billing and plan', text: 'Your plan, payments and saved card', icon: CreditCard },
      { href: '/data', label: 'Import and export', text: 'Bring in records, download a backup, or clear old data', icon: Database },
      { href: '/activity', label: 'Activity log', text: 'Who changed what, and when', icon: Activity },
    ],
  },
  {
    title: 'Your own sign-in',
    items: [
      { href: '/account/security', label: 'Account security', text: 'Password and two-step sign-in', icon: ShieldCheck },
      { href: '/account/notifications', label: 'Notifications', text: 'What you are alerted about, and how', icon: Bell },
    ],
  },
];

export default function SettingsPage() {
  const { hasModule, refreshUser } = useAuth();
  const [saved, setSaved] = useState<MyTenant | null>(null);
  const [form, setForm] = useState<Company>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const apply = (t: MyTenant) => {
    setSaved(t);
    setForm({ business_name: t.business_name || '', email: t.email || '', phone: t.phone || '', address: t.address || '', logo: t.logo || '' });
  };
  const load = async () => { const { data } = await api.get('/my-tenant'); apply(data.data); };
  useEffect(() => {
    api.get('/my-tenant')
      .then(({ data }) => apply(data.data))
      .catch(e => toast.error(errText(e, 'Could not load your company details.')))
      .finally(() => setLoading(false));
  }, []);

  const set = (k: keyof Company, v: string) => setForm(f => ({ ...f, [k]: v }));
  const dirty = !!saved && (Object.keys(EMPTY) as (keyof Company)[]).some(k => (saved[k] || '') !== form[k]);

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (form.business_name.trim().length < 2) { toast.error('Business name is required.'); return; }
    setSaving(true);
    try {
      await api.put('/my-tenant', form);
      await load();
      await refreshUser(true);
      toast.success('Company details saved.');
    } catch (err) {
      toast.error(errText(err, 'Could not save your company details.'));
    } finally { setSaving(false); }
  };

  const uploadLogo = async (file: File) => {
    if (!file.type.startsWith('image/')) { toast.error('Choose an image file.'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('The logo must be smaller than 5 MB.'); return; }
    setUploading(true);
    try {
      const body = new FormData();
      body.append('image', file);
      const { data } = await api.post('/my-tenant/logo', body);
      set('logo', data.data?.url || '');
      toast.success('Logo uploaded. Save to keep it.');
    } catch (err) {
      toast.error(errText(err, 'Could not upload the logo.'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const visible = (href: string, module?: string) => isNavAllowed(href) && (!module || hasModule(module));

  return (
    <AppLayout title="Settings" subtitle="Your company details, and everything else you set up for your business" allowedRoles={['business_owner']}>
      <div className="mx-auto max-w-5xl space-y-8">
        {/* ── Company profile ── */}
        <section aria-labelledby="company-heading" className="rounded-xl border border-gray-200 bg-white">
          <div className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 sm:px-6">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0D3B6E]/10 text-[#0D3B6E]">
              <Building2 className="h-4 w-4" aria-hidden />
            </div>
            <div>
              <h2 id="company-heading" className="font-semibold text-gray-900">Company profile</h2>
              <p className="text-sm text-gray-500">Shown on your invoices, quotes, receipts and statements.</p>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-12"><Spinner /></div>
          ) : (
            <form onSubmit={save} className="grid gap-6 px-5 py-6 sm:px-6 lg:grid-cols-[200px_1fr]">
              <div>
                <span className={label}>Logo</span>
                <div className="flex h-28 w-full items-center sm:h-36 justify-center overflow-hidden rounded-xl border border-dashed border-gray-300 bg-gray-50 lg:w-[200px]">
                  {form.logo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={form.logo} alt="Company logo" className="max-h-full max-w-full object-contain p-3" />
                    : <div className="text-center text-xs text-gray-400"><ImageIcon className="mx-auto mb-1 h-6 w-6" aria-hidden />No logo yet</div>}
                </div>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="Choose a logo image"
                  onChange={e => { const f = e.target.files?.[0]; if (f) uploadLogo(f); }} />
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                    {uploading ? <Spinner /> : <Upload className="h-4 w-4" aria-hidden />}{form.logo ? 'Replace' : 'Upload'}
                  </button>
                  {form.logo && (
                    <button type="button" onClick={() => set('logo', '')} aria-label="Remove logo" title="Remove logo"
                      className="inline-flex items-center justify-center rounded-lg border border-gray-200 px-3 py-2 text-red-600 hover:bg-red-50">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-gray-500">PNG or JPG, up to 5 MB.</p>
              </div>

              <div className="grid content-start gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="business_name" className={label}>Business name</label>
                  <div className="relative">
                    <Building2 className={icon} aria-hidden />
                    <input id="business_name" className={field} value={form.business_name} onChange={e => set('business_name', e.target.value)} maxLength={120} />
                  </div>
                </div>
                <div>
                  <label htmlFor="email" className={label}>Business email</label>
                  <div className="relative">
                    <Mail className={icon} aria-hidden />
                    <input id="email" type="email" className={field} value={form.email} onChange={e => set('email', e.target.value)} />
                  </div>
                  <p className="mt-1 text-xs text-gray-500">For customers. It does not change how you sign in.</p>
                </div>
                <div>
                  <label htmlFor="phone" className={label}>Business phone</label>
                  <div className="relative">
                    <Phone className={icon} aria-hidden />
                    <input id="phone" type="tel" className={field} value={form.phone} onChange={e => set('phone', e.target.value)} />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="address" className={label}>Address</label>
                  <div className="relative">
                    <MapPin className={icon} aria-hidden />
                    <input id="address" className={field} value={form.address} onChange={e => set('address', e.target.value)} maxLength={300} />
                  </div>
                </div>
                <div className="flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-gray-500">
                    {saved?.plan && <>Plan: <span className="font-medium capitalize text-gray-700">{saved.plan}</span>{saved.subscription_status === 'trial' ? ' (trial)' : ''} · </>}
                    {saved?.user_count ?? 0} active {saved?.user_count === 1 ? 'user' : 'users'} · {saved?.branches?.length ?? 0} {saved?.branches?.length === 1 ? 'branch' : 'branches'}
                  </p>
                  <div className="flex gap-2">
                    {dirty && (
                      <button type="button" onClick={() => saved && setForm({ business_name: saved.business_name || '', email: saved.email || '', phone: saved.phone || '', address: saved.address || '', logo: saved.logo || '' })}
                        className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Discard</button>
                    )}
                    <button type="submit" disabled={!dirty || saving || uploading}
                      className="rounded-lg bg-[#0D3B6E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0a2f58] disabled:cursor-not-allowed disabled:opacity-50">
                      {saving ? 'Saving…' : 'Save changes'}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}
        </section>

        {/* ── Everything else ── */}
        {SECTIONS.map(sec => {
          const items = sec.items.filter(i => visible(i.href, i.module));
          if (!items.length) return null;
          return (
            <section key={sec.title} aria-label={sec.title}>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">{sec.title}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map(it => (
                  <Link key={it.href} href={it.href}
                    className="group flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 transition hover:border-[#0D3B6E]/40 hover:shadow-sm">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600 group-hover:bg-[#0D3B6E]/10 group-hover:text-[#0D3B6E]">
                      <it.icon className="h-4 w-4" aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-gray-900">{it.label}</p>
                      <p className="mt-0.5 text-xs text-gray-500">{it.text}</p>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-gray-300 group-hover:text-[#0D3B6E]" aria-hidden />
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </AppLayout>
  );
}
