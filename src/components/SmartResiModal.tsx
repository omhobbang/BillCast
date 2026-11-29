import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  HelpCircle,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ActiveSaleBuyerCandidate,
  extractResiFromPdfFile,
  ResiPreviewRow,
} from '../utils/pdfResiParser';

export const COURIER_PRESETS = [
  'COD',
  'JNE',
  'J&T Express',
  'SPX Express',
  'SiCepat',
  'Anteraja',
  'Ninja Xpress',
  'Lion Parcel',
  'ID Express',
  'POS Indonesia',
  'TIKI',
] as const;

export interface SmartResiAssignment {
  usernameIg: string;
  idSale?: string;
  ekspedisi: string;
  resi: string;
}

interface SmartResiModalProps {
  open: boolean;
  saleName: string;
  activeBuyers: ActiveSaleBuyerCandidate[];
  onApply: (assignments: SmartResiAssignment[]) => void;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface PreviewRowState extends ResiPreviewRow {
  explicitlySkipped?: boolean;
  selectedSaleId?: string;
}

function makeBuyerOptionKey(usernameIg: string, idSale?: string): string {
  return `${idSale || ''}::${usernameIg}`;
}

export const SmartResiModal: React.FC<SmartResiModalProps> = ({
  open,
  saleName,
  activeBuyers,
  onApply,
  onClose,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [fileName, setFileName] = useState('');
  const [totalPages, setTotalPages] = useState(0);
  const [isImageOnlyPdf, setIsImageOnlyPdf] = useState(false);
  const [parseError, setParseError] = useState('');
  const [previewRows, setPreviewRows] = useState<PreviewRowState[]>([]);
  const [bulkCourier, setBulkCourier] = useState('');

  const buyerByOptionKey = useMemo(() => {
    const map = new Map<string, ActiveSaleBuyerCandidate>();
    activeBuyers.forEach((b) => {
      map.set(makeBuyerOptionKey(b.username_ig, b.idSale), b);
    });
    return map;
  }, [activeBuyers]);

  const buyerByUsername = useMemo(() => {
    const map = new Map<string, ActiveSaleBuyerCandidate[]>();
    activeBuyers.forEach((b) => {
      const list = map.get(b.username_ig) || [];
      list.push(b);
      map.set(b.username_ig, list);
    });
    return map;
  }, [activeBuyers]);

  const resetTemporaryState = () => {
    setIsParsing(false);
    setFileName('');
    setTotalPages(0);
    setIsImageOnlyPdf(false);
    setParseError('');
    setPreviewRows([]);
    setBulkCourier('');
  };

  const handleClose = () => {
    resetTemporaryState();
    onClose();
  };

  const handleProcessPdfFile = async (file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      onToast('error', 'Harap pilih file berformat PDF (.pdf).');
      return;
    }

    setIsParsing(true);
    setFileName(file.name);
    setTotalPages(0);
    setIsImageOnlyPdf(false);
    setParseError('');
    setPreviewRows([]);
    setBulkCourier('');

    try {
      const result = await extractResiFromPdfFile(file, activeBuyers);
      setTotalPages(result.totalPages);
      if (result.detectedCourierHint) {
        setBulkCourier(result.detectedCourierHint);
      }

      if (result.isImageOnly) {
        setIsImageOnlyPdf(true);
        setPreviewRows([]);
      } else {
        setPreviewRows(
          result.rows.map((r) => {
            const matchedList = r.selectedUsername
              ? buyerByUsername.get(r.selectedUsername) || []
              : [];
            return {
              ...r,
              selectedSaleId: matchedList.length === 1 ? matchedList[0].idSale : undefined,
              explicitlySkipped: false,
            };
          })
        );
      }
    } catch {
      setParseError(
        'Gagal membaca file PDF ini. Pastikan file PDF tidak rusak atau tidak dikunci password.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleProcessPdfFile(file);
    }
    e.target.value = '';
  };

  const updateRow = (id: string, patch: Partial<PreviewRowState>) => {
    setPreviewRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: string) => {
    setPreviewRows((prev) => prev.filter((r) => r.id !== id));
  };

  const applyBulkCourier = (overwriteExisting: boolean) => {
    const clean = bulkCourier.trim();
    if (!clean) {
      onToast('error', 'Pilih atau ketik nama ekspedisi terlebih dahulu.');
      return;
    }
    let updatedCount = 0;
    setPreviewRows((prev) =>
      prev.map((row) => {
        if (row.explicitlySkipped) return row;
        if (!overwriteExisting && row.courier.trim()) return row;
        updatedCount += 1;
        return { ...row, courier: clean };
      })
    );
    onToast(
      'info',
      updatedCount > 0
        ? `Ekspedisi "${clean}" diterapkan ke ${updatedCount} baris.`
        : 'Semua baris aktif sudah memiliki nama ekspedisi.'
    );
  };

  const stats = useMemo(() => {
    let exact = 0;
    let fuzzy = 0;
    let conflictUnresolved = 0;
    let readyCount = 0;
    let missingCourierCount = 0;
    let missingResiCount = 0;
    let skippedOrUnmatched = 0;

    for (const row of previewRows) {
      const hasBuyer = Boolean(row.selectedUsername);
      const hasTracking = Boolean(row.trackingNumber.trim());
      const hasCourier = Boolean(row.courier.trim());

      if (row.matchStatus === 'exact') exact += 1;
      if (row.matchStatus === 'fuzzy') fuzzy += 1;
      if (row.matchStatus === 'conflict' && !row.selectedUsername && !row.explicitlySkipped) {
        conflictUnresolved += 1;
      }

      if (!row.explicitlySkipped && hasBuyer) {
        if (hasTracking && hasCourier) {
          readyCount += 1;
        } else if (hasTracking && !hasCourier) {
          missingCourierCount += 1;
        } else if (!hasTracking && hasCourier) {
          missingResiCount += 1;
        }
      } else if (!row.explicitlySkipped && row.matchStatus === 'unmatched') {
        skippedOrUnmatched += 1;
      }
    }

    return {
      total: previewRows.length,
      exact,
      fuzzy,
      conflictUnresolved,
      readyCount,
      missingCourierCount,
      missingResiCount,
      skippedOrUnmatched,
    };
  }, [previewRows]);

  const handleConfirmApply = () => {
    if (stats.conflictUnresolved > 0) {
      onToast(
        'error',
        `Masih ada ${stats.conflictUnresolved} baris konflik/nama ganda yang belum dipilih buyer-nya atau dilewati.`
      );
      return;
    }

    if (stats.missingCourierCount > 0) {
      onToast(
        'error',
        `Masih ada ${stats.missingCourierCount} baris yang nomor resinya terisi tetapi nama ekspedisinya belum diisi. Ekspedisi & no. resi wajib diisi berbarengan.`
      );
      return;
    }

    if (stats.missingResiCount > 0) {
      onToast(
        'error',
        `Masih ada ${stats.missingResiCount} baris yang nama ekspedisinya terisi tetapi nomor resinya masih kosong.`
      );
      return;
    }

    const validAssignments: SmartResiAssignment[] = previewRows
      .filter(
        (r) =>
          !r.explicitlySkipped &&
          r.selectedUsername &&
          r.trackingNumber.trim() &&
          r.courier.trim()
      )
      .map((r) => ({
        usernameIg: r.selectedUsername,
        idSale: r.selectedSaleId,
        ekspedisi: r.courier.trim(),
        resi: r.trackingNumber.trim(),
      }));

    if (validAssignments.length === 0) {
      onToast(
        'error',
        'Belum ada pasangan buyer, nama ekspedisi, dan nomor resi yang siap diterapkan.'
      );
      return;
    }

    onApply(validAssignments);
    resetTemporaryState();
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-resi-modal-title"
    >
      <datalist id="smart-resi-ekspedisi-list">
        {COURIER_PRESETS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <div className="flex w-full max-w-6xl max-h-[92vh] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="smart-resi-modal-title" className="text-base font-extrabold text-slate-900">
                Smart Upload Resi PDF
              </h3>
              <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                {saleName}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Unggah PDF resi dari ekspedisi/marketplace untuk mencocokkan nama penerima dengan{' '}
              <strong>{activeBuyers.length} paket menunggu input ekspedisi &amp; resi</strong>{' '}
              (ekspedisi otomatis dibaca dari kode resi, header/footer PDF, maupun nama file).
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 shrink-0"
            aria-label="Tutup modal Smart Upload Resi PDF"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Privacy / RAM-only guarantee */}
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-950">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
            <p className="leading-relaxed">
              <strong>100% Diproses di Browser (RAM):</strong> File PDF tidak dikirim ke server mana
              pun dan teks mentah PDF <strong>tidak disimpan ke localStorage</strong>. Hanya data{' '}
              <strong>Ekspedisi + Nomor Resi</strong> yang Anda konfirmasi lewat tombol{' '}
              <strong>Terapkan Resi</strong> yang akan masuk ke database pengiriman.
            </p>
          </div>

          {/* Upload Area */}
          <div className="flex flex-col gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 border border-blue-200 text-blue-700">
                <FileUp className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {fileName ? `File dipilih: ${fileName}` : 'Pilih File PDF Resi Pengiriman'}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {totalPages > 0
                    ? `${totalPages} halaman dipindai · ${previewRows.length} baris kandidat resi ditemukan`
                    : 'Mendukung PDF label/manifest berbasis teks (JNE, J&T, SiCepat, Anteraja, SPX, dll.)'}
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isParsing || activeBuyers.length === 0}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 transition-colors"
              >
                {isParsing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memproses PDF...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    {previewRows.length > 0 ? 'Ganti File PDF' : 'Pilih File PDF'}
                  </>
                )}
              </button>
            </div>
          </div>

          {activeBuyers.length === 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              Semua paket pada cakupan pengiriman ini sudah terisi ekspedisi &amp; nomor resinya,
              atau belum ada paket berstatus <strong>Lunas &amp; Kirim</strong> yang menunggu input
              resi.
            </div>
          )}

