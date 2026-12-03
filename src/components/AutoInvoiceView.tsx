import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  FileImage,
  MapPin,
  Package,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { getSessionShipping } from '../storage/db';
import { BillCastDatabase, DatabaseBuyer, Transaksi } from '../types';
import { formatRupiah, formatTanggal, parseNumericInput } from '../utils/format';
import { buildExportFilename } from '../utils/exportFilename';
import { canvasToBlob, generateInvoiceText, renderInvoiceCanvas } from '../utils/invoiceCanvas';
import { saveImageBlobWithFallback } from '../utils/mobileImageDownload';

type InvoiceBuildParams = Parameters<typeof generateInvoiceText>[0];

interface AutoInvoiceViewProps {
  db: BillCastDatabase;
  selectedSaleId: string;
  onSelectSaleId: (id: string) => void;
  onSaveSessionShipping: (idSale: string, usernameIg: string, amount: number) => void;
  onSetSessionCod: (idSale: string, usernameIg: string, isCod: boolean) => void;
  onUpsertBuyer: (buyer: DatabaseBuyer) => void;
  onMarkInvoiceAction: (idSale: string, usernameIg: string, action: 'text' | 'image') => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AutoInvoiceView: React.FC<AutoInvoiceViewProps> = ({
  db,
  selectedSaleId,
  onSelectSaleId,
  onSaveSessionShipping,
  onSetSessionCod,
  onUpsertBuyer,
  onMarkInvoiceAction,
  onToast,
}) => {
  const isAllSales = selectedSaleId === 'ALL' && db.agenda_sale.length > 0;

  const saleMap = useMemo(() => {
    return new Map(db.agenda_sale.map((s) => [s.id_sale, s]));
  }, [db.agenda_sale]);

  const activeSale = useMemo(() => {
    if (isAllSales) return undefined;
    return (
      db.agenda_sale.find((s) => s.id_sale === selectedSaleId) ||
      db.agenda_sale.find((s) => s.status_sale === 'Aktif') ||
      db.agenda_sale[db.agenda_sale.length - 1]
    );
  }, [db.agenda_sale, selectedSaleId, isAllSales]);

  const [searchBuyer, setSearchBuyer] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [editingAddressKey, setEditingAddressKey] = useState<string | null>(null);
  const [ongkirDrafts, setOngkirDrafts] = useState<Record<string, string>>({});
  const ongkirInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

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

  // Live Canvas Image Preview URLs for expanded rows
  const [previewDataUrls, setPreviewDataUrls] = useState<Record<string, string>>({});
  const [copiedTextKey, setCopiedTextKey] = useState<string | null>(null);
  const [copiedDestKey, setCopiedDestKey] = useState<string | null>(null);
  const [imageFallbackModal, setImageFallbackModal] = useState<{
    objectUrl: string;
    fileName: string;
    usernameIg: string;
  } | null>(null);
  const activeObjectUrlsRef = useRef<Set<string>>(new Set());
  const revokeTimersRef = useRef<number[]>([]);

  const revokeTrackedObjectUrl = (url: string) => {
    if (!url) return;
    if (activeObjectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      activeObjectUrlsRef.current.delete(url);
    }
  };

  const closeImageFallbackModal = () => {
    setImageFallbackModal((prev) => {
      if (prev) revokeTrackedObjectUrl(prev.objectUrl);
      return null;
    });
  };

  useEffect(() => {
    const urls = activeObjectUrlsRef.current;
    const timers = revokeTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const toggleExpand = (sessionKey: string) => {
    setExpandedKeys((prev) => ({
      ...prev,
      [sessionKey]: !prev[sessionKey],
    }));
  };

  // Group all unpaid items by session (id_sale::username_ig) without search filter
  const allBuyerGroups = useMemo(() => {
    if (!isAllSales && !activeSale) return [];
    const groups = new Map<string, { id_sale: string; username_ig: string; items: Transaksi[] }>();
    db.transaksi.forEach((t) => {
      if (
        t.status_kirim !== 'Batal' &&
        t.status_bayar === 'Belum Bayar' &&
        (isAllSales ? saleMap.has(t.id_sale) : t.id_sale === activeSale?.id_sale)
      ) {
        const key = `${t.id_sale}::${t.username_ig}`;
        const existing = groups.get(key) || {
          id_sale: t.id_sale,
          username_ig: t.username_ig,
          items: [],
        };
        existing.items.push(t);
        groups.set(key, existing);
      }
    });

    return Array.from(groups.entries())
      .map(([sessionKey, group]) => {
        const sale = saleMap.get(group.id_sale);
        if (!sale) return null;
        const buyer = db.database_buyer.find((b) => b.username_ig === group.username_ig);
        const subtotal = group.items.reduce((s, i) => s + i.subtotal, 0);
        const totalQty = group.items.reduce((s, i) => s + i.qty, 0);
        const parkedItems = db.transaksi
          .filter((t) => t.username_ig === group.username_ig && t.status_kirim === 'Parkir')
          .map((t) => ({
            ...t,
            sale_name: saleMap.get(t.id_sale)?.nama_sale || t.id_sale,
          }));
        const savedOngkir = getSessionShipping(
          db.transaksi,
          group.id_sale,
          group.username_ig,
          true
        );
        const isCodSession = group.items.some((t) => Boolean(t.is_cod));
        return {
          sessionKey,
          id_sale: group.id_sale,
          sale,
          username_ig: group.username_ig,
          items: group.items,
          buyer,
          subtotal,
          totalQty,
          parkedItems,
          parkedCount: parkedItems.length,
          savedOngkir,
          isCodSession,
        };
      })
      .filter((g): g is NonNullable<typeof g> => g !== null)
      .sort(
        (a, b) =>
          b.sale.tanggal.localeCompare(a.sale.tanggal) ||
          a.username_ig.localeCompare(b.username_ig)
      );
  }, [db.transaksi, db.database_buyer, isAllSales, activeSale, saleMap]);

  const buyerGroups = useMemo(() => {
    const q = searchBuyer.trim().toLowerCase().replace(/^@/, '');
    if (!q) return allBuyerGroups;
    return allBuyerGroups.filter(
      (g) =>
        g.username_ig.includes(q) ||
        (g.buyer?.nama_penerima || '').toLowerCase().includes(q) ||
        (isAllSales && g.sale.nama_sale.toLowerCase().includes(q))
    );
  }, [allBuyerGroups, searchBuyer, isAllSales]);

  const getOngkirRawForGroup = (g: (typeof allBuyerGroups)[number]) => {
    if (g.isCodSession) return '0';
    if (Object.prototype.hasOwnProperty.call(ongkirDrafts, g.sessionKey)) {
      return ongkirDrafts[g.sessionKey];
    }
    return g.savedOngkir > 0 ? String(g.savedOngkir) : '';
  };

  const getNumericOngkirForGroup = (g: (typeof allBuyerGroups)[number]) => {
    if (g.isCodSession) return 0;
    return parseNumericInput(getOngkirRawForGroup(g));
  };

  const getRequiresShippingForGroup = (g: (typeof allBuyerGroups)[number]) => {
    const numericOngkir = getNumericOngkirForGroup(g);
    const currentSaldoOngkir = g.buyer?.saldo_ongkir_parkir ?? 0;
    return !g.isCodSession && numericOngkir <= 0 && currentSaldoOngkir <= 0 && g.parkedItems.length === 0;
  };

  const buildInvoiceParamsForGroup = (g: (typeof allBuyerGroups)[number]): InvoiceBuildParams => ({
    toko: db.pengaturan_toko,
    sale: g.sale,
    usernameIg: g.username_ig,
    buyer: g.buyer,
    sessionItems: g.items,
    parkedItems: g.parkedItems,
    ongkirSesiIni: getNumericOngkirForGroup(g),
    isCod: g.isCodSession,
  });

  // Render canvas preview only for currently expanded rows
  useEffect(() => {
    let cancelled = false;
    const expandedGroups = buyerGroups.filter((g) => Boolean(expandedKeys[g.sessionKey]));
    if (expandedGroups.length === 0) return;

    expandedGroups.forEach((g) => {
      const params = buildInvoiceParamsForGroup(g);
      renderInvoiceCanvas(params).then((canvas) => {
        if (!cancelled) {
          const url = canvas.toDataURL('image/png');
          setPreviewDataUrls((prev) =>
            prev[g.sessionKey] === url ? prev : { ...prev, [g.sessionKey]: url }
          );
        }
      });
    });

    return () => {
      cancelled = true;
    };
  }, [buyerGroups, expandedKeys, db.pengaturan_toko, ongkirDrafts]);

  const focusOngkirInput = (sessionKey: string) => {
    setExpandedKeys((prev) => ({ ...prev, [sessionKey]: true }));
    setTimeout(() => {
      const el = ongkirInputRefs.current[sessionKey];
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
    }, 40);
  };

  const handleOngkirChange = (g: (typeof allBuyerGroups)[number], raw: string) => {
    if (g.isCodSession) return;
    const clean = raw.replace(/[^\d]/g, '');
    setOngkirDrafts((prev) => ({ ...prev, [g.sessionKey]: clean }));
    onSaveSessionShipping(g.id_sale, g.username_ig, parseNumericInput(clean));
  };

  const handleToggleCod = (g: (typeof allBuyerGroups)[number], nextCod: boolean) => {
    onSetSessionCod(g.id_sale, g.username_ig, nextCod);
    setOngkirDrafts((prev) => ({ ...prev, [g.sessionKey]: nextCod ? '0' : '' }));
    onToast(
      'info',
      nextCod
        ? `Mode COD diaktifkan untuk @${g.username_ig} (ketemuan / ambil langsung, ongkir Rp 0).`
        : `Mode COD dimatikan untuk @${g.username_ig}. Isi tarif ongkir tujuan jika dikirim kurir.`
    );
  };

  const handleCopyText = async (g: (typeof allBuyerGroups)[number]) => {
    if (getRequiresShippingForGroup(g)) {
      onToast('error', 'Isi Tarif Ongkir Tujuan terlebih dahulu sebelum menyalin teks invoice.');
      focusOngkirInput(g.sessionKey);
      return;
    }
    const invoiceText = generateInvoiceText(buildInvoiceParamsForGroup(g));
    try {
      await navigator.clipboard.writeText(invoiceText);
      setCopiedTextKey(g.sessionKey);
      onMarkInvoiceAction(g.id_sale, g.username_ig, 'text');
      onToast('success', `Teks invoice @${g.username_ig} disalin ke clipboard.`);
      setTimeout(() => {
        setCopiedTextKey((cur) => (cur === g.sessionKey ? null : cur));
      }, 1800);
    } catch {
      onToast('error', 'Gagal menyalin teks. Silakan salin manual dari kotak preview.');
    }
  };

  const handleDownloadImage = async (g: (typeof allBuyerGroups)[number], format: 'png' | 'jpeg') => {
    if (getRequiresShippingForGroup(g)) {
      onToast('error', 'Isi Tarif Ongkir Tujuan terlebih dahulu sebelum mengunduh gambar invoice.');
      focusOngkirInput(g.sessionKey);
      return;
    }

    try {
      const params = buildInvoiceParamsForGroup(g);
      const canvas = await renderInvoiceCanvas(params);
      const ext = format === 'jpeg' ? 'jpg' : 'png';
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const fileName = buildExportFilename(
        ['invoice', params.usernameIg, params.sale.id_sale],
        ext
      );

      const blob = await canvasToBlob(canvas, mime, 0.94);
      const result = saveImageBlobWithFallback(blob, fileName);
      activeObjectUrlsRef.current.add(result.objectUrl);

      onMarkInvoiceAction(g.id_sale, g.username_ig, 'image');

      if (result.method === 'blob-download') {
        const timerId = window.setTimeout(() => {
          revokeTrackedObjectUrl(result.objectUrl);
        }, 15000);
        revokeTimersRef.current.push(timerId);
        onToast('success', `Gambar invoice (${fileName}) diunduh.`);
        return;
      }

      setImageFallbackModal((prev) => {
        if (prev) revokeTrackedObjectUrl(prev.objectUrl);
        return {
          objectUrl: result.objectUrl,
          fileName,
          usernameIg: g.username_ig,
        };
      });
      onToast('info', 'Preview gambar siap. Tekan & tahan gambar untuk menyimpan ke Foto/Galeri.');
    } catch {
      onToast('error', 'Gagal memproses gambar invoice. Silakan coba lagi.');
    }
  };

  const handleCopyImage = async (g: (typeof allBuyerGroups)[number]) => {
    if (getRequiresShippingForGroup(g)) {
      onToast('error', 'Isi Tarif Ongkir Tujuan terlebih dahulu sebelum menyalin gambar invoice.');
      focusOngkirInput(g.sessionKey);
      return;
    }
    try {
      const canvas = await renderInvoiceCanvas(buildInvoiceParamsForGroup(g));
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob || typeof ClipboardItem === 'undefined') {
        onToast('info', 'Browser tidak mendukung salin gambar langsung. Gunakan tombol Download PNG/JPG.');
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      onMarkInvoiceAction(g.id_sale, g.username_ig, 'image');
      onToast('success', 'Gambar invoice berhasil disalin ke clipboard.');
    } catch {
      onToast('info', 'Gunakan tombol Download PNG atau Download JPG untuk menyimpan gambar.');
    }
  };

  const openOrToggleAddressEditor = (g: (typeof allBuyerGroups)[number]) => {
    if (editingAddressKey === g.sessionKey) {
      setEditingAddressKey(null);
      return;
    }
    const existing = g.buyer;
    setBuyerForm({
      username_ig: g.username_ig,
      nama_penerima: existing?.nama_penerima || '',
      no_wa: existing?.no_wa || '',
      alamat_lengkap: existing?.alamat_lengkap || '',
      kecamatan_kota: existing?.kecamatan_kota || '',
      kode_pos: existing?.kode_pos || '',
      saldo_ongkir_parkir: existing?.saldo_ongkir_parkir || 0,
      status_buyer: existing?.status_buyer || 'Aktif',
    });
    setEditingAddressKey(g.sessionKey);
  };

  const handleSaveBuyerAddress = (e: React.FormEvent, g: (typeof allBuyerGroups)[number]) => {
    e.preventDefault();
    onUpsertBuyer({
      ...buyerForm,
      username_ig: g.username_ig,
      saldo_ongkir_parkir: g.buyer?.saldo_ongkir_parkir ?? 0,
    });
    setEditingAddressKey(null);
    onToast('success', `Alamat @${g.username_ig} tersimpan.`);
  };

  const handleCopyDestination = async (g: (typeof allBuyerGroups)[number]) => {
    if (!g.buyer) return;
    const destText = [
      g.buyer.alamat_lengkap,
      g.buyer.kecamatan_kota,
      g.buyer.kode_pos,
    ]
      .filter(Boolean)
      .join(', ');
    if (!destText) return;
    try {
      await navigator.clipboard.writeText(destText);
      setCopiedDestKey(g.sessionKey);
      onToast('success', 'Alamat tujuan disalin untuk cek ongkir.');
      setTimeout(() => {
        setCopiedDestKey((cur) => (cur === g.sessionKey ? null : cur));
      }, 1800);
    } catch {
      onToast('info', 'Salin manual alamat tujuan yang tampil di kotak.');
    }
  };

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

  const totalUnpaidAllSales = useMemo(() => {
    let total = 0;
    unpaidCountBySale.forEach((cnt) => {
      total += cnt;
    });
    return total;
  }, [unpaidCountBySale]);

  const otherSalesWithUnpaid = useMemo(() => {
    if (isAllSales) return [];
    return db.agenda_sale.filter(
      (s) => s.id_sale !== activeSale?.id_sale && (unpaidCountBySale.get(s.id_sale) || 0) > 0
    );
  }, [db.agenda_sale, isAllSales, activeSale?.id_sale, unpaidCountBySale]);

  const uninvoicedBuyerCount = useMemo(() => {
    return buyerGroups.filter((g) => {
      const st = db.invoice_actions?.[g.sessionKey];
      return !st?.text_copied && !st?.image_saved;
    }).length;
  }, [buyerGroups, db.invoice_actions]);

  return (
    <div className="space-y-4 w-full max-w-full min-w-0 overflow-x-clip">
      {/* Top Sale Selector */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <label htmlFor="invoice-sale-select" className="text-xs font-semibold text-slate-500 shrink-0">
            Agenda Sale:
          </label>
          <select
            id="invoice-sale-select"
            value={isAllSales ? 'ALL' : activeSale?.id_sale || ''}
            onChange={(e) => onSelectSaleId(e.target.value)}
            className="w-full sm:w-auto max-w-full sm:max-w-[340px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {db.agenda_sale.length === 0 ? (
              <option value="">Belum ada Agenda Sale</option>
            ) : (
              <>
                <option value="ALL">
                  Semua agenda sale ({totalUnpaidAllSales} belum bayar)
                </option>
                {[...db.agenda_sale]
                  .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                  .map((s) => {
                    const cnt = unpaidCountBySale.get(s.id_sale) || 0;
                    return (
                      <option key={s.id_sale} value={s.id_sale}>
                        {s.nama_sale} ({formatTanggal(s.tanggal)}){cnt > 0 ? ` — ${cnt} belum bayar` : ''}
                      </option>
                    );
                  })}
              </>
            )}
          </select>
        </div>

        <p className="text-xs text-slate-500">
          Menampilkan pembeli dengan item <span className="font-semibold text-rose-700">Belum Bayar</span>{' '}
          ({allBuyerGroups.length} sesi buyer)
        </p>
      </div>

      {(!isAllSales && !activeSale) || allBuyerGroups.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-bold text-slate-800">
            {isAllSales
              ? 'Tidak ada tagihan Belum Bayar di semua agenda sale'
              : 'Tidak ada tagihan Belum Bayar di agenda ini'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {isAllSales
              ? 'Semua pembeli di seluruh agenda sale sudah lunas atau belum ada item yang direkap.'
              : 'Semua pembeli pada agenda ini sudah lunas atau belum ada item yang direkap.'}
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
        <div className="w-full max-w-full min-w-0 rounded-xl border border-slate-200 bg-white overflow-x-clip">
          {/* Search & Summary Bar */}
          <div className="flex flex-col gap-2.5 border-b border-slate-100 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Cari buyer IG..."
                value={searchBuyer}
                onChange={(e) => setSearchBuyer(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-xs sm:text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              {searchBuyer && (
                <button
                  type="button"
                  onClick={() => setSearchBuyer('')}
                  aria-label="Hapus kata kunci pencarian"
                  title="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
              <span className="text-slate-500">
                Daftar Buyer ({buyerGroups.length}
                {searchBuyer.trim() ? `/${allBuyerGroups.length}` : ''})
              </span>
              {buyerGroups.length === 0 ? (
                <span className="text-amber-700">0 hasil cocok</span>
              ) : uninvoicedBuyerCount > 0 ? (
                <span className="text-rose-700">{uninvoicedBuyerCount} belum cetak invoice</span>
              ) : (
                <span className="text-emerald-700">Semua sudah dicetak</span>
              )}
            </div>
          </div>

          {buyerGroups.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Search className="mx-auto h-9 w-9 text-slate-300" />
              <div>
                <p className="text-sm font-bold text-slate-800">
                  Tidak ada buyer yang cocok dengan pencarian
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Kata kunci{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    &quot;{searchBuyer.trim()}&quot;
                  </span>{' '}
                  tidak ditemukan pada {allBuyerGroups.length} sesi buyer Belum Bayar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearchBuyer('')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                Hapus Pencarian
              </button>
            </div>
          ) : (
            (() => {
              const renderExpandedPanel = (g: (typeof buyerGroups)[number]) => {
                const numericOngkir = getNumericOngkirForGroup(g);
                const ongkirInputVal = getOngkirRawForGroup(g);
                const saldoOngkir = g.buyer?.saldo_ongkir_parkir ?? 0;
                const requiresShippingInput = getRequiresShippingForGroup(g);
                const totalTagihan = g.subtotal + numericOngkir;
                const invoiceText = generateInvoiceText(buildInvoiceParamsForGroup(g));
                const previewDataUrl = previewDataUrls[g.sessionKey] || '';

                return (
                  <div className="w-full max-w-full min-w-0 space-y-4">
                    {/* Buyer Address & Shipping Config Card */}
                    <div className="w-full max-w-full min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-4 shadow-xs">
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-3.5 min-w-0">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <h2 className="font-mono text-base sm:text-lg font-bold text-slate-900 break-all sm:break-normal">
                              @{g.username_ig}
                            </h2>
                            {g.buyer?.nama_penerima && (
                              <span className="text-sm font-medium text-slate-600 break-words">
                                ({g.buyer.nama_penerima})
                              </span>
                            )}
                            {isAllSales && (
                              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                                {g.sale.nama_sale}
                              </span>
                            )}
                          </div>
                          {g.buyer?.alamat_lengkap ? (
                            <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-600 min-w-0">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span className="min-w-0 break-words">
                                {[
                                  g.buyer.alamat_lengkap,
                                  g.buyer.kecamatan_kota,
                                  g.buyer.kode_pos,
                                ]
                                  .filter(Boolean)
                                  .join(', ')}
                                {g.buyer.no_wa ? ` · WA: ${g.buyer.no_wa}` : ''}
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
                          onClick={() => openOrToggleAddressEditor(g)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 self-start"
                        >
                          {g.buyer?.alamat_lengkap ? (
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

                      {editingAddressKey === g.sessionKey && (
                        <form
                          onSubmit={(e) => handleSaveBuyerAddress(e, g)}
                          className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:p-4 sm:grid-cols-2"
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
                              onChange={(e) =>
                                setBuyerForm({ ...buyerForm, no_wa: e.target.value })
                              }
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
                              onChange={(e) =>
                                setBuyerForm({ ...buyerForm, kode_pos: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                            />
                          </div>
                          <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingAddressKey(null)}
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
                      {(g.parkedItems.length > 0 || saldoOngkir > 0) && (
                        <div className="w-full max-w-full min-w-0 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 sm:p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                            <div className="flex items-start sm:items-center gap-2 text-amber-900 min-w-0">
                              <Package className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-amber-700" />
                              <span className="text-xs font-bold break-words min-w-0">
                                Daftar Barang Terparkir Sebelumnya ({g.parkedItems.length} item · Sudah
                                Lunas)
                              </span>
                            </div>
                            {saldoOngkir > 0 && (
                              <span className="max-w-full rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800 break-words">
                                Ongkir Sudah Dibayar ({formatRupiah(saldoOngkir)})
                              </span>
                            )}
                          </div>
                          {g.parkedItems.length > 0 && (
                            <ul className="mt-2.5 space-y-2 lg:space-y-1 text-xs text-amber-950 w-full max-w-full min-w-0">
                              {g.parkedItems.map((p) => (
                                <li
                                  key={p.id_trx}
                                  className="flex flex-col gap-0.5 lg:flex-row lg:items-center lg:justify-between lg:gap-2 w-full max-w-full min-w-0"
                                >
                                  <span className="block w-full max-w-full min-w-0 font-medium lg:font-normal lg:w-auto lg:flex-1 break-words">
                                    • {p.nama_item} ({p.qty}x)
                                  </span>
                                  <span className="block w-full max-w-full min-w-0 pl-2.5 lg:pl-0 text-[11px] lg:text-xs text-amber-700 break-words lg:w-auto lg:shrink-0">
                                    {p.sale_name}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                          <p className="mt-2 text-[11px] text-amber-800 break-words">
                            Item parkir di atas tidak ditagih ulang di invoice ini dan akan tampil sebagai
                            daftar titipan siap gabung kirim.
                          </p>
                        </div>
                      )}

                      {/* Flexible Shipping Input + Buyer Destination + Tagihan Total */}
                      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
                        {/* Destination Address Preview for Easy Rate Checking */}
                        <div className="flex flex-col gap-2.5 rounded-lg border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                              <span>Alamat Tujuan Pengiriman (Cek Tarif Kurir / Pos)</span>
                            </div>
                            {g.buyer &&
                            (g.buyer.alamat_lengkap ||
                              g.buyer.kecamatan_kota ||
                              g.buyer.kode_pos) ? (
                              <>
                                {(g.buyer.kecamatan_kota || g.buyer.kode_pos) && (
                                  <p className="text-xs font-bold text-slate-900 break-words">
                                    {[
                                      g.buyer.kecamatan_kota,
                                      g.buyer.kode_pos
                                        ? `Kode Pos ${g.buyer.kode_pos}`
                                        : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                )}
                                {g.buyer.alamat_lengkap && (
                                  <p className="text-xs text-slate-600 leading-relaxed break-words">
                                    {g.buyer.alamat_lengkap}
                                  </p>
                                )}
                              </>
                            ) : (
                              <p className="text-xs text-amber-700">
                                Alamat / Kecamatan &amp; Kode Pos belum diisi.{' '}
                                <button
                                  type="button"
                                  onClick={() => openOrToggleAddressEditor(g)}
                                  className="font-semibold text-blue-700 underline"
                                >
                                  Lengkapi sekarang
                                </button>
                              </p>
                            )}
                          </div>

                          {g.buyer &&
                            (g.buyer.alamat_lengkap ||
                              g.buyer.kecamatan_kota ||
                              g.buyer.kode_pos) && (
                              <button
                                type="button"
                                onClick={() => handleCopyDestination(g)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 self-start"
                              >
                                {copiedDestKey === g.sessionKey ? (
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

                        {/* COD Option Toggle */}
                        <label
                          className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 transition-colors ${
                            g.isCodSession
                              ? 'border-emerald-300 bg-emerald-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={g.isCodSession}
                              onChange={(e) => handleToggleCod(g, e.target.checked)}
                              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                            />
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-slate-900">
                                Skema Pengiriman COD (Ketemuan / Ambil Langsung)
                              </span>
                              <span className="block text-[11px] text-slate-600">
                                Pembeli tetap membayar invoice harga barang terlebih dahulu (tanpa ongkir
                                kurir). Status <strong>COD</strong> otomatis melekat pada transaksi &amp;
                                label pengiriman.
                              </span>
                            </div>
                          </div>
                          {g.isCodSession && (
                            <span className="rounded border border-emerald-300 bg-white px-2 py-0.5 font-mono text-[11px] font-extrabold text-emerald-800 shrink-0">
                              COD AKTIF
                            </span>
                          )}
                        </label>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
                          <div className="sm:col-span-6 min-w-0">
                            <label
                              htmlFor={`ongkir-sesi-${g.sessionKey}`}
                              className="block text-xs font-semibold text-slate-700 mb-1"
                            >
                              {g.isCodSession
                                ? 'Tarif Ongkir (COD — Ketemuan / Ambil Langsung)'
                                : saldoOngkir > 0
                                ? 'Tambahan Ongkir Sesi Ini (Opsional, Bisa Diedit)'
                                : 'Input Tarif Ongkir Tujuan (Angka Polos)'}
                            </label>
                            <input
                              ref={(el) => {
                                ongkirInputRefs.current[g.sessionKey] = el;
                              }}
                              id={`ongkir-sesi-${g.sessionKey}`}
                              type="text"
                              inputMode="numeric"
                              disabled={g.isCodSession}
                              placeholder={
                                saldoOngkir > 0 ? '0 (isi jika berat/volume naik)' : 'Contoh: 18000'
                              }
                              value={g.isCodSession ? '0' : ongkirInputVal}
                              onChange={(e) => handleOngkirChange(g, e.target.value)}
                              className={`w-full rounded-lg border px-3 py-2 font-mono text-sm font-semibold tabular-nums focus:outline-none ${
                                g.isCodSession
                                  ? 'border-emerald-200 bg-emerald-50/50 text-emerald-900 cursor-not-allowed'
                                  : requiresShippingInput
                                  ? 'border-amber-400 bg-white text-slate-900 ring-2 ring-amber-100 focus:border-blue-600'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-600'
                              }`}
                            />
                            <p
                              className={`mt-1 text-[11px] ${
                                g.isCodSession
                                  ? 'font-medium text-emerald-800'
                                  : requiresShippingInput
                                  ? 'font-semibold text-amber-800'
                                  : 'text-slate-500'
                              }`}
                            >
                              {g.isCodSession
                                ? 'Ongkir Rp 0 karena COD. Invoice tetap menagih harga barang secara normal.'
                                : saldoOngkir > 0
                                ? 'Biarkan 0 jika tidak ada selisih ongkir, atau isi selisihnya jika kardus membesar.'
                                : requiresShippingInput
                                ? 'Wajib diisi terlebih dahulu agar tombol Salin Teks & Download Gambar aktif.'
                                : 'Nominal otomatis tersimpan untuk proses verifikasi pembayaran.'}
                            </p>
                          </div>

                          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 sm:col-span-6 flex flex-wrap items-center justify-between gap-2 min-w-0">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-500">
                                Total Tagihan Invoice Ini
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                Barang {formatRupiah(g.subtotal)} +{' '}
                                {g.isCodSession
                                  ? 'COD (Ongkir Rp 0)'
                                  : `Ongkir ${formatRupiah(numericOngkir)}`}
                              </p>
                            </div>
                            <p className="font-mono text-lg sm:text-xl font-bold text-blue-700 tabular-nums shrink-0">
                              {formatRupiah(totalTagihan)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {requiresShippingInput && (
                      <div className="flex flex-col gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-2 min-w-0">
                          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                          <p className="leading-relaxed min-w-0 break-words">
                            <strong>Ongkir belum diisi:</strong> Buyer{' '}
                            <span className="font-mono font-bold">@{g.username_ig}</span> tidak
                            memiliki saldo ongkir atau barang parkir. Silakan isi{' '}
                            <strong>Tarif Ongkir Tujuan</strong> terlebih dahulu untuk mengaktifkan tombol{' '}
                            <strong>Salin Teks</strong> dan <strong>Download / Salin Gambar</strong>.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => focusOngkirInput(g.sessionKey)}
                          className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                        >
                          Isi Ongkir Sekarang
                        </button>
                      </div>
                    )}

                    {/* Dual Output Panel: Text & Image Receipt */}
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                      {/* Text Invoice */}
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 xl:col-span-5 flex flex-col min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <h3 className="text-sm font-bold text-slate-900">Teks Siap Kirim (DM / WA)</h3>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(g)}
                            disabled={requiresShippingInput}
                            title={
                              requiresShippingInput
                                ? 'Isi tarif ongkir tujuan terlebih dahulu'
                                : 'Salin teks invoice'
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                          >
                            {copiedTextKey === g.sessionKey ? (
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
                          rows={14}
                          aria-label={`Preview Teks Invoice @${g.username_ig}`}
                          className="w-full flex-1 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none"
                        />
                      </div>

                      {/* Image Invoice */}
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 xl:col-span-7 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileImage className="h-4 w-4 shrink-0 text-slate-500" />
                            <h3 className="text-sm font-bold text-slate-900">Nota Gambar Digital</h3>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyImage(g)}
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
                              onClick={() => void handleDownloadImage(g, 'jpeg')}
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
                              onClick={() => void handleDownloadImage(g, 'png')}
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

                        <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2.5 sm:p-3 flex justify-center">
                          {previewDataUrl ? (
                            <img
                              src={previewDataUrl}
                              alt={`Invoice gambar untuk @${g.username_ig}`}
                              className="max-w-full max-h-[440px] w-auto h-auto object-contain rounded-md shadow-sm bg-white"
                            />
                          ) : (
                            <div className="py-20 text-xs text-slate-500">Menyiapkan preview gambar...</div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              };

              const renderActionButtons = (
                g: (typeof buyerGroups)[number],
                requiresShippingInput: boolean,
                variant: 'mobile' | 'desktop'
              ) => {
                const isMobile = variant === 'mobile';
                const baseBtn = isMobile
                  ? 'inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-semibold transition-colors whitespace-nowrap min-h-[38px]'
                  : 'inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap';

                return (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={
                      isMobile
                        ? 'grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center'
                        : 'flex w-full max-w-full flex-wrap justify-end items-center gap-1.5'
                    }
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopyText(g);
                      }}
                      aria-disabled={requiresShippingInput}
                      title={
                        requiresShippingInput
                          ? 'Isi tarif ongkir tujuan terlebih dahulu'
                          : 'Salin teks invoice'
                      }
                      className={`${baseBtn} ${
                        requiresShippingInput
                          ? 'bg-slate-200 text-slate-500 hover:bg-slate-300'
                          : 'bg-blue-700 text-white hover:bg-blue-800'
                      }`}
                    >
                      {copiedTextKey === g.sessionKey ? (
                        <>
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 shrink-0" />
                          <span>Salin Teks</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopyImage(g);
                      }}
                      aria-disabled={requiresShippingInput}
                      title={
                        requiresShippingInput
                          ? 'Isi tarif ongkir tujuan terlebih dahulu'
                          : 'Salin gambar invoice'
                      }
                      className={`${baseBtn} border ${
                        requiresShippingInput
                          ? 'border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" />
                      <span>Salin Gambar</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDownloadImage(g, 'jpeg');
                      }}
                      aria-disabled={requiresShippingInput}
                      title={
                        requiresShippingInput
                          ? 'Isi tarif ongkir tujuan terlebih dahulu'
                          : 'Download gambar JPG'
                      }
                      className={`${baseBtn} border ${
                        requiresShippingInput
                          ? 'border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>Download JPG</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDownloadImage(g, 'png');
                      }}
                      aria-disabled={requiresShippingInput}
                      title={
                        requiresShippingInput
                          ? 'Isi tarif ongkir tujuan terlebih dahulu'
                          : 'Download gambar PNG'
                      }
                      className={`${baseBtn} ${
                        requiresShippingInput
                          ? 'bg-slate-200 text-slate-500 hover:bg-slate-300'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>Download PNG</span>
                    </button>
                  </div>
                );
              };

              const renderBillingSummary = (
                g: (typeof buyerGroups)[number],
                numericOngkir: number,
                requiresShippingInput: boolean,
                totalTagihan: number,
                variant: 'mobile' | 'desktop'
              ) => {
                const isMobile = variant === 'mobile';
                return (
                  <div
                    className={
                      isMobile
                        ? 'w-full min-[520px]:w-[228px] shrink-0 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-2 space-y-1 text-[11px]'
                        : 'w-full max-w-full min-w-0 space-y-0.5 text-[11px] leading-snug'
                    }
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="text-slate-500 whitespace-nowrap">Subtotal item:</span>
                      <span className="font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {formatRupiah(g.subtotal)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="text-slate-500 whitespace-nowrap">Ongkir sesi ini:</span>
                      {requiresShippingInput ? (
                        <span
                          className="font-mono font-semibold text-amber-700 tabular-nums text-right"
                          title="Tarif ongkir belum diisi"
                        >
                          {formatRupiah(numericOngkir)}{' '}
                          <span className="font-sans text-[10px] font-semibold whitespace-nowrap">
                            (belum diisi)
                          </span>
                        </span>
                      ) : (
                        <span
                          className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                            g.isCodSession ? 'text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {formatRupiah(numericOngkir)}
                        </span>
                      )}
                    </div>
                    <div
                      className={`flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-t pt-1 ${
                        isMobile ? 'border-slate-200/80' : 'border-slate-100'
                      }`}
                    >
                      <span className="font-semibold text-slate-800 whitespace-nowrap">
                        Total tagihan:
                      </span>
                      <span className="font-mono text-xs font-bold text-blue-700 tabular-nums whitespace-nowrap">
                        {formatRupiah(totalTagihan)}
                      </span>
                    </div>
                  </div>
                );
              };

              return (
                <>
                  {/* Mobile Portrait & Landscape Stacked Layout (< lg) */}
                  <div className="lg:hidden w-full max-w-full min-w-0">
                    {buyerGroups.map((g) => {
                      const isExpanded = Boolean(expandedKeys[g.sessionKey]);
                      const actionStatus = db.invoice_actions?.[g.sessionKey];
                      const hasCopiedText = Boolean(actionStatus?.text_copied);
                      const hasSavedImage = Boolean(actionStatus?.image_saved);
                      const hasAnyAction = hasCopiedText || hasSavedImage;
                      const numericOngkir = getNumericOngkirForGroup(g);
                      const requiresShippingInput = getRequiresShippingForGroup(g);
                      const totalTagihan = g.subtotal + numericOngkir;

                      return (
                        <div
                          key={g.sessionKey}
                          className={`w-full max-w-full min-w-0 border-b border-slate-200/90 last:border-b-0 transition-colors ${
                            isExpanded
                              ? 'bg-slate-100/85 px-2 py-2.5 sm:px-3 sm:py-3'
                              : 'bg-white'
                          }`}
                        >
                          <div
                            className={`w-full max-w-full min-w-0 overflow-hidden transition-colors ${
                              isExpanded
                                ? 'rounded-xl border border-blue-200 border-l-4 border-l-blue-600 bg-blue-50/45 shadow-sm'
                                : ''
                            }`}
                          >
                            <div
                              onClick={() => toggleExpand(g.sessionKey)}
                              className={`w-full max-w-full min-w-0 p-3.5 sm:p-4 space-y-3 cursor-pointer ${
                                isExpanded
                                  ? 'bg-blue-50/75 border-b border-blue-200/80'
                                  : 'bg-white hover:bg-slate-50/70'
                              }`}
                            >
                              {/* Top: Buyer Identity & 3-Line Billing Summary */}
                              <div className="flex flex-col gap-2.5 min-[520px]:flex-row min-[520px]:items-start min-[520px]:justify-between min-w-0">
                                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleExpand(g.sessionKey);
                                    }}
                                    aria-expanded={isExpanded}
                                    aria-label={
                                      isExpanded
                                        ? `Tutup detail invoice @${g.username_ig}`
                                        : `Buka detail invoice @${g.username_ig}`
                                    }
                                    className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-white hover:border-blue-400 hover:text-blue-700 ${
                                      isExpanded
                                        ? 'border-blue-300 text-blue-700'
                                        : 'border-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )}
                                  </button>
                                  <div className="min-w-0 flex-1">
                                    <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 break-words">
                                      @{g.username_ig}
                                    </p>
                                    {g.buyer?.nama_penerima && (
                                      <p className="text-[11px] text-slate-500 break-words">
                                        {g.buyer.nama_penerima}
                                      </p>
                                    )}
                                    {isAllSales && (
                                      <p className="text-[11px] font-semibold text-blue-700 break-words">
                                        {g.sale.nama_sale}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {renderBillingSummary(
                                  g,
                                  numericOngkir,
                                  requiresShippingInput,
                                  totalTagihan,
                                  'mobile'
                                )}
                              </div>

                              {/* Middle: Status Badges */}
                              <div className="flex w-full max-w-full flex-wrap items-center gap-1.5 min-w-0">
                                {g.isCodSession && (
                                  <span className="inline-flex max-w-full items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 leading-tight">
                                    COD
                                  </span>
                                )}
                                {!hasAnyAction ? (
                                  <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 leading-tight">
                                    <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span className="min-w-0 break-words">Belum Cetak Invoice</span>
                                  </span>
                                ) : (
                                  <>
                                    {hasCopiedText && (
                                      <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 leading-tight">
                                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span className="min-w-0 break-words">Sudah Salin Teks</span>
                                      </span>
                                    )}
                                    {hasSavedImage && (
                                      <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 leading-tight">
                                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span className="min-w-0 break-words">Sudah Download Gambar</span>
                                      </span>
                                    )}
                                    <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 leading-tight">
                                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span className="min-w-0 break-words">Menunggu Verifikasi Bayar</span>
                                    </span>
                                  </>
                                )}
                                {g.parkedCount > 0 && (
                                  <span className="text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                                    +{g.parkedCount} parkir
                                  </span>
                                )}
                              </div>

                              {/* Bottom: Action Buttons (Separate Row, Never Overlapping Buyer Info) */}
                              <div className="pt-0.5 w-full max-w-full min-w-0">
                                {renderActionButtons(g, requiresShippingInput, 'mobile')}
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="w-full max-w-full min-w-0 bg-blue-50/35 p-3 sm:p-4">
                                {renderExpandedPanel(g)}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table Layout (lg and above) */}
                  <div className="hidden lg:block w-full max-w-full min-w-0 overflow-x-clip">
                    <table className="w-full max-w-full table-fixed text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                          <th className="w-[21%] pl-3.5 pr-2 py-2.5">Buyer</th>
                          <th className="w-[26%] px-2.5 py-2.5">Rincian Tagihan</th>
                          <th className="w-[22%] px-2.5 py-2.5">Status Invoice &amp; Metode</th>
                          <th className="w-[31%] border-l border-slate-100 pl-2.5 pr-3.5 py-2.5 text-right">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {buyerGroups.map((g, idx) => {
                          const isExpanded = Boolean(expandedKeys[g.sessionKey]);
                          const prevExpanded =
                            idx > 0 && Boolean(expandedKeys[buyerGroups[idx - 1].sessionKey]);
                          const isLast = idx === buyerGroups.length - 1;
                          const actionStatus = db.invoice_actions?.[g.sessionKey];
                          const hasCopiedText = Boolean(actionStatus?.text_copied);
                          const hasSavedImage = Boolean(actionStatus?.image_saved);
                          const hasAnyAction = hasCopiedText || hasSavedImage;
                          const numericOngkir = getNumericOngkirForGroup(g);
                          const requiresShippingInput = getRequiresShippingForGroup(g);
                          const totalTagihan = g.subtotal + numericOngkir;

                          return (
                            <React.Fragment key={g.sessionKey}>
                              {isExpanded && idx > 0 && !prevExpanded && (
                                <tr aria-hidden="true" className="bg-slate-100/85">
                                  <td colSpan={4} className="h-2.5 border-b border-blue-200 p-0" />
                                </tr>
                              )}
                              <tr
                                onClick={() => toggleExpand(g.sessionKey)}
                                className={`group cursor-pointer transition-colors ${
                                  isExpanded
                                    ? 'bg-blue-50/75 border-b border-blue-200/80'
                                    : `bg-white hover:bg-slate-50 ${
                                        !isLast ? 'border-b border-slate-100' : ''
                                      }`
                                }`}
                              >
                                {/* Buyer */}
                                <td
                                  className={`pr-2 py-2.5 align-middle min-w-0 ${
                                    isExpanded
                                      ? 'pl-2.5 border-l-4 border-l-blue-600 border-t border-t-blue-200'
                                      : 'pl-3.5'
                                  }`}
                                >
                                  <div className="flex items-start gap-2 min-w-0 w-full">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleExpand(g.sessionKey);
                                      }}
                                      aria-expanded={isExpanded}
                                      aria-label={
                                        isExpanded
                                          ? `Tutup detail invoice @${g.username_ig}`
                                          : `Buka detail invoice @${g.username_ig}`
                                      }
                                      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border bg-white hover:border-blue-400 hover:text-blue-700 ${
                                        isExpanded
                                          ? 'border-blue-300 text-blue-700'
                                          : 'border-slate-200 text-slate-500'
                                      }`}
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      ) : (
                                        <ChevronRight className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                    <div className="min-w-0 flex-1">
                                      <p className="font-mono text-xs font-bold text-slate-900 break-all">
                                        @{g.username_ig}
                                      </p>
                                      {g.buyer?.nama_penerima && (
                                        <p className="text-[11px] text-slate-500 break-words">
                                          {g.buyer.nama_penerima}
                                        </p>
                                      )}
                                      {isAllSales && (
                                        <p className="text-[11px] font-semibold text-blue-700 break-words">
                                          {g.sale.nama_sale}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* Rincian Tagihan (3 baris menyatu) */}
                                <td
                                  className={`px-2.5 py-2.5 align-middle min-w-0 ${
                                    isExpanded ? 'border-t border-t-blue-200' : ''
                                  }`}
                                >
                                  {renderBillingSummary(
                                    g,
                                    numericOngkir,
                                    requiresShippingInput,
                                    totalTagihan,
                                    'desktop'
                                  )}
                                </td>

                                {/* Status Invoice & COD */}
                                <td
                                  className={`px-2.5 py-2.5 align-middle min-w-0 overflow-hidden ${
                                    isExpanded ? 'border-t border-t-blue-200' : ''
                                  }`}
                                >
                                  <div className="flex w-full max-w-full flex-wrap items-center gap-1.5 min-w-0">
                                    {g.isCodSession && (
                                      <span className="inline-flex max-w-full items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 leading-tight">
                                        COD
                                      </span>
                                    )}
                                    {!hasAnyAction ? (
                                      <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 leading-tight">
                                        <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span className="min-w-0 break-words">Belum Cetak Invoice</span>
                                      </span>
                                    ) : (
                                      <>
                                        {hasCopiedText && (
                                          <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 leading-tight">
                                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            <span className="min-w-0 break-words">Sudah Salin Teks</span>
                                          </span>
                                        )}
                                        {hasSavedImage && (
                                          <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 leading-tight">
                                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            <span className="min-w-0 break-words">Sudah Download Gambar</span>
                                          </span>
                                        )}
                                        <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 leading-tight">
                                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                          <span className="min-w-0 break-words">Menunggu Verifikasi Bayar</span>
                                        </span>
                                      </>
                                    )}
                                    {g.parkedCount > 0 && (
                                      <span className="text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                                        +{g.parkedCount} parkir
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* Direct Actions */}
                                <td
                                  onClick={(e) => e.stopPropagation()}
                                  className={`pl-2.5 pr-3.5 py-2.5 text-right align-middle min-w-0 transition-colors ${
                                    isExpanded
                                      ? 'border-l border-l-blue-200/80 border-t border-t-blue-200 border-r border-r-blue-200 bg-blue-50/75'
                                      : 'border-l border-slate-100 bg-white group-hover:bg-slate-50'
                                  }`}
                                >
                                  {renderActionButtons(g, requiresShippingInput, 'desktop')}
                                </td>
                              </tr>

                              {/* Expanded Configuration & Dual Output */}
                              {isExpanded && (
                                <>
                                  <tr className="bg-blue-50/40">
                                    <td
                                      colSpan={4}
                                      className="border-l-4 border-l-blue-600 border-r border-r-blue-200 border-b-2 border-b-blue-300 px-3.5 pt-3.5 pb-4 sm:px-4 sm:pt-4 sm:pb-5"
                                    >
                                      {renderExpandedPanel(g)}
                                    </td>
                                  </tr>
                                  {!isLast && (
                                    <tr aria-hidden="true" className="bg-slate-100/85">
                                      <td colSpan={4} className="h-3 border-b border-slate-200 p-0" />
                                    </tr>
                                  )}
                                </>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()
          )}
        </div>
      )}

      {/* Fallback Preview Modal for Safari iOS & Restricted Mobile Browsers */}
      {imageFallbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  Simpan Gambar Invoice @{imageFallbackModal.usernameIg}
                </h3>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Tekan &amp; tahan gambar di bawah untuk menyimpan ke <strong>Foto/Galeri</strong>,
                  atau gunakan <strong>Unduh Langsung</strong> (di iPhone/Safari cek file unduhan
                  pada aplikasi <strong>Files &gt; Downloads</strong>).
                </p>
              </div>
              <button
                type="button"
                onClick={closeImageFallbackModal}
                aria-label="Tutup preview gambar"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-100 p-4 flex justify-center">
              <img
                src={imageFallbackModal.objectUrl}
                alt={`Preview invoice @${imageFallbackModal.usernameIg}`}
                className="max-h-[58vh] w-auto rounded-lg bg-white shadow-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 py-3">
              <a
                href={imageFallbackModal.objectUrl}
                download={imageFallbackModal.fileName}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh Langsung
              </a>
              <button
                type="button"
                onClick={closeImageFallbackModal}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
