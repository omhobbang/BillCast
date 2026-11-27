import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  ImagePlus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createBackupJsonString,
  isStoreProfileComplete,
  parseBackupJson,
} from '../storage/db';
import { AgendaSale, BillCastDatabase, PengaturanToko } from '../types';
import { exportDatabaseToExcel } from '../utils/excelExport';
import { formatTanggal } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';
import { SaleStatusBadge } from './StatusBadge';

interface PengaturanViewProps {
  db: BillCastDatabase;
  onUpdateToko: (toko: PengaturanToko) => void;
  onImportDatabase: (incoming: BillCastDatabase, mode: 'overwrite' | 'merge') => void;
  onDeleteSale: (idSale: string) => void;
  onResetEmpty: () => void;
  onRestoreDemo: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const PengaturanView: React.FC<PengaturanViewProps> = ({
  db,
  onUpdateToko,
  onImportDatabase,
  onDeleteSale,
  onResetEmpty,
  onRestoreDemo,
  onToast,
}) => {
  const [form, setForm] = useState<PengaturanToko>(db.pengaturan_toko);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [pendingImportDb, setPendingImportDb] = useState<BillCastDatabase | null>(null);
  const [confirmResetStep, setConfirmResetStep] = useState<'none' | 'empty' | 'demo'>('none');
  const [deleteSaleTarget, setDeleteSaleTarget] = useState<AgendaSale | null>(null);

  const profileComplete = isStoreProfileComplete(db.pengaturan_toko);

  useEffect(() => {
    setForm(db.pengaturan_toko);
  }, [db.pengaturan_toko]);

  const handleSaveToko = (e: React.FormEvent) => {
    e.preventDefault();
    const missing: string[] = [];
    if (!form.nama_toko.trim()) missing.push('Nama Toko');
    if (!form.no_hp_toko.trim()) missing.push('Nomor HP / WhatsApp Toko');
    if (!form.tagline_header.trim()) missing.push('Tagline Header Invoice');
    if (!form.info_rekening.trim()) missing.push('Info Rekening Pembayaran');
    if (!form.catatan_kaki.trim()) missing.push('Catatan Kaki Invoice');

    if (missing.length > 0) {
      setMissingFields(missing);
      onToast('error', `Harap lengkapi kolom wajib: ${missing.join(', ')}.`);
      return;
    }

    setMissingFields([]);
    onUpdateToko({
      ...form,
      nama_toko: form.nama_toko.trim(),
      no_hp_toko: form.no_hp_toko.trim(),
      tagline_header: form.tagline_header.trim(),
      info_rekening: form.info_rekening.trim(),
      catatan_kaki: form.catatan_kaki.trim(),
    });
    if (profileComplete) {
      onToast('success', 'Pengaturan profil toko tersimpan.');
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'File harus berupa gambar (PNG/JPG/WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Resize cleanly to max 240x240 so localStorage stays lean
        const maxDim = 240;
        const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
        const w = Math.round(img.width * ratio);
        const h = Math.round(img.height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, w, h);
        const resizedDataUrl = canvas.toDataURL('image/png');
        const updated = { ...form, logo_data_url: resizedDataUrl };
        setForm(updated);
        if (profileComplete) {
          onUpdateToko(updated);
        }
        onToast('success', 'Logo toko berhasil diunggah.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExportJson = () => {
    const payload = createBackupJsonString(db);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `billcast-backup-${dateTag}.json`;
    link.click();
    URL.revokeObjectURL(url);
    onToast('success', 'File backup JSON berhasil diunduh.');
  };

  const handleExportExcel = (saleId?: string) => {
    try {
      const fileName = exportDatabaseToExcel(db, saleId);
      onToast('success', `File Excel (${fileName}) berhasil diunduh.`);
    } catch {
      onToast('error', 'Gagal membuat file Excel. Silakan coba lagi.');
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseBackupJson(String(reader.result || ''));
      if (!result.db) {
        onToast('error', result.error || 'Format file JSON tidak valid untuk BillCast.');
        return;
      }
      setPendingImportDb(result.db);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Profil Toko */}
      <form
        onSubmit={handleSaveToko}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7 space-y-5"
      >
        {!profileComplete && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                Lengkapi Profil Toko &amp; Template Invoice untuk Membuka Aplikasi
              </p>
              <p className="leading-relaxed text-amber-900">
                Seluruh kolom bertanda <span className="font-bold text-rose-700">*</span> wajib
                diisi terlebih dahulu (Logo Toko bersifat opsional jika belum punya). Setelah klik{' '}
                <strong>Simpan Profil Toko</strong>, semua menu BillCast langsung terbuka.
              </p>
            </div>
          </div>
        )}

        <div>
          <h2 className="text-base font-bold text-slate-900">Profil Toko &amp; Template Invoice</h2>
          <p className="text-xs text-slate-500">
            Informasi ini tampil otomatis pada teks DM/WA maupun nota gambar Auto-Invoice.
          </p>
        </div>

        {/* Logo Upload (Optional) */}
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          {form.logo_data_url ? (
            <img
              src={form.logo_data_url}
              alt="Logo Toko"
              className="h-16 w-16 rounded-lg border border-slate-200 bg-white object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-400">
              No Logo
            </div>
          )}
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-800">
              Logo Toko <span className="font-medium text-slate-500">(Opsional — Boleh Dikosongkan)</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                Upload Logo
              </button>
              {form.logo_data_url && (
                <button
                  type="button"
                  onClick={() => {
                    const updated = { ...form, logo_data_url: '' };
                    setForm(updated);
                    if (profileComplete) {
                      onUpdateToko(updated);
                    }
                    onToast('info', 'Logo dihapus.');
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                >
                  Hapus Logo
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="nama-toko" className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Toko <span className="text-rose-600">*</span>
              </label>
              <input
                id="nama-toko"
                type="text"
                placeholder="Contoh: Garasi Diecast Nusantara"
                value={form.nama_toko}
                onChange={(e) => setForm({ ...form, nama_toko: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="hp-toko" className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor HP / WhatsApp Toko <span className="text-rose-600">*</span>
              </label>
              <input
                id="hp-toko"
                type="text"
                placeholder="Contoh: 0812-3456-7890"
                value={form.no_hp_toko}
                onChange={(e) => setForm({ ...form, no_hp_toko: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="tagline-toko"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Tagline Header Invoice <span className="text-rose-600">*</span>
            </label>
            <input
              id="tagline-toko"
              type="text"
              placeholder="Contoh: Specialist 1:64 Scale Diecast · JDM · Premium"
              value={form.tagline_header}
              onChange={(e) => setForm({ ...form, tagline_header: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="rekening-toko"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Info Rekening Pembayaran (Bank, No. Rekening, Atas Nama){' '}
              <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="rekening-toko"
              rows={3}
              placeholder={'Contoh:\nBCA 8820-1194-55 a.n. Nama Pemilik'}
              value={form.info_rekening}
              onChange={(e) => setForm({ ...form, info_rekening: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="catatan-toko"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Catatan Kaki Invoice <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="catatan-toko"
              rows={3}
              placeholder="Contoh: Konfirmasi transfer & pilih Kirim / Parkir maksimal 1x24 jam setelah invoice dikirim."
              value={form.catatan_kaki}
              onChange={(e) => setForm({ ...form, catatan_kaki: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {missingFields.length > 0 && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            Kolom wajib belum diisi: {missingFields.join(', ')}.
          </div>
        )}

        <div className="pt-2">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
          >
            <Save className="h-4 w-4" />
            Simpan Profil Toko
          </button>
        </div>
      </form>

      {/* Right: Backup & Restore Data JSON + Reset */}
      <div className="space-y-5 lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Backup &amp; Restore Database</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Seluruh data tersimpan 100% lokal di browser ini. Unduh file JSON secara berkala agar
              aman saat pindah HP/laptop atau membersihkan cache browser.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 grid grid-cols-3 gap-2 text-center tabular-nums">
            <div>
              <p className="font-mono text-base font-bold text-slate-900">
                {db.agenda_sale.length}
              </p>
              <p>Agenda Sale</p>
            </div>
            <div>
              <p className="font-mono text-base font-bold text-slate-900">{db.transaksi.length}</p>
              <p>Transaksi</p>
            </div>
            <div>
              <p className="font-mono text-base font-bold text-slate-900">
                {db.database_buyer.length}
              </p>
              <p>Buyer</p>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleExportExcel()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Export All ke Excel (.xlsx)
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <Download className="h-4 w-4" />
              Export Backup Sistem (.json)
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
            >
              <Upload className="h-4 w-4" />
              Import / Restore (.json)
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            File <span className="font-semibold text-slate-700">Excel (.xlsx)</span> berisi 4 sheet
            siap pakai (Ringkasan Sale, Transaksi, Barang Parkir, Database Buyer). Gunakan{' '}
            <span className="font-semibold text-slate-700">.json</span> bila ingin memulihkan data
            ke aplikasi.
          </p>
        </div>

        {/* Export & Hapus per Agenda Sale */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Export Excel &amp; Hapus per Agenda Sale
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Arsipkan agenda sale lama ke Excel lalu hapus dari aplikasi agar kapasitas{' '}
              <span className="font-mono font-semibold text-slate-700">localStorage</span> tetap
              lega (data alamat di Database Buyer tetap aman).
            </p>
          </div>

          {db.agenda_sale.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
              Belum ada Agenda Sale tersimpan.
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
              {[...db.agenda_sale]
                .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                .map((sale) => {
                  const trxList = db.transaksi.filter((t) => t.id_sale === sale.id_sale);
                  const parkedCount = trxList.filter((t) => t.status_kirim === 'Parkir').length;
                  const unpaidCount = trxList.filter(
                    (t) => t.status_kirim !== 'Batal' && t.status_bayar === 'Belum Bayar'
                  ).length;

                  return (
                    <div
                      key={sale.id_sale}
                      className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {sale.nama_sale}
                          </span>
                          <SaleStatusBadge status={sale.status_sale} />
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {formatTanggal(sale.tanggal)} · {trxList.length} transaksi
                          {unpaidCount > 0 && (
                            <span className="ml-1.5 font-semibold text-rose-700">
                              · {unpaidCount} belum bayar
                            </span>
                          )}
                          {parkedCount > 0 && (
                            <span className="ml-1.5 font-semibold text-amber-700">
                              · {parkedCount} parkir
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleExportExcel(sale.id_sale)}
                          title={`Export Excel khusus ${sale.nama_sale}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          Export Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteSaleTarget(sale)}
                          title={`Hapus data ${sale.nama_sale}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Reset Data Lokal</h3>
          <p className="text-xs text-slate-500">
            Kosongkan semua data untuk mulai berjualan dari nol, atau muat ulang data contoh Sale
            #50 → #52 untuk simulasi.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setConfirmResetStep('empty')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Kosongkan Semua Data
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetStep('demo')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Muat Data Contoh
            </button>
          </div>
        </div>
      </div>

      {/* Confirm Import Modal (Overwrite vs Merge) */}
      <ConfirmModal
        open={Boolean(pendingImportDb)}
        title="Pilih Mode Restore Backup JSON"
        description={
          pendingImportDb
            ? `File backup berisi ${pendingImportDb.agenda_sale.length} Agenda Sale, ${pendingImportDb.transaksi.length} Transaksi, dan ${pendingImportDb.database_buyer.length} Buyer.\n\nApakah Anda ingin menimpa semua data saat ini atau menggabungkannya?`
            : ''
        }
        confirmLabel="Timpa Semua Data"
        tone="danger"
        secondaryActionLabel="Gabung Data"
        onSecondaryAction={() => {
          if (pendingImportDb) {
            onImportDatabase(pendingImportDb, 'merge');
            onToast('success', 'Data backup berhasil digabung dengan data saat ini.');
          }
          setPendingImportDb(null);
        }}
        onConfirm={() => {
          if (pendingImportDb) {
            onImportDatabase(pendingImportDb, 'overwrite');
            onToast('success', 'Seluruh database berhasil dipulihkan (timpa penuh).');
          }
          setPendingImportDb(null);
        }}
        onCancel={() => setPendingImportDb(null)}
      />

      {/* Confirm Empty or Demo Reset */}
      <ConfirmModal
        open={confirmResetStep !== 'none'}
        title={
          confirmResetStep === 'empty'
            ? 'Kosongkan Seluruh Database?'
            : 'Muat Ulang Data Contoh?'
        }
        description={
          confirmResetStep === 'empty'
            ? 'Semua Agenda Sale, Transaksi, dan Database Buyer saat ini akan dihapus (Profil Toko tetap dipertahankan). Pastikan Anda sudah Export Backup jika diperlukan.'
            : 'Data saat ini akan diganti dengan skenario contoh Sale #50 → Sale #51 → Sale #52.'
        }
        confirmLabel={confirmResetStep === 'empty' ? 'Ya, Kosongkan Data' : 'Ya, Muat Data Contoh'}
        tone={confirmResetStep === 'empty' ? 'danger' : 'primary'}
        onConfirm={() => {
          if (confirmResetStep === 'empty') {
            onResetEmpty();
            onToast('info', 'Semua transaksi dan data contoh telah dikosongkan.');
          } else {
            onRestoreDemo();
            onToast('success', 'Data contoh Sale #50 → #52 dimuat ulang.');
          }
          setConfirmResetStep('none');
        }}
        onCancel={() => setConfirmResetStep('none')}
      />

      {/* Confirm Delete Single Agenda Sale */}
      <ConfirmModal
        open={Boolean(deleteSaleTarget)}
        title="Hapus Data Agenda Sale?"
        description={(() => {
          if (!deleteSaleTarget) return '';
          const saleTrx = db.transaksi.filter((t) => t.id_sale === deleteSaleTarget.id_sale);
          const parkedCnt = saleTrx.filter((t) => t.status_kirim === 'Parkir').length;
          const unpaidCnt = saleTrx.filter(
            (t) => t.status_kirim !== 'Batal' && t.status_bayar === 'Belum Bayar'
          ).length;
          const warnParts: string[] = [];
          if (parkedCnt > 0) warnParts.push(`${parkedCnt} item Parkir`);
          if (unpaidCnt > 0) warnParts.push(`${unpaidCnt} item Belum Bayar`);
          const warnLine =
            warnParts.length > 0
              ? `\n\nPERHATIAN: Agenda ini masih memiliki ${warnParts.join(' dan ')} yang juga akan ikut terhapus! Pastikan sudah di-Export ke Excel terlebih dahulu.`
              : '\n\nDatabase Buyer & alamat pelanggan tetap aman dipertahankan.';
          return `Agenda "${deleteSaleTarget.nama_sale}" (${formatTanggal(deleteSaleTarget.tanggal)}) beserta ${saleTrx.length} transaksi di dalamnya akan dihapus dari localStorage.${warnLine}`;
        })()}
        confirmLabel="Ya, Hapus Agenda Sale"
        tone="danger"
        onConfirm={() => {
          if (deleteSaleTarget) {
            onDeleteSale(deleteSaleTarget.id_sale);
            onToast(
              'info',
              `Agenda "${deleteSaleTarget.nama_sale}" dan seluruh transaksinya berhasil dihapus.`
            );
          }
          setDeleteSaleTarget(null);
        }}
        onCancel={() => setDeleteSaleTarget(null)}
      />
    </div>
  );
};
