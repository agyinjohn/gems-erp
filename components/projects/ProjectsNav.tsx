'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Briefcase, HeartPulse, CalendarRange, LayoutTemplate } from 'lucide-react';

/** The views across all projects: the list, their health, who is busy when, templates. */
export default function ProjectsNav({ canManage }: { canManage: boolean }) {
  const path = usePathname();
  const items = [
    { href: '/projects', label: 'All projects', icon: Briefcase, show: true },
    { href: '/projects/portfolio', label: 'Health', icon: HeartPulse, show: true },
    { href: '/projects/workload', label: 'Workload', icon: CalendarRange, show: true },
    { href: '/projects/templates', label: 'Templates', icon: LayoutTemplate, show: canManage },
  ].filter(i => i.show);
  return (
    <nav aria-label="Projects views" className="flex flex-wrap gap-1 border-b border-gray-200">
      {items.map(({ href, label, icon: Icon }) => {
        const on = path === href;
        return (
          <Link key={href} href={href} aria-current={on ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              on ? 'border-[#0D3B6E] text-[#0D3B6E]' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
            <Icon className="w-4 h-4" aria-hidden /> {label}
          </Link>
        );
      })}
    </nav>
  );
}
