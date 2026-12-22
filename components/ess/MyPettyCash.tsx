'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wallet } from 'lucide-react';
import api from '@/lib/api';

interface Box { id: string; name: string; balance: number; low: boolean }

/** For whoever keeps a petty cash box: what it holds, and the way to it. */
export default function MyPettyCash() {
  const [boxes, setBoxes] = useState<Box[]>([]);
  useEffect(() => {
    let live = true;
    api.get('/petty-cash').then(r => { if (live) setBoxes(r.data.data.boxes || []); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!boxes.length) return null;
  return (
    <div className="mb-6 space-y-2">
      {boxes.map(b => (
        <Link key={b.id} href={`/petty-cash?box=${b.id}`} className="flex items-center gap-3 bg-white border border-gray-200 rounded-xl px-4 py-3 hover:border-[#0D3B6E]/40">
          <Wallet className="w-5 h-5 text-[#0D3B6E]" />
          <span className="flex-1 text-sm"><span className="font-medium text-gray-900">{b.name}</span> is in your care</span>
          <span className={`text-sm font-semibold tabular-nums ${b.low ? 'text-red-700' : 'text-gray-900'}`}>GH₵ {b.balance.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </Link>
      ))}
    </div>
  );
}
