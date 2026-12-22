/** Quotes and proforma invoices: shapes, labels and money. */

export interface QuoteLine { description: string; quantity: number; unit_price: number; tax_rate: number; total: number; product_id?: string | null }
export interface Quote {
  id: string; quote_number: string; kind: 'quote' | 'proforma';
  customer_id: string | null; customer_name: string; customer_email: string; customer_phone: string;
  issue_date: string; valid_until: string; lines: QuoteLine[]; subtotal: number; tax_amount: number; total: number;
  notes: string; terms: string; status: QuoteStatus; sent_at?: string; viewed_at?: string; decided_at?: string;
  decided_by_name?: string; decided_online?: boolean; decline_reason?: string;
  invoice_id: string | null; created_by_name: string; created_at: string; link: string | null;
  invoice?: { id: string; invoice_number: string; status: string } | null;
}
export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined' | 'expired' | 'converted';

/** What a customer sees on their link. */
export interface PublicQuote {
  quote_number: string; kind: 'quote' | 'proforma'; status: QuoteStatus; customer_name: string;
  issue_date: string; valid_until: string; lines: QuoteLine[]; subtotal: number; tax_amount: number; total: number;
  notes: string; terms: string; decided_at?: string; decided_by_name?: string;
  business: { name: string; logo: string | null; phone: string; email: string; address: string };
}

export const STATUS: Record<QuoteStatus, { label: string; tone: string }> = {
  draft:     { label: 'Draft',     tone: 'bg-gray-100 text-gray-700' },
  sent:      { label: 'Sent',      tone: 'bg-blue-100 text-blue-800' },
  accepted:  { label: 'Accepted',  tone: 'bg-green-100 text-green-800' },
  declined:  { label: 'Declined',  tone: 'bg-red-100 text-red-800' },
  expired:   { label: 'Expired',   tone: 'bg-amber-100 text-amber-800' },
  converted: { label: 'Invoiced',  tone: 'bg-violet-100 text-violet-800' },
};

/** Exact money, as it should appear on a quote: "GH₵ 1,234.50". */
export const ghs = (n: number) => `GH₵ ${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const longDate = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const kindName = (k: 'quote' | 'proforma') => (k === 'proforma' ? 'Proforma invoice' : 'Quotation');
