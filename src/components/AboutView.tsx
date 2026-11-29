import React, { useState } from 'react';
import { Check, Copy, Cpu, ExternalLink, Mail, Sparkles, User } from 'lucide-react';
import { APP_VERSION_LABEL, CURRENT_SCHEMA_VERSION } from '../storage/db';

export const AboutView: React.FC = () => {
  const [copiedKey, setCopiedKey] = useState<'email' | 'ig' | 'tiktok' | null>(null);
  const creatorEmail = 'omhobbang@gmail.com';
  const instagramHandle = '@om_hobbang';
  const instagramUrl = 'https://www.instagram.com/om_hobbang/';
  const tiktokHandle = '@bang_hobbang';
  const tiktokUrl = 'https://www.tiktok.com/@bang_hobbang';

  const handleCopy = async (key: 'email' | 'ig' | 'tiktok', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback: direct link remains available
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* App Story & Full AI Highlight */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">
            <Sparkles className="h-3.5 w-3.5" />
            100% Dibuat Menggunakan Teknologi AI (Full AI)
          </div>
          <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-700">
            {APP_VERSION_LABEL} · Skema Data v{CURRENT_SCHEMA_VERSION}
          </span>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Tentang BillCast {APP_VERSION_LABEL}
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            <strong>BillCast</strong> adalah aplikasi web pencatatan penjualan, manajemen titipan
            barang (parkir/keep), verifikasi pembayaran, dan auto-invoice yang dirancang khusus
            untuk membantu seller UMKM diecast bekerja jauh lebih cepat, rapi, dan minim salah
            rekap.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Cpu className="h-4 w-4 text-blue-700" />
              Dibangun Full AI
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Seluruh kode aplikasi, desain antarmuka, alur logika bisnis (normalisasi buyer,
              penggabungan barang parkir, smart paste chat DM IG, pembuat nota gambar, hingga ekspor
              Excel) dibangun <strong>sepenuhnya menggunakan teknologi Kecerdasan Buatan (AI)</strong>{' '}
              berdasarkan pengalaman nyata alur jualan seller diecast.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-emerald-700" />
              Gratis &amp; Offline-First
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Tanpa biaya langganan server dan tanpa perlu login yang merepotkan. Seluruh data
              transaksi tersimpan aman secara lokal di browser perangkat Anda dan dapat dicadangkan
              kapan saja dalam format <strong>.json</strong> maupun <strong>Excel (.xlsx)</strong>.
            </p>
          </div>
        </div>
      </section>

      {/* Creator Profile: Om Hobbang */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-lg font-extrabold text-white">
              OH
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900">Om Hobbang</h3>
                <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  <User className="h-3 w-3" />
                  Kreator &amp; Inisiator BillCast
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Penggiat hobi diecast &amp; penggagas alur kerja BillCast
              </p>
            </div>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-600">
          Halo! Saya <strong>Om Hobbang</strong>. BillCast lahir dari kebutuhan nyata di komunitas
          jualan diecast — mulai dari repotnya mencatat ratusan klaim komentar saat live/post sale,
          melacak barang buyer yang nitip parkir lintas sesi sale, memastikan buyer yang menunggak
          terpantau rapi, sampai membuat nota tagihan satu per satu. Aplikasi ini dibagikan agar
          rekan-rekan seller lain juga bisa merasakan proses rekap yang lebih praktis.
        </p>

        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Kontak &amp; Media Sosial Resmi Om Hobbang
          </p>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {/* Email Card */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700">
                  <Mail className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">Email Kritik &amp; Saran</p>
                  <a
                    href={`mailto:${creatorEmail}`}
                    className="block truncate font-mono text-xs font-bold text-blue-700 hover:underline"
                  >
                    {creatorEmail}
                  </a>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('email', creatorEmail)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  {copiedKey === 'email' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Disalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin
                    </>
                  )}
                </button>
                <a
                  href={`mailto:${creatorEmail}?subject=Feedback%20Aplikasi%20BillCast`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </a>
              </div>
            </div>

            {/* Instagram Card */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-pink-200 bg-pink-50/40 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-pink-200 bg-white text-pink-600">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">Instagram</p>
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate font-mono text-xs font-bold text-pink-700 hover:underline"
                  >
                    {instagramHandle}
                  </a>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('ig', instagramHandle)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  {copiedKey === 'ig' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Disalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin
                    </>
                  )}
                </button>
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-pink-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-pink-700 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka IG
                </a>
              </div>
            </div>

            {/* TikTok Card */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-900">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15.2a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.79a4.84 4.84 0 0 1-1-.1z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">TikTok</p>
                  <a
                    href={tiktokUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate font-mono text-xs font-bold text-slate-900 hover:underline"
                  >
                    {tiktokHandle}
                  </a>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('tiktok', tiktokHandle)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  {copiedKey === 'tiktok' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Disalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin
                    </>
                  )}
                </button>
                <a
                  href={tiktokUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  TikTok
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
