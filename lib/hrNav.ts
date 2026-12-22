import { Users, Clock, Umbrella, Banknote, Wallet, Star, SlidersHorizontal, Briefcase, ListChecks, Scale, GraduationCap, CalendarRange } from 'lucide-react';
import type { ComponentType } from 'react';

export type HrSectionSlug = 'employees' | 'attendance' | 'leave' | 'payroll' | 'loans' | 'appraisals'
  | 'recruitment' | 'onboarding' | 'conduct' | 'training' | 'rota' | 'settings';

/** Sections drawn by their own components rather than the main HR workspace. */
export const PEOPLE_SECTIONS: HrSectionSlug[] = ['recruitment', 'onboarding', 'conduct', 'training', 'rota'];
export const HR_ROLES = ['business_owner', 'hr_manager'];

export interface HrNavItem {
  slug: HrSectionSlug;
  label: string;
  title: string;
  subtitle: string;
  icon: ComponentType<{ className?: string }>;
  /** Who may open it, when more than HR. */
  roles?: string[];
}

export const HR_SECTIONS: HrNavItem[] = [
  {
    slug: 'employees',
    label: 'Employees',
    title: 'Employees',
    subtitle: 'Staff records, documents and employment details',
    icon: Users,
  },
  {
    slug: 'attendance',
    label: 'Attendance',
    title: 'Attendance',
    subtitle: 'Daily attendance and bulk marking',
    icon: Clock,
  },
  {
    slug: 'leave',
    label: 'Leave',
    title: 'Leave Requests',
    subtitle: 'Apply for leave and approve requests',
    icon: Umbrella,
  },
  {
    slug: 'payroll',
    label: 'Payroll',
    title: 'Payroll',
    subtitle: 'Run payroll with PAYE and SSNIT',
    icon: Banknote,
  },
  {
    slug: 'loans',
    label: 'Loans',
    title: 'Loans & Advances',
    subtitle: 'Staff loans and salary advances, repaid automatically through payroll',
    icon: Wallet,
  },
  {
    slug: 'appraisals',
    label: 'Appraisals',
    title: 'Performance Appraisals',
    subtitle: 'Rate employees each period and share feedback',
    icon: Star,
  },
  {
    slug: 'recruitment',
    label: 'Recruitment',
    title: 'Recruitment',
    subtitle: 'Job openings, applicants and your careers page',
    icon: Briefcase,
  },
  {
    slug: 'onboarding',
    label: 'Joiners & leavers',
    title: 'Joiners & leavers',
    subtitle: 'Checklists for people starting and leaving',
    icon: ListChecks,
  },
  {
    slug: 'conduct',
    label: 'Conduct',
    title: 'Conduct',
    subtitle: 'Warnings, file notes and commendations',
    icon: Scale,
  },
  {
    slug: 'training',
    label: 'Training',
    title: 'Training & certificates',
    subtitle: 'Courses, certificates and licences, and when they expire',
    icon: GraduationCap,
  },
  {
    slug: 'rota',
    label: 'Rota',
    title: 'Shift rota',
    subtitle: 'Plan the week, then send everyone their shifts',
    icon: CalendarRange,
    roles: ['business_owner', 'hr_manager', 'branch_manager'],
  },
  // Last, and deliberately its own place. Rules you set once and rarely revisit
  // do not belong on the page you use every week to get people paid.
  {
    slug: 'settings',
    label: 'Settings',
    title: 'HR Settings',
    subtitle: 'Statutory deductions and the working day',
    icon: SlidersHorizontal,
  },
];

const SLUG_SET = new Set(HR_SECTIONS.map((s) => s.slug));

export function isHrSection(slug: string): slug is HrSectionSlug {
  return SLUG_SET.has(slug as HrSectionSlug);
}

export function getHrSection(pathname: string): HrNavItem {
  const parts = pathname.split('/').filter(Boolean);
  const slug = parts[1] || 'employees';
  return HR_SECTIONS.find((s) => s.slug === slug) || HR_SECTIONS[0];
}

export function hrHref(slug: HrSectionSlug) {
  return `/hr/${slug}`;
}
