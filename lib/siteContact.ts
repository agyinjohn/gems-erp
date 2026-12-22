'use client';
import { useEffect, useState } from 'react';
import { publicApi as api } from '@/lib/api';

/**
 * Where the public website tells people to reach us. It follows the support
 * email and support phone the platform admin sets in Platform → Settings.
 *
 * Until the answer arrives (or if the server cannot be reached) the pages show
 * the long-standing company contacts, so nothing on the page is ever blank.
 */
export interface SiteContact {
  platformName: string;
  email: string;
  /** Full international form, e.g. +233241550366; null when the admin has set none. */
  phone: string | null;
  /** For people to read, e.g. +233 241 550 366. */
  phoneDisplay: string;
  /** Digits only, for wa.me links. */
  whatsapp: string;
  loaded: boolean;
}

const FALLBACK = { platform_name: 'GEMS', email: 'gthinkcompanylimited@gmail.com', phone: '+233241550366' };

/** +233241550366 → +233 241 550 366; other countries are grouped in threes after the code. */
export function formatPhone(phone: string | null): string {
  if (!phone) return '';
  const d = phone.replace(/\D/g, '');
  const code = d.startsWith('233') ? '233' : d.slice(0, Math.max(1, d.length - 9));
  const rest = d.slice(code.length).replace(/(\d{3})(?=\d)/g, '$1 ');
  return `+${code} ${rest}`.trim();
}

function shape(raw: { platform_name?: string; email?: string; phone?: string | null }, loaded: boolean): SiteContact {
  const phone = raw.phone || null;
  return {
    platformName: raw.platform_name || 'GEMS',
    email: raw.email || FALLBACK.email,
    phone,
    phoneDisplay: formatPhone(phone),
    whatsapp: phone ? phone.replace(/\D/g, '') : '',
    loaded,
  };
}

let cached: SiteContact | null = null;
let pending: Promise<SiteContact> | null = null;

function load(): Promise<SiteContact> {
  if (cached) return Promise.resolve(cached);
  pending ??= api.get('/site/contact-info')
    .then((r) => (cached = shape(r.data?.data || {}, true)))
    .catch(() => shape(FALLBACK, true))
    .finally(() => { pending = null; });
  return pending;
}

export function useSiteContact(): SiteContact {
  const [contact, setContact] = useState<SiteContact>(() => cached || shape(FALLBACK, false));
  useEffect(() => {
    let live = true;
    load().then((c) => { if (live) setContact(c); });
    return () => { live = false; };
  }, []);
  return contact;
}

export interface SiteMessage {
  name: string;
  email?: string;
  phone?: string;
  subject?: string;
  message: string;
  channel: 'email' | 'sms';
  /** Left empty by people; bots fill it. */
  website?: string;
}

/** Sends a website message to the support email or phone. Resolves to the error text, or null when sent. */
export async function sendSiteMessage(msg: SiteMessage): Promise<string | null> {
  try {
    await api.post('/site/contact', msg);
    return null;
  } catch (e: unknown) {
    return (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Your message could not be sent just now. Please try again, or call or WhatsApp us.';
  }
}
