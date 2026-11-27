import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  Check,
  Copy,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AgendaSale, BillCastDatabase, DatabaseBuyer, Transaksi } from '../types';
import { exportDatabaseToExcel } from '../utils/excelExport';
import {
  formatRupiah,
  formatTanggal,
  formatWaktuSingkat,
  normalizeUsername,
  parseNumericInput,
} from '../utils/format';
import { BayarBadge, BuyerStatusBadge, KirimBadge, SaleStatusBadge } from './StatusBadge';
import { ConfirmModal } from './ConfirmModal';
import { SmartPasteBuyerBox } from './SmartPasteBuyerBox';

interface RekapSaleViewProps {
  db: BillCastDatabase;
  selectedSaleId: string;
  onSelectSaleId: (id: string) => void;
  onCreateSale: (namaSale: string, tanggal: string) => string;
  onToggleSaleStatus: (idSale: string) => void;
  onDeleteSale: (idSale: string) => void;
  onAddTransaction: (trx: Omit<Transaksi, 'id_trx' | 'waktu_input'>) => void;
  onUpdateTransaction: (idTrx: string, patch: Partial<Transaksi>) => void;
  onDeleteTransaction: (idTrx: string) => void;
  onUpsertBuyer: (buyer: DatabaseBuyer) => void;
  onOpenVerifikasi: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const RekapSaleView: React.FC<RekapSaleViewProps> = ({
  db,
  selectedSaleId,
  onSelectSaleId,
  onCreateSale,
  onToggleSaleStatus,
  onDeleteSale,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onUpsertBuyer,
  onOpenVerifikasi,
  onToast,
}) => {
  const activeSale: AgendaSale | undefined = useMemo(() => {
    return (
      db.agenda_sale.find((s) => s.id_sale === selectedSaleId) ||
      db.agenda_sale.find((s) => s.status_sale === 'Aktif') ||
      db.agenda_sale[db.agenda_sale.length - 1]
    );
  }, [db.agenda_sale, selectedSaleId]);

  // New Sale Form modal/inline toggle
  const [showNewSaleForm, setShowNewSaleForm] = useState(false);
  const [newSaleName, setNewSaleName] = useState('');
  const [newSaleDate, setNewSaleDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Quick Entry Form
  const [usernameInput, setUsernameInput] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [itemInput, setItemInput] = useState('');
  const [qtyInput, setQtyInput] = useState('1');
  const [priceInput, setPriceInput] = useState('');

  const usernameRef = useRef<HTMLInputElement>(null);

  // Table search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Belum Bayar' | 'Lunas' | 'Batal'>('all');

  // Inline editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editItem, setEditItem] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editPrice, setEditPrice] = useState('');

  // Confirm delete modal & quick register buyer modal
  const [deleteTarget, setDeleteTarget] = useState<Transaksi | null>(null);
  const [deleteSaleTarget, setDeleteSaleTarget] = useState<AgendaSale | null>(null);
  const [showQuickRegister, setShowQuickRegister] = useState(false);
  const [quickBuyerDraft, setQuickBuyerDraft] = useState<DatabaseBuyer>({
    username_ig: '',
    nama_penerima: '',
    no_wa: '',
    alamat_lengkap: '',
    kecamatan_kota: '',
    kode_pos: '',
    saldo_ongkir_parkir: 0,
    status_buyer: 'Aktif',
  });

  const normalizedDraftUser = normalizeUsername(usernameInput);
  const parsedQty = Math.max(1, parseInt(qtyInput.replace(/[^\d]/g, ''), 10) || 1);
  const parsedPrice = parseNumericInput(priceInput);
  const previewSubtotal = parsedQty * parsedPrice;

  const registeredBuyerMap = useMemo(() => {
    const map = new Map<string, DatabaseBuyer>();
    db.database_buyer.forEach((b) => map.set(b.username_ig, b));
    return map;
  }, [db.database_buyer]);

  const blockedSet = useMemo(() => {
    return new Set(
      db.database_buyer
        .filter((b) => b.status_buyer === 'Blokir')
        .map((b) => b.username_ig)
    );
  }, [db.database_buyer]);

  // Track buyers who still have Belum Bayar items in other/previous sales
  const unpaidOtherSalesMap = useMemo(() => {
    const map = new Map<string, { total: number; saleNames: Set<string> }>();
    db.transaksi.forEach((t) => {
      if (
        t.status_kirim !== 'Batal' &&
        t.status_bayar === 'Belum Bayar' &&
        (!activeSale || t.id_sale !== activeSale.id_sale)
      ) {
        const saleName =
          db.agenda_sale.find((s) => s.id_sale === t.id_sale)?.nama_sale || t.id_sale;
        const entry = map.get(t.username_ig) || { total: 0, saleNames: new Set<string>() };
        entry.total += t.subtotal;
        entry.saleNames.add(saleName);
        map.set(t.username_ig, entry);
      }
    });
    return map;
  }, [db.transaksi, db.agenda_sale, activeSale]);

  const registeredDraftBuyer = normalizedDraftUser
    ? registeredBuyerMap.get(normalizedDraftUser)
    : undefined;
  const isDraftUserBlocked = registeredDraftBuyer?.status_buyer === 'Blokir';
  const isDraftUserUnregistered = Boolean(normalizedDraftUser && !registeredDraftBuyer);
  const draftUnpaidOther = normalizedDraftUser
    ? unpaidOtherSalesMap.get(normalizedDraftUser)
    : undefined;
  const isDraftUserUnpaidOther = Boolean(
    !isDraftUserBlocked && !isDraftUserUnregistered && draftUnpaidOther
  );
  const isEntryLocked =
    isDraftUserBlocked || isDraftUserUnregistered || isDraftUserUnpaidOther;

  // Autocomplete buyer candidates strictly from registered database_buyer
  const buyerSuggestions = useMemo(() => {
    const parkedCountByBuyer = new Map<string, number>();
    db.transaksi.forEach((t) => {
      if (t.status_kirim === 'Parkir') {
        parkedCountByBuyer.set(t.username_ig, (parkedCountByBuyer.get(t.username_ig) || 0) + 1);
      }
    });

    const all = db.database_buyer.map((b) => ({
      username_ig: b.username_ig,
      nama_penerima: b.nama_penerima,
      parkedCount: parkedCountByBuyer.get(b.username_ig) || 0,
      isBlocked: b.status_buyer === 'Blokir',
      unpaidOtherTotal: unpaidOtherSalesMap.get(b.username_ig)?.total || 0,
    }));

    if (!normalizedDraftUser) return all.slice(0, 6);
    return all
      .filter(
        (b) =>
          b.username_ig.includes(normalizedDraftUser) ||
          (b.nama_penerima && b.nama_penerima.toLowerCase().includes(normalizedDraftUser))
      )
      .slice(0, 6);
  }, [db.database_buyer, db.transaksi, normalizedDraftUser, unpaidOtherSalesMap]);

  const saleTransactions = useMemo(() => {
    if (!activeSale) return [];
    const q = searchQuery.trim().toLowerCase();
    return db.transaksi
      .filter((t) => t.id_sale === activeSale.id_sale)
      .filter((t) => {
        if (statusFilter === 'Belum Bayar') {
          return t.status_kirim !== 'Batal' && t.status_bayar === 'Belum Bayar';
        }
        if (statusFilter === 'Lunas') {
          return t.status_kirim !== 'Batal' && t.status_bayar === 'Lunas';
        }
        if (statusFilter === 'Batal') {
          return t.status_kirim === 'Batal';
        }
        return true;
      })
      .filter((t) => {
        if (!q) return true;
        return (
          t.username_ig.includes(q.replace(/^@/, '')) ||
          t.nama_item.toLowerCase().includes(q)
        );
      })
      .slice()
      .reverse();
  }, [db.transaksi, activeSale, searchQuery, statusFilter]);

  const openQuickRegisterModal = (prefillUsername: string) => {
    setQuickBuyerDraft({
      username_ig: normalizeUsername(prefillUsername),
      nama_penerima: '',
      no_wa: '',
      alamat_lengkap: '',
      kecamatan_kota: '',
      kode_pos: '',
      saldo_ongkir_parkir: 0,
      status_buyer: 'Aktif',
    });
    setShowSuggestions(false);
    setShowQuickRegister(true);
  };

  const handleSaveQuickRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const pk = normalizeUsername(quickBuyerDraft.username_ig);
    if (!pk) {
      onToast('error', 'Username IG wajib diisi.');
      return;
    }
    onUpsertBuyer({
      ...quickBuyerDraft,
      username_ig: pk,
      status_buyer: 'Aktif',
    });
    setUsernameInput(pk);
    setShowQuickRegister(false);
    onToast('success', `@${pk} terdaftar di Database Buyer. Silakan lanjut rekap item.`);
  };

  const handleQuickAdd = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeSale) {
      onToast('error', 'Pilih atau buat Agenda Sale terlebih dahulu.');
      return;
    }
    const cleanUser = normalizeUsername(usernameInput);
    if (!cleanUser) {
      onToast('error', 'Username IG wajib diisi.');
      usernameRef.current?.focus();
      return;
    }
    if (!registeredBuyerMap.has(cleanUser)) {
      onToast(
        'error',
        `@${cleanUser} belum terdaftar di Database Buyer. Daftarkan buyer dulu sebelum ikut sale.`
      );
      usernameRef.current?.focus();
      return;
    }
    if (blockedSet.has(cleanUser)) {
      onToast(
        'error',
        `@${cleanUser} berstatus DIBLOKIR dan tidak dapat direkap ke sale aktif. Pulihkan dulu di menu Parkir & Buyer.`
      );
      usernameRef.current?.focus();
      return;
    }
    const unpaidPrev = unpaidOtherSalesMap.get(cleanUser);
    if (unpaidPrev) {
      onToast(
        'error',
        `@${cleanUser} masih punya tagihan Belum Bayar di ${Array.from(unpaidPrev.saleNames).join(', ')}. Selesaikan atau blokir dulu di Verifikasi Bayar.`
      );
      usernameRef.current?.focus();
      return;
    }
    const cleanItem = itemInput.trim();
    if (!cleanItem) {
      onToast('error', 'Nama item diecast wajib diisi.');
      return;
    }
    if (parsedPrice <= 0) {
      onToast('error', 'Harga satuan harus lebih dari Rp 0.');
      return;
    }

