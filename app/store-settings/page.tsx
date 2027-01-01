'use client';
import { useEffect, useRef, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Spinner, toast, Modal, ConfirmDialog } from '@/components/ui';
import RowActions from '@/components/ui/RowActions';
import { ExternalLink, Save, Store, Truck, Megaphone, Tag, Plus, Trash2, Wallet, Star, QrCode, Download, Printer, Zap, ToggleLeft, ToggleRight, Palette, Image } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import api from '@/lib/api';
import QRCode from 'qrcode';
import {
  DEFAULT_HERO_MESSAGE,
  DEFAULT_STOREFRONT_SETTINGS,
  fetchMerchantStoreSettings,
  saveMerchantStoreSettings,
  type StorefrontSettings,
} from '@/lib/storefrontSettings';
import { formatGhs } from '@/components/store/theme';
import StoreImageField from '@/components/store/StoreImageField';

/**
 * A few colours that are safe to land on.
 *
 * Not a palette to obey — the picker takes anything — but somewhere to start
 * for a shop owner who knows they want green and does not want to choose
 * between four thousand of them.
 */
const BRAND_SWATCHES = ['#0d3b6e', '#0f766e', '#b45309', '#9d174d', '#4c1d95', '#166534'];

const MOMO_NETWORKS = [
  { label: 'MTN Mobile Money', code: 'MTN' },
  { label: 'Vodafone Cash', code: 'VOD' },
  { label: 'AirtelTigo Money', code: 'ATL' },
];

interface PayoutMethod {
  id: string;
  type: 'mobile_money' | 'bank';
  label: string;
  account_number: string;
  account_name: string;
  bank_code: string;
  is_default: boolean;
}

