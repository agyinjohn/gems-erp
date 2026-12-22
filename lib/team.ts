'use client';
import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';

export const ROLE_LABELS: Record<string, string> = {
  business_owner: 'Owner',
  branch_manager: 'Branch managers',
  sales_staff: 'Sales staff',
  warehouse_staff: 'Warehouse staff',
  accountant: 'Accountants',
  hr_manager: 'HR',
  procurement_officer: 'Procurement',
  employee: 'Employees',
  custom: 'Custom roles',
};
export const roleName = (r: string) => ({
  business_owner: 'Owner', branch_manager: 'Branch manager', sales_staff: 'Sales staff', warehouse_staff: 'Warehouse staff',
  accountant: 'Accountant', hr_manager: 'HR manager', procurement_officer: 'Procurement officer', employee: 'Employee', custom: 'Staff',
}[r] || r);

export const NOTICE_POSTERS = ['business_owner', 'hr_manager', 'branch_manager'];

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, '') || 'http://localhost:5000';

/**
 * Listens for live events on the signed-in person's own room. The server puts
 * every socket in that room on connect, so nothing needs rejoining after a
 * drop; `onReconnect` lets the caller fetch anything sent while it was away.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each event carries its own payload shape
export function useLiveEvents(handlers: Record<string, (payload: any) => void>, onReconnect?: () => void) {
  const ref = useRef(handlers);
  const again = useRef(onReconnect);
  useEffect(() => { ref.current = handlers; again.current = onReconnect; });
  useEffect(() => {
    const token = localStorage.getItem('gems_token');
    if (!token) return;
    const socket: Socket = io(SOCKET_URL, { transports: ['websocket', 'polling'], auth: { token } });
    let connectedBefore = false;
    socket.on('connect', () => { if (connectedBefore) again.current?.(); connectedBefore = true; });
    const events = Object.keys(ref.current);
    for (const e of events) socket.on(e, (p: unknown) => ref.current[e]?.(p));
    return () => { socket.disconnect(); };
  }, []);
}

export const errorText = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/** "14:05" today, "Mon 14:05" this week, else "3 Dec". */
export function chatTime(iso: string) {
  const d = new Date(iso); const now = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  if (now.getTime() - d.getTime() < 6 * 86400000) return `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}
