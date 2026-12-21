'use client';
import api from '@/lib/api';

export interface DocFile { version: number; name: string; mime: string; size: number; note: string; uploaded_by_name: string; uploaded_at: string }
export interface Doc {
  id: string; title: string; description: string; folder: string; tags: string[]; file: DocFile; version_count: number;
  audience: 'everyone' | 'custom'; branch_ids: string[]; department_ids: string[]; roles: string[];
  requires_ack: boolean; acknowledged_at: string | null; expires_at: string | null;
  created_by_name: string; created_at: string; updated_at: string; can_manage: boolean; ack_count?: number;
  versions?: DocFile[];
}

export const PRESET_FOLDERS = ['Policies', 'HR forms', 'Contracts & legal', 'Licences & permits', 'Finance', 'Templates', 'Training', 'General'];

export function sizeText(bytes: number) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** What kind of file, in a word, for its badge. */
export function typeOf(f: { mime: string; name: string }) {
  const m = f.mime || '';
  if (m === 'application/pdf') return 'PDF';
  if (m.startsWith('image/')) return 'Image';
  if (/word|opendocument\.text|rtf/.test(m)) return 'Word';
  if (/sheet|excel|csv/.test(m)) return 'Sheet';
  if (/presentation|powerpoint/.test(m)) return 'Slides';
  return (f.name.split('.').pop() || 'File').toUpperCase().slice(0, 5);
}
export const canPreview = (mime: string) => /^(application\/pdf|image\/(png|jpe?g|gif|webp))$/.test(mime || '');

/** Days until a date (negative once past), counted in whole days. */
export function daysUntil(iso: string) {
  const end = new Date(iso); const now = new Date();
  const a = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86400000);
}

/**
 * Opens or saves a document. Files are private, so the browser fetches the
 * bytes with the signed-in token and hands them over as a local object URL.
 */
export async function getDocument(doc: Doc, opts: { version?: number; preview?: boolean } = {}) {
  const f = opts.version ? doc.versions?.find(v => v.version === opts.version) || doc.file : doc.file;
  const preview = !!opts.preview && canPreview(f.mime);
  // Opened before the wait, so the browser treats it as the click's own window.
  const tab = preview ? window.open('', '_blank') : null;
  try {
    const r = await api.get(`/documents/${doc.id}/download`, {
      params: { version: opts.version, inline: preview ? 1 : undefined }, responseType: 'blob', timeout: 300000,
    });
    const url = URL.createObjectURL(r.data as Blob);
    if (tab) tab.location.href = url;
    else {
      const a = document.createElement('a');
      a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    tab?.close();
    const blob = (e as { response?: { data?: Blob } })?.response?.data;
    let message = 'Could not get the file.';
    if (blob instanceof Blob) { try { message = JSON.parse(await blob.text()).message || message; } catch { /* not JSON */ } }
    throw new Error(message);
  }
}