export default function StoreSettingsPage() {
  const { tenant } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<StorefrontSettings>({ ...DEFAULT_STOREFRONT_SETTINGS });
  const [coupons, setCoupons] = useState<any[]>([]);
  const [couponForm, setCouponForm] = useState({ code: '', discount_type: 'percent', discount_value: '10', min_order_amount: '0', max_uses: '0' });
  type CouponEdit = { id: string; code: string; discount_type: string; discount_value: string; min_order_amount: string; max_uses: string; expires_at: string; is_active: boolean };
  const [couponEdit, setCouponEdit] = useState<CouponEdit | null>(null);
  const [couponRemoving, setCouponRemoving] = useState<{ id: string; code: string } | null>(null);
  const [promotions, setPromotions] = useState<any[]>([]);
  const [promoForm, setPromoForm] = useState({ name: '', discount_type: 'percent', discount_value: '10', applies_to: 'all', ends_at: '' });
  const [promoProducts, setPromoProducts] = useState<any[]>([]);
  const [promoCategories, setPromoCategories] = useState<any[]>([]);
  const [selectedPromoProductIds, setSelectedPromoProductIds] = useState<string[]>([]);
  const [selectedPromoCategoryIds, setSelectedPromoCategoryIds] = useState<string[]>([]);
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>([]);
  const [payoutForm, setPayoutForm] = useState({ type: 'mobile_money', account_number: '', account_name: '', bank_code: 'MTN' });
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [banners, setBanners] = useState<any[]>([]);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerForm, setBannerForm] = useState({ title: '', link_url: '', position: '8' });
  const bannerFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchMerchantStoreSettings()
      .then(setForm)
      .finally(() => setLoading(false));
    api.get('/coupons').then(r => setCoupons(r.data.data || [])).catch(() => {});
    api.get('/promotions').then(r => setPromotions(r.data.data || [])).catch(() => {});
    api.get('/products').then(r => setPromoProducts(r.data.data || [])).catch(() => {});
    api.get('/categories').then(r => setPromoCategories(r.data.data || [])).catch(() => {});
    api.get('/payout-methods').then(r => setPayoutMethods(r.data.data || [])).catch(() => {});
    api.get('/banners').then(r => setBanners(r.data.data || [])).catch(() => {});
  }, []);

  const set = <K extends keyof StorefrontSettings>(key: K, value: StorefrontSettings[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const saved = await saveMerchantStoreSettings(form);
      setForm(saved);
      toast.success('Store settings saved');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const createPromotion = async () => {
    if (!promoForm.name.trim() || !promoForm.discount_value) { toast.error('Name and discount value required'); return; }
    try {
      const r = await api.post('/promotions', {
        ...promoForm,
        discount_value: parseFloat(promoForm.discount_value),
        product_ids: promoForm.applies_to === 'products' ? selectedPromoProductIds : [],
        category_ids: promoForm.applies_to === 'category' ? selectedPromoCategoryIds : [],
        ends_at: promoForm.ends_at || null,
      });
      setPromotions(prev => [r.data.data, ...prev]);
      setPromoForm({ name: '', discount_type: 'percent', discount_value: '10', applies_to: 'all', ends_at: '' });
      setSelectedPromoProductIds([]);
      setSelectedPromoCategoryIds([]);
      toast.success('Promotion created');
    } catch (e: any) { toast.error(e.response?.data?.message || 'Could not create promotion'); }
  };

  const togglePromotion = async (id: string, is_active: boolean) => {
    try {
      await api.patch(`/promotions/${id}`, { is_active });
      setPromotions(prev => prev.map(p => (p.id || p._id) === id ? { ...p, is_active } : p));
    } catch { toast.error('Could not update promotion'); }
  };

  const deletePromotion = async (id: string) => {
    try {
      await api.delete(`/promotions/${id}`);
      setPromotions(prev => prev.filter(p => (p.id || p._id) !== id));
      toast.success('Promotion deleted');
    } catch { toast.error('Could not delete promotion'); }
  };

  const createCoupon = async () => {
    if (!couponForm.code.trim()) { toast.error('Coupon code required'); return; }
    try {
      const r = await api.post('/coupons', {
        ...couponForm,
        discount_value: parseFloat(couponForm.discount_value),
        min_order_amount: parseFloat(couponForm.min_order_amount) || 0,
        max_uses: parseInt(couponForm.max_uses, 10) || 0,
      });
      setCoupons(prev => [r.data.data, ...prev]);
      setCouponForm({ code: '', discount_type: 'percent', discount_value: '10', min_order_amount: '0', max_uses: '0' });
      toast.success('Coupon created');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not create coupon');
    }
  };

  const saveCoupon = async (changes?: Partial<CouponEdit> & { id: string }) => {
    const c = changes || couponEdit;
    if (!c) return;
    try {
      const body = changes ? { is_active: changes.is_active } : {
        code: couponEdit!.code, discount_type: couponEdit!.discount_type, discount_value: parseFloat(couponEdit!.discount_value),
        min_order_amount: parseFloat(couponEdit!.min_order_amount) || 0, max_uses: parseInt(couponEdit!.max_uses, 10) || 0,
        expires_at: couponEdit!.expires_at || null, is_active: couponEdit!.is_active,
      };
      const r = await api.put(`/coupons/${c.id}`, body);
      setCoupons(prev => prev.map(x => (x.id || x._id) === c.id ? r.data.data : x));
      if (!changes) setCouponEdit(null);
      toast.success(changes ? (changes.is_active ? 'Coupon switched on' : 'Coupon switched off') : 'Coupon updated');
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not update coupon');
    }
  };

  const deleteCoupon = async (id: string) => {
    try {
      await api.delete(`/coupons/${id}`);
      setCoupons(prev => prev.filter(c => (c.id || c._id) !== id));
      toast.success('Coupon deleted');
    } catch {
      toast.error('Could not delete coupon');
    }
  };

  const addPayoutMethod = async () => {
    if (!payoutForm.account_number.trim() || !payoutForm.account_name.trim()) {
      toast.error('Account number and name are required');
      return;
    }
    setPayoutSaving(true);
    try {
      const r = await api.post('/payout-methods', payoutForm);
      setPayoutMethods(prev => [...prev, r.data.data]);
      setPayoutForm({ type: 'mobile_money', account_number: '', account_name: '', bank_code: 'MTN' });
      toast.success('Payout method added');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not add payout method');
    } finally {
      setPayoutSaving(false);
    }
  };

  const setDefaultPayout = async (id: string) => {
    try {
      await api.patch(`/payout-methods/${id}/default`);
      setPayoutMethods(prev => prev.map(m => ({ ...m, is_default: m.id === id })));
    } catch {
      toast.error('Could not update default');
    }
  };

  const deletePayoutMethod = async (id: string) => {
    try {
      await api.delete(`/payout-methods/${id}`);
      setPayoutMethods(prev => prev.filter(m => m.id !== id));
      toast.success('Payout method removed');
    } catch {
      toast.error('Could not remove payout method');
    }
  };

  const uploadBanner = async (file: File) => {
    setBannerUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('title', bannerForm.title);
      fd.append('link_url', bannerForm.link_url);
      fd.append('position', bannerForm.position);
      const r = await api.post('/banners', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setBanners(prev => [r.data.data, ...prev]);
      setBannerForm({ title: '', link_url: '', position: '8' });
      toast.success('Banner added');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Could not upload banner');
    } finally {
      setBannerUploading(false);
    }
  };

  const toggleBanner = async (id: string, is_active: boolean) => {
    try {
      await api.patch(`/banners/${id}`, { is_active });
      setBanners(prev => prev.map(b => (b.id || b._id) === id ? { ...b, is_active } : b));
    } catch { toast.error('Could not update banner'); }
  };

  const deleteBanner = async (id: string) => {
    try {
      await api.delete(`/banners/${id}`);
      setBanners(prev => prev.filter(b => (b.id || b._id) !== id));
      toast.success('Banner deleted');
    } catch { toast.error('Could not delete banner'); }
  };

  const storeUrl = tenant?.slug ? `/store/${tenant.slug}` : null;
  const previewSubtotal = 450;
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (loading || !tenant?.slug || !qrCanvasRef.current) return;
    const url = `${window.location.origin}/store/${tenant.slug}`;
    QRCode.toCanvas(qrCanvasRef.current, url, {
      width: 220,
      margin: 2,
      color: { dark: '#0D3B6E', light: '#ffffff' },
    }).catch(() => {});
  }, [loading, tenant?.slug]);

  const fullStoreUrl = storeUrl ? `${typeof window !== 'undefined' ? window.location.origin : ''}${storeUrl}` : null;

  const downloadQr = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${tenant?.slug || 'store'}-qr.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const printQr = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;
    const img = canvas.toDataURL('image/png');
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`
      <html><head><title>${tenant?.business_name || 'Store'} QR Code</title>
      <style>body{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;font-family:sans-serif;}
      img{width:260px;height:260px;} p{margin-top:12px;font-size:14px;color:#0D3B6E;font-weight:600;}
      small{color:#666;font-size:11px;margin-top:4px;}</style></head>
      <body><img src="${img}"/>
      <p>${tenant?.business_name || 'Our Store'}</p>
      <small>Scan to shop online</small>
      <script>window.onload=()=>{window.print();window.close();}<\/script>
      </body></html>`);
    win.document.close();
  };

  return (
    <AppLayout
      title="Online Store"
      subtitle="Configure your public storefront — delivery, announcements, and store link"
      allowedRoles={['business_owner', 'branch_manager']}
    >
      {loading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            {/* Store link */}
            <div className="card">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-[#0D3B6E]/10 flex items-center justify-center">
                  <Store className="w-5 h-5 text-[#0D3B6E]" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Storefront URL</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Share this link with customers</p>
                </div>
              </div>
              {storeUrl ? (
                <div className="flex flex-col sm:flex-row gap-2">
                  <code className="flex-1 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-800 truncate">
                    {typeof window !== 'undefined' ? `${window.location.origin}${storeUrl}` : storeUrl}
                  </code>
                  <a href={storeUrl} target="_blank" rel="noreferrer" className="btn-secondary justify-center">
                    <ExternalLink className="w-4 h-4" /> Preview
                  </a>
                </div>
              ) : (
                <p className="text-sm text-gray-500">Store link unavailable — check tenant configuration.</p>
              )}
            </div>

            {/* QR Code */}
            <div className="card">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-[#0D3B6E]/10 flex items-center justify-center">
                  <QrCode className="w-5 h-5 text-[#0D3B6E]" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Store QR Code</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Print or share — customers scan to open your store</p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="p-3 bg-white border border-gray-200 rounded-2xl shadow-sm">
                  <canvas ref={qrCanvasRef} />
                </div>
                <div className="space-y-3 flex-1">
                  <p className="text-sm text-gray-600">Place this QR code on receipts, flyers, packaging, or your shop window so customers can instantly open your online store.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={downloadQr} className="btn-primary">
                      <Download className="w-4 h-4" /> Download PNG
                    </button>
                    <button type="button" onClick={printQr} className="btn-secondary">
                      <Printer className="w-4 h-4" /> Print
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Delivery */}
            <div className="card">
              <div className="flex items-start gap-3 mb-5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center">
                  <Truck className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Delivery</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Shown at checkout and on product pages</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="form-label">Standard delivery fee (GH₵)</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="form-input"
                    value={form.delivery_fee}
                    onChange={e => set('delivery_fee', Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <div>
                  <label className="form-label">Free delivery over (GH₵)</label>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    className="form-input"
                    value={form.free_delivery_threshold}
                    onChange={e => set('free_delivery_threshold', Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="form-label">Minimum order amount (GH₵)</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="form-input"
                    value={form.min_order_amount ?? 0}
                    onChange={e => set('min_order_amount', Math.max(0, Number(e.target.value) || 0))}
                  />
                  <p className="form-hint">Set to 0 for no minimum</p>
                </div>
                <div>
                  <label className="form-label">Tax rate (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    className="form-input"
                    value={form.tax_rate ?? 0}
                    onChange={e => set('tax_rate', Math.max(0, Number(e.target.value) || 0))}
                  />
                  <p className="form-hint">Applied to POS and storefront orders. Set to 0 to disable.</p>
                </div>
                <div>
                  <label className="form-label">Tax label</label>
                  <input
                    className="form-input"
                    placeholder="e.g. VAT, NHIL, Tax"
                    value={form.tax_name ?? ''}
                    onChange={e => set('tax_name', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Custom domain */}
            <div className="card">
              <h2 className="font-bold text-gray-900 mb-2">Custom domain</h2>
              <p className="text-sm text-gray-500 mb-3">Point your domain (e.g. shop.yourbrand.com) to this app. Visitors at that domain see your storefront.</p>
              <input
                className="form-input font-mono text-sm"
                placeholder="shop.yourbrand.com"
                value={form.custom_domain || ''}
                onChange={e => set('custom_domain', e.target.value.toLowerCase().trim())}
              />
              <p className="text-xs text-gray-400 mt-2">
                DNS: CNAME to your GEMS host. API resolve: <code className="bg-gray-100 px-1 rounded">/api/storefront/resolve-domain?host=…</code>
              </p>
            </div>

            {/* How the shop looks. One colour, one picture, one line — the
                three things that stop every GEMS storefront looking like the
                same storefront, and few enough that none of them can be got
                badly wrong. */}
            <div className="card">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{ background: `${form.brand_color || '#0d3b6e'}1a` }}>
                  <Palette className="w-5 h-5" style={{ color: form.brand_color || '#0d3b6e' }} />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Look of your store</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Your colour, your banner, your words</p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="form-label">Brand colour</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="color"
                      className="w-11 h-11 rounded-lg border border-gray-200 cursor-pointer bg-white p-1"
                      value={form.brand_color || '#0d3b6e'}
                      onChange={e => set('brand_color', e.target.value)}
                      aria-label="Pick your brand colour"
                    />
                    <input
                      className="form-input font-mono text-sm w-32"
                      placeholder="#0d3b6e"
                      value={form.brand_color || ''}
                      onChange={e => set('brand_color', e.target.value.trim().toLowerCase())}
                    />
                    {BRAND_SWATCHES.map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => set('brand_color', c)}
                        aria-label={`Use ${c}`}
                        className={`w-7 h-7 rounded-full ring-2 transition-transform hover:scale-110 ${
                          (form.brand_color || '').toLowerCase() === c ? 'ring-gray-900' : 'ring-transparent'
                        }`}
                        style={{ background: c }}
                      />
                    ))}
                    {form.brand_color && (
                      <button type="button" onClick={() => set('brand_color', '')} className="text-xs text-gray-400 hover:text-gray-700">
                        Reset
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-1.5">
                    Everything else is worked out from this one — buttons, the banner, the tint behind a
                    badge, and whether writing on it should be white or black.
                  </p>
                </div>

                <div>
                  <label className="form-label">Headline <span className="text-gray-400 font-normal">(optional)</span></label>
                  <input
                    className="form-input"
                    maxLength={70}
                    placeholder={tenant?.business_name || 'Your business name'}
                    value={form.hero_headline || ''}
                    onChange={e => set('hero_headline', e.target.value)}
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    The big line at the top of your shop. Leave it empty and your business name is
                    used, which is what most shops want. Keep it short — it is set very large.
                  </p>
                </div>

                <div>
                  <label className="form-label">Message <span className="text-gray-400 font-normal">(optional)</span></label>
                  <textarea
                    className="form-input min-h-[76px] resize-y"
                    maxLength={160}
                    placeholder={DEFAULT_HERO_MESSAGE}
                    value={form.tagline || ''}
                    onChange={e => set('tagline', e.target.value)}
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    The line under the headline — a sentence or two on what you sell and why to buy
                    from you. Left empty, customers see the general line above.
                  </p>
                </div>

                <StoreImageField
                  label="Logo"
                  value={form.logo}
                  onChange={url => set('logo', url)}
                  endpoint="/uploads/logo"
                  aspect="aspect-[3/1]"
                  fit="contain"
                  hint="Your mark, shown beside your name in your shop's header — and on the
                    marketplace, on order tracking and on receipts. A square image works best."
                />

                <StoreImageField
                  label="Hero image"
                  value={form.banner_image}
                  onChange={url => set('banner_image', url)}
                  hint="The photograph behind your headline. It is held well back and darkened so the
                    writing stays readable, so pick one for its mood rather than its detail — a wide
                    shot of your shop, your work or your materials. Without one, your colour is used,
                    which still looks deliberate."
                />

                {/* What it will look like, without leaving the page. */}
                <div className="rounded-2xl overflow-hidden ring-1 ring-gray-200">
                  {/* Centred, serif and dark, because that is what the shop front
                      is. A preview that does not match is worse than none. */}
                  <div className="relative h-40" style={{
                    background: form.banner_image
                      ? `url(${form.banner_image}) center/cover`
                      : `linear-gradient(135deg, ${form.brand_color || '#0d3b6e'}, #0a0e14 75%)`,
                  }}>
                    <div className="absolute inset-0 bg-[#0a0e14]/55 flex flex-col items-center justify-center text-center px-6">
                      <p
                        className="text-white leading-tight"
                        style={{ fontFamily: 'var(--font-display), Georgia, serif', fontSize: '1.6rem' }}
                      >
                        {form.hero_headline?.trim() || tenant?.business_name || 'Your business'}
                      </p>
                      <p className="text-white/70 text-[11px] mt-2 max-w-xs leading-snug line-clamp-2">
                        {form.tagline?.trim() || DEFAULT_HERO_MESSAGE}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 p-3 bg-white">
                    <span className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
                      style={{ background: form.brand_color || '#0d3b6e' }}>
                      Add to Cart
                    </span>
                    <span className="text-xs text-gray-400">is how your buttons will look</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Announcement */}
            <div className="card">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center">
                  <Megaphone className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Store announcement</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Optional banner message on your storefront</p>
                </div>
              </div>
              <textarea
                className="form-input"
                rows={3}
                placeholder="e.g. Free delivery this weekend only!"
                value={form.announcement || ''}
                onChange={e => set('announcement', e.target.value)}
              />
            </div>

            <div className="card">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-purple-50 flex items-center justify-center">
                  <Tag className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Promotions & coupons</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Customers enter codes at checkout</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                <input className="form-input font-mono uppercase" placeholder="CODE" value={couponForm.code} onChange={e => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} />
                <select className="form-input" value={couponForm.discount_type} onChange={e => setCouponForm({ ...couponForm, discount_type: e.target.value })}>
                  <option key="percent" value="percent">Percent off</option>
                  <option key="fixed" value="fixed">Fixed amount (GH₵)</option>
                </select>
                <input type="number" className="form-input" placeholder="Discount value" value={couponForm.discount_value} onChange={e => setCouponForm({ ...couponForm, discount_value: e.target.value })} />
                <input type="number" className="form-input" placeholder="Min order (GH₵)" value={couponForm.min_order_amount} onChange={e => setCouponForm({ ...couponForm, min_order_amount: e.target.value })} />
              </div>
              <button type="button" className="btn-secondary mb-4" onClick={createCoupon}><Plus className="w-4 h-4" /> Add coupon</button>
              {coupons.length > 0 && (
                <div className="space-y-2">
                  {coupons.map(c => (
                    <div key={c.id || c._id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2 text-sm">
                      <div>
                        <span className={`font-mono font-bold ${c.is_active === false ? 'text-gray-400 line-through' : ''}`}>{c.code}</span>
                        <span className="text-gray-500 ml-2">{c.discount_type === 'percent' ? `${c.discount_value}%` : formatGhs(c.discount_value)} off</span>
                        {c.used_count > 0 && <span className="text-xs text-gray-400 ml-2">used {c.used_count}{c.max_uses ? `/${c.max_uses}` : ''}</span>}
                      </div>
                      <RowActions label={`coupon ${c.code}`}
                        onEdit={() => setCouponEdit({ id: c.id || c._id, code: c.code, discount_type: c.discount_type, discount_value: String(c.discount_value), min_order_amount: String(c.min_order_amount || 0), max_uses: String(c.max_uses || 0), expires_at: c.expires_at ? String(c.expires_at).slice(0, 10) : '', is_active: c.is_active !== false })}
                        onDelete={() => setCouponRemoving({ id: c.id || c._id, code: c.code })}>
                        <button type="button" onClick={() => saveCoupon({ id: c.id || c._id, is_active: c.is_active === false })}
                          className="text-xs px-2 py-1 rounded-lg border border-gray-200 hover:bg-white" aria-label={`${c.is_active === false ? 'Switch on' : 'Switch off'} coupon ${c.code}`}>
                          {c.is_active === false ? 'Off' : 'On'}
                        </button>
                      </RowActions>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Promotions */}
            <div className="card">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center">
                  <Zap className="w-5 h-5 text-orange-500" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Promotions</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Auto-discount all products, a category, or selected products</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <div className="sm:col-span-2">
                  <label className="form-label">Promotion name</label>
                  <input className="form-input" placeholder="e.g. Weekend Sale" value={promoForm.name} onChange={e => setPromoForm(f => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Discount type</label>
                  <select className="form-input" value={promoForm.discount_type} onChange={e => setPromoForm(f => ({ ...f, discount_type: e.target.value }))}>
                    <option key="percent" value="percent">Percent off (%)</option>
                    <option key="fixed" value="fixed">Fixed amount (GH₵)</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Discount value</label>
                  <input type="number" min={0} className="form-input" placeholder={promoForm.discount_type === 'percent' ? '10' : '5'} value={promoForm.discount_value} onChange={e => setPromoForm(f => ({ ...f, discount_value: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Applies to</label>
                  <select className="form-input" value={promoForm.applies_to} onChange={e => setPromoForm(f => ({ ...f, applies_to: e.target.value }))}>
                    <option key="all" value="all">All products</option>
                    <option key="category" value="category">Specific categories</option>
                    <option key="products" value="products">Specific products</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">End date (optional)</label>
                  <input type="datetime-local" className="form-input" value={promoForm.ends_at} onChange={e => setPromoForm(f => ({ ...f, ends_at: e.target.value }))} />
                </div>

                {promoForm.applies_to === 'category' && promoCategories.length > 0 && (
                  <div className="sm:col-span-2">
                    <label className="form-label">Select categories</label>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {promoCategories.map(c => (
                        <button key={c.id || c._id} type="button"
                          onClick={() => setSelectedPromoCategoryIds(prev => prev.includes(c.id || c._id) ? prev.filter(x => x !== (c.id || c._id)) : [...prev, c.id || c._id])}
                          className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${
                            selectedPromoCategoryIds.includes(c.id || c._id)
                              ? 'bg-[#0D3B6E] text-white border-[#0D3B6E]'
                              : 'bg-gray-50 text-gray-600 border-gray-200 hover:border-[#0D3B6E]'
                          }`}>
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {promoForm.applies_to === 'products' && promoProducts.length > 0 && (
                  <div className="sm:col-span-2">
                    <label className="form-label">Select products</label>
                    <div className="max-h-40 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                      {promoProducts.map(p => (
                        <label key={p.id || p._id} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 cursor-pointer">
                          <input type="checkbox"
                            checked={selectedPromoProductIds.includes(p.id || p._id)}
                            onChange={e => setSelectedPromoProductIds(prev => e.target.checked ? [...prev, p.id || p._id] : prev.filter(x => x !== (p.id || p._id)))}
                            className="rounded border-gray-300 text-[#0D3B6E]"
                          />
                          <span className="text-sm text-gray-700 flex-1 truncate">{p.name}</span>
                          <span className="text-xs text-gray-400">{formatGhs(p.price)}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button type="button" className="btn-secondary mb-5" onClick={createPromotion}>
                <Plus className="w-4 h-4" /> Create promotion
              </button>

              {promotions.length > 0 && (
                <div className="space-y-2">
                  {promotions.map(p => {
                    const id = p.id || p._id;
                    const expired = p.ends_at && new Date(p.ends_at) < new Date();
                    return (
                      <div key={id} className={`flex items-center justify-between rounded-xl px-4 py-3 ring-1 ${
                        p.is_active && !expired ? 'bg-orange-50 ring-orange-100' : 'bg-gray-50 ring-gray-100'
                      }`}>
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-gray-800 truncate">{p.name}</p>
                          <p className="text-xs text-gray-500">
                            {p.discount_type === 'percent' ? `${p.discount_value}% off` : `GH₵${p.discount_value} off`}
                            {' · '}{p.applies_to === 'all' ? 'All products' : p.applies_to === 'category' ? 'By category' : 'Selected products'}
                            {expired && <span className="text-red-500 ml-1">· Expired</span>}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button type="button" onClick={() => togglePromotion(id, !p.is_active)} title={p.is_active ? 'Pause' : 'Activate'}>
                            {p.is_active && !expired
                              ? <ToggleRight className="w-6 h-6 text-orange-500" />
                              : <ToggleLeft className="w-6 h-6 text-gray-400" />}
                          </button>
                          <button type="button" onClick={() => deletePromotion(id)} className="text-gray-400 hover:text-red-500">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.store_enabled}
                  onChange={e => set('store_enabled', e.target.checked)}
                  className="rounded border-gray-300 text-[#0D3B6E] focus:ring-[#0D3B6E]"
                />
                <span className="text-sm font-medium text-gray-700">Store is open for orders</span>
              </label>
            </div>

            {/* Payout Methods */}
            <div className="card">
              <div className="flex items-start gap-3 mb-5">
                <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center">
                  <Wallet className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Payout methods</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Where storefront payments are sent after each order</p>
                </div>
              </div>

              {/* Existing methods */}
              {payoutMethods.length > 0 && (
                <div className="space-y-2 mb-5">
                  {payoutMethods.map(m => (
                    <div key={m.id} className="flex items-center justify-between bg-gray-50 rounded-xl px-4 py-3 ring-1 ring-gray-100">
                      <div className="flex items-center gap-3">
                        <div className="text-sm">
                          <p className="font-semibold text-gray-800">{m.account_name}</p>
                          <p className="text-gray-500 text-xs">{m.label} · {m.type === 'mobile_money' ? 'Mobile Money' : 'Bank'}</p>
                        </div>
                        {m.is_default && (
                          <span className="text-xs bg-green-100 text-green-700 font-semibold px-2 py-0.5 rounded-full">Default</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {!m.is_default && (
                          <button type="button" onClick={() => setDefaultPayout(m.id)} className="text-gray-400 hover:text-[#0D3B6E]" title="Set as default">
                            <Star className="w-4 h-4" />
                          </button>
                        )}
                        <button type="button" onClick={() => deletePayoutMethod(m.id)} className="text-gray-400 hover:text-red-500">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Add new method form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="form-label">Type</label>
                  <select className="form-input" value={payoutForm.type} onChange={e => setPayoutForm(p => ({ ...p, type: e.target.value, bank_code: e.target.value === 'mobile_money' ? 'MTN' : '' }))}>
                    <option key="mobile_money" value="mobile_money">Mobile Money</option>
                    <option key="bank" value="bank">Bank Account</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">{payoutForm.type === 'mobile_money' ? 'Network' : 'Bank code'}</label>
                  {payoutForm.type === 'mobile_money' ? (
                    <select className="form-input" value={payoutForm.bank_code} onChange={e => setPayoutForm(p => ({ ...p, bank_code: e.target.value }))}>
                      {MOMO_NETWORKS.map(n => <option key={n.code} value={n.code}>{n.label}</option>)}
                    </select>
                  ) : (
                    <input className="form-input" placeholder="e.g. 030100" value={payoutForm.bank_code} onChange={e => setPayoutForm(p => ({ ...p, bank_code: e.target.value }))} />
                  )}
                </div>
                <div>
                  <label className="form-label">{payoutForm.type === 'mobile_money' ? 'Phone number' : 'Account number'}</label>
                  <input className="form-input" placeholder={payoutForm.type === 'mobile_money' ? '024XXXXXXX' : 'Account number'} value={payoutForm.account_number} onChange={e => setPayoutForm(p => ({ ...p, account_number: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Account name</label>
                  <input className="form-input" placeholder="Name on account" value={payoutForm.account_name} onChange={e => setPayoutForm(p => ({ ...p, account_name: e.target.value }))} />
                </div>
              </div>
              <button type="button" className="btn-secondary mt-3" onClick={addPayoutMethod} disabled={payoutSaving}>
                <Plus className="w-4 h-4" /> {payoutSaving ? 'Adding…' : 'Add payout method'}
              </button>
              <p className="text-xs text-gray-400 mt-2">
                Paystack transfer fees are deducted from each payout. Takings build up as a balance you withdraw from
                the <a href="/payouts" className="text-[#0D3B6E] font-semibold hover:underline">Payouts</a> page — turn on
                automatic payouts there to have each order transferred as it is paid.
              </p>
            </div>

            {/* Ad Banners */}
            <div className="card">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
                  <Image className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900">Ad banners</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Promotional images injected between products as customers scroll</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                <div>
                  <label className="form-label">Title (optional)</label>
                  <input className="form-input" placeholder="e.g. Weekend Sale" value={bannerForm.title} onChange={e => setBannerForm(f => ({ ...f, title: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Link URL (optional)</label>
                  <input className="form-input" placeholder="https://..." value={bannerForm.link_url} onChange={e => setBannerForm(f => ({ ...f, link_url: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Show after every N products</label>
                  <input type="number" min={1} className="form-input" value={bannerForm.position} onChange={e => setBannerForm(f => ({ ...f, position: e.target.value }))} />
                </div>
              </div>

              <input
                ref={bannerFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) uploadBanner(f); e.target.value = ''; }}
              />
              <button type="button" className="btn-secondary mb-5" disabled={bannerUploading} onClick={() => bannerFileRef.current?.click()}>
                <Plus className="w-4 h-4" /> {bannerUploading ? 'Uploading…' : 'Upload banner image'}
              </button>

              {banners.length > 0 && (
                <div className="space-y-3">
                  {banners.map(b => {
                    const id = b.id || b._id;
                    return (
                      <div key={id} className="flex items-center gap-3 bg-gray-50 rounded-xl p-3 ring-1 ring-gray-100">
                        <img src={b.image_url} alt={b.title || 'Banner'} className="w-20 h-12 object-cover rounded-lg flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{b.title || 'Untitled banner'}</p>
                          <p className="text-xs text-gray-400">Every {b.position} products{b.link_url ? ` · ${b.link_url}` : ''}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button type="button" onClick={() => toggleBanner(id, !b.is_active)} title={b.is_active ? 'Pause' : 'Activate'}>
                            {b.is_active
                              ? <ToggleRight className="w-6 h-6 text-blue-500" />
                              : <ToggleLeft className="w-6 h-6 text-gray-400" />}
                          </button>
                          <button type="button" onClick={() => deleteBanner(id)} className="text-gray-400 hover:text-red-500">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button type="button" onClick={save} disabled={saving} className="btn-primary">
                <Save className="w-4 h-4" />
                {saving ? 'Saving…' : 'Save settings'}
              </button>
            </div>
          </div>

          {/* Preview */}
          <div className="lg:col-span-1">
            <div className="card sticky top-24">
              <h3 className="font-bold text-gray-900 mb-4">Checkout preview</h3>
              <p className="text-xs text-gray-500 mb-4">Example cart subtotal: {formatGhs(previewSubtotal)}</p>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-gray-600">
                  <span>Subtotal</span>
                  <span>{formatGhs(previewSubtotal)}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Delivery</span>
                  <span>
                    {previewSubtotal >= form.free_delivery_threshold
                      ? 'Free'
                      : formatGhs(form.delivery_fee)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-gray-900 pt-2 border-t border-gray-100">
                  <span>Total</span>
                  <span>
                    {formatGhs(
                      previewSubtotal + (previewSubtotal >= form.free_delivery_threshold ? 0 : form.delivery_fee),
                    )}
                  </span>
                </div>
              </div>
              {previewSubtotal < form.free_delivery_threshold && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-4 ring-1 ring-amber-100">
                  Add {formatGhs(form.free_delivery_threshold - previewSubtotal)} more for free delivery
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      <Modal open={!!couponEdit} onClose={() => setCouponEdit(null)} title={`Edit coupon ${couponEdit?.code || ''}`} size="sm">
        {couponEdit && (
          <div className="space-y-3">
            <div><label className="form-label" htmlFor="cp-code">Code</label><input id="cp-code" className="form-input font-mono uppercase" value={couponEdit.code} onChange={e => setCouponEdit({ ...couponEdit, code: e.target.value.toUpperCase() })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="form-label" htmlFor="cp-type">Type</label>
                <select id="cp-type" className="form-input" value={couponEdit.discount_type} onChange={e => setCouponEdit({ ...couponEdit, discount_type: e.target.value })}>
                  <option value="percent">Percent off</option><option value="fixed">Fixed amount (GH₵)</option>
                </select></div>
              <div><label className="form-label" htmlFor="cp-value">Discount</label><input id="cp-value" type="number" className="form-input" value={couponEdit.discount_value} onChange={e => setCouponEdit({ ...couponEdit, discount_value: e.target.value })} /></div>
              <div><label className="form-label" htmlFor="cp-min">Min order (GH₵)</label><input id="cp-min" type="number" className="form-input" value={couponEdit.min_order_amount} onChange={e => setCouponEdit({ ...couponEdit, min_order_amount: e.target.value })} /></div>
              <div><label className="form-label" htmlFor="cp-max">Max uses (0 = no limit)</label><input id="cp-max" type="number" className="form-input" value={couponEdit.max_uses} onChange={e => setCouponEdit({ ...couponEdit, max_uses: e.target.value })} /></div>
            </div>
            <div><label className="form-label" htmlFor="cp-exp">Expires</label><input id="cp-exp" type="date" className="form-input" value={couponEdit.expires_at} onChange={e => setCouponEdit({ ...couponEdit, expires_at: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={couponEdit.is_active} onChange={e => setCouponEdit({ ...couponEdit, is_active: e.target.checked })} />Customers can use it</label>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" className="btn-secondary" onClick={() => setCouponEdit(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={() => saveCoupon()}>Save changes</button>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!couponRemoving} onClose={() => setCouponRemoving(null)} onConfirm={() => couponRemoving && deleteCoupon(couponRemoving.id)} danger confirmLabel="Delete"
        title={`Delete coupon ${couponRemoving?.code || ''}?`} message="Customers will no longer be able to use it. To pause it instead, switch it off." />
    </AppLayout>
  );
}
