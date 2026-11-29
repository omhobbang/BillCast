import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  DatabaseBackup,
  ShieldCheck,
  Sparkles,
  Store,
  Upload,
} from 'lucide-react';
import {
  APP_VERSION_LABEL,
  CURRENT_SCHEMA_VERSION,
  isStoreProfileComplete,
  parseBackupJson,
} from '../storage/db';
import { BillCastDatabase } from '../types';

interface WelcomeOnboardingProps {
  onStart: () => void;
  onRestoreBackup: (restoredDb: BillCastDatabase) => void;
}

export const WelcomeOnboarding: React.FC<WelcomeOnboardingProps> = ({
  onStart,
  onRestoreBackup,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<BillCastDatabase | null>(null);
  const [migratedFromVersion, setMigratedFromVersion] = useState<number | undefined>(undefined);
  const [restoreError, setRestoreError] = useState<string>('');

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = parseBackupJson(String(reader.result || ''));
      if (!result.db) {
        setPendingBackup(null);
        setMigratedFromVersion(undefined);
        setRestoreError(result.error || 'File backup JSON tidak valid.');
        return;
      }
      setRestoreError('');
      setPendingBackup(result.db);
      setMigratedFromVersion(result.migratedFromVersion);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const backupProfileReady = pendingBackup
    ? isStoreProfileComplete(pendingBackup.pengaturan_toko)
    : false;

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 shadow-sm space-y-6">
        {/* Top Brand Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-sm font-extrabold text-white">
              BC
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="block text-lg font-extrabold tracking-tight text-slate-900">
                  BillCast
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                  {APP_VERSION_LABEL}
                </span>
              </div>
              <span className="block text-[11px] font-medium text-slate-500">
                Asisten Rekap &amp; Invoice Seller Diecast
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
            <Sparkles className="h-3.5 w-3.5" />
            100% Gratis &amp; Lokal
          </span>
        </div>

        {/* Warm Intro */}
        <div className="space-y-2.5 border-t border-slate-100 pt-5">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Selamat Datang di BillCast!
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Halo Seller! Terima kasih sudah mempercayakan <strong>BillCast</strong> untuk menemani
            aktivitas jualan diecast Anda — mulai dari rekap klaim live/feed/lelang, pantau barang
            parkir, verifikasi pembayaran, cetak resi packing A6, hingga auto-invoice rapi dalam
            hitungan detik. Semua data tersimpan 100% lokal di browser perangkat Anda tanpa login
            dan tanpa biaya server.
          </p>
        </div>

        {/* Two Paths: New Seller vs Returning Seller JSON Restore */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Path 1: Pengguna Baru */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-5 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Store className="h-4 w-4 text-blue-700" />
                Pengguna Baru? Mulai dari Awal
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Baru pertama kali memakai BillCast di toko Anda? Klik tombol di bawah untuk
                melengkapi <strong>Profil Toko &amp; Template Invoice</strong> terlebih dahulu:
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {[
                  'Nama Toko (wajib)',
                  'Nomor HP / WhatsApp Toko (wajib)',
                  'Tagline Header Invoice (wajib)',
                  'Info Rekening Pembayaran (wajib)',
                  'Catatan Kaki Invoice (wajib)',
                  'Logo Toko (opsional — boleh dilewati)',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={onStart}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 transition-colors"
            >
              Mulai Sekarang
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Path 2: Pengguna Lama (Restore JSON) */}
          <div className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <DatabaseBackup className="h-4 w-4 text-emerald-700" />
                Pengguna Lama? Selamat Datang Kembali!
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Sudah pernah menggunakan BillCast sebelumnya, ganti HP/laptop, atau baru saja
                membersihkan cache browser? Langsung pulihkan data dari file{' '}
                <strong>backup JSON (.json)</strong> Anda agar seluruh Profil Toko, Agenda Sale,
                Transaksi, Barang Parkir, Status Invoice, dan Database Buyer langsung kembali utuh
                tanpa perlu mengisi ulang.
              </p>

              {restoreError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                  <span>{restoreError}</span>
                </div>
              )}

              {pendingBackup && (
                <div className="rounded-lg border border-emerald-300 bg-white p-3.5 text-xs space-y-2">
                  <p className="font-bold text-emerald-800">
                    File Backup Siap Dipulihkan:
                  </p>
                  <div className="space-y-1 text-slate-700">
                    <p>
                      Toko:{' '}
                      <span className="font-bold text-slate-900">
                        {pendingBackup.pengaturan_toko.nama_toko || '(Belum ada nama toko)'}
                      </span>
                    </p>
                    <p className="font-mono text-[11px] text-slate-600">
                      {pendingBackup.agenda_sale.length} Agenda Sale ·{' '}
                      {pendingBackup.transaksi.length} Transaksi ·{' '}
                      {pendingBackup.database_buyer.length} Buyer
                    </p>
                    {migratedFromVersion && (
                      <p className="text-[11px] font-medium text-blue-700">
                        File backup versi lama (skema v{migratedFromVersion}) otomatis dimigrasikan
                        aman ke skema v{CURRENT_SCHEMA_VERSION}.
                      </p>
                    )}
                    {!backupProfileReady && (
                      <p className="text-[11px] font-medium text-amber-700">
                        Catatan: Beberapa kolom wajib profil toko (mis. No. HP Toko) masih kosong di
                        file backup ini, nanti Anda tinggal melengkapinya sebentar.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleSelectBackupFile}
                className="hidden"
              />

              {pendingBackup ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => onRestoreBackup(pendingBackup)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-xs font-bold text-white hover:bg-emerald-800 transition-colors"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Pulihkan &amp; Masuk Aplikasi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingBackup(null);
                      setRestoreError('');
                      fileInputRef.current?.click();
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Ganti File
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-white px-5 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-50 transition-colors"
                >
                  <Upload className="h-4 w-4" />
                  Restore Data dari Backup (.json)
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer Security Note & Creator Contact */}
        <div className="space-y-2.5 border-t border-slate-100 pt-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-slate-400" />
            <span>
              Untuk pengguna baru, seluruh menu BillCast terbuka otomatis setelah profil toko
              disimpan. Untuk pengguna lama, data langsung aktif begitu file JSON dipulihkan.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-6 text-[11px] text-slate-500">
            <span>
              Kreator: <strong className="text-slate-700">Om Hobbang</strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <a
              href="mailto:omhobbang@gmail.com"
              className="font-mono text-blue-700 hover:underline"
            >
              omhobbang@gmail.com
            </a>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <a
              href="https://www.instagram.com/om_hobbang/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-pink-700 hover:underline"
            >
              IG @om_hobbang
            </a>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <a
              href="https://www.tiktok.com/@bang_hobbang"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-slate-800 hover:underline"
            >
              TikTok @bang_hobbang
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
