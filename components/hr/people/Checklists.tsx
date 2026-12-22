'use client';
import { useEffect, useState } from 'react';
import { ListChecks, Plus, Pencil, Trash2, ChevronDown, ChevronRight, X } from 'lucide-react';
import { Modal, EmptyState, Spinner, ConfirmDialog, toast } from '@/components/ui';
import api from '@/lib/api';
import { errorText, day, type EmployeeLite } from '@/lib/people';

type Kind = 'onboarding' | 'offboarding';
type Owner = 'hr' | 'manager' | 'it' | 'finance' | 'employee';
interface Item { id: string; title: string; owner: Owner; due_date: string | null; done: boolean; done_at: string | null; done_by_name: string; note: string }
interface Checklist { id: string; employee_id: string; employee_name: string; kind: Kind; name: string; status: 'open' | 'done' | 'cancelled'; created_at: string; done: number; total: number; overdue: number; items: Item[] }
interface Template { id: string; kind: Kind; name: string; items: { title: string; owner: Owner; due_days: number }[] }

const OWNER: Record<Owner, string> = { hr: 'HR', manager: 'Manager', it: 'IT', finance: 'Finance', employee: 'Employee' };
const KIND: Record<Kind, string> = { onboarding: 'Joining', offboarding: 'Leaving' };

