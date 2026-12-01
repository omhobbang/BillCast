import React from 'react';
import { ArrowRight, CheckCircle2, HardDrive, Layers, Sparkles } from 'lucide-react';
import { CURRENT_SCHEMA_VERSION } from '../storage/db';
import { WhatsNewCategory, WhatsNewSnapshot } from '../storage/whatsNew';
import { MenuTab } from '../types';
import { formatTanggal } from '../utils/format';

interface WhatsNewViewProps {
  snapshot: WhatsNewSnapshot;
  onNavigate: (tab: MenuTab) => void;
}

const CATEGORY_STYLES: Record<WhatsNewCategory, string> = {
  Baru: 'border-blue-200 bg-blue-50 text-blue-800',
  Peningkatan: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Perbaikan: 'border-amber-200 bg-amber-50 text-amber-800',
};

export const WhatsNewView: React.FC<WhatsNewViewProps> = ({ snapshot, onNavigate }) => {
  const highlights = Array.isArray(snapshot.highlights) ? snapshot.highlights : [];

  return (
    <div className="w-full max-w-5xl mx-auto min-w-0 space-y-5 overflow-x-hidden">
      {/* Header Summary */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 whitespace-nowrap">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              What&apos;s New · BillCast v{snapshot.app_version}
            </span>
            <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
              Skema Data v{CURRENT_SCHEMA_VERSION}
            </span>
          </div>

          <span className="font-mono text-xs text-slate-500 whitespace-nowrap">
            Rilis: {formatTanggal(snapshot.released_at)}
          </span>
        </div>

        <div className="min-w-0 space-y-2.5">
          <h2 className="text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight leading-snug text-slate-900 break-words">
            {snapshot.headline}
          </h2>
          <p className="text-xs sm:text-sm leading-relaxed text-slate-600 break-words">
            {snapshot.summary}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4 text-xs sm:text-[13px] text-slate-600">
            <HardDrive className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
            <p className="min-w-0 leading-relaxed break-words">
              <strong className="text-slate-800">Hemat Penyimpanan:</strong> Halaman ini hanya
              menyimpan ringkasan versi aktif saat ini. Catatan versi sebelumnya otomatis diganti
              agar ruang <span className="font-mono">localStorage</span> tetap kecil.
            </p>
          </div>
          <div className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4 text-xs sm:text-[13px] text-slate-600">
            <Layers className="h-4 w-4 shrink-0 text-blue-700 mt-0.5" />
            <p className="min-w-0 leading-relaxed break-words">
              <strong className="text-slate-800">Terpisah dari Data Toko:</strong> Ringkasan
              pembaruan tidak disimpan di dalam data agenda sale, buyer, maupun transaksi sehingga
              aman saat backup JSON atau export Excel.
            </p>
          </div>
        </div>
      </section>

      {/* Highlights List */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:p-7 space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            Ringkasan Perubahan di Versi {snapshot.app_version}
          </h3>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700 shrink-0">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            {highlights.length} pembaruan
          </span>
        </div>

        <div className="space-y-3.5">
          {highlights.map((item, idx) => (
            <div
              key={`${item.judul}-${idx}`}
              className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 lg:p-5 space-y-2"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-bold shrink-0 ${
                    CATEGORY_STYLES[item.kategori] || CATEGORY_STYLES.Peningkatan
                  }`}
                >
                  {item.kategori}
                </span>
                <h4 className="min-w-0 text-sm sm:text-[15px] font-bold leading-snug text-slate-900 break-words">
                  {item.judul}
                </h4>
              </div>
              <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600 break-words">
                {item.ringkasan}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
          >
            Kembali ke Dashboard Sale
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tutorial')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Lihat Tutorial &amp; Fitur
          </button>
        </div>
      </section>
    </div>
  );
};
