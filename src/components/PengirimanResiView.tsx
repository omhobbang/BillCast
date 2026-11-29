import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Edit3,
  FileUp,
  MapPin,
  MessageSquare,
  PackageCheck,
  Printer,
  RotateCcw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { getShippingActionStatus, ShippingActionsMap } from '../storage/shippingActions';
import { AgendaSale, BillCastDatabase, DatabaseBuyer, Transaksi } from '../types';
import { formatRupiah, formatTanggal, normalizeUsername } from '../utils/format';
import { ActiveSaleBuyerCandidate } from '../utils/pdfResiParser';
import { ShippingLabelItem } from '../utils/shippingLabelPdf';
import { ShippingLabelModal } from './ShippingLabelModal';
import { COURIER_PRESETS, SmartResiAssignment, SmartResiModal } from './SmartResiModal';

interface PengirimanResiViewProps {
  db: BillCastDatabase;
  selectedSaleId: string;
  shippingActions: ShippingActionsMap;
  onSelectSaleId: (id: string) => void;
  onOpenRekapSale?: (idSale: string) => void;
  onUpdateShipmentTracking: (idTrxList: string[], ekspedisi: string, resi: string) => void;
  onApplyBatchResi: (defaultScopeId: string, assignments: SmartResiAssignment[]) => void;
  onMarkShippingAction: (
    groupKey: string,
    action: 'resi' | 'chat',
    ekspedisi: string,
    resi: string
  ) => void;
  onClearShippingAction?: (groupKey: string) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface ShipmentGroup {
  groupKey: string;
  shippedScopeId: string;
  scopeLabel: string;
  scopeDate: string;
  username_ig: string;
  buyer?: DatabaseBuyer;
  items: Transaksi[];
  trxIds: string[];
  totalQty: number;
  totalSubtotal: number;
  ekspedisi: string;
  resi: string;
  hasCompleteTracking: boolean;
  hasPartialTracking: boolean;
  isCod: boolean;
  mergedParkedCount: number;
  resiCopied: boolean;
  chatCopied: boolean;
  isFullyInformed: boolean;
}

const QUICK_COURIERS = ['COD', 'JNE', 'J&T Express', 'SPX Express', 'SiCepat', 'Anteraja'] as const;

export const PengirimanResiView: React.FC<PengirimanResiViewProps> = ({
  db,
  selectedSaleId,
  shippingActions,
  onSelectSaleId,
  onOpenRekapSale,
  onUpdateShipmentTracking,
  onApplyBatchResi,
  onMarkShippingAction,
  onClearShippingAction,
  onToast,
}) => {
  const [scopeFilter, setScopeFilter] = useState<string>(selectedSaleId ? selectedSaleId : 'ALL');
  const [resiFilter, setResiFilter] = useState<'all' | 'pending' | 'done' | 'uninformed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSmartResiModal, setShowSmartResiModal] = useState(false);

  // Per-shipment inline draft state (ekspedisi + resi filled together)
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});
  const [editingGroupKey, setEditingGroupKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { ekspedisi: string; resi: string }>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [labelGroup, setLabelGroup] = useState<ShipmentGroup | null>(null);
  const resiInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const toggleExpandGroup = (groupKey: string) => {
    setExpandedGroupKeys((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const saleMap = useMemo(() => {
    const map = new Map<string, AgendaSale>();
    db.agenda_sale.forEach((s) => map.set(s.id_sale, s));
    return map;
  }, [db.agenda_sale]);

  const buyerMap = useMemo(() => {
    const map = new Map<string, DatabaseBuyer>();
    db.database_buyer.forEach((b) => map.set(normalizeUsername(b.username_ig), b));
    return map;
  }, [db.database_buyer]);

  // All eligible shipments: ONLY Lunas & Kirim
  const allShipments = useMemo<ShipmentGroup[]>(() => {
    const grouped = new Map<string, Transaksi[]>();

    db.transaksi.forEach((t) => {
      if (t.status_bayar !== 'Lunas' || t.status_kirim !== 'Kirim') return;
      const pk = normalizeUsername(t.username_ig);
      const shippedScopeId = (t.id_sale_dikirim || t.id_sale || '').trim() || t.id_sale;
      const groupKey = `${shippedScopeId}::${pk}`;
      const list = grouped.get(groupKey) || [];
      list.push(t);
      grouped.set(groupKey, list);
    });

    return Array.from(grouped.entries())
      .map(([groupKey, items]) => {
        const sep = groupKey.indexOf('::');
        const shippedScopeId = groupKey.slice(0, sep);
        const username_ig = groupKey.slice(sep + 2);
        const buyer = buyerMap.get(username_ig);
        const sale = saleMap.get(shippedScopeId);

        const scopeLabel =
          shippedScopeId === 'KIRIM_LANGSUNG'
            ? 'Pengiriman Langsung (Menu Parkir)'
            : sale?.nama_sale || shippedScopeId;
        const scopeDate = sale?.tanggal || items[items.length - 1]?.waktu_input?.slice(0, 10) || '';

        const isCod = items.some(
          (i) => Boolean(i.is_cod) || i.ekspedisi?.trim().toUpperCase() === 'COD'
        );
        const rawEkspedisi = items.find((i) => i.ekspedisi?.trim())?.ekspedisi?.trim() || '';
        const ekspedisi = rawEkspedisi || (isCod ? 'COD' : '');
        const resi = items.find((i) => i.resi?.trim())?.resi?.trim() || '';
        const hasCompleteTracking = Boolean(ekspedisi && resi);
        const hasPartialTracking = Boolean(
          !isCod && ((rawEkspedisi && !resi) || (!rawEkspedisi && resi))
        );
        const actionStatus = hasCompleteTracking
          ? getShippingActionStatus(shippingActions, groupKey, ekspedisi, resi)
          : { resiCopied: false, chatCopied: false, isFullyInformed: false };

        const hasCurrentScopeItem =
          shippedScopeId !== 'KIRIM_LANGSUNG' &&
          items.some((i) => i.id_sale === shippedScopeId);
        const mergedParkedCount = hasCurrentScopeItem
          ? items.filter((i) => i.id_sale !== shippedScopeId).length
          : 0;

        return {
          groupKey,
          shippedScopeId,
          scopeLabel,
          scopeDate,
          username_ig,
          buyer,
          items,
          trxIds: items.map((i) => i.id_trx),
          totalQty: items.reduce((s, i) => s + i.qty, 0),
          totalSubtotal: items.reduce((s, i) => s + i.subtotal, 0),
          ekspedisi,
          resi,
          hasCompleteTracking,
          hasPartialTracking,
          isCod,
          mergedParkedCount,
          ...actionStatus,
        };
      })
      .sort((a, b) => {
        // Pending tracking first, then newest sale date, then username
        if (a.hasCompleteTracking !== b.hasCompleteTracking) {
          return a.hasCompleteTracking ? 1 : -1;
        }
        if (a.scopeDate !== b.scopeDate) {
          return b.scopeDate.localeCompare(a.scopeDate);
        }
        return a.username_ig.localeCompare(b.username_ig);
      });
  }, [db.transaksi, buyerMap, saleMap, shippingActions]);

  const hasDirectParkirShipments = useMemo(
    () => allShipments.some((s) => s.shippedScopeId === 'KIRIM_LANGSUNG'),
    [allShipments]
  );

  const scopeStatsById = useMemo(() => {
    const map = new Map<string, { total: number; pending: number }>();
    allShipments.forEach((s) => {
      const cur = map.get(s.shippedScopeId) || { total: 0, pending: 0 };
      cur.total += 1;
      if (!s.hasCompleteTracking) cur.pending += 1;
      map.set(s.shippedScopeId, cur);
    });
    return map;
  }, [allShipments]);

  // Keep scopeFilter valid if selected sale was deleted
  const effectiveScopeFilter = useMemo(() => {
    if (scopeFilter === 'ALL') return 'ALL';
    if (scopeFilter === 'KIRIM_LANGSUNG') {
      return hasDirectParkirShipments ? 'KIRIM_LANGSUNG' : 'ALL';
    }
    return db.agenda_sale.some((s) => s.id_sale === scopeFilter) ? scopeFilter : 'ALL';
  }, [scopeFilter, hasDirectParkirShipments, db.agenda_sale]);

  const scopeShipments = useMemo(() => {
    if (effectiveScopeFilter === 'ALL') return allShipments;
    return allShipments.filter((s) => s.shippedScopeId === effectiveScopeFilter);
  }, [allShipments, effectiveScopeFilter]);

  const counts = useMemo(() => {
    const total = scopeShipments.length;
    const done = scopeShipments.filter((s) => s.hasCompleteTracking).length;
    const pending = total - done;
    const uninformed = scopeShipments.filter(
      (s) => s.hasCompleteTracking && !s.isFullyInformed
    ).length;
    return { total, pending, done, uninformed };
  }, [scopeShipments]);

  const visibleShipments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopeShipments
      .filter((s) => {
        if (resiFilter === 'pending') return !s.hasCompleteTracking;
        if (resiFilter === 'done') return s.hasCompleteTracking;
        if (resiFilter === 'uninformed') {
          return s.hasCompleteTracking && !s.isFullyInformed;
        }
        return true;
      })
      .filter((s) => {
        if (!q) return true;
        const cleanHandle = q.replace(/^@/, '');
        return (
          s.username_ig.includes(cleanHandle) ||
          (s.buyer?.nama_penerima || '').toLowerCase().includes(q) ||
          (s.buyer?.kecamatan_kota || '').toLowerCase().includes(q) ||
          s.ekspedisi.toLowerCase().includes(q) ||
          s.resi.toLowerCase().includes(q) ||
          s.items.some((i) => i.nama_item.toLowerCase().includes(q))
        );
      });
  }, [scopeShipments, resiFilter, searchQuery]);

  // Active candidate list for Smart Upload Resi PDF:
  // HANYA membaca paket yang berstatus Menunggu Input Ekspedisi & Resi
  const smartResiCandidates = useMemo<ActiveSaleBuyerCandidate[]>(() => {
    return scopeShipments
      .filter((s) => !s.hasCompleteTracking)
      .map((s) => {
        const latest = s.items[s.items.length - 1];
        return {
          username_ig: s.username_ig,
          idSale: s.shippedScopeId,
          nama_penerima: s.buyer?.nama_penerima || '',
          no_wa: s.buyer?.no_wa || '',
          itemCount: s.items.length,
          hasLunas: true,
          hasKirim: true,
          statusSummary: `${s.scopeLabel} · ${s.items.length} item${
            s.hasPartialTracking ? ' · Data resi belum lengkap' : ''
          }`,
          latestBayar: latest?.status_bayar || 'Lunas',
          latestKirim: latest?.status_kirim || 'Kirim',
        };
      });
  }, [scopeShipments]);

  const smartModalScopeName = useMemo(() => {
    if (effectiveScopeFilter === 'ALL') return 'Semua Pengiriman';
    if (effectiveScopeFilter === 'KIRIM_LANGSUNG') return 'Pengiriman Langsung (Menu Parkir)';
    return saleMap.get(effectiveScopeFilter)?.nama_sale || 'Agenda Sale Terpilih';
  }, [effectiveScopeFilter, saleMap]);

  const getDraftForGroup = (group: ShipmentGroup) => {
    return (
      drafts[group.groupKey] || {
        ekspedisi: group.ekspedisi || (group.isCod ? 'COD' : ''),
        resi: group.resi,
      }
    );
  };

  const setDraftForGroup = (
    groupKey: string,
    base: { ekspedisi: string; resi: string },
    patch: Partial<{ ekspedisi: string; resi: string }>
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [groupKey]: {
        ...(prev[groupKey] || base),
        ...patch,
      },
    }));
  };

  const handleSaveGroupTracking = (group: ShipmentGroup) => {
    const current = getDraftForGroup(group);
    const cleanEkspedisi = current.ekspedisi.trim();
    const cleanResi = current.resi.trim().toUpperCase();

    if (!cleanEkspedisi && !cleanResi) {
      onToast(
        'error',
        'Isi Nama Ekspedisi dan Nomor Resi secara berbarengan sebelum menyimpan.'
      );
      return;
    }
    if (!cleanEkspedisi || !cleanResi) {
      onToast(
        'error',
        'Nama Ekspedisi dan Nomor Resi wajib diisi berbarengan (tidak boleh salah satu kosong).'
      );
      return;
    }

    onUpdateShipmentTracking(group.trxIds, cleanEkspedisi, cleanResi);
    if (
      cleanEkspedisi.toUpperCase() !== group.ekspedisi.trim().toUpperCase() ||
      cleanResi !== group.resi.trim().toUpperCase()
    ) {
      onClearShippingAction?.(group.groupKey);
    }
    setEditingGroupKey(null);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[group.groupKey];
      return next;
    });
    onToast(
      'success',
      `Ekspedisi ${cleanEkspedisi} & Resi ${cleanResi} untuk @${group.username_ig} tersimpan.`
    );
  };

  const handleMarkCodDelivered = (group: ShipmentGroup) => {
    const current = getDraftForGroup(group);
    const cleanEkspedisi = current.ekspedisi.trim() || 'COD';
    const cleanResi = current.resi.trim().toUpperCase() || 'COD-SUDAH-DIKIRIM';

    onUpdateShipmentTracking(group.trxIds, cleanEkspedisi, cleanResi);
    if (
      cleanEkspedisi.toUpperCase() !== group.ekspedisi.trim().toUpperCase() ||
      cleanResi !== group.resi.trim().toUpperCase()
    ) {
      onClearShippingAction?.(group.groupKey);
    }
    setEditingGroupKey(null);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[group.groupKey];
      return next;
    });
    onToast(
      'success',
      `Pesanan COD @${group.username_ig} ditandai Sudah Dikirim (${cleanEkspedisi} · ${cleanResi}).`
    );
  };

  const handleClearGroupTracking = (group: ShipmentGroup) => {
    onUpdateShipmentTracking(group.trxIds, '', '');
    onClearShippingAction?.(group.groupKey);
    setEditingGroupKey(null);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[group.groupKey];
      return next;
    });
    onToast(
      'info',
      group.isCod
        ? `Validasi resi COD untuk @${group.username_ig} dikosongkan (kembali ke Belum Input Resi).`
        : `Ekspedisi & nomor resi untuk @${group.username_ig} dikosongkan.`
    );
  };

  const writeClipboardWithFallback = async (text: string): Promise<boolean> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      if (typeof document === 'undefined') return false;
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const copyTrackingAction = async (
    group: ShipmentGroup,
    action: 'resi' | 'chat',
    text: string,
    successMessage: string
  ) => {
    const copied = await writeClipboardWithFallback(text);
    if (!copied) {
      onToast('error', 'Gagal menyalin ke clipboard. Silakan salin manual.');
      return;
    }
    const key = `${group.groupKey}::${action}`;
    setCopiedKey(key);
    onMarkShippingAction(group.groupKey, action, group.ekspedisi, group.resi);
    onToast('success', successMessage);
    setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
    }, 1800);
  };

  const buildChatMessage = (group: ShipmentGroup): string => {
    const storeName = db.pengaturan_toko.nama_toko || 'Toko Diecast';
    const receiver = group.buyer?.nama_penerima || `@${group.username_ig}`;
    if (group.isCod || group.ekspedisi.trim().toUpperCase() === 'COD') {
      return [
        `Halo kak ${receiver} (@${group.username_ig}),`,
        `Pesanan COD dari *${storeName}* (${group.scopeLabel} · ${group.totalQty} pcs) sudah kami serahkan / tandai selesai dikirim ya:`,
        ``,
        `Metode    : ${group.ekspedisi || 'COD'}`,
        `Validasi  : ${group.resi}`,
        ``,
        `Terima kasih sudah berbelanja!`,
      ].join('\n');
    }
    return [
      `Halo kak ${receiver} (@${group.username_ig}),`,
      `Paket pesanan dari *${storeName}* (${group.scopeLabel} · ${group.totalQty} pcs) sudah kami kirim ya:`,
      ``,
      `Ekspedisi : ${group.ekspedisi}`,
      `No. Resi  : ${group.resi}`,
      ``,
      `Mohon rekam video unboxing saat paket dibuka ya kak. Terima kasih!`,
    ].join('\n');
  };

  const buildLabelItems = (group: ShipmentGroup): ShippingLabelItem[] => {
    const isDirectParkir = group.shippedScopeId === 'KIRIM_LANGSUNG';
    return group.items.map((item) => {
      const originSaleName = saleMap.get(item.id_sale)?.nama_sale || item.id_sale;
      const isMergedParked =
        !isDirectParkir && group.mergedParkedCount > 0 && item.id_sale !== group.shippedScopeId;
      return {
        id_trx: item.id_trx,
        nama_item: item.nama_item,
        qty: item.qty,
        harga_satuan: item.harga_satuan,
        subtotal: item.subtotal,
        sourceLabel: isMergedParked ? `Parkir dari ${originSaleName}` : originSaleName,
        isParked: isMergedParked,
      };
    });
  };

  return (
    <div className="space-y-4">
      <datalist id="pengiriman-ekspedisi-list">
        {COURIER_PRESETS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      {/* Header, Filter & Smart Upload Resi PDF Action */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Pengiriman &amp; Resi</h2>
            <p className="text-xs text-slate-500">
              Kelola pengiriman paket berstatus <strong>Lunas &amp; Kirim</strong>, isi nama
              ekspedisi &amp; nomor resi secara berbarengan, atau cocokkan massal via{' '}
              <strong>Smart Upload Resi PDF</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
            <select
              value={effectiveScopeFilter}
              onChange={(e) => {
                const val = e.target.value;
                setScopeFilter(val);
                if (val !== 'ALL' && val !== 'KIRIM_LANGSUNG') {
                  onSelectSaleId(val);
                }
              }}
              aria-label="Filter cakupan pengiriman"
              className="w-full sm:w-auto max-w-full sm:max-w-[320px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">
                Semua Pengiriman ({allShipments.length} paket)
              </option>
              {[...db.agenda_sale]
                .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                .map((s) => {
                  const st = scopeStatsById.get(s.id_sale) || { total: 0, pending: 0 };
                  return (
                    <option key={s.id_sale} value={s.id_sale}>
                      {s.nama_sale} ({st.pending} belum resi / {st.total} paket)
                    </option>
                  );
                })}
              {hasDirectParkirShipments && (
                <option value="KIRIM_LANGSUNG">
                  Pengiriman Langsung — Menu Parkir (
                  {scopeStatsById.get('KIRIM_LANGSUNG')?.pending || 0} belum resi /{' '}
                  {scopeStatsById.get('KIRIM_LANGSUNG')?.total || 0} paket)
                </option>
              )}
            </select>

            <button
              type="button"
              disabled={smartResiCandidates.length === 0}
              onClick={() => setShowSmartResiModal(true)}
              title={
                smartResiCandidates.length === 0
                  ? 'Semua paket pada cakupan filter saat ini sudah memiliki ekspedisi & resi (tidak ada yang menunggu input).'
                  : 'Unggah PDF resi dari ekspedisi & cocokkan otomatis ekspedisi + no. resi ke buyer yang masih menunggu resi'
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="h-3.5 w-3.5" />
              Smart Upload Resi PDF
            </button>
          </div>
        </div>

        {/* Status Tabs + Search */}
        <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: `Semua (${counts.total})` },
                { id: 'pending', label: `Belum Input Resi (${counts.pending})` },
                { id: 'done', label: `Sudah Ada Resi (${counts.done})` },
                { id: 'uninformed', label: `Belum Terinfo Resi (${counts.uninformed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setResiFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  resiFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : tab.id === 'uninformed' && counts.uninformed > 0
                    ? 'text-rose-700 hover:text-rose-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari @username, penerima, ekspedisi, resi..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 min-w-0">
          <p className="text-xs font-medium text-slate-500">Total Paket (Lunas &amp; Kirim)</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {counts.total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 min-w-0">
          <p className="text-xs font-medium text-slate-500">Belum Input Ekspedisi &amp; Resi</p>
          <p
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              counts.pending > 0 ? 'text-amber-600' : 'text-slate-900'
            }`}
          >
            {counts.pending}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 min-w-0">
          <p className="text-xs font-medium text-slate-500">Sudah Ada Ekspedisi &amp; Resi</p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
            {counts.done}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setResiFilter('uninformed')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 min-w-0 text-left hover:border-rose-300 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Belum Terinfo Resi</p>
          <p
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              counts.uninformed > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {counts.uninformed}
          </p>
        </button>
      </div>

      {/* Compact Shipment List */}
      {visibleShipments.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center space-y-2">
          <PackageCheck className="mx-auto h-9 w-9 text-slate-300" />
          <p className="text-sm font-bold text-slate-900">
            {allShipments.length === 0
              ? 'Belum Ada Paket Siap Kirim'
              : resiFilter === 'uninformed' && counts.done > 0 && counts.uninformed === 0
              ? 'Semua Paket Sudah Terinfo Resi'
              : 'Tidak Ada Paket yang Cocok dengan Filter'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {allShipments.length === 0
              ? 'Menu ini menampilkan transaksi yang sudah Lunas dan berstatus Kirim (dari Verifikasi Bayar atau proses Kirim di menu Parkir & Buyer).'
              : resiFilter === 'uninformed' && counts.done > 0 && counts.uninformed === 0
              ? 'Seluruh paket yang sudah memiliki ekspedisi dan nomor resi pada cakupan ini sudah disalin info chat buyer-nya.'
              : 'Ubah pilihan filter agenda, status resi, atau kata kunci pencarian di atas.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {/* Expand/Collapse All Bar */}
          {(() => {
            const allVisibleExpanded =
              visibleShipments.length > 0 &&
              visibleShipments.every((g) => Boolean(expandedGroupKeys[g.groupKey]));

            const handleToggleExpandAll = () => {
              const nextState = !allVisibleExpanded;
              setExpandedGroupKeys((prev) => {
                const updated = { ...prev };
                visibleShipments.forEach((g) => {
                  updated[g.groupKey] = nextState;
                });
                return updated;
              });
            };

            return (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
                <span className="text-xs font-bold text-slate-600">
                  DAFTAR PENGIRIMAN ({visibleShipments.length} PAKET)
                </span>
                <button
                  type="button"
                  onClick={handleToggleExpandAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <ChevronsUpDown className="h-3.5 w-3.5 text-slate-500" />
                  {allVisibleExpanded ? 'Tutup Semua' : 'Buka Semua'}
                </button>
              </div>
            );
          })()}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="pl-3.5 pr-2 py-2.5 whitespace-nowrap">Buyer &amp; Paket</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Tujuan / COD</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Ekspedisi &amp; No. Resi</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Status Kirim</th>
                  <th className="sticky right-0 z-10 bg-slate-50 border-l border-slate-100 pl-2.5 pr-3.5 py-2.5 text-right whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleShipments.map((group) => {
                  const isExpanded = Boolean(expandedGroupKeys[group.groupKey]);
                  const isEditing =
                    editingGroupKey === group.groupKey || !group.hasCompleteTracking;
                  const draft = getDraftForGroup(group);
                  const buyerName =
                    group.buyer?.nama_penerima?.trim() || 'Nama penerima belum diisi';
                  const missingAddress =
                    !group.buyer?.nama_penerima?.trim() ||
                    !group.buyer?.no_wa?.trim() ||
                    !group.buyer?.alamat_lengkap?.trim();

                  const openEditorAndFocus = () => {
                    setExpandedGroupKeys((prev) => ({ ...prev, [group.groupKey]: true }));
                    setEditingGroupKey(group.groupKey);
                    setDrafts((prev) => ({
                      ...prev,
                      [group.groupKey]: {
                        ekspedisi: group.ekspedisi || (group.isCod ? 'COD' : ''),
                        resi: group.resi,
                      },
                    }));
                    setTimeout(() => {
                      const el = resiInputRefs.current[group.groupKey];
                      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      el?.focus();
                    }, 40);
                  };

                  return (
                    <React.Fragment key={group.groupKey}>
                      <tr
                        onClick={() => toggleExpandGroup(group.groupKey)}
                        className={`group cursor-pointer transition-colors ${
                          isExpanded ? 'bg-blue-50/40' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        {/* Buyer & Paket */}
                        <td className="pl-3.5 pr-2 py-2.5 align-middle">
                          <div className="flex items-center gap-2 min-w-[205px]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandGroup(group.groupKey);
                              }}
                              aria-expanded={isExpanded}
                              aria-label={
                                isExpanded
                                  ? `Tutup detail paket @${group.username_ig}`
                                  : `Buka detail paket @${group.username_ig}`
                              }
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-blue-700"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs font-extrabold text-slate-900 truncate">
                                  @{group.username_ig}
                                </span>
                                <span className="text-[11px] text-slate-500 truncate max-w-[125px]">
                                  · {buyerName}
                                </span>
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="font-medium text-slate-600 truncate max-w-[175px]">
                                  {group.scopeLabel}
                                </span>
                                <span>
                                  · {group.items.length} baris · {group.totalQty} pcs
                                </span>
                                {group.mergedParkedCount > 0 && (
                                  <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.2 text-[10px] font-semibold text-blue-800 whitespace-nowrap">
                                    +{group.mergedParkedCount} item parkir lama ikut dikirim
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Tujuan / COD */}
                        <td className="px-2.5 py-2.5 align-middle max-w-[190px]">
                          <div className="space-y-1">
                            {group.buyer?.kecamatan_kota ? (
                              <span
                                className="inline-flex items-center gap-1 text-xs text-slate-700 truncate max-w-full"
                                title={group.buyer.kecamatan_kota}
                              >
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="truncate">{group.buyer.kecamatan_kota}</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-amber-700 whitespace-nowrap">
                                {group.buyer?.alamat_lengkap
                                  ? 'Kota belum diisi'
                                  : 'Alamat belum lengkap'}
                              </span>
                            )}
                            {group.isCod && (
                              <div>
                                <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 whitespace-nowrap">
                                  COD
                                </span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Ekspedisi & No. Resi */}
                        <td className="px-2.5 py-2.5 align-middle whitespace-nowrap">
                          {group.hasCompleteTracking ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {group.ekspedisi.trim() && (
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                  {group.ekspedisi}
                                </span>
                              )}
                              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-900">
                                {group.resi}
                              </span>
                            </div>
                          ) : group.hasPartialTracking ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {group.ekspedisi && (
                                <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                  {group.ekspedisi}
                                </span>
                              )}
                              <span className="text-[11px] font-medium text-amber-700">
                                {group.resi || 'Resi belum diisi'}
                              </span>
                            </div>
                          ) : group.isCod ? (
                            <div className="flex items-center gap-1.5">
                              <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                COD
                              </span>
                              <span className="text-[11px] text-amber-700 font-medium">
                                Belum serah terima
                              </span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Belum diisi</span>
                          )}
                        </td>

                        {/* Status Kirim */}
                        <td className="px-2.5 py-2.5 align-middle whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            {group.hasCompleteTracking ? (
                              <>
                                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                                  {group.isCod || group.ekspedisi.trim().toUpperCase() === 'COD'
                                    ? 'Sudah Dikirim (COD)'
                                    : 'Resi Terisi'}
                                </span>
                                {!group.isFullyInformed && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                                    <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    Belum Terinfo Resi
                                  </span>
                                )}
                                {group.chatCopied && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    Sudah Salin Info Chat Buyer
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                <Truck className="h-3 w-3 shrink-0" />
                                {group.isCod
                                  ? 'COD · Belum Input Resi'
                                  : 'Menunggu Input Resi'}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Sticky Row Actions */}
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className={`sticky right-0 z-10 border-l border-slate-100 pl-2.5 pr-3.5 py-2.5 text-right align-middle whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] transition-colors ${
                            isExpanded ? 'bg-blue-50/40' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {group.hasCompleteTracking ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void copyTrackingAction(
                                    group,
                                    'chat',
                                    buildChatMessage(group),
                                    `Pesan resi untuk @${group.username_ig} siap ditempel ke chat.`
                                  );
                                }}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                  group.chatCopied
                                    ? 'border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                                    : 'bg-slate-900 text-white hover:bg-slate-800'
                                }`}
                              >
                                {copiedKey === `${group.groupKey}::chat` ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                    Tersalin
                                  </>
                                ) : (
                                  <>
                                    <MessageSquare className="h-3.5 w-3.5" />
                                    Salin Info Chat Buyer
                                  </>
                                )}
                              </button>
                            ) : (
                              <>
                                {group.isCod && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMarkCodDelivered(group);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap"
                                  >
                                    <PackageCheck className="h-3.5 w-3.5" />
                                    Tandai Sudah Dikirim
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditorAndFocus();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
                                >
                                  <Truck className="h-3.5 w-3.5" />
                                  Input Resi
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLabelGroup(group);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              Label A6
                            </button>

                            {group.hasCompleteTracking && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditorAndFocus();
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Ubah
                              </button>
                            )}

                            {onOpenRekapSale &&
                              (group.shippedScopeId !== 'KIRIM_LANGSUNG' ||
                                group.items[0]?.id_sale) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenRekapSale(
                                      group.shippedScopeId !== 'KIRIM_LANGSUNG'
                                        ? group.shippedScopeId
                                        : group.items[0].id_sale
                                    );
                                  }}
                                  title="Lihat data transaksi buyer ini langsung di Rekap Sale"
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                                >
                                  Buka Rekap Sale
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Packing & Resi Detail */}
                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="p-3 sm:p-4 border-t border-slate-100">
                            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                              {/* Expanded Detail Header (Full Address + Context) */}
                              <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/70 p-3.5 sm:flex-row sm:items-start sm:justify-between">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-sm font-extrabold text-slate-900">
                                      @{group.username_ig}
                                    </span>
                                    <span className="text-xs font-semibold text-slate-700">
                                      · {buyerName}
                                    </span>
                                    <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                      {group.scopeLabel}
                                      {group.scopeDate ? ` (${formatTanggal(group.scopeDate)})` : ''}
                                    </span>
                                    {group.isCod && (
                                      <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                        COD · Ketemuan / Ambil Langsung
                                      </span>
                                    )}
                                    {group.mergedParkedCount > 0 && (
                                      <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                                        +{group.mergedParkedCount} item parkir lama ikut dikirim
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                                    <span className="inline-flex items-start gap-1">
                                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
                                      <span>
                                        {group.buyer?.alamat_lengkap
                                          ? `${group.buyer.alamat_lengkap}${
                                              group.buyer.kecamatan_kota
                                                ? `, ${group.buyer.kecamatan_kota}`
                                                : ''
                                            }${group.buyer.kode_pos ? ` ${group.buyer.kode_pos}` : ''}`
                                          : 'Alamat lengkap belum diisi'}
                                      </span>
                                    </span>
                                    {group.buyer?.no_wa && (
                                      <span className="font-mono text-[11px] text-slate-500">
                                        WA: {group.buyer.no_wa}
                                      </span>
                                    )}
                                  </div>

                                  {missingAddress && (
                                    <p className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                                      <AlertCircle className="h-3 w-3 shrink-0" />
                                      Sebagian detail kontak/alamat masih kosong (bisa dilengkapi saat
                                      cetak label A6 atau di menu Parkir &amp; Buyer).
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {onOpenRekapSale &&
                                    (group.shippedScopeId !== 'KIRIM_LANGSUNG' ||
                                      group.items[0]?.id_sale) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenRekapSale(
                                            group.shippedScopeId !== 'KIRIM_LANGSUNG'
                                              ? group.shippedScopeId
                                              : group.items[0].id_sale
                                          )
                                        }
                                        title="Lihat data transaksi buyer ini langsung di Rekap Sale"
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                                      >
                                        Buka Rekap Sale
                                        <ArrowRight className="h-3 w-3" />
                                      </button>
                                    )}

                                  <button
                                    type="button"
                                    onClick={() => setLabelGroup(group)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                    Label A6
                                  </button>
                                </div>
                              </div>

                              {/* Packing Checklist & Simultaneous Ekspedisi/Resi Form */}
                              <div className="grid grid-cols-1 gap-4 p-3.5 lg:grid-cols-12">
                                {/* Left: Shipped Items Checklist */}
                                <div className="lg:col-span-6 space-y-2 min-w-0">
                                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                                    <span>
                                      Rincian Barang Dikirim ({group.items.length} baris ·{' '}
                                      {group.totalQty} pcs)
                                    </span>
                                    <span className="font-mono font-bold text-slate-800">
                                      {formatRupiah(group.totalSubtotal)}
                                    </span>
                                  </div>
                                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/40">
                                    {group.items.map((item, idx) => {
                                      const isDirectParkir =
                                        group.shippedScopeId === 'KIRIM_LANGSUNG';
                                      const isMerged =
                                        !isDirectParkir &&
                                        group.mergedParkedCount > 0 &&
                                        item.id_sale !== group.shippedScopeId;
                                      const originSale =
                                        isDirectParkir || isMerged
                                          ? saleMap.get(item.id_sale)?.nama_sale || item.id_sale
                                          : '';
                                      return (
                                        <li
                                          key={item.id_trx}
                                          className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                                        >
                                          <div className="min-w-0">
                                            <p className="font-medium text-slate-900">
                                              {idx + 1}. {item.nama_item}
                                            </p>
                                            {isMerged && (
                                              <p className="text-[11px] font-medium text-blue-700">
                                                Barang parkir dari: {originSale}
                                              </p>
                                            )}
                                            {isDirectParkir && originSale && (
                                              <p className="text-[11px] text-slate-500">
                                                {originSale}
                                              </p>
                                            )}
                                          </div>
                                          <span className="shrink-0 font-mono text-slate-700 tabular-nums">
                                            {item.qty}x · {formatRupiah(item.subtotal)}
                                          </span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>

                                {/* Right: Simultaneous Ekspedisi + Resi Panel */}
                                <div className="lg:col-span-6 min-w-0 flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                                  {!isEditing ? (
                                    <>
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                            Ekspedisi &amp; Nomor Resi
                                          </p>
                                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                            {group.ekspedisi.trim() && (
                                              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                                                {group.ekspedisi}
                                              </span>
                                            )}
                                            <span className="rounded-md border border-slate-300 bg-white px-3 py-1 font-mono text-xs font-extrabold text-slate-900">
                                              {group.resi}
                                            </span>
                                          </div>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => openEditorAndFocus()}
                                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                                        >
                                          <Edit3 className="h-3.5 w-3.5" />
                                          Ubah
                                        </button>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void copyTrackingAction(
                                              group,
                                              'chat',
                                              buildChatMessage(group),
                                              `Pesan resi untuk @${group.username_ig} siap ditempel ke chat.`
                                            )
                                          }
                                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                            group.chatCopied
                                              ? 'border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                                              : 'bg-slate-900 text-white hover:bg-slate-800'
                                          }`}
                                        >
                                          {copiedKey === `${group.groupKey}::chat` ? (
                                            <>
                                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                                              Tersalin
                                            </>
                                          ) : (
                                            <>
                                              <MessageSquare className="h-3.5 w-3.5" />
                                              Salin Info Chat Buyer
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    </>
                                  ) : (
                                    <div className="space-y-3">
                                      <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs font-bold text-slate-900">
                                          {group.hasCompleteTracking
                                            ? 'Ubah Ekspedisi & Nomor Resi'
                                            : group.isCod ||
                                              draft.ekspedisi.trim().toUpperCase() === 'COD'
                                            ? 'Validasi COD & Penyerahan Barang'
                                            : 'Input Ekspedisi & Nomor Resi (Wajib Berbarengan)'}
                                        </p>
                                        {group.hasCompleteTracking && (
                                          <button
                                            type="button"
                                            onClick={() => setEditingGroupKey(null)}
                                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
                                          >
                                            <X className="h-3.5 w-3.5" />
                                            Batal
                                          </button>
                                        )}
                                      </div>

                                      {(group.isCod ||
                                        draft.ekspedisi.trim().toUpperCase() === 'COD') &&
                                        !group.hasCompleteTracking && (
                                          <p className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900">
                                            Pesanan <strong>COD</strong> otomatis terisi ekspedisi{' '}
                                            <strong>COD</strong>. Isi kolom resi sebagai validasi
                                            serah terima atau klik{' '}
                                            <strong>Tandai Sudah Dikirim</strong> setelah barang
                                            diserahkan.
                                          </p>
                                        )}

                                      {group.hasPartialTracking && (
                                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                                          Data lama hanya berisi salah satu field. Lengkapi Nama
                                          Ekspedisi dan Nomor Resi secara berbarengan lalu simpan.
                                        </p>
                                      )}

                                      {/* Quick courier chips */}
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {QUICK_COURIERS.map((courier) => {
                                          const active =
                                            draft.ekspedisi.trim().toLowerCase() ===
                                            courier.toLowerCase();
                                          return (
                                            <button
                                              key={courier}
                                              type="button"
                                              onClick={() =>
                                                setDraftForGroup(
                                                  group.groupKey,
                                                  { ekspedisi: group.ekspedisi, resi: group.resi },
                                                  { ekspedisi: courier }
                                                )
                                              }
                                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                                active
                                                  ? 'border-emerald-600 bg-emerald-700 text-white'
                                                  : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50'
                                              }`}
                                            >
                                              {courier}
                                            </button>
                                          );
                                        })}
                                      </div>

                                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                        <div>
                                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                            Nama Ekspedisi
                                          </label>
                                          <input
                                            type="text"
                                            list="pengiriman-ekspedisi-list"
                                            value={draft.ekspedisi}
                                            onChange={(e) =>
                                              setDraftForGroup(
                                                group.groupKey,
                                                { ekspedisi: group.ekspedisi, resi: group.resi },
                                                { ekspedisi: e.target.value }
                                              )
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                handleSaveGroupTracking(group);
                                              }
                                            }}
                                            placeholder="Contoh: JNE / J&T Express / COD"
                                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                                          />
                                        </div>

                                        <div>
                                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                            {group.isCod ||
                                            draft.ekspedisi.trim().toUpperCase() === 'COD'
                                              ? 'Nomor Resi / Validasi COD'
                                              : 'Nomor Resi'}
                                          </label>
                                          <input
                                            ref={(el) => {
                                              resiInputRefs.current[group.groupKey] = el;
                                            }}
                                            type="text"
                                            value={draft.resi}
                                            onChange={(e) =>
                                              setDraftForGroup(
                                                group.groupKey,
                                                { ekspedisi: group.ekspedisi, resi: group.resi },
                                                { resi: e.target.value.toUpperCase() }
                                              )
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                handleSaveGroupTracking(group);
                                              }
                                            }}
                                            placeholder={
                                              group.isCod ||
                                              draft.ekspedisi.trim().toUpperCase() === 'COD'
                                                ? 'Contoh: COD-SUDAH-DIKIRIM / SERAH-TERIMA'
                                                : 'Contoh: JNE01850...'
                                            }
                                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                                          />
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        {group.hasCompleteTracking || group.hasPartialTracking ? (
                                          <button
                                            type="button"
                                            onClick={() => handleClearGroupTracking(group)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
                                          >
                                            <RotateCcw className="h-3 w-3" />
                                            Kosongkan Resi
                                          </button>
                                        ) : (
                                          <span className="text-[11px] text-slate-500">
                                            {group.isCod ||
                                            draft.ekspedisi.trim().toUpperCase() === 'COD'
                                              ? 'Isi validasi atau langsung tandai sudah dikirim.'
                                              : 'Keduanya wajib diisi bersamaan.'}
                                          </span>
                                        )}

                                        <div className="flex flex-wrap items-center gap-2">
                                          {(group.isCod ||
                                            draft.ekspedisi.trim().toUpperCase() === 'COD') && (
                                            <button
                                              type="button"
                                              onClick={() => handleMarkCodDelivered(group)}
                                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 transition-colors"
                                            >
                                              <PackageCheck className="h-3.5 w-3.5" />
                                              Tandai Sudah Dikirim
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => handleSaveGroupTracking(group)}
                                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 transition-colors"
                                          >
                                            <Check className="h-3.5 w-3.5" />
                                            Simpan Ekspedisi &amp; Resi
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Smart Upload Resi PDF Modal */}
      <SmartResiModal
        open={showSmartResiModal}
        saleName={smartModalScopeName}
        activeBuyers={smartResiCandidates}
        onApply={(assignments) => {
          onApplyBatchResi(effectiveScopeFilter, assignments);
          onToast(
            'success',
            `${assignments.length} data ekspedisi & nomor resi berhasil diterapkan.`
          );
        }}
        onClose={() => setShowSmartResiModal(false)}
        onToast={onToast}
      />

      {/* Print / Save A6 Packing Label Modal */}
      {labelGroup && (
        <ShippingLabelModal
          open={Boolean(labelGroup)}
          title={`Label Packing A6 — @${labelGroup.username_ig}`}
          subtitle={`Cetak atau simpan PDF label packing A6 untuk pengiriman ${labelGroup.scopeLabel}.`}
          confirmLabel="Tutup"
          labelTitle={
            labelGroup.ekspedisi && labelGroup.resi
              ? `${labelGroup.ekspedisi} · ${labelGroup.resi}`
              : labelGroup.scopeLabel
          }
          usernameIg={labelGroup.username_ig}
          initialSenderName={db.pengaturan_toko.nama_toko || 'Toko Diecast'}
          initialSenderPhone={db.pengaturan_toko.no_hp_toko || ''}
          initialReceiverName={labelGroup.buyer?.nama_penerima || ''}
          initialReceiverPhone={labelGroup.buyer?.no_wa || ''}
          initialReceiverAddress={[
            labelGroup.buyer?.alamat_lengkap,
            labelGroup.buyer?.kecamatan_kota,
            labelGroup.buyer?.kode_pos,
          ]
            .filter(Boolean)
            .join(', ')}
          items={buildLabelItems(labelGroup)}
          isCod={labelGroup.isCod}
          onConfirm={() => setLabelGroup(null)}
          onCancel={() => setLabelGroup(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
