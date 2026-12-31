/**
 * Create / edit / delete rights, area by area — the same rules the API holds
 * (gems-backend src/config/rights.js). The screen uses them only to decide
 * which buttons to show; the server decides what is allowed.
 */
export const RIGHTS_V1 = 'rights.v1';
export type Right = 'create' | 'edit' | 'delete';
export const RIGHTS: Right[] = ['create', 'edit', 'delete'];

export type Area = 'inventory' | 'orders' | 'procurement' | 'crm' | 'work' | 'hr' | 'accounting';

export const AREAS: { key: Area; label: string; hint: string; legacy: string | null }[] = [
  { key: 'inventory',   label: 'Inventory & assets',        hint: 'Products, categories, stock, assets', legacy: 'inventory.manage' },
  { key: 'orders',      label: 'Sales & online store',      hint: 'Orders, coupons, promotions, banners', legacy: 'orders.manage' },
  { key: 'procurement', label: 'Procurement',               hint: 'Suppliers and purchase orders',        legacy: 'procurement.manage' },
  { key: 'crm',         label: 'Customers',                 hint: 'Customers, leads, contact history',    legacy: 'crm.manage' },
  { key: 'work',        label: 'Projects, jobs & contracts', hint: 'Projects, tasks, jobs, contracts',    legacy: null },
  { key: 'hr',          label: 'HR',                        hint: 'Employees, leave, attendance, training', legacy: 'hr.manage' },
  { key: 'accounting',  label: 'Finance & accounting',      hint: 'Expenses, invoices, capital, budgets',  legacy: 'accounting.manage' },
];

/** Single keys that are not create/edit/delete. */
export const SPECIAL_RIGHTS = [
  { key: 'procurement.approve', label: 'Approve purchase orders' },
  { key: 'hr.payroll',          label: 'Run payroll' },
];

export const rightKey = (area: Area, right: Right) => `${area}.${right}`;
export const ALL_RIGHT_KEYS = AREAS.flatMap(a => RIGHTS.map(r => rightKey(a.key, r)));

/** Does a custom role's key list give `right` in `area`? */
export function holdsRight(perms: string[], area: Area, right: Right): boolean {
  if (perms.includes(rightKey(area, right))) return true;
  if (perms.includes(RIGHTS_V1)) return false;
  const legacy = AREAS.find(a => a.key === area)?.legacy;
  return legacy ? perms.includes(legacy) : true;
}

/** A stored role → the right keys the builder shows ticked (old manage keys tick all three). */
export function rightsForBuilder(perms: string[]): string[] {
  const ticked = AREAS.flatMap(a => RIGHTS.filter(r => {
    if (perms.includes(RIGHTS_V1)) return perms.includes(rightKey(a.key, r));
    return !!a.legacy && perms.includes(a.legacy);
  }).map(r => rightKey(a.key, r)));
  return [...ticked, ...SPECIAL_RIGHTS.map(s => s.key).filter(k => perms.includes(k))];
}

/**
 * What a saved role carries for its rights: the ticked keys, the v1 marker,
 * and each area's old manage key when any of its rights is ticked, so code that
 * still reads "crm.manage" sees a role that can change customers.
 */
export function storedRights(ticked: string[]): string[] {
  const manage = AREAS.filter(a => a.legacy && RIGHTS.some(r => ticked.includes(rightKey(a.key, r)))).map(a => a.legacy as string);
  return [RIGHTS_V1, ...ticked, ...manage];
}

type UserLike = { role: string; permissions?: string[] } | null | undefined;

/**
 * Should this user see a create/edit/delete button?
 * - The owner (and platform admin) always.
 * - A custom role by its rights.
 * - A built-in staff role by `builtIn`: the built-in roles the server lets do
 *   it. Left out, built-in roles may create and edit and may not delete.
 */
export function canDo(user: UserLike, area: Area, right: Right, builtIn?: string[]): boolean {
  if (!user) return false;
  if (user.role === 'business_owner' || user.role === 'platform_admin') return true;
  if (user.role === 'custom') return holdsRight(user.permissions || [], area, right);
  if (builtIn) return builtIn.includes(user.role);
  return right !== 'delete';
}
