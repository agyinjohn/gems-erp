/** Shapes for the Payments page's "record money" endpoints (/money/*). */
export interface Choice { value: string; label: string }

export interface MoneyOptions {
  can_record: boolean;
  can_approve: boolean;
  expenses_need_approval: boolean;
  branch_locked: boolean;
  pending_expenses: number;
  methods: Choice[];
  kinds: Choice[];
  categories: Choice[];
}

export interface ExpenseRow {
  id: string;
  kind: 'request' | 'expense';
  status: 'pending' | 'approved' | 'rejected';
  title: string;
  category: string;
  amount: number;
  method: string | null;
  description: string;
  date: string;
  has_receipt: boolean;
  /** The job, contract or project it is for, if any. */
  for?: { type: 'project' | 'job' | 'contract'; id: string; name: string } | null;
  branch_id: string | null;
  branch_name: string | null;
  recorded_by: string;
  reviewed_by?: string;
  review_note?: string;
  created_at: string;
}

export interface ExpensesView {
  from: string;
  to: string;
  pending: ExpenseRow[];
  rejected: ExpenseRow[];
  expenses: ExpenseRow[];
  total: number;
  pending_total: number;
  by_category: { category: string; amount: number }[];
}

export interface Receipt { file: string; mime_type: string; name: string }

export const cedis = (n: number) => `GH₵ ${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const labelOf = (list: Choice[] | undefined, value: string | null | undefined) =>
  (list || []).find((c) => c.value === value)?.label || (value ? value.replace(/_/g, ' ') : '—');

/** Today as YYYY-MM-DD in the viewer's time zone. */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Read a picked file as a receipt (data URL); null when it is too big or the wrong type. */
export function readReceipt(file: File): Promise<Receipt | string> {
  if (!/^(image\/|application\/pdf$)/.test(file.type)) return Promise.resolve('Choose a picture or a PDF.');
  if (file.size > 2 * 1024 * 1024) return Promise.resolve('The receipt must be under 2 MB.');
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ file: String(reader.result), mime_type: file.type, name: file.name });
    reader.onerror = () => resolve('Could not read that file.');
    reader.readAsDataURL(file);
  });
}

export const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
