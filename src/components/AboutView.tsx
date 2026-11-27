import React, { useState } from 'react';
import { Check, Copy, Cpu, Mail, Sparkles, User } from 'lucide-react';

export const AboutView: React.FC = () => {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const creatorEmail = 'omhobbang@gmail.com';

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(creatorEmail);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Fallback: mailto link remains available
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* App Story & Full AI Highlight */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
        <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">
          <Sparkles className="h-3.5 w-3.5" />
          100% Dibuat Menggunakan Teknologi AI (Full AI)
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Tentang BillCast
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
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-lg font-extrabold text-white">
              OH
            </div>
            <div>
              <div className="flex items-center gap-2">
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

        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-blue-700">
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500">
                Email Kontak, Kritik &amp; Saran
              </p>
              <a
                href={`mailto:${creatorEmail}`}
                className="block truncate font-mono text-sm font-bold text-blue-700 hover:underline"
              >
                {creatorEmail}
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              {copiedEmail ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Email Disalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Email
                </>
              )}
            </button>
            <a
              href={`mailto:${creatorEmail}?subject=Feedback%20Aplikasi%20BillCast`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
            >
              <Mail className="h-3.5 w-3.5" />
              Kirim Email
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