    onAddTransaction({
      id_sale: activeSale.id_sale,
      username_ig: cleanUser,
      nama_item: cleanItem,
      qty: parsedQty,
      harga_satuan: parsedPrice,
      subtotal: parsedQty * parsedPrice,
      ongkir_dibayar_sesi: 0,
      status_bayar: 'Belum Bayar',
      status_kirim: 'Menunggu Verifikasi',
      id_sale_dikirim: null,
    });

    setUsernameInput('');
    setItemInput('');
    setQtyInput('1');
    setPriceInput('');
    setShowSuggestions(false);
    usernameRef.current?.focus();
    onToast('success', `Tercatat: @${cleanUser} — ${cleanItem}`);
  };

  const handleCreateSaleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSaleName.trim()) {
      onToast('error', 'Nama Agenda Sale wajib diisi.');
      return;
    }
    const newId = onCreateSale(newSaleName.trim(), newSaleDate);
    onSelectSaleId(newId);
    setNewSaleName('');
    setShowNewSaleForm(false);
    onToast('success', `Agenda "${newSaleName.trim()}" dibuat & dipilih.`);
  };

  const startInlineEdit = (trx: Transaksi) => {
    setEditingId(trx.id_trx);
    setEditUsername(trx.username_ig);
    setEditItem(trx.nama_item);
    setEditQty(String(trx.qty));
    setEditPrice(String(trx.harga_satuan));
  };

  const saveInlineEdit = (trx: Transaksi) => {
    const cleanUser = normalizeUsername(editUsername);
    const cleanItem = editItem.trim();
    const q = Math.max(1, parseInt(editQty.replace(/[^\d]/g, ''), 10) || 1);
    const p = Math.max(0, parseNumericInput(editPrice));
    if (!cleanUser || !cleanItem || p <= 0) {
      onToast('error', 'Pastikan Username IG, Nama Item, dan Harga valid.');
      return;
    }
    onUpdateTransaction(trx.id_trx, {
      username_ig: cleanUser,
      nama_item: cleanItem,
      qty: q,
      harga_satuan: p,
      subtotal: q * p,
    });
    setEditingId(null);
    onToast('success', 'Baris transaksi diperbarui.');
  };

  const handleDuplicate = (trx: Transaksi) => {
    if (blockedSet.has(trx.username_ig)) {
      onToast('error', `@${trx.username_ig} berstatus DIBLOKIR, tidak dapat duplikat item.`);
      return;
    }
    if (unpaidOtherSalesMap.has(trx.username_ig)) {
      onToast(
        'error',
        `@${trx.username_ig} masih Belum Bayar di sale sebelumnya. Selesaikan di Verifikasi Bayar dulu.`
      );
      return;
    }
    onAddTransaction({
      id_sale: trx.id_sale,
      username_ig: trx.username_ig,
      nama_item: trx.nama_item,
      qty: trx.qty,
      harga_satuan: trx.harga_satuan,
      subtotal: trx.subtotal,
      ongkir_dibayar_sesi: 0,
      status_bayar: 'Belum Bayar',
      status_kirim: 'Menunggu Verifikasi',
      id_sale_dikirim: null,
    });
    onToast('info', `Baris diduplikasi untuk @${trx.username_ig}`);
  };

  const saleTotals = useMemo(() => {
    if (!activeSale) return { activeRows: 0, subtotal: 0, buyers: 0 };
    const rows = db.transaksi.filter(
      (t) => t.id_sale === activeSale.id_sale && t.status_kirim !== 'Batal'
    );
    return {
      activeRows: rows.length,
      subtotal: rows.reduce((s, t) => s + t.subtotal, 0),
      buyers: new Set(rows.map((t) => t.username_ig)).size,
    };
  }, [db.transaksi, activeSale]);

  return (
    <div className="space-y-5">
      {/* Agenda Sale Selector & Creator */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label
                htmlFor="sale-selector"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                Agenda Sale Aktif Saat Ini
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="sale-selector"
                  value={activeSale?.id_sale || ''}
                  onChange={(e) => onSelectSaleId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {db.agenda_sale.length === 0 ? (
                    <option value="">Belum ada agenda sale</option>
                  ) : (
                    [...db.agenda_sale]
                      .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                      .map((s) => (
                        <option key={s.id_sale} value={s.id_sale}>
                          {s.nama_sale} ({formatTanggal(s.tanggal)})
                        </option>
                      ))
                  )}
                </select>

                {activeSale && (
                  <button
                    type="button"
                    onClick={() => onToggleSaleStatus(activeSale.id_sale)}
                    title="Klik untuk ubah status Aktif / Selesai"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <SaleStatusBadge status={activeSale.status_sale} />
                    <span>Ubah Status</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeSale && (
              <div className="text-xs text-slate-500 tabular-nums mr-1">
                <span className="font-semibold text-slate-900">{saleTotals.activeRows}</span> item ·{' '}
                <span className="font-semibold text-slate-900">{saleTotals.buyers}</span> buyer ·{' '}
                <span className="font-mono font-bold text-slate-900">
                  {formatRupiah(saleTotals.subtotal)}
                </span>
              </div>
            )}
            {activeSale && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const fileName = exportDatabaseToExcel(db, activeSale.id_sale);
                      onToast('success', `File Excel (${fileName}) berhasil diunduh.`);
                    } catch {
                      onToast('error', 'Gagal mengekspor Excel agenda sale ini.');
                    }
                  }}
                  title="Export Excel khusus agenda sale yang sedang dipilih"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteSaleTarget(activeSale)}
                  title="Hapus agenda sale ini beserta seluruh transaksinya"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Agenda
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowNewSaleForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              {showNewSaleForm ? 'Tutup Form Agenda' : 'Agenda Sale Baru'}
            </button>
          </div>
        </div>

        {showNewSaleForm && (
          <form
            onSubmit={handleCreateSaleSubmit}
            className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-12 sm:items-end"
          >
            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nama Agenda Sale
              </label>
              <input
                type="text"
                placeholder="Contoh: Sale #53 — Weekend Diecast & Lelang"
                value={newSaleName}
                onChange={(e) => setNewSaleName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal</label>
              <input
                type="date"
                value={newSaleDate}
                onChange={(e) => setNewSaleDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                Simpan Agenda
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Super Fast Keyboard-Friendly Input Form */}
      <form
        onSubmit={handleQuickAdd}
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Input Cepat Rekap Sale</h2>
            <p className="text-xs text-slate-500">
              Ketik harga angka polos (mis. <span className="font-mono">85000</span>) lalu tekan{' '}
              <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                Enter
              </kbd>{' '}
              untuk langsung simpan baris baru.
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs text-slate-500">Preview Subtotal: </span>
            <span className="font-mono text-sm font-bold text-blue-700 tabular-nums">
              {formatRupiah(previewSubtotal)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-start">
          {/* Username IG with Autocomplete */}
          <div className="relative sm:col-span-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="quick-username"
                className="block text-xs font-semibold text-slate-700"
              >
                Username IG
              </label>
              {isDraftUserBlocked && (
                <span className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                  <Ban className="h-2.5 w-2.5" />
                  DIBLOKIR
                </span>
              )}
              {isDraftUserUnregistered && (
                <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                  Belum Terdaftar
                </span>
              )}
              {!isDraftUserBlocked && !isDraftUserUnregistered && draftUnpaidOther && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  Belum Bayar
                </span>
              )}
            </div>
            <input
              ref={usernameRef}
              id="quick-username"
              type="text"
              autoComplete="off"
              placeholder="@andi_cast"
              value={usernameInput}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
              onChange={(e) => {
                setUsernameInput(e.target.value);
                setShowSuggestions(true);
              }}
              className={`w-full rounded-lg border px-3 py-2.5 text-sm font-medium placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                isDraftUserBlocked
                  ? 'border-rose-400 bg-rose-50/80 text-rose-700 line-through focus:border-rose-600 focus:ring-rose-600/15'
                  : isDraftUserUnregistered
                  ? 'border-amber-400 bg-amber-50/40 text-slate-900 focus:border-amber-600 focus:ring-amber-600/15'
                  : draftUnpaidOther
                  ? 'border-amber-400 bg-amber-50/50 text-slate-900 focus:border-amber-600 focus:ring-amber-600/15'
                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-600 focus:ring-blue-600/15'
              }`}
            />
            {isDraftUserBlocked ? (
              <div className="mt-1 text-[11px] text-rose-700 space-y-0.5">
                <p className="font-semibold">
                  <span className="line-through font-mono">@{normalizedDraftUser}</span> diblokir
                  (tidak bisa ikut sale aktif).
                </p>
                {registeredDraftBuyer?.alasan_blokir && (
                  <p className="text-rose-600 leading-snug">
                    Alasan: {registeredDraftBuyer.alasan_blokir}
                  </p>
                )}
              </div>
            ) : isDraftUserUnregistered ? (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-amber-900">
                <span className="font-medium">Belum registrasi di Database Buyer.</span>
                <button
                  type="button"
                  onClick={() => openQuickRegisterModal(normalizedDraftUser)}
                  className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <UserPlus className="h-3 w-3" />
                  Daftarkan
                </button>
              </div>
            ) : draftUnpaidOther ? (
              <div className="mt-1.5 space-y-1.5 text-[11px] font-semibold text-amber-900">
                <p>
                  Belum bayar di {Array.from(draftUnpaidOther.saleNames).join(', ')} (
                  {formatRupiah(draftUnpaidOther.total)}) — tidak bisa ikut sale aktif.
                </p>
                <button
                  type="button"
                  onClick={onOpenVerifikasi}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-200"
                >
                  Proses di Verifikasi Bayar
                </button>
              </div>
            ) : (
              normalizedDraftUser &&
              usernameInput !== normalizedDraftUser && (
                <p className="mt-1 text-[11px] text-slate-500">
                  ID ternormalisasi:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {normalizedDraftUser}
                  </span>
                </p>
              )
            )}
            {showSuggestions && (buyerSuggestions.length > 0 || isDraftUserUnregistered) && (
              <div className="absolute left-0 right-0 top-[68px] z-20 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {buyerSuggestions.length > 0 ? (
                  buyerSuggestions.map((b) => (
                    <button
                      key={b.username_ig}
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        setUsernameInput(b.username_ig);
                        setShowSuggestions(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                        b.isBlocked
                          ? 'bg-rose-50/70 hover:bg-rose-100/70'
                          : b.unpaidOtherTotal > 0
                          ? 'bg-amber-50/60 hover:bg-amber-100/60'
                          : 'hover:bg-blue-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`font-mono font-semibold ${
                            b.isBlocked ? 'line-through text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          @{b.username_ig}
                        </span>
                        {b.nama_penerima && (
                          <span className="text-slate-500 truncate">({b.nama_penerima})</span>
                        )}
                      </div>
                      {b.isBlocked ? (
                        <span className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 shrink-0">
                          <Ban className="h-2.5 w-2.5" />
                          DIBLOKIR
                        </span>
                      ) : b.unpaidOtherTotal > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 shrink-0">
                          Belum Bayar
                        </span>
                      ) : (
                        b.parkedCount > 0 && (
                          <span className="font-medium text-amber-700 shrink-0">
                            {b.parkedCount} parkir
                          </span>
                        )
                      )}
                    </button>
                  ))
                ) : (
                  <div className="p-3 text-xs space-y-2">
                    <p className="text-slate-600">
                      <span className="font-mono font-semibold text-slate-900">
                        @{normalizedDraftUser}
                      </span>{' '}
                      belum terdaftar di Database Buyer.
                    </p>
                    <button
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        openQuickRegisterModal(normalizedDraftUser);
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Registrasi @{normalizedDraftUser} Sekarang
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Nama Item */}
          <div className="sm:col-span-4">
            <label htmlFor="quick-item" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Item Diecast
            </label>
            <input
              id="quick-item"
              type="text"
              disabled={isEntryLocked}
              placeholder={
                isDraftUserBlocked
                  ? 'Username diblokir — pulihkan di Database Buyer dulu'
                  : isDraftUserUnregistered
                  ? 'Buyer belum terdaftar — daftarkan dulu untuk ikut sale'
                  : isDraftUserUnpaidOther
                  ? 'Masih ada tagihan Belum Bayar di sale sebelumnya'
                  : 'Contoh: Hot Wheels Nissan GT-R R34'
              }
              value={itemInput}
              onChange={(e) => setItemInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          {/* Qty */}
          <div className="sm:col-span-1">
            <label htmlFor="quick-qty" className="block text-xs font-semibold text-slate-700 mb-1">
              Qty
            </label>
            <input
              id="quick-qty"
              type="number"
              min={1}
              step={1}
              disabled={isEntryLocked}
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-mono font-semibold text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          {/* Harga Satuan */}
          <div className="sm:col-span-2">
            <label
              htmlFor="quick-price"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Harga Satuan
            </label>
            <input
              id="quick-price"
              type="text"
              inputMode="numeric"
              disabled={isEntryLocked}
              placeholder="85000"
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value.replace(/[^\d]/g, ''))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-mono font-semibold text-slate-900 tabular-nums placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            {parsedPrice > 0 && (
              <p className="mt-1 font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                {formatRupiah(parsedPrice)}
              </p>
            )}
          </div>

          {/* Submit */}
          <div className="sm:col-span-2 sm:pt-[22px]">
            <button
              type="submit"
              disabled={!activeSale || isEntryLocked}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap ${
                isDraftUserBlocked
                  ? 'bg-rose-400 cursor-not-allowed'
                  : isDraftUserUnpaidOther
                  ? 'bg-amber-500 cursor-not-allowed'
                  : isDraftUserUnregistered
                  ? 'bg-slate-400 cursor-not-allowed'
                  : 'bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300'
              }`}
            >
              {isDraftUserBlocked ? (
                <>
                  <Ban className="h-4 w-4" />
                  Diblokir
                </>
              ) : isDraftUserUnpaidOther ? (
                <>Belum Bayar</>
              ) : isDraftUserUnregistered ? (
                <>Belum Terdaftar</>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Simpan Baris
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Transactions Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari @username atau nama item..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['all', 'Belum Bayar', 'Lunas', 'Batal'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'Semua' : tab}
              </button>
            ))}
          </div>
        </div>

        {!activeSale ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Silakan buat Agenda Sale baru di atas untuk mulai mencatat.
          </div>
        ) : saleTransactions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Belum ada baris transaksi yang cocok di {activeSale.nama_sale}.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan form Input Cepat di atas untuk mencatat klaim/lelang buyer.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Buyer IG</th>
                  <th className="px-4 py-3">Nama Item</th>
                  <th className="px-3 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Harga</th>
                  <th className="px-4 py-3 text-right">Subtotal</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {saleTransactions.map((trx) => {
                  const isEditing = editingId === trx.id_trx;
                  const isBatal = trx.status_kirim === 'Batal';
                  const shippedSaleName = trx.id_sale_dikirim
                    ? trx.id_sale_dikirim === 'KIRIM_LANGSUNG'
                      ? 'Pengiriman Langsung (Menu Parkir)'
                      : db.agenda_sale.find((s) => s.id_sale === trx.id_sale_dikirim)?.nama_sale ||
                        trx.id_sale_dikirim
                    : null;

                  if (isEditing) {
                    return (
                      <tr key={trx.id_trx} className="bg-blue-50/40">
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                          {formatWaktuSingkat(trx.waktu_input)}
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={editUsername}
                            onChange={(e) => setEditUsername(e.target.value)}
                            className="w-32 rounded border border-blue-400 bg-white px-2 py-1 font-mono text-xs font-semibold"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={editItem}
                            onChange={(e) => setEditItem(e.target.value)}
                            className="w-full min-w-[180px] rounded border border-blue-400 bg-white px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            min={1}
                            value={editQty}
                            onChange={(e) => setEditQty(e.target.value)}
                            className="w-14 rounded border border-blue-400 bg-white px-2 py-1 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value.replace(/[^\d]/g, ''))}
                            className="w-24 rounded border border-blue-400 bg-white px-2 py-1 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {formatRupiah(
                            Math.max(1, parseInt(editQty, 10) || 1) * parseNumericInput(editPrice)
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="text-xs text-blue-700 font-medium">Mengedit...</span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveInlineEdit(trx)}
                              className="rounded-md bg-blue-700 p-1.5 text-white hover:bg-blue-800"
                              title="Simpan Perubahan"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                              title="Batal Edit"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={trx.id_trx}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        isBatal ? 'bg-slate-50/60 opacity-65' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatWaktuSingkat(trx.waktu_input)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-bold whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={
                              blockedSet.has(trx.username_ig)
                                ? 'line-through text-rose-600'
                                : 'text-slate-900'
                            }
                          >
                            @{trx.username_ig}
                          </span>
                          {blockedSet.has(trx.username_ig) && (
                            <BuyerStatusBadge status="Blokir" />
                          )}
                        </div>
                      </td>
                      <td
                        className={`px-4 py-3 font-medium text-slate-800 ${
                          isBatal ? 'line-through text-slate-400' : ''
                        }`}
                      >
                        {trx.nama_item}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums">
                        {trx.qty}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatRupiah(trx.harga_satuan)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                          isBatal ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {formatRupiah(trx.subtotal)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <BayarBadge status={trx.status_bayar} />
                          <KirimBadge status={trx.status_kirim} />
                        </div>
                        {trx.status_kirim === 'Kirim' &&
                          shippedSaleName &&
                          trx.id_sale_dikirim !== trx.id_sale && (
                            <p className="mt-1 text-[11px] text-blue-700">
                              Gabung dikirim di: {shippedSaleName}
                            </p>
                          )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startInlineEdit(trx)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                            title="Edit cepat"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(trx)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                            title="Duplikat baris"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(trx)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                            title="Hapus permanen"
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
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Baris Transaksi?"
        description={
          deleteTarget
            ? `Anda akan menghapus permanen "${deleteTarget.nama_item}" milik @${deleteTarget.username_ig}. Untuk membatalkan pesanan karena buyer tidak bayar, gunakan menu Verifikasi Bayar.`
            : ''
        }
        confirmLabel="Hapus Permanen"
        tone="danger"
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteTransaction(deleteTarget.id_trx);
            onToast('info', 'Baris transaksi dihapus.');
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Quick Register Buyer Modal */}
      {showQuickRegister && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Registrasi Buyer Baru</h3>
              <button
                type="button"
                onClick={() => setShowQuickRegister(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveQuickRegister}
              className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2"
            >
              <div className="sm:col-span-2">
                <SmartPasteBuyerBox
                  onApplyParsed={(parsed) =>
                    setQuickBuyerDraft((prev) => ({
                      ...prev,
                      username_ig: parsed.username_ig || prev.username_ig,
                      nama_penerima: parsed.nama_penerima || prev.nama_penerima,
                      no_wa: parsed.no_wa || prev.no_wa,
                      alamat_lengkap: parsed.alamat_lengkap || prev.alamat_lengkap,
                      kecamatan_kota: parsed.kecamatan_kota || prev.kecamatan_kota,
                      kode_pos: parsed.kode_pos || prev.kode_pos,
                    }))
                  }
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Username IG
                </label>
                <input
                  type="text"
                  value={quickBuyerDraft.username_ig}
                  onChange={(e) =>
                    setQuickBuyerDraft({ ...quickBuyerDraft, username_ig: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Penerima
                </label>
                <input
                  type="text"
                  placeholder="Opsional, bisa diisi nanti"
                  value={quickBuyerDraft.nama_penerima}
                  onChange={(e) =>
                    setQuickBuyerDraft({ ...quickBuyerDraft, nama_penerima: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  No. WhatsApp
                </label>
                <input
                  type="text"
                  placeholder="08xxxxxxxxxx"
                  value={quickBuyerDraft.no_wa}
                  onChange={(e) =>
                    setQuickBuyerDraft({ ...quickBuyerDraft, no_wa: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alamat Lengkap
                </label>
                <input
                  type="text"
                  value={quickBuyerDraft.alamat_lengkap}
                  onChange={(e) =>
                    setQuickBuyerDraft({ ...quickBuyerDraft, alamat_lengkap: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kecamatan / Kota
                </label>
                <input
                  type="text"
                  value={quickBuyerDraft.kecamatan_kota}
                  onChange={(e) =>
                    setQuickBuyerDraft({ ...quickBuyerDraft, kecamatan_kota: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kode Pos
                </label>
                <input
                  type="text"
                  value={quickBuyerDraft.kode_pos}
                  onChange={(e) =>
                    setQuickBuyerDraft({ ...quickBuyerDraft, kode_pos: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowQuickRegister(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Daftarkan &amp; Pakai
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Entire Agenda Sale */}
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
              ? `\n\nPERHATIAN: Agenda ini masih memiliki ${warnParts.join(' dan ')} yang akan ikut terhapus! Disarankan Export Excel terlebih dahulu sebelum menghapus.`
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
              `Agenda "${deleteSaleTarget.nama_sale}" dan seluruh transaksinya dihapus.`
            );
          }
          setDeleteSaleTarget(null);
        }}
        onCancel={() => setDeleteSaleTarget(null)}
      />
    </div>
  );
};