          {/* Async Loading State */}
          {isParsing && (
            <div className="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white py-10">
              <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
              <p className="text-sm font-bold text-slate-800">
                Sedang mengekstrak &amp; mencocokkan data PDF...
              </p>
              <p className="text-xs text-slate-500">
                Proses berjalan lokal di browser, mohon tunggu sebentar.
              </p>
            </div>
          )}

          {/* Error Notice */}
          {parseError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Image-only / Scanned PDF Notice */}
          {isImageOnlyPdf && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-sm text-amber-950">
                  PDF Tidak Memiliki Teks yang Bisa Diekstrak
                </p>
                <p className="leading-relaxed text-amber-900">
                  File <strong>{fileName}</strong> kemungkinan berupa hasil scan atau gambar tanpa
                  lapisan teks (<em>image-only PDF</em>). Silakan unggah file PDF teks asli yang
                  diunduh langsung dari sistem ekspedisi/marketplace, atau gunakan input{' '}
                  <strong>Ekspedisi + No. Resi</strong> manual di halaman{' '}
                  <strong>Pengiriman &amp; Resi</strong>.
                </p>
              </div>
            </div>
          )}

          {/* Text PDF with 0 rows */}
          {!isParsing && !parseError && !isImageOnlyPdf && fileName && previewRows.length === 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <FileText className="h-5 w-5 shrink-0 text-slate-500 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-slate-900">
                  Tidak Ditemukan Pasangan Nama &amp; Nomor Resi
                </p>
                <p className="leading-relaxed">
                  Teks PDF terbaca, namun format label/manifest tidak memuat nomor resi yang cocok.
                  Pastikan PDF memuat label resi pengiriman, atau masukkan ekspedisi &amp; nomor resi
                  secara manual di halaman <strong>Pengiriman &amp; Resi</strong>.
                </p>
              </div>
            </div>
          )}

          {/* Preview Table */}
          {!isParsing && previewRows.length > 0 && (
            <div className="space-y-3">
              {/* Summary Bar & Bulk Courier Helper */}
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700">
                    Total: {stats.total} baris
                  </span>
                  <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                    Siap diterapkan: {stats.readyCount}
                  </span>
                  {stats.fuzzy > 0 && (
                    <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-800">
                      Mirip (cek): {stats.fuzzy}
                    </span>
                  )}
                  {stats.missingCourierCount > 0 && (
                    <span className="rounded-md border border-amber-300 bg-amber-100 px-2.5 py-1 font-bold text-amber-900">
                      Ekspedisi belum diisi: {stats.missingCourierCount}
                    </span>
                  )}
                  {stats.conflictUnresolved > 0 && (
                    <span className="rounded-md border border-amber-300 bg-amber-100 px-2.5 py-1 font-bold text-amber-900">
                      Konflik Nama Ganda: {stats.conflictUnresolved} (wajib pilih manual)
                    </span>
                  )}
                </div>

                {/* Bulk courier helper */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    list="smart-resi-ekspedisi-list"
                    value={bulkCourier}
                    onChange={(e) => setBulkCourier(e.target.value)}
                    placeholder="Isi ekspedisi massal..."
                    className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => applyBulkCourier(false)}
                    className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 transition-colors"
                  >
                    Isi yang Kosong
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBulkCourier(true)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    Samakan Semua
                  </button>
                </div>
              </div>

              {stats.conflictUnresolved > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                  <span>
                    Ditemukan <strong>{stats.conflictUnresolved} baris</strong> dengan nama penerima
                    ganda/mirip lebih dari satu paket. Pilih buyer/pengiriman tujuan secara manual
                    pada dropdown atau klik <strong>Lewati</strong> / hapus baris.
                  </span>
                </div>
              )}

              {stats.missingCourierCount > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                  <span>
                    Ada <strong>{stats.missingCourierCount} baris</strong> yang nomor resinya sudah
                    terbaca tetapi nama ekspedisinya belum terdeteksi. Lengkapi kolom{' '}
                    <strong>Ekspedisi</strong> per baris atau gunakan fitur{' '}
                    <strong>Isi ekspedisi massal</strong> di kanan atas tabel.
                  </span>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="px-2.5 py-2.5">Nama di PDF</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Ekspedisi (Wajib)</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Nomor Resi (Wajib)</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Status Kecocokan</th>
                      <th className="px-2.5 py-2.5">Buyer Tujuan ({saleName})</th>
                      <th className="sticky right-0 z-10 bg-slate-50 border-l border-slate-200 px-3 py-2.5 text-right whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((row) => {
                      const isConflict =
                        row.matchStatus === 'conflict' &&
                        !row.selectedUsername &&
                        !row.explicitlySkipped;
                      const missingCourier =
                        !row.explicitlySkipped &&
                        Boolean(row.selectedUsername) &&
                        Boolean(row.trackingNumber.trim()) &&
                        !row.courier.trim();
                      const missingResi =
                        !row.explicitlySkipped &&
                        Boolean(row.selectedUsername) &&
                        Boolean(row.courier.trim()) &&
                        !row.trackingNumber.trim();

                      const sortedCandidates = [...activeBuyers].sort((a, b) => {
                        const aHint = row.candidateUsernames.includes(a.username_ig) ? 0 : 1;
                        const bHint = row.candidateUsernames.includes(b.username_ig) ? 0 : 1;
                        if (aHint !== bHint) return aHint - bHint;
                        return (a.nama_penerima || a.username_ig).localeCompare(
                          b.nama_penerima || b.username_ig
                        );
                      });

                      const selectedOptionVal = row.explicitlySkipped
                        ? '__SKIP__'
                        : row.selectedUsername
                        ? row.selectedSaleId
                          ? makeBuyerOptionKey(row.selectedUsername, row.selectedSaleId)
                          : (() => {
                              const found = buyerByUsername.get(row.selectedUsername) || [];
                              return found.length === 1
                                ? makeBuyerOptionKey(found[0].username_ig, found[0].idSale)
                                : '';
                            })()
                        : '';

                      const matchedCandidate = selectedOptionVal
                        ? buyerByOptionKey.get(selectedOptionVal)
                        : row.selectedUsername
                        ? (buyerByUsername.get(row.selectedUsername) || [])[0]
                        : undefined;

                      const needsAttention = isConflict || missingCourier || missingResi;

                      return (
                        <tr
                          key={row.id}
                          className={`group ${
                            row.explicitlySkipped
                              ? 'bg-slate-50'
                              : needsAttention
                              ? 'bg-amber-50'
                              : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <td
                            className={`px-2.5 py-2.5 align-top min-w-[140px] ${
                              row.explicitlySkipped ? 'text-slate-400' : ''
                            }`}
                          >
                            <p className="font-semibold text-slate-900">{row.pdfName}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Halaman {row.pageNumber}
                              {row.matchStatus === 'conflict' &&
                                row.candidateUsernames.length > 0 && (
                                  <span className="ml-1.5 text-amber-800 font-medium">
                                    · Kandidat:{' '}
                                    {row.candidateUsernames.map((u) => `@${u}`).join(', ')}
                                  </span>
                                )}
                            </p>
                          </td>

                          <td className="px-2.5 py-2.5 align-top">
                            <input
                              type="text"
                              list="smart-resi-ekspedisi-list"
                              value={row.courier}
                              onChange={(e) => updateRow(row.id, { courier: e.target.value })}
                              placeholder="JNE, J&T, SPX..."
                              className={`w-32 rounded-lg border px-2 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none ${
                                missingCourier
                                  ? 'border-amber-500 bg-amber-50 focus:border-amber-600'
                                  : 'border-slate-300 bg-white focus:border-blue-600'
                              }`}
                            />
                            {missingCourier && (
                              <p className="mt-1 text-[10px] font-semibold text-amber-800">
                                Wajib diisi bersama resi
                              </p>
                            )}
                          </td>

                          <td className="px-2.5 py-2.5 align-top">
                            <input
                              type="text"
                              value={row.trackingNumber}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  trackingNumber: e.target.value.toUpperCase(),
                                })
                              }
                              placeholder="Masukkan no. resi..."
                              className={`w-40 rounded-lg border px-2 py-1.5 font-mono text-xs font-bold text-slate-900 focus:outline-none ${
                                missingResi
                                  ? 'border-amber-500 bg-amber-50 focus:border-amber-600'
                                  : 'border-slate-300 bg-white focus:border-blue-600'
                              }`}
                            />
                            {missingResi && (
                              <p className="mt-1 text-[10px] font-semibold text-amber-800">
                                Nomor resi wajib diisi
                              </p>
                            )}
                          </td>

                          <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                            {row.explicitlySkipped ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                Dilewati
                              </span>
                            ) : row.matchStatus === 'exact' ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Cocok
                              </span>
                            ) : row.matchStatus === 'fuzzy' ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                <HelpCircle className="h-3 w-3" />
                                Mirip (Cek Ulang)
                              </span>
                            ) : row.matchStatus === 'conflict' && !row.selectedUsername ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                <AlertTriangle className="h-3 w-3" />
                                Konflik / Nama Ganda
                              </span>
                            ) : row.selectedUsername ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Dipilih Manual
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                Tidak Cocok
                              </span>
                            )}
                          </td>

                          <td className="px-2.5 py-2.5 align-top">
                            <select
                              value={selectedOptionVal}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '__SKIP__') {
                                  updateRow(row.id, {
                                    selectedUsername: '',
                                    selectedSaleId: undefined,
                                    explicitlySkipped: true,
                                  });
                                } else if (!val) {
                                  updateRow(row.id, {
                                    selectedUsername: '',
                                    selectedSaleId: undefined,
                                    explicitlySkipped: false,
                                  });
                                } else {
                                  const sepIdx = val.indexOf('::');
                                  const salePart = sepIdx >= 0 ? val.slice(0, sepIdx) : '';
                                  const userPart = sepIdx >= 0 ? val.slice(sepIdx + 2) : val;
                                  updateRow(row.id, {
                                    selectedUsername: userPart,
                                    selectedSaleId: salePart || undefined,
                                    explicitlySkipped: false,
                                  });
                                }
                              }}
                              className={`w-full min-w-[200px] max-w-[260px] rounded-lg border px-2 py-1.5 text-xs font-medium focus:outline-none ${
                                isConflict
                                  ? 'border-amber-400 bg-white text-slate-900 focus:border-amber-600'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-600'
                              }`}
                            >
                              <option value="">
                                {isConflict
                                  ? '-- Pilih Buyer (Wajib Diselesaikan) --'
                                  : '-- Belum Dipilih --'}
                              </option>
                              <option value="__SKIP__">-- Lewati baris ini --</option>
                              {sortedCandidates.map((b) => {
                                const optKey = makeBuyerOptionKey(b.username_ig, b.idSale);
                                const isConflictCandidate =
                                  row.matchStatus === 'conflict' &&
                                  row.candidateUsernames.includes(b.username_ig);
                                return (
                                  <option key={optKey} value={optKey}>
                                    {isConflictCandidate ? '[Kandidat] ' : ''}
                                    {b.nama_penerima || '(Tanpa Nama)'} (@{b.username_ig}) —{' '}
                                    {b.statusSummary}
                                  </option>
                                );
                              })}
                            </select>
                            {matchedCandidate && !row.explicitlySkipped && (
                              <p className="mt-1 text-[11px] text-slate-500">
                                {matchedCandidate.statusSummary}
                              </p>
                            )}
                          </td>

                          <td
                            className={`sticky right-0 z-10 border-l border-slate-100 px-3 py-2.5 align-top text-right whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] ${
                              row.explicitlySkipped
                                ? 'bg-slate-50'
                                : needsAttention
                                ? 'bg-amber-50'
                                : 'bg-white group-hover:bg-slate-50'
                            }`}
                          >
                            <div className="inline-flex items-center gap-1">
                              {!row.explicitlySkipped && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRow(row.id, {
                                      selectedUsername: '',
                                      selectedSaleId: undefined,
                                      explicitlySkipped: true,
                                    })
                                  }
                                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                                  title="Lewati baris ini"
                                >
                                  Lewati
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeRow(row.id)}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                title="Hapus baris dari preview"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-slate-500">
            {previewRows.length > 0 ? (
              <>
                <span className="font-bold text-slate-800">{stats.readyCount}</span> paket siap
                diperbarui (Ekspedisi + No. Resi) pada <strong>{saleName}</strong>.
              </>
            ) : (
              'Hasil preview hanya berada di memori sementara (RAM) sampai tombol Terapkan Resi ditekan.'
            )}
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isParsing || stats.readyCount === 0}
              onClick={handleConfirmApply}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Terapkan Resi ({stats.readyCount})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
