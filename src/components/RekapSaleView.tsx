import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { getShippingActionStatus, ShippingActionsMap } from '../storage/shippingActions';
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

interface AgendaHealthSummary {
  totalRows: number;
  belumInvoice: number;
  belumBayar: number;
  parkir: number;
  perluDikirim: number;
  belumResiCount: number;
  belumTerinfoCount: number;
  isAllClear: boolean;
}

interface RekapSaleViewProps {
  db: BillCastDatabase;
  selectedSaleId: string;
  shippingActions?: ShippingActionsMap;
  onSelectSaleId: (id: string) => void;
  onCreateSale: (namaSale: string, tanggal: string) => string;
  onToggleSaleStatus: (idSale: string) => void;
  onDeleteSale: (idSale: string) => void;
  onAddTransaction: (trx: Omit<Transaksi, 'id_trx' | 'waktu_input'>) => void;
  onUpdateTransaction: (idTrx: string, patch: Partial<Transaksi>) => void;
  onDeleteTransaction: (idTrx: string) => void;
  onUpsertBuyer: (buyer: DatabaseBuyer) => void;
  onOpenVerifikasi: () => void;
  onOpenPengiriman: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const RekapSaleView: React.FC<RekapSaleViewProps> = ({
  db,
  selectedSaleId,
  shippingActions = {},
  onSelectSaleId,
  onCreateSale,
  onToggleSaleStatus,
  onDeleteSale,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onUpsertBuyer,
  onOpenVerifikasi,
  onOpenPengiriman,
  onToast,
}) => {
  const isAllSales = selectedSaleId === 'ALL' && db.agenda_sale.length > 0;

  const activeSale: AgendaSale | undefined = useMemo(() => {
    if (isAllSales) return undefined;
    return (
      db.agenda_sale.find((s) => s.id_sale === selectedSaleId) ||
      db.agenda_sale.find((s) => s.status_sale === 'Aktif') ||
      db.agenda_sale[db.agenda_sale.length - 1]
    );
  }, [db.agenda_sale, selectedSaleId, isAllSales]);

  const saleNameMap = useMemo(() => {
    const map = new Map<string, string>();
    db.agenda_sale.forEach((s) => map.set(s.id_sale, s.nama_sale));
    return map;
  }, [db.agenda_sale]);

  // Quick-entry target sale (allows recording into a specific active sale even while viewing all sales)
  const [quickTargetSaleId, setQuickTargetSaleId] = useState<string>('');
  const [saleDropdownOpen, setSaleDropdownOpen] = useState(false);
  const saleDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!saleDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (saleDropdownRef.current && !saleDropdownRef.current.contains(event.target as Node)) {
        setSaleDropdownOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSaleDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [saleDropdownOpen]);

  // Precompute per-agenda status summary (Belum Di-invoice, Belum Bayar, Parkir, Perlu Dikirim)
  const saleHealthById = useMemo(() => {
    const shipmentsByKey = new Map<string, Transaksi[]>();
    db.transaksi.forEach((t) => {
      if (t.status_bayar !== 'Lunas' || t.status_kirim !== 'Kirim') return;
      const pk = normalizeUsername(t.username_ig);
      const shippedScopeId = (t.id_sale_dikirim || t.id_sale || '').trim() || t.id_sale;
      const key = `${shippedScopeId}::${pk}`;
      const list = shipmentsByKey.get(key) || [];
      list.push(t);
      shipmentsByKey.set(key, list);
    });

    const shipmentStateByKey = new Map<
      string,
      { missingTracking: boolean; uninformed: boolean }
    >();
    shipmentsByKey.forEach((items, key) => {
      const isCod = items.some(
        (i) => Boolean(i.is_cod) || i.ekspedisi?.trim().toUpperCase() === 'COD'
      );
      const rawEkspedisi = items.find((i) => i.ekspedisi?.trim())?.ekspedisi?.trim() || '';
      const ekspedisi = rawEkspedisi || (isCod ? 'COD' : '');
      const resi = items.find((i) => i.resi?.trim())?.resi?.trim() || '';
      const hasCompleteTracking = Boolean(ekspedisi && resi);
      const actionStatus = hasCompleteTracking
        ? getShippingActionStatus(shippingActions, key, ekspedisi, resi)
        : { isFullyInformed: false };
      shipmentStateByKey.set(key, {
        missingTracking: !hasCompleteTracking,
        uninformed: hasCompleteTracking && !actionStatus.isFullyInformed,
      });
    });

    const map = new Map<string, AgendaHealthSummary>();
    db.agenda_sale.forEach((sale) => {
      const saleRows = db.transaksi.filter((t) => t.id_sale === sale.id_sale);
      const activeRows = saleRows.filter((t) => t.status_kirim !== 'Batal');

      const unpaidUsers = new Set<string>();
      const uninvoicedUsers = new Set<string>();
      const parkedUsers = new Set<string>();
      const pendingShipKeys = new Set<string>();
      const missingTrackingKeys = new Set<string>();
      const uninformedKeys = new Set<string>();

      activeRows.forEach((t) => {
        const pk = normalizeUsername(t.username_ig);
        if (t.status_bayar === 'Belum Bayar') {
          unpaidUsers.add(pk);
          const invoiceAction =
            db.invoice_actions?.[`${sale.id_sale}::${t.username_ig}`] ||
            db.invoice_actions?.[`${sale.id_sale}::${pk}`];
          if (!invoiceAction?.text_copied && !invoiceAction?.image_saved) {
            uninvoicedUsers.add(pk);
          }
          return;
        }

        if (t.status_kirim === 'Parkir') {
          parkedUsers.add(pk);
          return;
        }

        if (t.status_kirim !== 'Kirim') {
          const fallbackKey = `UNSHIPPED::${pk}`;
          pendingShipKeys.add(fallbackKey);
          missingTrackingKeys.add(fallbackKey);
          return;
        }

        const shippedScopeId = (t.id_sale_dikirim || t.id_sale || '').trim() || t.id_sale;
        const shipKey = `${shippedScopeId}::${pk}`;
        const state = shipmentStateByKey.get(shipKey);
        if (!state || state.missingTracking) {
          pendingShipKeys.add(shipKey);
          missingTrackingKeys.add(shipKey);
        } else if (state.uninformed) {
          pendingShipKeys.add(shipKey);
          uninformedKeys.add(shipKey);
        }
      });

      const belumInvoice = uninvoicedUsers.size;
      const belumBayar = unpaidUsers.size;
      const parkir = parkedUsers.size;
      const perluDikirim = pendingShipKeys.size;
      const isAllClear =
        saleRows.length > 0 &&
        belumInvoice === 0 &&
        belumBayar === 0 &&
        parkir === 0 &&
        perluDikirim === 0;

      map.set(sale.id_sale, {
        totalRows: saleRows.length,
        belumInvoice,
        belumBayar,
        parkir,
        perluDikirim,
        belumResiCount: missingTrackingKeys.size,
        belumTerinfoCount: uninformedKeys.size,
        isAllClear,
      });
    });

    return map;
  }, [db.agenda_sale, db.transaksi, db.invoice_actions, shippingActions]);

  const sortedAgendaSales = useMemo(
    () => [...db.agenda_sale].sort((a, b) => b.tanggal.localeCompare(a.tanggal)),
    [db.agenda_sale]
  );

  const activeSaleHealth = activeSale ? saleHealthById.get(activeSale.id_sale) : undefined;

  const targetEntrySale: AgendaSale | undefined = useMemo(() => {
    if (!isAllSales) return activeSale;
    return (
      db.agenda_sale.find((s) => s.id_sale === quickTargetSaleId) ||
      [...db.agenda_sale].reverse().find((s) => s.status_sale === 'Aktif') ||
      db.agenda_sale[db.agenda_sale.length - 1]
    );
  }, [isAllSales, activeSale, db.agenda_sale, quickTargetSaleId]);

  // New Sale Form modal/inline toggle
  const [showNewSaleForm, setShowNewSaleForm] = useState(false);
  const [newSaleName, setNewSaleName] = useState('');
  const [newSaleDate, setNewSaleDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Quick Entry Form
  const [usernameInput, setUsernameInput] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);
  const [itemInput, setItemInput] = useState('');
  const [qtyInput, setQtyInput] = useState('1');
  const [priceInput, setPriceInput] = useState('');

  const usernameRef = useRef<HTMLInputElement>(null);
  const itemInputRef = useRef<HTMLInputElement>(null);

  // Table search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Belum Bayar' | 'Lunas' | 'Batal'>('all');

  // Inline editing & mobile detail expansion
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editItem, setEditItem] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editPrice, setEditPrice] = useState('');
  const [expandedTrxIds, setExpandedTrxIds] = useState<Record<string, boolean>>({});

  const toggleExpandTrx = (idTrx: string) => {
    setExpandedTrxIds((prev) => ({ ...prev, [idTrx]: !prev[idTrx] }));
  };

  // Confirm delete modal, quick register buyer modal, copy resi state
  const [deleteTarget, setDeleteTarget] = useState<Transaksi | null>(null);
  const [deleteSaleTarget, setDeleteSaleTarget] = useState<AgendaSale | null>(null);
  const [copiedResiId, setCopiedResiId] = useState<string | null>(null);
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
    db.database_buyer.forEach((b) => {
      const pk = normalizeUsername(b.username_ig);
      if (pk) map.set(pk, { ...b, username_ig: pk });
    });
    return map;
  }, [db.database_buyer]);

  const blockedSet = useMemo(() => {
    return new Set(
      db.database_buyer
        .filter((b) => b.status_buyer === 'Blokir')
        .map((b) => normalizeUsername(b.username_ig))
        .filter(Boolean)
    );
  }, [db.database_buyer]);

  // Track buyers who still have Belum Bayar items in other/previous sales
  const unpaidOtherSalesMap = useMemo(() => {
    const map = new Map<string, { total: number; saleNames: Set<string> }>();
    db.transaksi.forEach((t) => {
      if (
        t.status_kirim !== 'Batal' &&
        t.status_bayar === 'Belum Bayar' &&
        (!targetEntrySale || t.id_sale !== targetEntrySale.id_sale)
      ) {
        const pk = normalizeUsername(t.username_ig);
        if (!pk) return;
        const saleName = saleNameMap.get(t.id_sale) || t.id_sale;
        const entry = map.get(pk) || { total: 0, saleNames: new Set<string>() };
        entry.total += t.subtotal;
        entry.saleNames.add(saleName);
        map.set(pk, entry);
      }
    });
    return map;
  }, [db.transaksi, saleNameMap, targetEntrySale]);

  // Autocomplete buyer candidates strictly from registered database_buyer
  const buyerSuggestions = useMemo(() => {
    const parkedCountByBuyer = new Map<string, number>();
    db.transaksi.forEach((t) => {
      if (t.status_kirim === 'Parkir') {
        const pk = normalizeUsername(t.username_ig);
        if (pk) {
          parkedCountByBuyer.set(pk, (parkedCountByBuyer.get(pk) || 0) + 1);
        }
      }
    });

    const all = Array.from(registeredBuyerMap.values()).map((b) => ({
      username_ig: b.username_ig,
      nama_penerima: b.nama_penerima,
      parkedCount: parkedCountByBuyer.get(b.username_ig) || 0,
      isBlocked: b.status_buyer === 'Blokir',
      unpaidOtherTotal: unpaidOtherSalesMap.get(b.username_ig)?.total || 0,
    }));

    const rawNameQuery = usernameInput.trim().replace(/^@+/, '').toLowerCase();
    if (!normalizedDraftUser && !rawNameQuery) return all.slice(0, 6);

    return all
      .filter(
        (b) =>
          (normalizedDraftUser && b.username_ig.includes(normalizedDraftUser)) ||
          (rawNameQuery &&
            b.nama_penerima &&
            b.nama_penerima.toLowerCase().includes(rawNameQuery))
      )
      .sort((a, b) => {
        const aExact = a.username_ig === normalizedDraftUser ? 0 : 1;
        const bExact = b.username_ig === normalizedDraftUser ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStarts = normalizedDraftUser && a.username_ig.startsWith(normalizedDraftUser) ? 0 : 1;
        const bStarts = normalizedDraftUser && b.username_ig.startsWith(normalizedDraftUser) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.username_ig.localeCompare(b.username_ig);
      })
      .slice(0, 6);
  }, [registeredBuyerMap, db.transaksi, normalizedDraftUser, usernameInput, unpaidOtherSalesMap]);

  const registeredDraftBuyer = normalizedDraftUser
    ? registeredBuyerMap.get(normalizedDraftUser)
    : undefined;
  const isDraftUserBlocked = registeredDraftBuyer?.status_buyer === 'Blokir';
  const draftUnpaidOther = normalizedDraftUser
    ? unpaidOtherSalesMap.get(normalizedDraftUser)
    : undefined;
  const isDraftUserUnpaidOther = Boolean(
    registeredDraftBuyer && !isDraftUserBlocked && draftUnpaidOther
  );
  const isDraftUserRegisteredActive = Boolean(
    registeredDraftBuyer && !isDraftUserBlocked && !isDraftUserUnpaidOther
  );
  const hasSuggestionMatch = Boolean(
    normalizedDraftUser && !registeredDraftBuyer && buyerSuggestions.length > 0
  );
  const isDraftUserUnregistered = Boolean(
    normalizedDraftUser && !registeredDraftBuyer && buyerSuggestions.length === 0
  );
  const isEntryLocked = isDraftUserBlocked || isDraftUserUnpaidOther;

  const saleTransactions = useMemo(() => {
    if (!isAllSales && !activeSale) return [];
    const validSaleIds = new Set(db.agenda_sale.map((s) => s.id_sale));
    const q = searchQuery.trim().toLowerCase();
    return db.transaksi
      .filter((t) =>
        isAllSales ? validSaleIds.has(t.id_sale) : t.id_sale === activeSale?.id_sale
      )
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
        const saleLabel = (saleNameMap.get(t.id_sale) || '').toLowerCase();
        return (
          t.username_ig.includes(q.replace(/^@/, '')) ||
          t.nama_item.toLowerCase().includes(q) ||
          (t.ekspedisi || '').toLowerCase().includes(q) ||
          (t.resi || '').toLowerCase().includes(q) ||
          (isAllSales && saleLabel.includes(q))
        );
      })
      .slice()
      .reverse();
  }, [db.transaksi, db.agenda_sale, isAllSales, activeSale, searchQuery, statusFilter, saleNameMap]);

  const handleCopyResi = async (trx: Transaksi) => {
    const val = trx.resi?.trim();
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedResiId(trx.id_trx);
      onToast('success', `Resi ${val} (@${trx.username_ig}) disalin.`);
      setTimeout(() => {
        setCopiedResiId((cur) => (cur === trx.id_trx ? null : cur));
      }, 1800);
    } catch {
      onToast('error', 'Gagal menyalin resi. Silakan salin manual.');
    }
  };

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

  const handleSelectBuyerSuggestion = (usernameIg: string, focusItem = false) => {
    const pk = normalizeUsername(usernameIg);
    setUsernameInput(pk);
    setShowSuggestions(false);
    setActiveSuggestionIdx(0);
    if (focusItem) {
      setTimeout(() => itemInputRef.current?.focus(), 0);
    }
  };

  const handleQuickAdd = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!targetEntrySale) {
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
      if (buyerSuggestions.length > 0) {
        onToast(
          'error',
          `Pilih buyer terdaftar dari saran yang cocok (misal @${buyerSuggestions[0].username_ig}) atau lengkapi username.`
        );
        setShowSuggestions(true);
      } else {
        onToast(
          'error',
          `@${cleanUser} belum terdaftar di Database Buyer. Daftarkan buyer dulu sebelum ikut sale.`
        );
      }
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
      id_sale: targetEntrySale.id_sale,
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
    const hasUnpaidInOtherSale = db.transaksi.some(
      (t) =>
        t.username_ig === trx.username_ig &&
        t.id_sale !== trx.id_sale &&
        t.status_kirim !== 'Batal' &&
        t.status_bayar === 'Belum Bayar'
    );
    if (hasUnpaidInOtherSale) {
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
    if (!isAllSales && !activeSale) return { activeRows: 0, subtotal: 0, buyers: 0 };
    const validSaleIds = new Set(db.agenda_sale.map((s) => s.id_sale));
    const rows = db.transaksi.filter(
      (t) =>
        t.status_kirim !== 'Batal' &&
        (isAllSales ? validSaleIds.has(t.id_sale) : t.id_sale === activeSale?.id_sale)
    );
    return {
      activeRows: rows.length,
      subtotal: rows.reduce((s, t) => s + t.subtotal, 0),
      buyers: new Set(rows.map((t) => t.username_ig)).size,
    };
  }, [db.transaksi, db.agenda_sale, isAllSales, activeSale]);

  return (
    <div className="space-y-4 min-w-0 overflow-x-clip">
      {/* Agenda Sale Selector & Creator */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="min-w-0 w-full sm:w-auto">
              <label
                htmlFor="sale-selector"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                Agenda Sale Aktif Saat Ini
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div ref={saleDropdownRef} className="relative w-full sm:w-auto min-w-0">
                  <button
                    id="sale-selector"
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={saleDropdownOpen}
                    disabled={db.agenda_sale.length === 0}
                    onClick={() => setSaleDropdownOpen((v) => !v)}
                    className="flex w-full sm:w-auto sm:min-w-[280px] sm:max-w-[360px] items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-left text-xs font-semibold text-slate-900 hover:border-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                  >
                    <span className="truncate">
                      {db.agenda_sale.length === 0
                        ? 'Belum ada agenda sale'
                        : isAllSales
                        ? `Semua agenda sale (${db.agenda_sale.length} agenda)`
                        : activeSale
                        ? `${activeSale.nama_sale} (${formatTanggal(activeSale.tanggal)})`
                        : 'Pilih agenda sale'}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
                        saleDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {saleDropdownOpen && db.agenda_sale.length > 0 && (
                    <div
                      role="listbox"
                      aria-label="Daftar pilihan Agenda Sale"
                      className="absolute left-0 top-full z-30 mt-1.5 w-full min-w-[290px] sm:w-[460px] max-w-[calc(100vw-2rem)] max-h-[360px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl divide-y divide-slate-100"
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={isAllSales}
                        onClick={() => {
                          onSelectSaleId('ALL');
                          setSaleDropdownOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                          isAllSales
                            ? 'bg-blue-50/80 text-blue-900 font-bold'
                            : 'text-slate-800 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <span>Semua agenda sale ({db.agenda_sale.length} agenda)</span>
                        {isAllSales && <Check className="h-3.5 w-3.5 shrink-0 text-blue-700" />}
                      </button>

                      <div className="pt-1 space-y-1">
                        {sortedAgendaSales.map((s) => {
                          const isSelected = !isAllSales && activeSale?.id_sale === s.id_sale;
                          const health = saleHealthById.get(s.id_sale);
                          const shipBreakdownTitle = health
                            ? [
                                health.belumResiCount > 0
                                  ? `${health.belumResiCount} belum proses kirim / belum input resi/COD`
                                  : '',
                                health.belumTerinfoCount > 0
                                  ? `${health.belumTerinfoCount} sudah ada resi tapi belum terinfo ke buyer`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : '';

                          return (
                            <button
                              key={s.id_sale}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                onSelectSaleId(s.id_sale);
                                setSaleDropdownOpen(false);
                              }}
                              className={`flex w-full flex-col gap-1.5 rounded-lg px-3 py-2 text-left transition-colors ${
                                isSelected
                                  ? 'bg-blue-50/80 ring-1 ring-inset ring-blue-200'
                                  : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex items-center gap-1.5">
                                  {isSelected && (
                                    <Check className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                                  )}
                                  <span
                                    className={`text-xs font-bold truncate ${
                                      isSelected ? 'text-blue-900' : 'text-slate-900'
                                    }`}
                                  >
                                    {s.nama_sale}
                                  </span>
                                  <span className="text-[11px] text-slate-500 shrink-0">
                                    ({formatTanggal(s.tanggal)})
                                  </span>
                                </div>
                                <SaleStatusBadge status={s.status_sale} />
                              </div>

                              {health && (
                                <div className="flex flex-wrap items-center gap-1">
                                  {health.totalRows === 0 ? (
                                    <span className="text-[11px] text-slate-400">
                                      Belum ada transaksi
                                    </span>
                                  ) : health.isAllClear ? (
                                    <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                                      Semua beres
                                    </span>
                                  ) : (
                                    <>
                                      {health.belumInvoice > 0 && (
                                        <span className="rounded border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800">
                                          {health.belumInvoice} Belum Di-invoice
                                        </span>
                                      )}
                                      {health.belumBayar > 0 && (
                                        <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                          {health.belumBayar} Belum Bayar
                                        </span>
                                      )}
                                      {health.parkir > 0 && (
                                        <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                          {health.parkir} Parkir
                                        </span>
                                      )}
                                      {health.perluDikirim > 0 && (
                                        <span
                                          title={shipBreakdownTitle}
                                          className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800"
                                        >
                                          {health.perluDikirim} Perlu Dikirim
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {!isAllSales && activeSale && (
                  <button
                    type="button"
                    onClick={() => onToggleSaleStatus(activeSale.id_sale)}
                    title="Klik untuk ubah status Aktif / Selesai"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <SaleStatusBadge status={activeSale.status_sale} />
                    <span>Ubah Status</span>
                  </button>
                )}
              </div>

              {!isAllSales && activeSale && activeSaleHealth && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {activeSaleHealth.totalRows === 0 ? (
                    <span className="text-[11px] text-slate-400">
                      Agenda ini belum memiliki transaksi.
                    </span>
                  ) : activeSaleHealth.isAllClear ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      Semua beres
                    </span>
                  ) : (
                    <>
                      {activeSaleHealth.belumInvoice > 0 && (
                        <span className="rounded-md border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-800">
                          {activeSaleHealth.belumInvoice} Belum Di-invoice
                        </span>
                      )}
                      {activeSaleHealth.belumBayar > 0 && (
                        <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          {activeSaleHealth.belumBayar} Belum Bayar
                        </span>
                      )}
                      {activeSaleHealth.parkir > 0 && (
                        <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {activeSaleHealth.parkir} Parkir
                        </span>
                      )}
                      {activeSaleHealth.perluDikirim > 0 && (
                        <span
                          title={[
                            activeSaleHealth.belumResiCount > 0
                              ? `${activeSaleHealth.belumResiCount} belum proses kirim / belum input resi/COD`
                              : '',
                            activeSaleHealth.belumTerinfoCount > 0
                              ? `${activeSaleHealth.belumTerinfoCount} sudah ada resi tapi belum terinfo ke buyer`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                          className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800"
                        >
                          {activeSaleHealth.perluDikirim} Perlu Dikirim
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isAllSales || activeSale) && (
              <div className="text-xs text-slate-500 tabular-nums mr-1">
                <span className="font-semibold text-slate-900">{saleTotals.activeRows}</span> item ·{' '}
                <span className="font-semibold text-slate-900">{saleTotals.buyers}</span> buyer ·{' '}
                <span className="font-mono font-bold text-slate-900">
                  {formatRupiah(saleTotals.subtotal)}
                </span>
              </div>
            )}
            {(isAllSales || activeSale) && (
              <button
                type="button"
                onClick={() => {
                  try {
                    const fileName = exportDatabaseToExcel(
                      db,
                      isAllSales ? undefined : activeSale?.id_sale
                    );
                    onToast(
                      'success',
                      isAllSales
                        ? `File Excel seluruh agenda sale (${fileName}) berhasil diunduh.`
                        : `File Excel (${fileName}) berhasil diunduh.`
                    );
                  } catch {
                    onToast('error', 'Gagal mengekspor Excel agenda sale ini.');
                  }
                }}
                title={
                  isAllSales
                    ? 'Export Excel seluruh agenda sale'
                    : 'Export Excel khusus agenda sale yang sedang dipilih'
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export Excel
              </button>
            )}
            {!isAllSales && activeSale && (
              <button
                type="button"
                onClick={() => setDeleteSaleTarget(activeSale)}
                title="Hapus agenda sale ini beserta seluruh transaksinya"
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Agenda
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowNewSaleForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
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
        className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">Input Cepat Rekap Sale</h2>
            <p className="text-xs text-slate-500">
              Ketik harga angka polos (mis. <span className="font-mono">85000</span>) lalu tekan{' '}
              <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                Enter
              </kbd>{' '}
              untuk langsung simpan baris baru.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isAllSales && targetEntrySale && (
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="quick-target-sale"
                  className="text-[11px] font-semibold text-slate-500 whitespace-nowrap"
                >
                  Catat ke:
                </label>
                <select
                  id="quick-target-sale"
                  value={targetEntrySale.id_sale}
                  onChange={(e) => setQuickTargetSaleId(e.target.value)}
                  className="max-w-[220px] rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {[...db.agenda_sale]
                    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                    .map((s) => (
                      <option key={s.id_sale} value={s.id_sale}>
                        {s.nama_sale} ({s.status_sale})
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div className="text-right">
              <span className="text-xs text-slate-500">Preview Subtotal: </span>
              <span className="font-mono text-sm font-bold text-blue-700 tabular-nums">
                {formatRupiah(previewSubtotal)}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-start">
          {/* Username IG with Autocomplete */}
          <div className="sm:col-span-3">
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
              {isDraftUserUnpaidOther && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  Belum Bayar
                </span>
              )}
              {isDraftUserRegisteredActive && (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  Terdaftar
                </span>
              )}
              {hasSuggestionMatch && (
                <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                  {buyerSuggestions.length} Saran Cocok
                </span>
              )}
              {isDraftUserUnregistered && (
                <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                  Belum Terdaftar
                </span>
              )}
            </div>

            <div className="relative">
              <input
                ref={usernameRef}
                id="quick-username"
                type="text"
                autoComplete="off"
                placeholder="@andi_cast"
                value={usernameInput}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setUsernameInput(e.target.value);
                  setActiveSuggestionIdx(0);
                  setShowSuggestions(true);
                }}
                onKeyDown={(e) => {
                  if (!showSuggestions || buyerSuggestions.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveSuggestionIdx((idx) => (idx + 1) % buyerSuggestions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSuggestionIdx(
                      (idx) => (idx - 1 + buyerSuggestions.length) % buyerSuggestions.length
                    );
                  } else if (e.key === 'Enter' && !registeredDraftBuyer) {
                    const picked = buyerSuggestions[activeSuggestionIdx] || buyerSuggestions[0];
                    if (picked) {
                      e.preventDefault();
                      handleSelectBuyerSuggestion(picked.username_ig, true);
                    }
                  } else if (e.key === 'Escape') {
                    setShowSuggestions(false);
                  }
                }}
                className={`w-full rounded-lg border px-3 py-2 text-xs sm:text-sm font-medium placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  isDraftUserBlocked
                    ? 'border-rose-400 bg-rose-50/80 text-rose-700 line-through focus:border-rose-600 focus:ring-rose-600/15'
                    : isDraftUserUnpaidOther
                    ? 'border-amber-400 bg-amber-50/50 text-slate-900 focus:border-amber-600 focus:ring-amber-600/15'
                    : isDraftUserRegisteredActive
                    ? 'border-emerald-400 bg-emerald-50/25 text-slate-900 focus:border-emerald-600 focus:ring-emerald-600/15'
                    : isDraftUserUnregistered
                    ? 'border-amber-400 bg-amber-50/40 text-slate-900 focus:border-amber-600 focus:ring-amber-600/15'
                    : 'border-slate-300 bg-white text-slate-900 focus:border-blue-600 focus:ring-blue-600/15'
                }`}
              />

              {showSuggestions && (buyerSuggestions.length > 0 || isDraftUserUnregistered) && (
                <div className="absolute left-0 right-0 top-full mt-1 z-20 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                  {buyerSuggestions.length > 0 ? (
                    buyerSuggestions.map((b, idx) => (
                      <button
                        key={b.username_ig}
                        type="button"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          handleSelectBuyerSuggestion(b.username_ig);
                        }}
                        onClick={() => handleSelectBuyerSuggestion(b.username_ig)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                          b.isBlocked
                            ? 'bg-rose-50/70 hover:bg-rose-100/70'
                            : b.unpaidOtherTotal > 0
                            ? 'bg-amber-50/60 hover:bg-amber-100/60'
                            : idx === activeSuggestionIdx && !registeredDraftBuyer
                            ? 'bg-blue-50'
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
                        ) : b.parkedCount > 0 ? (
                          <span className="font-medium text-amber-700 shrink-0">
                            {b.parkedCount} parkir
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-emerald-700 shrink-0">
                            Terdaftar
                          </span>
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
                        onClick={() => openQuickRegisterModal(normalizedDraftUser)}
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
            ) : isDraftUserUnpaidOther && draftUnpaidOther ? (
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
            ) : isDraftUserRegisteredActive ? (
              <div className="mt-1 text-[11px] text-emerald-700 space-y-0.5">
                {registeredDraftBuyer?.nama_penerima && (
                  <p className="font-medium truncate">
                    Buyer: <span className="font-semibold">{registeredDraftBuyer.nama_penerima}</span>
                  </p>
                )}
                {usernameInput !== normalizedDraftUser && (
                  <p className="text-slate-500">
                    ID ternormalisasi:{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {normalizedDraftUser}
                    </span>
                  </p>
                )}
              </div>
            ) : hasSuggestionMatch ? (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-blue-800">
                <span className="font-medium">Pilih buyer dari saran di atas</span>
                <button
                  type="button"
                  onClick={() => handleSelectBuyerSuggestion(buyerSuggestions[0].username_ig)}
                  className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                >
                  @{buyerSuggestions[0].username_ig}
                </button>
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
            ) : null}
          </div>

          {/* Nama Item */}
          <div className="sm:col-span-4">
            <label htmlFor="quick-item" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Item Diecast
            </label>
            <input
              ref={itemInputRef}
              id="quick-item"
              type="text"
              disabled={isEntryLocked}
              placeholder={
                isDraftUserBlocked
                  ? 'Username diblokir — pulihkan di Database Buyer dulu'
                  : isDraftUserUnpaidOther
                  ? 'Masih ada tagihan Belum Bayar di sale sebelumnya'
                  : 'Contoh: Hot Wheels Nissan GT-R R34'
              }
              value={itemInput}
              onChange={(e) => setItemInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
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
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs sm:text-sm font-mono font-semibold text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-mono font-semibold text-slate-900 tabular-nums placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            {parsedPrice > 0 && (
              <p className="mt-1 font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                {formatRupiah(parsedPrice)}
              </p>
            )}
          </div>

          {/* Submit */}
          <div className="sm:col-span-2 sm:pt-[20px]">
            <button
              type="submit"
              disabled={!targetEntrySale || isEntryLocked || isDraftUserUnregistered}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap ${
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
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-clip">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari @username, item, atau no. resi..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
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

        {!isAllSales && !activeSale ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Silakan buat Agenda Sale baru di atas untuk mulai mencatat.
          </div>
        ) : saleTransactions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              {isAllSales
                ? 'Belum ada baris transaksi yang cocok di seluruh agenda sale.'
                : `Belum ada baris transaksi yang cocok di ${activeSale?.nama_sale}.`}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan form Input Cepat di atas untuk mencatat klaim/lelang buyer.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Portrait & Landscape Stacked List (< lg) */}
            <div className="lg:hidden divide-y divide-slate-100">
              {saleTransactions.map((trx) => {
                const isEditing = editingId === trx.id_trx;
                const isBatal = trx.status_kirim === 'Batal';
                const isExpanded = Boolean(expandedTrxIds[trx.id_trx]);
                const shippedSaleName = trx.id_sale_dikirim
                  ? trx.id_sale_dikirim === 'KIRIM_LANGSUNG'
                    ? 'Pengiriman Langsung (Menu Parkir)'
                    : db.agenda_sale.find((s) => s.id_sale === trx.id_sale_dikirim)?.nama_sale ||
                      trx.id_sale_dikirim
                  : null;
                const originSaleName = saleNameMap.get(trx.id_sale) || trx.id_sale;

                if (isEditing) {
                  return (
                    <div key={trx.id_trx} className="bg-blue-50/70 p-3.5 sm:p-4 space-y-3 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-blue-800">
                          Edit Baris Transaksi · {formatWaktuSingkat(trx.waktu_input)}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          Subtotal:{' '}
                          {formatRupiah(
                            Math.max(1, parseInt(editQty, 10) || 1) * parseNumericInput(editPrice)
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                        <div className="sm:col-span-4 min-w-0">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Username IG
                          </label>
                          <input
                            type="text"
                            value={editUsername}
                            onChange={(e) => setEditUsername(e.target.value)}
                            className="w-full rounded-lg border border-blue-400 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-4 min-w-0">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Nama Item
                          </label>
                          <input
                            type="text"
                            value={editItem}
                            onChange={(e) => setEditItem(e.target.value)}
                            className="w-full rounded-lg border border-blue-400 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                          <div className="min-w-0">
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Qty
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={editQty}
                              onChange={(e) => setEditQty(e.target.value)}
                              className="w-full rounded-lg border border-blue-400 bg-white px-2 py-1.5 text-right font-mono text-xs"
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Harga
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value.replace(/[^\d]/g, ''))}
                              className="w-full rounded-lg border border-blue-400 bg-white px-2 py-1.5 text-right font-mono text-xs"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                        >
                          <X className="h-3.5 w-3.5" />
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => saveInlineEdit(trx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 min-h-[36px]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Simpan
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={trx.id_trx}
                    className={`min-w-0 transition-colors ${
                      isBatal ? 'bg-slate-50' : isExpanded ? 'bg-blue-50/20' : 'bg-white'
                    }`}
                  >
                    <div
                      onClick={() => toggleExpandTrx(trx.id_trx)}
                      className="p-3.5 sm:p-4 space-y-2.5 cursor-pointer"
                    >
                      {/* Top: Buyer IG & Item on left, Subtotal & Qty on right */}
                      <div className="flex items-start justify-between gap-2.5 min-w-0">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpandTrx(trx.id_trx);
                            }}
                            aria-expanded={isExpanded}
                            aria-label={
                              isExpanded
                                ? `Tutup rincian transaksi @${trx.username_ig}`
                                : `Buka rincian transaksi @${trx.username_ig}`
                            }
                            className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-blue-700"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span
                                className={`font-mono text-xs sm:text-sm font-bold break-all sm:break-normal ${
                                  blockedSet.has(trx.username_ig)
                                    ? 'line-through text-rose-600'
                                    : isBatal
                                    ? 'text-slate-400'
                                    : 'text-slate-900'
                                }`}
                              >
                                @{trx.username_ig}
                              </span>
                              {blockedSet.has(trx.username_ig) && (
                                <BuyerStatusBadge status="Blokir" />
                              )}
                            </div>
                            <p
                              className={`mt-0.5 text-xs font-medium break-words ${
                                isBatal ? 'line-through text-slate-400' : 'text-slate-800'
                              }`}
                            >
                              {trx.nama_item}
                            </p>
                            {isAllSales && (
                              <p className="mt-0.5 text-[11px] font-semibold text-blue-700 truncate">
                                {originSaleName}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`font-mono text-xs sm:text-sm font-bold tabular-nums ${
                              isBatal ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {formatRupiah(trx.subtotal)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {trx.qty}x · {formatRupiah(trx.harga_satuan)}
                          </p>
                        </div>
                      </div>

                      {/* Middle: Status, Waktu & Tracking */}
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <BayarBadge status={trx.status_bayar} />
                        <KirimBadge status={trx.status_kirim} />
                        <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          · {formatWaktuSingkat(trx.waktu_input)}
                        </span>
                        {!isBatal &&
                          trx.status_bayar === 'Lunas' &&
                          trx.status_kirim === 'Kirim' &&
                          trx.resi && (
                            <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800 max-w-full break-all">
                              {trx.ekspedisi?.trim() ? `${trx.ekspedisi} · ` : ''}
                              {trx.resi}
                            </span>
                          )}
                      </div>

                      {/* Bottom: Row Actions */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex flex-wrap items-center gap-2 pt-0.5"
                      >
                        {!isBatal &&
                          trx.status_bayar === 'Lunas' &&
                          trx.status_kirim === 'Kirim' &&
                          (trx.resi ? (
                            <button
                              type="button"
                              onClick={() => void handleCopyResi(trx)}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition-colors min-h-[36px] whitespace-nowrap"
                            >
                              {copiedResiId === trx.id_trx ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  Resi Tersalin
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Salin Resi
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={onOpenPengiriman}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition-colors min-h-[36px] whitespace-nowrap"
                            >
                              Input Resi →
                            </button>
                          ))}

                        <button
                          type="button"
                          onClick={() => startInlineEdit(trx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors min-h-[36px] whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(trx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors min-h-[36px] whitespace-nowrap"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Duplikat
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(trx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition-colors min-h-[36px] whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-slate-100 bg-slate-50/80 px-3.5 py-3 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                          <span>Agenda Sale:</span>
                          <span className="font-semibold text-slate-900">{originSaleName}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                          <span>Rincian Harga:</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {trx.qty} pcs × {formatRupiah(trx.harga_satuan)} ={' '}
                            {formatRupiah(trx.subtotal)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                          <span>Status Pengiriman &amp; Resi:</span>
                          <span className="font-medium text-slate-800">
                            {isBatal
                              ? 'Dibatalkan'
                              : trx.status_bayar !== 'Lunas'
                              ? 'Menunggu pembayaran lunas'
                              : trx.status_kirim !== 'Kirim'
                              ? 'Menunggu dikirim (Parkir)'
                              : trx.resi
                              ? `${trx.ekspedisi ? `${trx.ekspedisi} · ` : ''}${trx.resi}`
                              : 'Belum input resi'}
                          </span>
                        </div>
                        {trx.status_kirim === 'Kirim' &&
                          shippedSaleName &&
                          trx.id_sale_dikirim !== trx.id_sale && (
                            <p className="text-[11px] font-medium text-blue-700">
                              Gabung dikirim di: {shippedSaleName}
                            </p>
                          )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table Layout (lg and above) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="pl-3 pr-1.5 py-2.5 whitespace-nowrap">Waktu</th>
                    <th className="px-2 py-2.5 whitespace-nowrap">Buyer IG</th>
                    <th className="px-2 py-2.5">Nama Item</th>
                    <th className="px-1.5 py-2.5 text-right whitespace-nowrap">Qty</th>
                    <th className="px-2 py-2.5 text-right whitespace-nowrap">Harga</th>
                    <th className="px-2 py-2.5 text-right whitespace-nowrap">Subtotal</th>
                    <th className="px-2 py-2.5 whitespace-nowrap">Status</th>
                    <th className="px-2 py-2.5 whitespace-nowrap">Ekspedisi &amp; Resi</th>
                    <th className="border-l border-slate-100 pl-1.5 pr-3 py-2.5 text-right whitespace-nowrap">
                      Aksi
                    </th>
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
                        <tr key={trx.id_trx} className="bg-blue-50">
                          <td className="pl-3.5 pr-2.5 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {formatWaktuSingkat(trx.waktu_input)}
                          </td>
                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              value={editUsername}
                              onChange={(e) => setEditUsername(e.target.value)}
                              className="w-28 rounded border border-blue-400 bg-white px-2 py-1 font-mono text-xs font-semibold"
                            />
                          </td>
                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              value={editItem}
                              onChange={(e) => setEditItem(e.target.value)}
                              className="w-full min-w-[160px] rounded border border-blue-400 bg-white px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min={1}
                              value={editQty}
                              onChange={(e) => setEditQty(e.target.value)}
                              className="w-12 rounded border border-blue-400 bg-white px-1.5 py-1 text-right font-mono text-xs"
                            />
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value.replace(/[^\d]/g, ''))}
                              className="w-22 rounded border border-blue-400 bg-white px-2 py-1 text-right font-mono text-xs"
                            />
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatRupiah(
                              Math.max(1, parseInt(editQty, 10) || 1) * parseNumericInput(editPrice)
                            )}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <span className="text-xs text-blue-700 font-medium">Mengedit...</span>
                          </td>
                          <td className="px-2 py-2 text-xs text-slate-500 max-w-[165px]">
                            {trx.ekspedisi?.trim() && trx.resi?.trim() ? (
                              <div className="flex flex-col items-start gap-1">
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 whitespace-nowrap">
                                  {trx.ekspedisi}
                                </span>
                                <span className="font-mono text-[11px] font-bold text-slate-700 whitespace-nowrap">
                                  {trx.resi}
                                </span>
                              </div>
                            ) : (
                              <span className="font-mono whitespace-nowrap">{trx.resi || '-'}</span>
                            )}
                          </td>
                          <td className="bg-blue-50 border-l border-blue-100 pl-2.5 pr-3.5 py-2 text-right whitespace-nowrap">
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
                        className={`group transition-colors ${
                          isBatal ? 'bg-slate-50' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <td
                          className={`pl-3 pr-1.5 py-2.5 font-mono text-[11px] tabular-nums whitespace-nowrap ${
                            isBatal ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {formatWaktuSingkat(trx.waktu_input)}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-xs font-bold whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <span
                              className={
                                blockedSet.has(trx.username_ig)
                                  ? 'line-through text-rose-600'
                                  : isBatal
                                  ? 'text-slate-400'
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
                          className={`px-2 py-2.5 min-w-[130px] max-w-[190px] font-medium ${
                            isBatal ? 'line-through text-slate-400' : 'text-slate-800'
                          }`}
                        >
                          <div>{trx.nama_item}</div>
                          {isAllSales && (
                            <p className="mt-0.5 text-[10px] font-semibold text-blue-700 truncate">
                              {saleNameMap.get(trx.id_sale) || trx.id_sale}
                            </p>
                          )}
                        </td>
                        <td
                          className={`px-1.5 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${
                            isBatal ? 'text-slate-400' : 'text-slate-700'
                          }`}
                        >
                          {trx.qty}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            isBatal ? 'text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {formatRupiah(trx.harga_satuan)}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                            isBatal ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {formatRupiah(trx.subtotal)}
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex flex-wrap items-center gap-1">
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
                        <td className="px-2 py-2.5 max-w-[165px]">
                          {isBatal ? (
                            <span className="text-xs text-slate-300">-</span>
                          ) : trx.status_bayar !== 'Lunas' ? (
                            <span
                              className="text-[11px] text-slate-400 whitespace-nowrap"
                              title="Ekspedisi & resi aktif setelah pembayaran Lunas dan status kirim Kirim"
                            >
                              Menunggu lunas
                            </span>
                          ) : trx.status_kirim !== 'Kirim' ? (
                            <span
                              className="text-[11px] text-slate-400 whitespace-nowrap"
                              title="Barang masih berstatus Parkir / belum dikirim."
                            >
                              Menunggu dikirim
                            </span>
                          ) : trx.resi ? (
                            <div className="flex flex-col items-start gap-1">
                              {trx.ekspedisi?.trim() && (
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 whitespace-nowrap">
                                  {trx.ekspedisi}
                                </span>
                              )}
                              <div className="inline-flex items-center gap-1 whitespace-nowrap">
                                <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                                  {trx.resi}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyResi(trx)}
                                  className="rounded p-1 text-slate-500 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                                  title="Salin nomor resi ke clipboard"
                                >
                                  {copiedResiId === trx.id_trx ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={onOpenPengiriman}
                              className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap"
                              title="Kelola ekspedisi & nomor resi di menu Pengiriman & Resi"
                            >
                              Input Resi →
                            </button>
                          )}
                        </td>
                        <td
                          className={`border-l border-slate-100 pl-1.5 pr-3 py-2.5 text-right whitespace-nowrap transition-colors ${
                            isBatal ? 'bg-slate-50' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => startInlineEdit(trx)}
                              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                              title="Edit cepat"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicate(trx)}
                              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                              title="Duplikat baris"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(trx)}
                              className="rounded-md p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors"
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
          </>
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
