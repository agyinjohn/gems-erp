'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, Copy, Check, Download, Printer, ExternalLink } from 'lucide-react';
import { Modal, toast } from '@/components/ui';

/** Text going into the printed poster's HTML. */
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/**
 * The public services page, ready to hand out: its link, a QR code for the
 * counter, and a poster to print. Clients scan it, pick what they need and
 * send their files, with no account.
 */
export default function ShareServicesPage({ slug, businessName }: { slug?: string; businessName?: string }) {
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const url = slug && typeof window !== 'undefined' ? `${window.location.origin}/services/${slug}` : '';

  useEffect(() => {
    if (!open || !url) return;
    QRCode.toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0D3B6E', light: '#ffffff' } })
      .then(setQr)
      .catch(() => toast.error('Could not make the QR code.'));
  }, [open, url]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { toast.error('Could not copy. Select the link and copy it.'); }
  };

  const download = () => {
    const a = document.createElement('a');
    a.download = `${slug}-services-qr.png`;
    a.href = qr;
    a.click();
  };

  const printPoster = () => {
    const win = window.open('', '_blank');
    if (!win) { toast.error('Allow pop-ups to print the poster.'); return; }
    const name = esc(businessName || 'Our services');
    win.document.write(`<!doctype html><html><head><title>${name} - scan to request a service</title>
<style>
  @page { size: A5; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, Arial, sans-serif; color: #0f172a; }
  .sheet { width: 148mm; height: 210mm; padding: 14mm 12mm; display: flex; flex-direction: column; align-items: center; text-align: center; }
  .name { font-size: 20pt; font-weight: 700; color: #0D3B6E; }
  h1 { font-size: 26pt; line-height: 1.15; margin: 8mm 0 3mm; }
  .sub { font-size: 11pt; color: #475569; margin: 0 0 7mm; }
  .qr { width: 80mm; height: 80mm; padding: 4mm; border: 1.5mm solid #0D3B6E; border-radius: 5mm; }
  .qr img { width: 100%; height: 100%; }
  ol { text-align: left; font-size: 11pt; color: #334155; margin: 8mm 0 0; padding-left: 6mm; line-height: 1.7; }
  .url { margin-top: auto; font-size: 9.5pt; color: #64748b; word-break: break-all; }
</style></head><body><div class="sheet">
  <div class="name">${name}</div>
  <h1>Scan to request<br/>a service</h1>
  <p class="sub">Send us your work from your phone. No account needed.</p>
  <div class="qr"><img src="${qr}" alt=""/></div>
  <ol><li>Scan the code with your phone camera</li><li>Choose what you need and attach your files</li><li>Get your price and track the work</li></ol>
  <div class="url">${esc(url)}</div>
</div><script>window.onload=()=>{window.print();}<\/script></body></html>`);
    win.document.close();
  };

  if (!slug) return null;

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        <QrCode className="w-4 h-4" aria-hidden /> Share services page
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Your services page">
        <p className="text-sm text-gray-600">
          Clients open this page to see your services, choose what they need and send their files. Put the QR code on your counter, receipts or flyers.
        </p>
        <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
          <div className="flex h-44 w-44 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr ? <img src={qr} alt="QR code for your services page" className="h-full w-full" /> : <QrCode className="h-10 w-10 text-gray-300" aria-hidden />}
          </div>
          <div className="w-full min-w-0 space-y-2">
            <label htmlFor="svc-link" className="block text-sm font-medium text-gray-700">Link</label>
            <input id="svc-link" readOnly value={url} onFocus={e => e.target.select()} className="form-input w-full text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-secondary justify-center" onClick={copy}>
                {copied ? <><Check className="w-4 h-4 text-green-600" aria-hidden /> Copied</> : <><Copy className="w-4 h-4" aria-hidden /> Copy link</>}
              </button>
              <a href={url} target="_blank" rel="noreferrer" className="btn-secondary justify-center">
                <ExternalLink className="w-4 h-4" aria-hidden /> Open page
              </a>
              <button type="button" className="btn-secondary justify-center" onClick={download} disabled={!qr}>
                <Download className="w-4 h-4" aria-hidden /> Download QR
              </button>
              <button type="button" className="btn-primary justify-center" onClick={printPoster} disabled={!qr}>
                <Printer className="w-4 h-4" aria-hidden /> Print poster
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
