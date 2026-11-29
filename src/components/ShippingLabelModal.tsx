import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileDown,
  Package,
  Printer,
  Truck,
  X,
} from 'lucide-react';
import { formatRupiah } from '../utils/format';
import { downloadShippingLabelPdf, ShippingLabelItem } from '../utils/shippingLabelPdf';

export interface ShippingLabelModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  confirmLabel: string;
  labelTitle: string;
  usernameIg: string;
  initialSenderName: string;
  initialSenderPhone: string;
  initialReceiverName: string;
  initialReceiverPhone: string;
  initialReceiverAddress: string;
  items: ShippingLabelItem[];
  isCod?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ShippingLabelModal: React.FC<ShippingLabelModalProps> = ({
  open,
  title,
  subtitle,
  confirmLabel,
  labelTitle,
  usernameIg,
  initialSenderName,
  initialSenderPhone,
  initialReceiverName,
  initialReceiverPhone,
  initialReceiverAddress,
  items,
  isCod = false,
  onConfirm,
  onCancel,
  onToast,
}) => {
  const [senderName, setSenderName] = useState(initialSenderName);
  const [senderPhone, setSenderPhone] = useState(initialSenderPhone);
  const [receiverName, setReceiverName] = useState(initialReceiverName);
  const [receiverPhone, setReceiverPhone] = useState(initialReceiverPhone);
  const [receiverAddress, setReceiverAddress] = useState(initialReceiverAddress);
  const [hidePrices, setHidePrices] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSenderName(initialSenderName);
    setSenderPhone(initialSenderPhone);
    setReceiverName(initialReceiverName);
    setReceiverPhone(initialReceiverPhone);
    setReceiverAddress(initialReceiverAddress);
    setHidePrices(false);
  }, [
    open,
    usernameIg,
    initialSenderName,
    initialSenderPhone,
    initialReceiverName,
    initialReceiverPhone,
    initialReceiverAddress,
  ]);

  if (!open) return null;

  const totalQty = items.reduce((sum, item) => sum + item.qty, 0);
  const totalHarga = items.reduce((sum, item) => sum + item.subtotal, 0);
  const parkedCount = items.filter((i) => i.isParked).length;
  const currentCount = items.length - parkedCount;
  const missingReceiverInfo =
    !receiverName.trim() || !receiverPhone.trim() || !receiverAddress.trim();

  const handlePrintA6 = () => {
    try {
      window.print();
    } catch {
      onToast(
        'error',
        'Print langsung tidak tersedia di browser ini. Gunakan tombol Save as PDF (A6).'
      );
    }
  };

  const handleSavePdfA6 = () => {
    try {
      const fileName = downloadShippingLabelPdf({
        username_ig: usernameIg,
        senderName: senderName.trim() || '-',
        senderPhone: senderPhone.trim() || '-',
        receiverName: receiverName.trim() || '-',
        receiverPhone: receiverPhone.trim() || '-',
        receiverAddress: receiverAddress.trim() || '-',
        items,
        hidePrices,
        labelTitle,
        isCod,
      });
      onToast('success', `Resi A6 tersimpan sebagai PDF (${fileName}).`);
    } catch {
      onToast('error', 'Gagal membuat file PDF A6. Silakan coba lagi.');
    }
  };

  const renderLabelSheet = (isPrintMode: boolean) => (
    <div
      className={
        isPrintMode
          ? 'w-full bg-white text-slate-950 font-sans text-[11px] leading-snug'
          : 'mx-auto w-full max-w-[330px] rounded-lg border-2 border-slate-800 bg-white p-3.5 text-slate-950 shadow-sm text-[11px] leading-snug'
      }
    >
      {/* Label Header */}
      <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
        <span className="text-[10px] font-extrabold tracking-wider uppercase text-slate-900">
          RESI PACKING · A6
        </span>
        <span className="font-mono text-[9px] font-bold uppercase text-slate-700">
          {labelTitle}
        </span>
      </div>

      {/* Pengirim */}
      <div className="flex items-stretch justify-between gap-2 border-b border-slate-300 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Pengirim</p>
          <p className="text-xs font-extrabold text-slate-900">{senderName.trim() || '-'}</p>
          <p className="font-mono text-[10px] text-slate-700">
            WA Toko: {senderPhone.trim() || '-'}
          </p>
        </div>
        {isCod && (
          <div className="flex shrink-0 items-center justify-center rounded border-2 border-slate-900 px-2.5 leading-none">
            <span className="text-[28px] font-black tracking-wider text-slate-950 leading-none">
              COD
            </span>
          </div>
        )}
      </div>

      {/* Penerima */}
      <div className="my-2 rounded border border-slate-800 bg-slate-50/80 p-2">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-600">
          Penerima (@{usernameIg})
        </p>
        <p className="mt-0.5 text-xs font-extrabold text-slate-950">
          {receiverName.trim() || <span className="italic text-slate-400">Belum diisi</span>}
        </p>
        <p className="font-mono text-[10px] font-bold text-slate-800">
          WA: {receiverPhone.trim() || '-'}
        </p>
        <p className="mt-1 whitespace-pre-line text-[10px] text-slate-800">
          {receiverAddress.trim() || (
            <span className="italic text-slate-400">Alamat lengkap belum diisi</span>
          )}
        </p>
      </div>

      {/* Daftar Item */}
      <div className="mt-2">
        <div className="flex items-center justify-between border-b border-slate-900 pb-1 text-[9px] font-extrabold uppercase tracking-wider text-slate-800">
          <span>
            Daftar Item ({items.length} baris · {totalQty} pcs)
          </span>
          {!hidePrices && <span>Harga</span>}
        </div>

        <ul className="divide-y divide-slate-200 py-1">
          {items.map((item, idx) => (
            <li
              key={item.id_trx}
              className="flex items-start justify-between gap-2 py-1 text-[10px]"
            >
              <span className="min-w-0 flex-1 text-slate-900">
                <span className="font-semibold">{idx + 1}. </span>
                {item.isParked && (
                  <span className="mr-1 font-bold text-amber-800">[Parkir]</span>
                )}
                <span>{item.nama_item}</span>
              </span>
              <span className="shrink-0 font-mono text-right tabular-nums">
                <span className="font-bold text-slate-800">{item.qty}x</span>
                {!hidePrices && (
                  <span className="ml-2 font-bold text-slate-950">
                    {formatRupiah(item.subtotal)}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-1 flex items-center justify-between border-t-2 border-slate-900 pt-1.5 text-[10px] font-extrabold">
          <span>Total Qty: {totalQty} pcs</span>
          {!hidePrices ? (
            <span className="font-mono text-xs tabular-nums">
              Total: {formatRupiah(totalHarga)}
            </span>
          ) : (
            <span className="font-normal text-[9px] text-slate-500">
              Nominal harga disembunyikan
            </span>
          )}
        </div>
      </div>

      <p className="mt-2 text-center text-[9px] italic text-slate-500">
        Harap rekam video unboxing saat paket dibuka. Terima kasih!
      </p>
    </div>
  );

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 backdrop-blur-[1px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shipping-label-modal-title"
      >
        <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          {/* Top Modal Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <h3
                  id="shipping-label-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  {title}
                </h3>
                <p className="text-xs text-slate-500">
                  {subtitle ||
                    `Cek ulang data pengiriman & daftar barang untuk @${usernameIg} sebelum cetak label A6 dan proses kirim.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Tutup pop-up resi packing"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Editable Form & Full Item Checklist */}
              <div className="space-y-5 lg:col-span-7">
                {missingReceiverInfo && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                    <p>
                      Sebagian data penerima (nama / no. WA / alamat lengkap) masih kosong. Anda bisa
                      melengkapinya langsung di form bawah ini sebelum cetak label A6.
                    </p>
                  </div>
                )}

                {/* Pengirim */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    1. Data Pengirim (Toko Seller)
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nama Pengirim (Nama Toko)
                      </label>
                      <input
                        type="text"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nomor WA Toko Seller
                      </label>
                      <input
                        type="text"
                        value={senderPhone}
                        onChange={(e) => setSenderPhone(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Penerima */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      2. Data Penerima
                    </p>
                    <span className="font-mono text-xs font-bold text-blue-700">
                      @{usernameIg}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nama Penerima
                      </label>
                      <input
                        type="text"
                        placeholder="Nama lengkap penerima"
                        value={receiverName}
                        onChange={(e) => setReceiverName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nomor WA Penerima
                      </label>
                      <input
                        type="text"
                        placeholder="08xxxxxxxxxx"
                        value={receiverPhone}
                        onChange={(e) => setReceiverPhone(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Alamat Lengkap Penerima
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Jalan, RT/RW, Kelurahan, Kecamatan, Kota, Kode Pos"
                        value={receiverAddress}
                        onChange={(e) => setReceiverAddress(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Daftar Barang & Harga untuk Pengecekan Seller */}
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-slate-600" />
                      <span className="text-xs font-extrabold text-slate-900">
                        3. Pengecekan Ulang Barang ({items.length} baris · {totalQty} pcs)
                      </span>
                    </div>
                    {parkedCount > 0 && currentCount > 0 && (
                      <span className="text-[11px] font-semibold text-amber-800">
                        {currentCount} sesi ini + {parkedCount} barang parkir
                      </span>
                    )}
                  </div>

                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {items.map((item, idx) => (
                      <div
                        key={item.id_trx}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">
                            {idx + 1}. {item.nama_item}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            <span
                              className={
                                item.isParked
                                  ? 'font-semibold text-amber-700'
                                  : 'font-medium text-blue-700'
                              }
                            >
                              {item.sourceLabel}
                            </span>{' '}
                            · {item.qty} pcs × {formatRupiah(item.harga_satuan)}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-900 tabular-nums shrink-0">
                          {formatRupiah(item.subtotal)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3">
                    <span className="text-xs font-bold text-slate-700">
                      Total Nilai Seluruh Barang ({totalQty} pcs)
                    </span>
                    <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatRupiah(totalHarga)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Hide Harga Toggle + Live A6 Label Preview */}
              <div className="space-y-4 lg:col-span-5">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 hover:bg-slate-100/70 transition-colors">
                  <input
                    type="checkbox"
                    checked={hidePrices}
                    onChange={(e) => setHidePrices(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <div className="space-y-0.5">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      {hidePrices ? (
                        <EyeOff className="h-3.5 w-3.5 text-blue-700" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 text-slate-500" />
                      )}
                      Sembunyikan Harga di Cetakan (Privasi Harga)
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Jika dicentang, nominal harga per item &amp; total harga tidak akan ikut
                      dicetak atau masuk PDF.
                    </p>
                  </div>
                </label>

                <div className="rounded-xl border border-slate-200 bg-slate-100/80 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>Preview Cetakan Kertas A6 (105 × 148 mm)</span>
                    <span className="font-mono text-[10px] text-slate-500">Tempel di Dus</span>
                  </div>
                  {renderLabelSheet(false)}
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Bottom Action Bar */}
          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrintA6}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Langsung (A6)
              </button>
              <button
                type="button"
                onClick={handleSavePdfA6}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <FileDown className="h-3.5 w-3.5" />
                Save as PDF (A6)
              </button>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 transition-colors"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {confirmLabel}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated A6 Print Portal rendered directly to document.body */}
      {createPortal(
        <div id="billcast-print-portal">{renderLabelSheet(true)}</div>,
        document.body
      )}
    </>
  );
};
