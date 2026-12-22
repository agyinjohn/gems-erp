'use client';
import { useState } from 'react';
import type { Burndown } from '@/components/projects/types';

const W = 640; const H = 220;
const PAD = { l: 36, r: 16, t: 14, b: 28 };
const ACTUAL = '#257de0';
const IDEAL = '#9ca3af';

const dayLabel = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmt = (n: number) => String(Math.round(n * 10) / 10);

/**
 * Points left each day against the straight line to nothing. One axis, two
 * lines: the ideal dashed and grey, what is really left solid. Hovering a day
 * shows both; the same figures are in a table for screen readers.
 */
export default function BurndownChart({ data, title }: { data: Burndown; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = data.days;
  const top = Math.max(1, data.committed, data.scope, ...days.map(d => d.remaining ?? 0));
  const iw = W - PAD.l - PAD.r; const ih = H - PAD.t - PAD.b;
  // Position 0 is the start of the sprint; position i + 1 is the end of day i.
  const n = days.length;
  const x = (pos: number) => PAD.l + (pos * iw) / Math.max(n, 1);
  const idealAt = (pos: number) => data.committed * (1 - pos / Math.max(n, 1));
  const y = (v: number) => PAD.t + ih - (v / top) * ih;
  const ticks = [0, top / 2, top].map(v => Math.round(v));
  const started = days.some(d => d.remaining != null);
  const actual = started
    ? [[x(0), y(data.committed)] as const, ...days.map((d, i) => (d.remaining == null ? null : [x(i + 1), y(d.remaining)] as const)).filter((p): p is readonly [number, number] => !!p)]
    : [];
  const step = Math.max(1, Math.ceil(n / 7));
  const last = [...days].reverse().find(d => d.remaining != null);
  const slotW = iw / Math.max(n, 1);

  if (data.committed === 0 && data.scope === 0) {
    return <p className="text-sm text-gray-500">No points in this sprint yet, so there is no line to draw. Give the work points to see it burn down.</p>;
  }

  return (
    <figure className="m-0 max-w-3xl">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 mb-1" aria-hidden>
        <span className="inline-flex items-center gap-1.5"><span className="w-4 h-0.5 rounded" style={{ background: ACTUAL }} /> Points left</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed" style={{ borderColor: IDEAL }} /> Ideal</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`${title}: ${last ? `${fmt(last.remaining as number)} of ${fmt(data.committed)} points left` : `${fmt(data.committed)} points planned`}`}
          onMouseLeave={() => setHover(null)}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#f1f5f9" />
              <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6b7280">{t}</text>
            </g>
          ))}
          {days.map((d, i) => (i % step === 0) && (
            <text key={d.day} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : 'middle'} fontSize="11" fill="#6b7280">{dayLabel(d.day)}</text>
          ))}
          <text x={x(n)} y={H - 8} textAnchor="end" fontSize="11" fill="#6b7280">End</text>
          <line x1={x(0)} x2={x(n)} y1={y(data.committed)} y2={y(0)} stroke={IDEAL} strokeWidth="2" strokeDasharray="5 4" />
          {actual.length > 0 && (
            <polyline fill="none" stroke={ACTUAL} strokeWidth="2" strokeLinejoin="round" points={actual.map(p => p.join(',')).join(' ')} />
          )}
          {actual.length > 0 && <circle cx={actual[actual.length - 1][0]} cy={actual[actual.length - 1][1]} r="4" fill={ACTUAL} stroke="#fff" strokeWidth="2" />}
          {hover != null && (
            <g>
              <line x1={x(hover + 1)} x2={x(hover + 1)} y1={PAD.t} y2={PAD.t + ih} stroke="#cbd5e1" />
              {days[hover].remaining != null && <circle cx={x(hover + 1)} cy={y(days[hover].remaining as number)} r="4" fill={ACTUAL} stroke="#fff" strokeWidth="2" />}
            </g>
          )}
          {days.map((d, i) => (
            <rect key={d.day} x={x(i + 1) - slotW / 2} y={PAD.t} width={slotW} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
        {hover != null && (
          <div className="absolute pointer-events-none bg-white ring-1 ring-gray-200 shadow-sm rounded-lg px-2.5 py-1.5 text-xs"
            style={{ left: `${(x(hover + 1) / W) * 100}%`, top: 0, transform: `translateX(${hover > n / 2 ? '-105%' : '5%'})` }}>
            <p className="font-semibold text-gray-800">End of {dayLabel(days[hover].day)}</p>
            <p className="text-gray-600">Left: {days[hover].remaining == null ? '—' : fmt(days[hover].remaining as number)}</p>
            <p className="text-gray-500">Ideal: {fmt(idealAt(hover + 1))}</p>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Points left</th><th scope="col">Ideal</th></tr></thead>
        <tbody>{days.map((d, i) => <tr key={d.day}><th scope="row">End of {dayLabel(d.day)}</th><td>{d.remaining == null ? 'not yet' : fmt(d.remaining)}</td><td>{fmt(idealAt(i + 1))}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
