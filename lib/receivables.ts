/** Receivables: shapes shared by the Receivables page and the customer's invoice link. */

export interface Bucket { key: BucketKey; label: string }
export type BucketKey = 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90';
export type Buckets = Record<BucketKey, number>;

export interface OwingCustomer extends Buckets {
  key: string; customer_id: string | null; name: string; email: string; phone: string;
  invoices: number; due: number; overdue: number; oldest_days: number; last_reminded_at: string | null;
}
export interface Summary { customers: OwingCustomer[]; totals: Buckets & { due: number; overdue: number; invoices: number }; buckets: Bucket[] }

export interface ReminderEntry { step: string; at: string; channel: string; sent: boolean; reason: string; by_name?: string }
export interface OpenInvoice {
  id: string; invoice_number: string; issue_date: string; due_date: string; total: number; amount_due: number;
  days_late: number; reminders_paused: boolean; reminders: ReminderEntry[];
}

export interface StatementLine { date: string; type: 'invoice' | 'payment' | 'refund'; ref: string; description: string; debit: number; credit: number; balance: number }
export interface Statement {
  customer: { name: string; email: string; phone: string; address?: string };
  business: { name: string; phone: string; email: string; address: string; logo: string | null };
  from: string; to: string; opening: number; lines: StatementLine[]; closing: number;
  aging: Buckets; buckets: Bucket[]; outstanding: number;
  open_invoices: { invoice_number: string; issue_date: string; due_date: string; total: number; amount_due: number; days_late: number }[];
}

export interface ReminderSettings { reminders_on: boolean; by_email: boolean; by_sms: boolean; before_days: number; after_days: number[]; note: string }

export interface Recurring {
  id: string; name: string; customer_id: string | null; customer_name: string; customer_email: string; customer_phone: string;
  lines: { description: string; quantity: number; unit_price: number; tax_rate: number; total: number }[];
  subtotal: number; tax_amount: number; total: number; notes: string;
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly'; every: number; start_date: string; end_date: string | null; max_count: number | null;
  due_days: number; mode: 'draft' | 'send'; send_by: 'none' | 'email' | 'sms'; status: 'active' | 'paused' | 'ended';
  next_run: string | null; count: number; last_error: string; created_by_name: string;
  invoices?: { id: string; invoice_number: string; issue_date: string; due_date: string; total: number; amount_due: number; status: string }[];
  upcoming?: string[];
}

export interface PublicInvoice {
  invoice_number: string; status: string; customer_name: string; issue_date: string; due_date: string;
  lines: { description: string; quantity: number; unit_price: number; tax_rate: number; total: number }[];
  subtotal: number; tax_amount: number; total: number; amount_paid: number; amount_due: number;
  payments: { date: string; amount: number }[]; notes: string; how_to_pay: string;
  business: { name: string; logo: string | null; phone: string; email: string; address: string };
}

const UNIT: Record<Recurring['frequency'], [string, string]> = { weekly: ['week', 'weeks'], monthly: ['month', 'months'], quarterly: ['quarter', 'quarters'], yearly: ['year', 'years'] };
/** "Every month", "Every 2 weeks". */
export const scheduleText = (r: Pick<Recurring, 'frequency' | 'every'>) => (r.every > 1 ? `Every ${r.every} ${UNIT[r.frequency][1]}` : `Every ${UNIT[r.frequency][0]}`);

export const STEP_TEXT = (step: string) =>
  step === 'before' ? 'Before due' : step === 'manual' ? 'Sent by hand' : step === 'new' ? 'New invoice' : step.startsWith('after:') ? `${step.slice(6)} days late` : step;
export const REASON_TEXT: Record<string, string> = {
  no_phone: 'no phone number', no_email: 'no email address', not_configured: 'email not set up', email_disabled: 'email switched off',
  insufficient_credits: 'out of SMS credit', sms_disabled: 'SMS switched off',
};