export default function Checklists() {
  const [tab, setTab] = useState<'open' | 'done' | 'templates'>('open');
  return (
    <div className="space-y-5">
      <div className="flex gap-1 border-b border-gray-200" role="tablist">
        {([['open', 'In progress'], ['done', 'Finished'], ['templates', 'Checklists']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px ${tab === k ? 'border-[#0D3B6E] text-[#0D3B6E]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{l}</button>
        ))}
      </div>
      {tab === 'templates' ? <Templates /> : <Running status={tab} />}
    </div>
  );
}

function Running({ status }: { status: 'open' | 'done' }) {
  const [rows, setRows] = useState<Checklist[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [openId, setOpenId] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api.get(`/hr/checklists?status=${status}`).then(r => { if (live) setRows(r.data.data); })
      .catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not load checklists')); } });
    return () => { live = false; };
  }, [status, reload]);
  const replace = (c: Checklist) => setRows(rs => rs?.map(x => x.id === c.id ? c : x) || rs);

  const tick = async (c: Checklist, item: Item) => {
    replace({ ...c, done: c.done + (item.done ? -1 : 1), items: c.items.map(i => i.id === item.id ? { ...i, done: !i.done } : i) });
    try { const r = await api.patch(`/hr/checklists/${c.id}/items/${item.id}`, { done: !item.done }); replace(r.data.data); if (r.data.data.status === 'done') toast.success(`${c.employee_name}'s checklist is complete`); }
    catch (e) { replace(c); toast.error(errorText(e, 'Could not update')); }
  };
  const cancel = async (c: Checklist) => {
    try { await api.post(`/hr/checklists/${c.id}/cancel`); setReload(n => n + 1); toast.success('Cancelled'); }
    catch (e) { toast.error(errorText(e, 'Could not cancel')); }
  };

  return (
    <div className="space-y-4">
      {status === 'open' && <div className="flex justify-end"><button className="btn-primary inline-flex items-center gap-2" onClick={() => setStarting(true)}><Plus className="w-4 h-4" />Start a checklist</button></div>}
      {rows === null ? <Spinner /> : rows.length === 0 ? (
        <EmptyState icon={<ListChecks className="w-10 h-10 text-gray-300" />} message={status === 'open' ? 'Nothing in progress' : 'Nothing finished yet'}
          description="Hiring someone from Recruitment starts their joining checklist. Start one by hand for anyone joining or leaving." />
      ) : (
        <ul className="space-y-3">
          {rows.map(c => {
            const expanded = openId === c.id || rows.length === 1;
            const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
            return (
              <li key={c.id} className="bg-white rounded-xl border border-gray-100">
                <button className="w-full text-left p-4 flex items-center gap-3" onClick={() => setOpenId(expanded ? '' : c.id)} aria-expanded={expanded}>
                  {expanded ? <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-medium text-gray-800">{c.employee_name}</span>
                      <span className="text-xs text-gray-500">{KIND[c.kind]} · {c.name}</span>
                      {c.status === 'cancelled' && <span className="text-xs text-gray-400">cancelled</span>}
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <div className="h-1.5 flex-1 max-w-[16rem] rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-[#0D3B6E]" style={{ width: `${pct}%` }} /></div>
                      <span className="text-xs text-gray-500">{c.done} of {c.total}</span>
                      {c.overdue > 0 && c.status === 'open' && <span className="text-xs text-red-600">{c.overdue} overdue</span>}
                    </div>
                  </div>
                </button>
                {expanded && (
                  <div className="border-t border-gray-100 px-4 pb-4">
                    <ul className="divide-y divide-gray-50">
                      {c.items.map(i => {
                        const late = !i.done && i.due_date && new Date(i.due_date) < new Date();
                        return (
                          <li key={i.id} className="py-2.5 flex items-start gap-3">
                            <input type="checkbox" className="mt-1" checked={i.done} disabled={c.status !== 'open' && !i.done} onChange={() => tick(c, i)} aria-label={i.title} />
                            <div className="flex-1 min-w-0">
                              <div className={`text-sm ${i.done ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{i.title}</div>
                              <div className="text-xs text-gray-500">
                                <span className="inline-block px-1.5 rounded bg-gray-100 text-gray-600 mr-1.5">{OWNER[i.owner]}</span>
                                {i.done ? `Done by ${i.done_by_name || '—'}, ${day(i.done_at)}` : i.due_date ? <span className={late ? 'text-red-600' : ''}>Due {day(i.due_date)}</span> : null}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {c.status === 'open' && <div className="flex justify-end mt-2"><button className="text-xs text-gray-500 hover:text-red-600 inline-flex items-center gap-1" onClick={() => cancel(c)}><X className="w-3.5 h-3.5" />Cancel this checklist</button></div>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {starting && <StartChecklist onClose={() => setStarting(false)} onStarted={(id) => { setStarting(false); setOpenId(id); setReload(n => n + 1); }} />}
    </div>
  );
}

function StartChecklist({ onClose, onStarted }: { onClose: () => void; onStarted: (id: string) => void }) {
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [emp, setEmp] = useState('');
  const [tpl, setTpl] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get('/employees').then(r => setEmployees((r.data.data as EmployeeLite[]).map(e => ({ id: e.id, name: e.name, status: e.status })))).catch(() => {});
    api.get('/hr/checklist-templates').then(r => setTemplates(r.data.data)).catch(() => {});
  }, []);
  const start = async () => {
    setSaving(true);
    try { const r = await api.post('/hr/checklists', { employee_id: emp, template_id: tpl }); toast.success('Checklist started'); onStarted(r.data.data.id); }
    catch (e) { toast.error(errorText(e, 'Could not start the checklist')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Start a checklist">
      <div className="space-y-3">
        <div><label className="form-label" htmlFor="c-emp">Who</label>
          <select id="c-emp" className="form-input" value={emp} onChange={e => setEmp(e.target.value)}>
            <option value="">Choose…</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name}{e.status === 'terminated' ? ' (left)' : ''}</option>)}
          </select></div>
        <div><label className="form-label" htmlFor="c-tpl">Checklist</label>
          <select id="c-tpl" className="form-input" value={tpl} onChange={e => setTpl(e.target.value)}>
            <option value="">Choose…</option>{templates.map(t => <option key={t.id} value={t.id}>{KIND[t.kind]}: {t.name}</option>)}
          </select></div>
        <p className="text-xs text-gray-500">Due dates count from their start date for joining, and their leaving date for leaving. Managers and employees are told their steps.</p>
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!emp || !tpl || saving} onClick={start}>{saving ? 'Starting…' : 'Start'}</button>
      </div>
    </Modal>
  );
}

function Templates() {
  const [rows, setRows] = useState<Template[] | null>(null);
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api.get('/hr/checklist-templates').then(r => { if (live) setRows(r.data.data); }).catch(e => { if (live) { setRows([]); toast.error(errorText(e, 'Could not load checklists')); } });
    return () => { live = false; };
  }, [reload]);
  const remove = async () => {
    if (!deleting) return;
    try { await api.delete(`/hr/checklist-templates/${deleting.id}`); setReload(n => n + 1); toast.success('Deleted'); }
    catch (e) { toast.error(errorText(e, 'Could not delete')); }
    finally { setDeleting(null); }
  };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button className="btn-primary inline-flex items-center gap-2" onClick={() => setEditing('new')}><Plus className="w-4 h-4" />New checklist</button></div>
      {rows === null ? <Spinner /> : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rows.map(t => (
            <li key={t.id} className="bg-white rounded-xl border border-gray-100 p-4">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-medium text-gray-800">{t.name}</div><div className="text-xs text-gray-500">{KIND[t.kind]} · {t.items.length} steps</div></div>
                <div className="flex gap-1">
                  <button className="p-1.5 text-gray-400 hover:text-[#0D3B6E]" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}><Pencil className="w-4 h-4" /></button>
                  <button className="p-1.5 text-gray-400 hover:text-red-600" aria-label={`Delete ${t.name}`} onClick={() => setDeleting(t)}><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
              <ol className="mt-3 space-y-1 text-sm text-gray-600 list-decimal list-inside">
                {t.items.slice(0, 5).map((i, n) => <li key={n} className="truncate">{i.title}</li>)}
                {t.items.length > 5 && <li className="list-none text-xs text-gray-400">and {t.items.length - 5} more</li>}
              </ol>
            </li>
          ))}
        </ul>
      )}
      {editing && <TemplateEditor template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload(n => n + 1); }} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} title="Delete this checklist?"
        message={`“${deleting?.name}” will no longer be offered. Checklists already started from it stay as they are.`} danger />
    </div>
  );
}

function TemplateEditor({ template, onClose, onSaved }: { template: Template | null; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<Kind>(template?.kind || 'onboarding');
  const [name, setName] = useState(template?.name || '');
  const [items, setItems] = useState(template?.items.map(i => ({ ...i, due_days: String(i.due_days) })) || [{ title: '', owner: 'hr' as Owner, due_days: '0' }]);
  const [saving, setSaving] = useState(false);
  const setItem = (n: number, patch: Partial<(typeof items)[number]>) => setItems(xs => xs.map((x, i) => i === n ? { ...x, ...patch } : x));
  const save = async () => {
    setSaving(true);
    const body = { kind, name, items: items.map(i => ({ ...i, due_days: parseInt(i.due_days, 10) || 0 })) };
    try { if (template) await api.put(`/hr/checklist-templates/${template.id}`, body); else await api.post('/hr/checklist-templates', body); toast.success('Saved'); onSaved(); }
    catch (e) { toast.error(errorText(e, 'Could not save')); }
    finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={template ? `Edit ${template.name}` : 'New checklist'} size="lg">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div><label className="form-label" htmlFor="t-name">Name</label><input id="t-name" className="form-input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Shop floor joiner" /></div>
        <div><label className="form-label" htmlFor="t-kind">For</label>
          <select id="t-kind" className="form-input" value={kind} onChange={e => setKind(e.target.value as Kind)}><option value="onboarding">People joining</option><option value="offboarding">People leaving</option></select></div>
      </div>
      <p className="text-xs text-gray-500 mb-2">Days are counted from the {kind === 'onboarding' ? 'start' : 'leaving'} date: −2 is two days before.</p>
      <ul className="space-y-2">
        {items.map((i, n) => (
          <li key={n} className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
            <input className="form-input flex-1 min-w-[12rem]" placeholder="Step" value={i.title} onChange={e => setItem(n, { title: e.target.value })} aria-label={`Step ${n + 1}`} />
            <select className="form-input w-32" value={i.owner} onChange={e => setItem(n, { owner: e.target.value as Owner })} aria-label={`Who does step ${n + 1}`}>
              {Object.entries(OWNER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input className="form-input w-20" type="number" value={i.due_days} onChange={e => setItem(n, { due_days: e.target.value })} aria-label={`Days for step ${n + 1}`} />
            <button className="p-2 text-gray-400 hover:text-red-600" aria-label={`Remove step ${n + 1}`} onClick={() => setItems(xs => xs.filter((_, k) => k !== n))}><X className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>
      <button className="mt-2 text-sm text-[#0D3B6E] hover:underline" onClick={() => setItems(xs => [...xs, { title: '', owner: 'hr', due_days: '0' }])}>+ Add a step</button>
      <div className="flex justify-end gap-3 mt-5">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving || !name.trim() || !items.some(i => i.title.trim())} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}
