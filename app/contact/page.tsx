'use client';
import Link from 'next/link';
import { Package, Phone, Mail, MessageCircle, MessageSquare, MapPin, Clock } from 'lucide-react';
import ContactForm from '@/components/site/ContactForm';
import { useSiteContact } from '@/lib/siteContact';

export default function ContactPage() {
  const contact = useSiteContact();
  const { phone, phoneDisplay, email, whatsapp } = contact;

  return (
    <div className="min-h-screen bg-white font-sans">

      <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-[0_1px_12px_rgba(0,0,0,0.06)]">
        <div className="max-w-7xl mx-auto px-6 h-[68px] flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-[#0D3B6E] rounded-xl flex items-center justify-center">
              <Package className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-extrabold text-xl text-[#0D3B6E]">GEMS</div>
              <div className="text-[10px] text-gray-400">GTHINK Enterprise Management System</div>
            </div>
          </Link>
          <Link href="/" className="text-sm font-semibold text-[#0D3B6E] hover:underline">← Back to Home</Link>
        </div>
      </nav>

      <section className="bg-gradient-to-br from-[#0D3B6E] via-[#1A5294] to-[#0D3B6E] text-white py-20 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <span className="inline-block text-xs font-bold uppercase tracking-widest bg-white/10 border border-white/20 px-3 py-1.5 rounded-full mb-6">Contact Us</span>
          <h1 className="text-4xl sm:text-5xl font-extrabold mb-4">Get in Touch</h1>
          <p className="text-blue-200 text-lg">Have a question or want to schedule a demo? We typically respond within a few hours.</p>
        </div>
      </section>

      <section className="py-20 px-6">
        <div className="max-w-5xl mx-auto grid lg:grid-cols-2 gap-12 items-start">

          {/* Info */}
          <div className="space-y-4">
            {[
              ...(phone ? [
                { icon: Phone,         label: 'Call Us',  value: phoneDisplay, sub: 'Mon – Fri, 8am – 6pm GMT',   href: `tel:${phone}`,              color: 'bg-blue-50 text-blue-600' },
                { icon: MessageCircle, label: 'SMS',      value: phoneDisplay, sub: 'Text us anytime',            href: `sms:${phone}`,              color: 'bg-green-50 text-green-600' },
                { icon: MessageSquare, label: 'WhatsApp', value: phoneDisplay, sub: 'Quick responses guaranteed', href: `https://wa.me/${whatsapp}`, color: 'bg-emerald-50 text-emerald-600' },
              ] : []),
              { icon: Mail,          label: 'Email',    value: email,        sub: 'We reply within 24 hours',   href: `mailto:${email}`,           color: 'bg-purple-50 text-purple-600' },
              { icon: MapPin,        label: 'Location', value: 'Accra, Ghana',     sub: 'West Africa',                        href: null,                                          color: 'bg-orange-50 text-orange-600' },
              { icon: Clock,         label: 'Hours',    value: 'Mon – Fri, 8am – 6pm GMT', sub: phone ? 'Weekend support via WhatsApp' : 'Weekend messages answered on Monday', href: null, color: 'bg-gray-50 text-gray-600' },
            ].map(({ icon: Icon, label, value, sub, href, color }) => (
              <div key={label} className="flex items-center gap-4 bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-sm transition-shadow">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-0.5">{label}</div>
                  {href
                    ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="font-semibold text-gray-900 hover:text-[#0D3B6E] transition-colors">{value}</a>
                    : <div className="font-semibold text-gray-900">{value}</div>
                  }
                  <div className="text-xs text-gray-400 mt-0.5">{sub}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Form */}
          <ContactForm contact={contact} className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm" />
        </div>
      </section>

      <div className="bg-gray-900 text-center py-4">
        <p className="text-gray-500 text-xs">Copyright © 2026 GTHINK Company Limited — All rights reserved</p>
      </div>
    </div>
  );
}
