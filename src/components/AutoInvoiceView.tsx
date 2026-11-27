import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileImage,
  MapPin,
  Package,
  Search,
  UserPlus,
} from 'lucide-react';
import { getSessionShipping } from '../storage/db';
import { BillCastDatabase, DatabaseBuyer, Transaksi } from '../types';
import { formatRupiah, formatTanggal, parseNumericInput } from '../utils/format';
import { generateInvoiceText, renderInvoiceCanvas } from '../utils/invoiceCanvas';

interface AutoInvoiceViewProps {
  db: BillCastDatabase;
  selectedSaleId: string;
  onSelectSaleId: (id: string) => void;
  onSaveSessionShipping: (idSale: string, usernameIg: string, amount: number) => void;
  onUpsertBuyer: (buyer: DatabaseBuyer) => void;
  onMarkInvoiceAction: (idSale: string, usernameIg: string, action: 'text' | 'image') => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AutoInvoiceView: React.FC<AutoInvoiceViewProps> = ({
  db,
  selectedSaleId,
  onSelectSaleId,
  onSaveSessionShipping,
  onUpsertBuyer,
  onMarkInvoiceAction,
  onToast,
}) => {
  const activeSale = useMemo(() => {
    return (
      db.agenda_sale.find((s) => s.id_sale === selectedSaleId) ||
      db.agenda_sale.find((s) => s.status_sale === 'Aktif') ||
      db.agenda_sale[db.agenda_sale.length - 1]
    );
  }, [db.agenda_sale, selectedSaleId]);

  const [searchBuyer, setSearchBuyer] = useState('');
  const [selectedUsername, setSelectedUsername] = useState<string>('');
  const [editingAddress, setEditingAddress] = useState(false);

  // Quick Buyer Address Form state
  const [buyerForm, setBuyerForm] = useState<DatabaseBuyer>({
    username_ig: '',
    nama_penerima: '',
    no_wa: '',
    alamat_lengkap: '',
    kecamatan_kota: '',
    kode_pos: '',
    saldo_ongkir_parkir: 0,
    status_buyer: 'Aktif',
  });

  // Group unpaid items by username_ig for activeSale
  const buyerGroups = useMemo(() => {
    if (!activeSale) return [];
    const groups = new Map<string, Transaksi[]>();
    db.transaksi.forEach((t) => {
      if (
        t.id_sale === activeSale.id_sale &&
        t.status_kirim !== 'Batal' &&
        t.status_bayar === 'Belum Bayar'
      ) {
        const list = groups.get(t.username_ig) || [];
        list.push(t);
        groups.set(t.username_ig, list);
      }
    });

    const q = searchBuyer.trim().toLowerCase().replace(/^@/, '');
    return Array.from(groups.entries())
      .map(([username_ig, items]) => {
        const buyer = db.database_buyer.find((b) => b.username_ig === username_ig);
        const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
        const parkedCount = db.transaksi.filter(
          (t) => t.username_ig === username_ig && t.status_kirim === 'Parkir'
        ).length;
        return {
          username_ig,
          items,
          buyer,
          subtotal,
          parkedCount,
        };
      })
      .filter((g) => {
        if (!q) return true;
        return (
          g.username_ig.includes(q) ||
          (g.buyer?.nama_penerima || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.username_ig.localeCompare(b.username_ig));
  }, [db.transaksi, db.database_buyer, activeSale, searchBuyer]);

  useEffect(() => {
    if (buyerGroups.length === 0) {
      setSelectedUsername('');
      return;
    }
    const stillExists = buyerGroups.some((g) => g.username_ig === selectedUsername);
    if (!stillExists) {
      setSelectedUsername(buyerGroups[0].username_ig);
    }
  }, [buyerGroups, selectedUsername]);

  const currentGroup = useMemo(
    () => buyerGroups.find((g) => g.username_ig === selectedUsername) || null,
    [buyerGroups, selectedUsername]
  );

  const parkedItems = useMemo(() => {
    if (!currentGroup) return [];
    return db.transaksi
      .filter((t) => t.username_ig === currentGroup.username_ig && t.status_kirim === 'Parkir')
      .map((t) => ({
        ...t,
        sale_name: db.agenda_sale.find((s) => s.id_sale === t.id_sale)?.nama_sale || t.id_sale,
      }));
  }, [db.transaksi, db.agenda_sale, currentGroup]);

  const savedOngkir = useMemo(() => {
    if (!activeSale || !currentGroup) return 0;
    return getSessionShipping(db.transaksi, activeSale.id_sale, currentGroup.username_ig, true);
  }, [db.transaksi, activeSale, currentGroup]);

  const [ongkirInput, setOngkirInput] = useState<string>('0');
  const ongkirInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOngkirInput(savedOngkir > 0 ? String(savedOngkir) : '');
    setEditingAddress(false);
    if (currentGroup) {
      const existing = currentGroup.buyer;
      setBuyerForm({
        username_ig: currentGroup.username_ig,
        nama_penerima: existing?.nama_penerima || '',
        no_wa: existing?.no_wa || '',
        alamat_lengkap: existing?.alamat_lengkap || '',
        kecamatan_kota: existing?.kecamatan_kota || '',
        kode_pos: existing?.kode_pos || '',
        saldo_ongkir_parkir: existing?.saldo_ongkir_parkir || 0,
        status_buyer: existing?.status_buyer || 'Aktif',
      });
    }
  }, [currentGroup?.username_ig, activeSale?.id_sale]);

  const numericOngkir = parseNumericInput(ongkirInput);
  const currentSaldoOngkir = currentGroup?.buyer?.saldo_ongkir_parkir ?? 0;
  const requiresShippingInput =
    numericOngkir <= 0 && currentSaldoOngkir <= 0 && parkedItems.length === 0;

  const focusOngkirInput = () => {
    ongkirInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    ongkirInputRef.current?.focus();
  };

  const handleOngkirChange = (raw: string) => {
    const clean = raw.replace(/[^\d]/g, '');
    setOngkirInput(clean);
    if (activeSale && currentGroup) {
      onSaveSessionShipping(activeSale.id_sale, currentGroup.username_ig, parseNumericInput(clean));
    }
  };

  const invoiceParams = useMemo(() => {
    if (!activeSale || !currentGroup) return null;
    return {
      toko: db.pengaturan_toko,
      sale: activeSale,
      usernameIg: currentGroup.username_ig,
      buyer: currentGroup.buyer,
      sessionItems: currentGroup.items,
      parkedItems,
      ongkirSesiIni: numericOngkir,
    };
  }, [db.pengaturan_toko, activeSale, currentGroup, parkedItems, numericOngkir]);

  const invoiceText = useMemo(() => {
    if (!invoiceParams) return '';
    return generateInvoiceText(invoiceParams);
  }, [invoiceParams]);

  // Live Canvas Image Preview URL
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [copiedText, setCopiedText] = useState(false);
  const [copiedDest, setCopiedDest] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!invoiceParams) {
      setPreviewDataUrl('');
      return;
    }
    renderInvoiceCanvas(invoiceParams).then((canvas) => {
      if (!cancelled) {
        setPreviewDataUrl(canvas.toDataURL('image/png'));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [invoiceParams]);

  const handleCopyText = async () => {
    if (!invoiceText || !activeSale || !currentGroup) return;
    if (requiresShippingInput) {
      onToast('error', 'Isi Tarif Ongkir Tujuan terlebih dahulu sebelum menyalin teks invoice.');
      focusOngkirInput();
      return;
    }
    try {
      await navigator.clipboard.writeText(invoiceText);
      setCopiedText(true);
      onMarkInvoiceAction(activeSale.id_sale, currentGroup.username_ig, 'text');
      onToast('success', `Teks invoice @${currentGroup.username_ig} disalin ke clipboard.`);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      onToast('error', 'Gagal menyalin teks. Silakan salin manual dari kotak preview.');
    }
  };

  const handleDownloadImage = async (format: 'png' | 'jpeg') => {
    if (!invoiceParams || !activeSale || !currentGroup) return;
    if (requiresShippingInput) {
      onToast('error', 'Isi Tarif Ongkir Tujuan terlebih dahulu sebelum mengunduh gambar invoice.');
      focusOngkirInput();
      return;
    }
    const canvas = await renderInvoiceCanvas(invoiceParams);
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(mime, 0.94);
    const link = document.createElement('a');
    link.download = `invoice_${invoiceParams.usernameIg}_${invoiceParams.sale.id_sale}.${format === 'jpeg' ? 'jpg' : 'png'}`;
    link.href = dataUrl;
    link.click();
    onMarkInvoiceAction(activeSale.id_sale, currentGroup.username_ig, 'image');
    onToast('success', `Gambar invoice (.${format === 'jpeg' ? 'jpg' : 'png'}) diunduh.`);
  };

  const handleCopyImage = async () => {
    if (!invoiceParams || !activeSale || !currentGroup) return;
    if (requiresShippingInput) {
      onToast('error', 'Isi Tarif Ongkir Tujuan terlebih dahulu sebelum menyalin gambar invoice.');
      focusOngkirInput();
      return;
    }
    try {
      const canvas = await renderInvoiceCanvas(invoiceParams);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob || typeof ClipboardItem === 'undefined') {
        onToast('info', 'Browser tidak mendukung salin gambar langsung. Gunakan tombol Download PNG/JPG.');
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      onMarkInvoiceAction(activeSale.id_sale, currentGroup.username_ig, 'image');
      onToast('success', 'Gambar invoice berhasil disalin ke clipboard.');
    } catch {
      onToast('info', 'Gunakan tombol Download PNG atau Download JPG untuk menyimpan gambar.');
    }
  };

  const handleSaveBuyerAddress = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentGroup) return;
    onUpsertBuyer({
      ...buyerForm,
      username_ig: currentGroup.username_ig,
      saldo_ongkir_parkir: currentGroup.buyer?.saldo_ongkir_parkir ?? 0,
    });
    setEditingAddress(false);
    onToast('success', `Alamat @${currentGroup.username_ig} tersimpan.`);
  };

  const handleCopyDestination = async () => {
    if (!currentGroup?.buyer) return;
    const destText = [
      currentGroup.buyer.alamat_lengkap,
      currentGroup.buyer.kecamatan_kota,
      currentGroup.buyer.kode_pos,
    ]
      .filter(Boolean)
      .join(', ');
    if (!destText) return;
    try {
      await navigator.clipboard.writeText(destText);
      setCopiedDest(true);
      onToast('success', 'Alamat tujuan disalin untuk cek ongkir.');
      setTimeout(() => setCopiedDest(false), 1800);
    } catch {
      onToast('info', 'Salin manual alamat tujuan yang tampil di kotak.');
    }
  };

  const saldoOngkir = currentGroup?.buyer?.saldo_ongkir_parkir ?? 0;

  const unpaidCountBySale = useMemo(() => {
    const map = new Map<string, Set<string>>();
    db.transaksi.forEach((t) => {
      if (t.status_kirim !== 'Batal' && t.status_bayar === 'Belum Bayar') {
        const set = map.get(t.id_sale) || new Set<string>();
        set.add(t.username_ig);
        map.set(t.id_sale, set);
      }
    });
    const counts = new Map<string, number>();
    map.forEach((set, idSale) => counts.set(idSale, set.size));
    return counts;
  }, [db.transaksi]);

  const otherSalesWithUnpaid = useMemo(() => {
    return db.agenda_sale.filter(
      (s) => s.id_sale !== activeSale?.id_sale && (unpaidCountBySale.get(s.id_sale) || 0) > 0
    );
  }, [db.agenda_sale, activeSale?.id_sale, unpaidCountBySale]);

  const uninvoicedBuyerCount = useMemo(() => {
    if (!activeSale) return 0;
    return buyerGroups.filter((g) => {
      const st = db.invoice_actions?.[`${activeSale.id_sale}::${g.username_ig}`];
      return !st?.text_copied && !st?.image_saved;
    }).length;
  }, [buyerGroups, db.invoice_actions, activeSale]);

  return (
    <div className="space-y-5">
      {/* Top Sale Selector */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="invoice-sale-select" className="text-xs font-semibold text-slate-500">
            Agenda Sale:
          </label>
          <select
            id="invoice-sale-select"
            value={activeSale?.id_sale || ''}
            onChange={(e) => onSelectSaleId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {db.agenda_sale.length === 0 ? (
              <option value="">Belum ada Agenda Sale</option>
            ) : (
              [...db.agenda_sale]
                .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                .map((s) => {
                  const cnt = unpaidCountBySale.get(s.id_sale) || 0;
                  return (
                    <option key={s.id_sale} value={s.id_sale}>
                      {s.nama_sale} ({formatTanggal(s.tanggal)}){cnt > 0 ? ` — ${cnt} belum bayar` : ''}
                    </option>
                  );
                })
            )}
          </select>
        </div>

        <p className="text-xs text-slate-500">
          Menampilkan pembeli dengan item <span className="font-semibold text-rose-700">Belum Bayar</span>{' '}
          ({buyerGroups.length} buyer)
        </p>
      </div>

      {!activeSale || buyerGroups.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-bold text-slate-800">
            Tidak ada tagihan Belum Bayar di agenda ini
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Semua pembeli pada agenda ini sudah lunas atau belum ada item yang direkap.
          </p>
          {otherSalesWithUnpaid.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {otherSalesWithUnpaid.map((s) => (
                <button
                  key={s.id_sale}
                  type="button"
                  onClick={() => onSelectSaleId(s.id_sale)}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
                >
                  Lihat {s.nama_sale} ({unpaidCountBySale.get(s.id_sale)} belum bayar)
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Buyer Queue List */}
          <aside className="rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="border-b border-slate-100 p-3.5 space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari buyer IG..."
                  value={searchBuyer}
                  onChange={(e) => setSearchBuyer(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="text-slate-500">Daftar Buyer ({buyerGroups.length})</span>
                {uninvoicedBuyerCount > 0 ? (
                  <span className="text-rose-700">{uninvoicedBuyerCount} belum cetak invoice</span>
                ) : (
                  <span className="text-emerald-700">Semua sudah dicetak</span>
                )}
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {buyerGroups.map((g) => {
                const isSelected = g.username_ig === selectedUsername;
                const actionKey = `${activeSale.id_sale}::${g.username_ig}`;
                const actionStatus = db.invoice_actions?.[actionKey];
                const hasCopiedText = Boolean(actionStatus?.text_copied);
                const hasSavedImage = Boolean(actionStatus?.image_saved);
                const hasAnyAction = hasCopiedText || hasSavedImage;

                return (
                  <button
                    key={g.username_ig}
                    type="button"
                    onClick={() => setSelectedUsername(g.username_ig)}
                    className={`w-full px-4 py-3.5 text-left transition-colors ${
                      isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-sm font-bold truncate ${
                          isSelected ? 'text-blue-800' : 'text-slate-900'
                        }`}
                      >
                        @{g.username_ig}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 shrink-0">
                        {g.items.length} item baru
                      </span>
                    </div>

                    {(g.buyer?.nama_penerima || g.parkedCount > 0) && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {g.buyer?.nama_penerima && (
                          <span className="truncate">{g.buyer.nama_penerima}</span>
                        )}
                        {g.buyer?.nama_penerima && g.parkedCount > 0 && (
                          <span aria-hidden="true">·</span>
                        )}
                        {g.parkedCount > 0 && (
                          <span className="font-semibold text-amber-700">
                            Ada {g.parkedCount} item parkir
                          </span>
                        )}
                      </div>
                    )}

                    {/* Invoice Print/Copy Status Indicators */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {!hasAnyAction ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          Belum Cetak Invoice
                        </span>
                      ) : (
                        <>
                          {hasCopiedText && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Sudah Salin Teks
                            </span>
                          )}
                          {hasSavedImage && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Sudah Download Gambar
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right: Invoice Configuration & Dual Output */}
          {currentGroup && (
            <div className="space-y-5 lg:col-span-8">
              {/* Buyer Address & Shipping Config Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-mono text-lg font-bold text-slate-900">
                        @{currentGroup.username_ig}
                      </h2>
                      {currentGroup.buyer?.nama_penerima && (
                        <span className="text-sm font-medium text-slate-600">
                          ({currentGroup.buyer.nama_penerima})
                        </span>
                      )}
                    </div>
                    {currentGroup.buyer?.alamat_lengkap ? (
                      <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-600">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>
                          {[
                            currentGroup.buyer.alamat_lengkap,
                            currentGroup.buyer.kecamatan_kota,
                            currentGroup.buyer.kode_pos,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                          {currentGroup.buyer.no_wa ? ` · WA: ${currentGroup.buyer.no_wa}` : ''}
                        </span>
                      </p>
                    ) : (
                      <p className="mt-1 text-xs font-medium text-amber-700">
                        Alamat &amp; nomor WA buyer belum tercatat di Database Buyer.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setEditingAddress((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {currentGroup.buyer?.alamat_lengkap ? (
                      <>
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit Alamat
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        Isi Alamat Buyer
                      </>
                    )}
                  </button>
                </div>

                {editingAddress && (
                  <form
                    onSubmit={handleSaveBuyerAddress}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Nama Penerima
                      </label>
                      <input
                        type="text"
                        value={buyerForm.nama_penerima}
                        onChange={(e) =>
                          setBuyerForm({ ...buyerForm, nama_penerima: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        No. WhatsApp
                      </label>
                      <input
                        type="text"
                        value={buyerForm.no_wa}
                        onChange={(e) => setBuyerForm({ ...buyerForm, no_wa: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Alamat Lengkap
                      </label>
                      <input
                        type="text"
                        value={buyerForm.alamat_lengkap}
                        onChange={(e) =>
                          setBuyerForm({ ...buyerForm, alamat_lengkap: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Kecamatan / Kota
                      </label>
                      <input
                        type="text"
                        value={buyerForm.kecamatan_kota}
                        onChange={(e) =>
                          setBuyerForm({ ...buyerForm, kecamatan_kota: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Kode Pos
                      </label>
                      <input
                        type="text"
                        value={buyerForm.kode_pos}
                        onChange={(e) => setBuyerForm({ ...buyerForm, kode_pos: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingAddress(false)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        Simpan Alamat
                      </button>
                    </div>
                  </form>
                )}

                {/* Parked Items Info Box */}
                {(parkedItems.length > 0 || saldoOngkir > 0) && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-amber-900">
                        <Package className="h-4 w-4 text-amber-700" />
                        <span className="text-xs font-bold">
                          Daftar Barang Terparkir Sebelumnya ({parkedItems.length} item · Sudah
                          Lunas)
                        </span>
                      </div>
                      {saldoOngkir > 0 && (
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800">
                          Ongkir Sudah Dibayar ({formatRupiah(saldoOngkir)})
                        </span>
                      )}
                    </div>
                    {parkedItems.length > 0 && (
                      <ul className="mt-2.5 space-y-1 text-xs text-amber-950">
                        {parkedItems.map((p) => (
                          <li key={p.id_trx} className="flex items-center justify-between gap-2">
                            <span>
                              • {p.nama_item} ({p.qty}x)
                            </span>
                            <span className="text-amber-700 shrink-0">{p.sale_name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2 text-[11px] text-amber-800">
                      Item parkir di atas tidak ditagih ulang di invoice ini dan akan tampil sebagai
                      daftar titipan siap gabung kirim.
                    </p>
                  </div>
                )}

                {/* Flexible Shipping Input + Buyer Destination + Tagihan Total */}
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  {/* Destination Address Preview for Easy Rate Checking */}
                  <div className="flex flex-col gap-2.5 rounded-lg border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                        <span>Alamat Tujuan Pengiriman (Cek Tarif Kurir / Pos)</span>
                      </div>
                      {currentGroup.buyer &&
                      (currentGroup.buyer.alamat_lengkap ||
                        currentGroup.buyer.kecamatan_kota ||
                        currentGroup.buyer.kode_pos) ? (
                        <>
                          {(currentGroup.buyer.kecamatan_kota || currentGroup.buyer.kode_pos) && (
                            <p className="text-xs font-bold text-slate-900">
                              {[
                                currentGroup.buyer.kecamatan_kota,
                                currentGroup.buyer.kode_pos
                                  ? `Kode Pos ${currentGroup.buyer.kode_pos}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                          {currentGroup.buyer.alamat_lengkap && (
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {currentGroup.buyer.alamat_lengkap}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-xs text-amber-700">
                          Alamat / Kecamatan &amp; Kode Pos belum diisi.{' '}
                          <button
                            type="button"
                            onClick={() => setEditingAddress(true)}
                            className="font-semibold text-blue-700 underline"
                          >
                            Lengkapi sekarang
                          </button>
                        </p>
                      )}
                    </div>

                    {currentGroup.buyer &&
                      (currentGroup.buyer.alamat_lengkap ||
                        currentGroup.buyer.kecamatan_kota ||
                        currentGroup.buyer.kode_pos) && (
                        <button
                          type="button"
                          onClick={handleCopyDestination}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 self-start"
                        >
                          {copiedDest ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Salin Alamat
                            </>
                          )}
                        </button>
                      )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
                    <div className="sm:col-span-6">
                      <label
                        htmlFor="ongkir-sesi-input"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {saldoOngkir > 0
                          ? 'Tambahan Ongkir Sesi Ini (Opsional, Bisa Diedit)'
                          : 'Input Tarif Ongkir Tujuan (Angka Polos)'}
                      </label>
                      <input
                        ref={ongkirInputRef}
                        id="ongkir-sesi-input"
                        type="text"
                        inputMode="numeric"
                        placeholder={
                          saldoOngkir > 0 ? '0 (isi jika berat/volume naik)' : 'Contoh: 18000'
                        }
                        value={ongkirInput}
                        onChange={(e) => handleOngkirChange(e.target.value)}
                        className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:outline-none ${
                          requiresShippingInput
                            ? 'border-amber-400 ring-2 ring-amber-100 focus:border-blue-600'
                            : 'border-slate-300 focus:border-blue-600'
                        }`}
                      />
                      <p
                        className={`mt-1 text-[11px] ${
                          requiresShippingInput ? 'font-semibold text-amber-800' : 'text-slate-500'
                        }`}
                      >
                        {saldoOngkir > 0
                          ? 'Biarkan 0 jika tidak ada selisih ongkir, atau isi selisihnya jika kardus membesar.'
                          : requiresShippingInput
                          ? 'Wajib diisi terlebih dahulu agar tombol Salin Teks & Download Gambar aktif.'
                          : 'Nominal otomatis tersimpan untuk proses verifikasi pembayaran.'}
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 sm:col-span-6 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          Total Tagihan Invoice Ini
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Barang {formatRupiah(currentGroup.subtotal)} + Ongkir{' '}
                          {formatRupiah(numericOngkir)}
                        </p>
                      </div>
                      <p className="font-mono text-xl font-bold text-blue-700 tabular-nums">
                        {formatRupiah(currentGroup.subtotal + numericOngkir)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {requiresShippingInput && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                    <p className="leading-relaxed">
                      <strong>Ongkir belum diisi:</strong> Buyer{' '}
                      <span className="font-mono font-bold">@{currentGroup.username_ig}</span> tidak
                      memiliki saldo ongkir atau barang parkir. Silakan isi{' '}
                      <strong>Tarif Ongkir Tujuan</strong> terlebih dahulu untuk mengaktifkan tombol{' '}
                      <strong>Salin Teks</strong> dan <strong>Download / Salin Gambar</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={focusOngkirInput}
                    className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    Isi Ongkir Sekarang
                  </button>
                </div>
              )}

              {/* Dual Output Panel: Text & Image Receipt */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                {/* Text Invoice */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 xl:col-span-5 flex flex-col">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-bold text-slate-900">Teks Siap Kirim (DM / WA)</h3>
                    <button
                      type="button"
                      onClick={handleCopyText}
                      disabled={requiresShippingInput}
                      title={
                        requiresShippingInput
                          ? 'Isi tarif ongkir tujuan terlebih dahulu'
                          : 'Salin teks invoice'
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      {copiedText ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Salin Teks
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={invoiceText}
                    rows={16}
                    aria-label="Preview Teks Invoice"
                    className="w-full flex-1 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
                  />
                </div>

                {/* Image Invoice */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 xl:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <FileImage className="h-4 w-4 text-slate-500" />
                      <h3 className="text-sm font-bold text-slate-900">Nota Gambar Digital</h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyImage}
                        disabled={requiresShippingInput}
                        title={
                          requiresShippingInput
                            ? 'Isi tarif ongkir tujuan terlebih dahulu'
                            : 'Salin gambar invoice'
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Salin Gambar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadImage('jpeg')}
                        disabled={requiresShippingInput}
                        title={
                          requiresShippingInput
                            ? 'Isi tarif ongkir tujuan terlebih dahulu'
                            : 'Download gambar JPG'
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download JPG
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadImage('png')}
                        disabled={requiresShippingInput}
                        title={
                          requiresShippingInput
                            ? 'Isi tarif ongkir tujuan terlebih dahulu'
                            : 'Download gambar PNG'
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download PNG
                      </button>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-3 flex justify-center">
                    {previewDataUrl ? (
                      <img
                        src={previewDataUrl}
                        alt={`Invoice gambar untuk @${currentGroup.username_ig}`}
                        className="max-h-[540px] w-auto rounded-md shadow-sm bg-white"
                      />
                    ) : (
                      <div className="py-20 text-xs text-slate-500">Menyiapkan preview gambar...</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
