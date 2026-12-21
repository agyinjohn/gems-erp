/** The shape of GET /insights, the business analysis. */
export type Severity = 'critical' | 'warning' | 'info' | 'good';
export type InsightArea = 'sales' | 'stock' | 'money' | 'staff';

export interface Finding {
  id: string;
  area: InsightArea;
  severity: Severity;
  title: string;
  detail: string;
  action?: { label: string; href: string };
}

export interface Insights {
  period: { days: number; from: string; to: string };
  branch_id: string | null;
  branch_locked: boolean;
  headline: {
    revenue: number; revenue_change: number | null;
    orders: number; orders_change: number | null; avg_order: number;
    gross_profit: number; margin: number | null;
    expenses: number; expenses_change: number | null;
    net: number;
  };
  counts: Record<Severity, number>;
  findings: Finding[];
  sections: {
    sales: {
      daily: { date: string; revenue: number; before: number }[];
      top_products: { id: string; name: string; units: number; revenue: number; profit: number | null; margin: number | null }[];
      falling: { name: string; now: number; before: number; change: number }[];
      by_branch: { id: string | null; name: string; revenue: number; orders: number; change: number | null; share: number }[];
      by_day: { day: string; revenue: number }[];
      by_hour: { hour: number; label: string; revenue: number }[];
      heat: { dow: number; hour: number; revenue: number; orders: number }[];
      forecast: {
        next_30: number; low: number; high: number; trend_pct: number; based_on: number;
        history: { date: string; revenue: number; trend: number }[];
        ahead: { date: string; trend: number; low: number; high: number }[];
      } | null;
      refund_rate: number;
      discount_rate: number;
    };
    stock: {
      running_out: { name: string; where: string; qty: number; per_day: number; days_left: number; reorder_qty: number; unit: string }[];
      dead: { name: string; where: string; qty: number; value: number; last_sold: string | null; days_unsold: number | null }[];
      stock_value: number;
      items: number;
    };
    money: {
      sales: number; goods: number; expenses: number; net: number;
      expense_categories: { category: string; now: number; before: number; change: number | null }[];
      overdue: { total: number; invoices: number; customers: { name: string; amount: number; invoices: number; days_late: number }[] };
      lapsed_customers: { name: string; orders: number; spend: number; last_order: string; days_since: number; usual_gap: number }[];
      repeat_rate: number | null;
      customers: number;
    };
    staff: {
      cashiers: { name: string; shifts: number; sales: number; per_shift: number; short_count: number; short_total: number; over_total: number }[];
      payroll: { month: string; cost: number; people: number; revenue: number; pct: number | null; against: string } | null;
      leave: { pending: number; now: number; soon: number };
      projects: { code: string; name: string; issue: 'late' | 'behind'; days_late: number; progress: number; expected: number }[];
    };
  };
}
