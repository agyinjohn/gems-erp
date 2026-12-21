'use client';
import type { ReactNode } from 'react';
import { useSiteContact } from '@/lib/siteContact';

/**
 * Links to the support email and phone the platform admin set, for pages that
 * are otherwise static. Children (an icon, say) come before the address or
 * number; `label` shows instead of it. A phone link renders nothing when no
 * support phone is set.
 */

export function SupportEmailLink({ subject, className, label, children }: { subject?: string; className?: string; label?: ReactNode; children?: ReactNode }) {
  const { email } = useSiteContact();
  const href = `mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
  return <a href={href} className={className}>{children}{label ?? email}</a>;
}

export function SupportPhoneLink({ className, label, children }: { className?: string; label?: ReactNode; children?: ReactNode }) {
  const { phone, phoneDisplay } = useSiteContact();
  if (!phone) return null;
  return <a href={`tel:${phone}`} className={className}>{children}{label ?? phoneDisplay}</a>;
}

/** Just the support email as text. */
export function SupportEmailText() {
  return <>{useSiteContact().email}</>;
}
