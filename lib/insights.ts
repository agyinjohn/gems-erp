/** The shape of GET /insights, the business analysis. */
export type Severity = 'critical' | 'warning' | 'info' | 'good';
export type InsightArea = 'sales' | 'stock' | 'work' | 'money' | 'customers' | 'staff';

export interface Finding {
  id: string;
  area: InsightArea;
  severity: Severity;
  title: string;
  detail: string;
  action?: { label: string; href: string };
}

type Daily = { date: string; revenue: number; before: number }[];
type Forecast = {
  next_30: number; low: number; high: number; trend_pct: number; based_on: number;
  history: { date: string; revenue: number; trend: number }[];
  ahead: { date: string; trend: number; low: number; high: number }[];
} | null;

export interface Insights {
  period: { days: number; from: string; to: string };
  branch_id: string | null;
  branch_locked: boolean;
  headline: {
    /** Everything earned: paid orders, invoices outside an order, money recorded by hand. */
    revenue: number; revenue_change: number | null;
    orders: number; orders_change: number | null; avg_order: number;
    gross_profit: number; margin: number | null;
    /** Expenses, supplier bills and the period's share of payroll. */
    expenses: number; expenses_change: number | null;
    net: number;
    owed_to_you: number; you_owe: number;
    /** Cash and bank from the ledger; null when there is no ledger or a branch is chosen. */
    cash: number | null;
  };
  /** Which parts of the business there is anything to show for. */
  present: { shop: boolean; stock: boolean; work: boolean; projects: boolean; contracts: boolean; leads: boolean; online: boolean; staff: boolean; ledger: boolean };
  counts: Record<Severity, number>;
  findings: Finding[];
  sections: {
    income: {
      by_source: { source: string; label: string; now: number; before: number; change: number | null; share: number }[];
      daily: Daily;
      forecast: Forecast;
    };
    sales: {
      daily: Daily;
      top_products: { id: string; name: string; units: number; revenue: number; profit: number | null; margin: number | null; service?: boolean }[];
      falling: { name: string; now: number; before: number; change: number }[];
      by_branch: { id: string | null; name: string; revenue: number; orders: number; change: number | null; share: number }[];
      by_day: { day: string; revenue: number }[];
      by_hour: { hour: number; label: string; revenue: number }[];
      heat: { dow: number; hour: number; revenue: number; orders: number }[];
      forecast: Forecast;
      refund_rate: number;
      discount_rate: number;
    };
    stock: {
      running_out: { name: string; where: string; qty: number; per_day: number; days_left: number; reorder_qty: number; unit: string }[];
      dead: { name: string; where: string; qty: number; value: number; last_sold: string | null; days_unsold: number | null }[];
      stock_value: number;
      items: number;
      losses: { name: string; qty: number; value: number; notes: string[] }[];
      loss_total: number;
    };
    work: {
      requests: { received: number; decided: number; accepted: number; quote_rate: number | null; avg_turnaround_days: number | null };
      waiting: { ref: string; customer: string; days: number }[];
      jobs: {
        open: number;
        late: { code: string; title: string; customer: string; days_late: number }[];
        unbilled: { code: string; title: string; customer: string; value: number; days: number }[];
        unbilled_total: number;
      };
    };
    projects: {
      rows: {
        code: string; name: string; customer: string; issue: 'late' | 'behind' | null; days_late: number; progress: number; expected: number | null;
        budget: number | null; forecast_cost: number | null; over_budget: boolean; contract: number | null; margin_to_date: number | null;
        invoiced: number | null; received: number | null; unbilled: number | null;
      }[];
    };
    contracts: {
      rows: { number: string; title: string; customer: string; value: number; end_date: string | null; days_left: number | null; auto_renew: boolean }[];
      payments_due: { contract: string; title: string; customer: string; label: string; amount: number; due_date: string; days_late: number }[];
    };
    money: {
      sales: number; goods: number; expenses: number; bills: number; payroll: number; net: number;
      expense_categories: { category: string; now: number; before: number; change: number | null }[];
      overdue: { total: number; invoices: number; customers: { name: string; amount: number; invoices: number; days_late: number }[] };
      owed_to_you: { total: number; ageing: { label: string; amount: number }[] };
      you_owe: { total: number; items: { ref: string; name: string; amount: number; due_date: string | null; days_late: number }[] };
      cash: { balance: number; monthly_in: number; monthly_out: number; runway_months: number | null } | null;
      taxes: { vat: number; paye: number; ssnit: number } | null;
      lapsed_customers: { name: string; orders: number; spend: number; last_order: string; days_since: number; usual_gap: number }[];
      repeat_rate: number | null;
      customers: number;
    };
    /** Owners' and investors' money, and what the business invests. Never counted as income. Whole business only. */
    capital: {
      period: { put_in: number; taken_out: number; invested: number; investment_income: number; cashed_out: number };
      capital: { put_in: number; taken_out: number; net: number; by_contributor: { name: string; kind: string; put_in: number; taken_out: number; net: number; share_pct: number }[] };
      investments: { active_count: number; outstanding: number; invested_total: number; returns: number; gains: number; losses: number; profit: number; maturing_soon: { id: string; name: string; days: number; outstanding: number }[] };
    } | null;
    customers: {
      lapsed: Insights['sections']['money']['lapsed_customers'];
      repeat_rate: number | null;
      known: number;
      leads: { open: number; pipeline: number; won: number; lost: number; win_rate: number | null; stale: { title: string; stage: string; value: number; days_late: number }[] };
      online: { paid: number; paid_count: number; unpaid: number; unpaid_count: number };
      reviews: { count: number; average: number | null; low: { product: string; rating: number; customer: string; body: string }[] };
    };
    staff: {
      cashiers: { name: string; shifts: number; sales: number; per_shift: number; short_count: number; short_total: number; over_total: number }[];
      payroll: { month: string; cost: number; people: number; revenue: number; pct: number | null; against: string } | null;
      leave: { pending: number; now: number; soon: number };
      attendance: { days: number; absent: number; half_days: number; absence_rate: number | null } | null;
    };
  };
}
