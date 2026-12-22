// Shared pieces for recruitment, checklists, conduct, training and the rota.

export interface FileData { data: string; name: string; mime?: string }

const DOC_TYPES = /^(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|image\/(png|jpeg|webp))$/;

/** Read a picked PDF, Word document or picture as a data URL, up to 2 MB. Returns an error message instead when it cannot. */
export function readDoc(file: File): Promise<FileData | string> {
  if (!DOC_TYPES.test(file.type)) return Promise.resolve('Choose a PDF, Word document or picture.');
  if (file.size > 2 * 1024 * 1024) return Promise.resolve('The file must be under 2 MB.');
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ data: String(reader.result), name: file.name, mime: file.type });
    reader.onerror = () => resolve('Could not read that file.');
    reader.readAsDataURL(file);
  });
}

/** Open a data URL file in a new tab (PDF, pictures) or download it (Word). */
export function openFile(f: FileData) {
  const [head, body] = f.data.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  if (/pdf|image/.test(mime)) window.open(url, '_blank', 'noopener');
  else { const a = document.createElement('a'); a.href = url; a.download = f.name || 'file'; a.click(); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const isoDay = (d = new Date()) => d.toISOString().slice(0, 10);
export const ghs = (n: number) => `GH₵ ${n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const EMPLOYMENT: Record<string, string> = { full_time: 'Full time', part_time: 'Part time', contract: 'Contract', intern: 'Internship' };

export interface EmployeeLite { id: string; name: string; job_title?: string; status?: string; branch_id?: string | null }
