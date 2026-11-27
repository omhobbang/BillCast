import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Edit3,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import { BillCastDatabase, DatabaseBuyer, StatusBuyer, Transaksi } from '../types';
import { formatRupiah, formatTanggal, normalizeUsername } from '../utils/format';
import { ShippingLabelItem } from '../utils/shippingLabelPdf';
import { ConfirmModal } from './ConfirmModal';
import { ShippingLabelModal } from './ShippingLabelModal';
import { SmartPasteBuyerBox } from './SmartPasteBuyerBox';
import { BuyerStatusBadge } from './StatusBadge';

interface ParkirBuyerViewProps {
  db: BillCastDatabase;
  onShipParkedBuyer: (usernameIg: string) => void;
  onUpsertBuyer: (buyer: DatabaseBuyer) => void;
  onDeleteBuyer: (usernameIg: string) => void;
  onToggleBuyerStatus: (
    usernameIg: string,
    status: StatusBuyer,
    alasanBlokir?: string
  ) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const BLOCK_PRESETS = [
  'Tidak bayar / Hit & Run setelah rekap sale',
  'Paket retur / gagal kirim karena buyer tidak merespon',
  'Perlu pelunasan atau DP komitmen sebelum ikut sale berikutnya',
];

export const ParkirBuyerView: React.FC<ParkirBuyerViewProps> = ({
  db,
  onShipParkedBuyer,
  onUpsertBuyer,
  onDeleteBuyer,
  onToggleBuyerStatus,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<'parkir' | 'buyer'>('parkir');
  const [searchQuery, setSearchQuery] = useState('');
  const [buyerStatusFilter, setBuyerStatusFilter] = useState<'all' | StatusBuyer>('all');

  // Buyer Form Modal/Drawer state
  const [showBuyerForm, setShowBuyerForm] = useState(false);
  const [editingOriginalKey, setEditingOriginalKey] = useState<string | null>(null);
  const [buyerDraft, setBuyerDraft] = useState<DatabaseBuyer>({
    username_ig: '',
    nama_penerima: '',
    no_wa: '',
    alamat_lengkap: '',
    kecamatan_kota: '',
    kode_pos: '',
    saldo_ongkir_parkir: 0,
    status_buyer: 'Aktif',
    alasan_blokir: '',
  });

  // Confirmations & Block/Restore Validation Modals
  const [shipTargetUser, setShipTargetUser] = useState<string | null>(null);
  const [deleteBuyerTarget, setDeleteBuyerTarget] = useState<DatabaseBuyer | null>(null);
  const [blockTargetBuyer, setBlockTargetBuyer] = useState<DatabaseBuyer | null>(null);
  const [blockReasonInput, setBlockReasonInput] = useState('');
  const [restoreTargetBuyer, setRestoreTargetBuyer] = useState<DatabaseBuyer | null>(null);

  const parkedGroups = useMemo(() => {
    const groups = new Map<string, Transaksi[]>();
    db.transaksi.forEach((t) => {
      if (t.status_kirim === 'Parkir') {
        const list = groups.get(t.username_ig) || [];
        list.push(t);
        groups.set(t.username_ig, list);
      }
    });

    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    return Array.from(groups.entries())
      .map(([username_ig, items]) => {
        const buyer = db.database_buyer.find((b) => b.username_ig === username_ig);
        const totalQty = items.reduce((s, i) => s + i.qty, 0);
        const totalNilai = items.reduce((s, i) => s + i.subtotal, 0);
        return {
          username_ig,
          items,
          buyer,
          totalQty,
          totalNilai,
          saldoOngkir: buyer?.saldo_ongkir_parkir ?? 0,
        };
      })
      .filter((g) => {
        if (!q) return true;
        return (
          g.username_ig.includes(q) ||
          (g.buyer?.nama_penerima || '').toLowerCase().includes(q) ||
          g.items.some((i) => i.nama_item.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.items.length - a.items.length);
  }, [db.transaksi, db.database_buyer, searchQuery]);

  const shipTargetGroup = useMemo(
    () => (shipTargetUser ? parkedGroups.find((g) => g.username_ig === shipTargetUser) || null : null),
    [parkedGroups, shipTargetUser]
  );

  const shipLabelItems = useMemo<ShippingLabelItem[]>(() => {
    if (!shipTargetGroup) return [];
    return shipTargetGroup.items.map((item) => {
      const originSale =
        db.agenda_sale.find((s) => s.id_sale === item.id_sale)?.nama_sale || item.id_sale;
      return {
        id_trx: item.id_trx,
        nama_item: item.nama_item,
        qty: item.qty,
        harga_satuan: item.harga_satuan,
        subtotal: item.subtotal,
        sourceLabel: `Parkir · ${originSale}`,
        isParked: true,
      };
    });
  }, [shipTargetGroup, db.agenda_sale]);

  const shipReceiverAddress = useMemo(() => {
    if (!shipTargetGroup?.buyer) return '';
    return [
      shipTargetGroup.buyer.alamat_lengkap,
      shipTargetGroup.buyer.kecamatan_kota,
      shipTargetGroup.buyer.kode_pos,
    ]
      .filter(Boolean)
      .join(', ');
  }, [shipTargetGroup]);

  const saleLookup = useMemo(() => {
    const map = new Map<string, { nama_sale: string; tanggal: string }>();
    db.agenda_sale.forEach((s) => map.set(s.id_sale, { nama_sale: s.nama_sale, tanggal: s.tanggal }));
    return map;
  }, [db.agenda_sale]);

  const cancelledByBuyerMap = useMemo(() => {
    const map = new Map<string, Transaksi[]>();
    db.transaksi.forEach((t) => {
      if (t.status_kirim === 'Batal') {
        const list = map.get(t.username_ig) || [];
        list.push(t);
        map.set(t.username_ig, list);
      }
    });
    return map;
  }, [db.transaksi]);

  const blockedBuyerCount = useMemo(
    () => db.database_buyer.filter((b) => b.status_buyer === 'Blokir').length,
    [db.database_buyer]
  );

  const filteredBuyers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    return [...db.database_buyer]
      .filter((b) => {
        if (buyerStatusFilter !== 'all' && b.status_buyer !== buyerStatusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          b.username_ig.includes(q) ||
          b.nama_penerima.toLowerCase().includes(q) ||
          b.kecamatan_kota.toLowerCase().includes(q) ||
          b.no_wa.includes(q) ||
          (b.alasan_blokir || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.username_ig.localeCompare(b.username_ig));
  }, [db.database_buyer, searchQuery, buyerStatusFilter]);

  const openAddBuyer = () => {
    setEditingOriginalKey(null);
    setBuyerDraft({
      username_ig: '',
      nama_penerima: '',
      no_wa: '',
      alamat_lengkap: '',
      kecamatan_kota: '',
      kode_pos: '',
      saldo_ongkir_parkir: 0,
      status_buyer: 'Aktif',
      alasan_blokir: '',
    });
    setShowBuyerForm(true);
  };

  const openEditBuyer = (b: DatabaseBuyer) => {
    setEditingOriginalKey(b.username_ig);
    setBuyerDraft({ ...b, alasan_blokir: b.alasan_blokir || '' });
    setShowBuyerForm(true);
  };

  const handleSaveBuyer = (e: React.FormEvent) => {
    e.preventDefault();
    const pk = normalizeUsername(buyerDraft.username_ig);
    if (!pk) {
      onToast('error', 'Username IG wajib diisi.');
      return;
    }
    if (!editingOriginalKey && db.database_buyer.some((b) => b.username_ig === pk)) {
      onToast('error', `Buyer @${pk} sudah ada. Silakan edit data yang sudah ada.`);
      return;
    }
    if (buyerDraft.status_buyer === 'Blokir' && !(buyerDraft.alasan_blokir || '').trim()) {
      onToast('error', 'Isi keterangan alasan blokir agar memudahkan validasi pemulihan nanti.');
      return;
    }
    onUpsertBuyer({
      ...buyerDraft,
      username_ig: pk,
      alasan_blokir:
        buyerDraft.status_buyer === 'Blokir' ? (buyerDraft.alasan_blokir || '').trim() : '',
    });
    setShowBuyerForm(false);
    onToast('success', `Data buyer @${pk} tersimpan.`);
  };

  return (
    <div className="space-y-5">
      {/* Sub-Tabs & Search */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('parkir')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'parkir'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Barang Parkir ({parkedGroups.length} Buyer)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('buyer')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'buyer'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Database Buyer ({db.database_buyer.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={
                activeTab === 'parkir'
                  ? 'Cari buyer / barang parkir...'
                  : 'Cari username, nama, kota...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          {activeTab === 'buyer' && (
            <>
              <div className="inline-flex rounded-lg bg-slate-100 p-1">
                {(['all', 'Aktif', 'Blokir'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setBuyerStatusFilter(st)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      buyerStatusFilter === st
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'all'
                      ? 'Semua'
                      : st === 'Blokir'
                      ? `Diblokir (${blockedBuyerCount})`
                      : 'Aktif'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={openAddBuyer}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Buyer
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: BARANG PARKIR */}
      {activeTab === 'parkir' && (
        <div className="space-y-4">
          {parkedGroups.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <Package className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 text-base font-bold text-slate-800">
                Tidak ada barang berstatus Parkir
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Barang yang diverifikasi dengan pilihan "Lunas &amp; Parkir" akan terkumpul rapi per
                buyer di sini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {parkedGroups.map((group) => (
                <div
                  key={group.username_ig}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-mono text-base font-bold text-slate-900">
                            @{group.username_ig}
                          </h3>
                          {group.buyer?.nama_penerima && (
                            <span className="text-xs font-medium text-slate-500">
                              ({group.buyer.nama_penerima})
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {group.items.length} baris · {group.totalQty} pcs · Nilai{' '}
                          <span className="font-mono font-semibold text-slate-800">
                            {formatRupiah(group.totalNilai)}
                          </span>
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="block text-[11px] font-medium text-slate-500">
                          Saldo Ongkir Parkir
                        </span>
                        <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                          {formatRupiah(group.saldoOngkir)}
                        </span>
                      </div>
                    </div>

                    <ul className="mt-3 divide-y divide-slate-100">
                      {group.items.map((item) => {
                        const originSale =
                          db.agenda_sale.find((s) => s.id_sale === item.id_sale)?.nama_sale ||
                          item.id_sale;
                        return (
                          <li
                            key={item.id_trx}
                            className="flex items-center justify-between gap-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 truncate">
                                {item.nama_item}
                              </p>
                              <p className="text-slate-500">{originSale}</p>
                            </div>
                            <div className="text-right shrink-0 font-mono">
                              <span className="font-semibold text-slate-700">{item.qty}x</span>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span className="font-bold text-slate-900">
                                {formatRupiah(item.subtotal)}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                    {group.buyer?.kecamatan_kota ? (
                      <p className="flex items-center gap-1 text-xs text-slate-500 truncate max-w-[240px]">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{group.buyer.kecamatan_kota}</span>
                      </p>
                    ) : (
                      <span className="text-xs text-amber-700">Alamat belum diisi</span>
                    )}

                    <button
                      type="button"
                      onClick={() => setShipTargetUser(group.username_ig)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      Proses Kirim Sekarang
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DATABASE BUYER */}
      {activeTab === 'buyer' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          {filteredBuyers.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                Belum ada data buyer yang cocok.
              </p>
              <button
                type="button"
                onClick={openAddBuyer}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Buyer Baru
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="px-4 py-3">Username IG</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Nama Penerima &amp; WA</th>
                    <th className="px-4 py-3">Alamat Tujuan</th>
                    <th className="px-4 py-3 text-right">Saldo Ongkir Parkir</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                    <tbody className="divide-y divide-slate-100">
                  {filteredBuyers.map((buyer) => {
                    const isBlocked = buyer.status_buyer === 'Blokir';
                    const parkedCount = db.transaksi.filter(
                      (t) => t.username_ig === buyer.username_ig && t.status_kirim === 'Parkir'
                    ).length;
                    const cancelledItems = cancelledByBuyerMap.get(buyer.username_ig) || [];
                    const fallbackCancelledReason =
                      cancelledItems.length > 0
                        ? `Pesanan Batal: ${cancelledItems
                            .map((i) => {
                              const sName = saleLookup.get(i.id_sale)?.nama_sale || i.id_sale;
                              return `${i.nama_item} (${sName} · ${formatRupiah(i.subtotal)})`;
                            })
                            .join('; ')}`
                        : '';
                    const displayedReason = buyer.alasan_blokir || fallbackCancelledReason;

                    return (
                      <tr
                        key={buyer.username_ig}
                        className={isBlocked ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/70'}
                      >
                        <td className="px-4 py-3.5 font-mono text-xs font-bold whitespace-nowrap align-top">
                          <span className={isBlocked ? 'line-through text-rose-600' : 'text-slate-900'}>
                            @{buyer.username_ig}
                          </span>
                          {parkedCount > 0 && (
                            <p className="mt-0.5 font-sans text-[11px] font-semibold text-amber-700">
                              {parkedCount} item parkir
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top max-w-xs">
                          <BuyerStatusBadge status={buyer.status_buyer} />
                          {isBlocked && (
                            <button
                              type="button"
                              onClick={() => setRestoreTargetBuyer(buyer)}
                              title="Klik untuk melihat detail alasan blokir & validasi pemulihan"
                              className="mt-1.5 block w-full rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-left text-[11px] leading-snug text-rose-900 hover:bg-rose-100/70 transition-colors"
                            >
                              <span className="font-bold block text-rose-800">Keterangan Blokir:</span>
                              <span className="line-clamp-2 text-rose-700">
                                {displayedReason ||
                                  'Belum ada catatan alasan — klik Pulihkan / Edit untuk lengkapi.'}
                              </span>
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-slate-800">
                            {buyer.nama_penerima || '-'}
                          </p>
                          <p className="font-mono text-xs text-slate-500">{buyer.no_wa || '-'}</p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 max-w-md align-top">
                          {[buyer.alamat_lengkap, buyer.kecamatan_kota, buyer.kode_pos]
                            .filter(Boolean)
                            .join(', ') || <span className="text-slate-400">Belum dilengkapi</span>}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap align-top">
                          <span
                            className={
                              buyer.saldo_ongkir_parkir > 0
                                ? 'text-emerald-700'
                                : 'text-slate-400'
                            }
                          >
                            {formatRupiah(buyer.saldo_ongkir_parkir)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap align-top">
                          <div className="inline-flex items-center gap-1.5">
                            {isBlocked ? (
                              <button
                                type="button"
                                onClick={() => setRestoreTargetBuyer(buyer)}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
                                title="Lihat keterangan blokir & validasi pemulihan buyer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Pulihkan
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setBlockTargetBuyer(buyer);
                                  setBlockReasonInput('');
                                }}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                title="Blokir buyer & catat keterangan"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditBuyer(buyer)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              title="Edit buyer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteBuyerTarget(buyer)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                              title="Hapus buyer"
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
      )}

      {/* Buyer Add / Edit Modal */}
      {showBuyerForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingOriginalKey ? `Edit Buyer @${editingOriginalKey}` : 'Tambah Buyer Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowBuyerForm(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBuyer} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <SmartPasteBuyerBox
                  lockUsername={Boolean(editingOriginalKey)}
                  onApplyParsed={(parsed) =>
                    setBuyerDraft((prev) => ({
                      ...prev,
                      username_ig:
                        !editingOriginalKey && parsed.username_ig
                          ? parsed.username_ig
                          : prev.username_ig,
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
                  Username IG (Primary Key)
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingOriginalKey)}
                  placeholder="@andi_cast"
                  value={buyerDraft.username_ig}
                  onChange={(e) =>
                    setBuyerDraft({ ...buyerDraft, username_ig: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-500"
                />
                {!editingOriginalKey && buyerDraft.username_ig && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Disimpan sebagai:{' '}
                    <span className="font-mono font-bold text-slate-800">
                      {normalizeUsername(buyerDraft.username_ig)}
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Penerima
                </label>
                <input
                  type="text"
                  value={buyerDraft.nama_penerima}
                  onChange={(e) =>
                    setBuyerDraft({ ...buyerDraft, nama_penerima: e.target.value })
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
                  value={buyerDraft.no_wa}
                  onChange={(e) => setBuyerDraft({ ...buyerDraft, no_wa: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alamat Lengkap
                </label>
                <textarea
                  rows={2}
                  value={buyerDraft.alamat_lengkap}
                  onChange={(e) =>
                    setBuyerDraft({ ...buyerDraft, alamat_lengkap: e.target.value })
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
                  value={buyerDraft.kecamatan_kota}
                  onChange={(e) =>
                    setBuyerDraft({ ...buyerDraft, kecamatan_kota: e.target.value })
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
                  value={buyerDraft.kode_pos}
                  onChange={(e) => setBuyerDraft({ ...buyerDraft, kode_pos: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status Buyer
                </label>
                <select
                  value={buyerDraft.status_buyer}
                  onChange={(e) => {
                    const nextStatus = e.target.value as StatusBuyer;
                    setBuyerDraft({
                      ...buyerDraft,
                      status_buyer: nextStatus,
                      alasan_blokir: nextStatus === 'Blokir' ? buyerDraft.alasan_blokir || '' : '',
                    });
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900"
                >
                  <option value="Aktif">Aktif (Normal)</option>
                  <option value="Blokir">Diblokir (Blacklist)</option>
                </select>
              </div>

              {buyerDraft.status_buyer === 'Blokir' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-rose-800 mb-1">
                    Keterangan / Alasan Blokir &amp; Syarat Pemulihan *
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Contoh: Batal / tidak bayar pesanan di Sale #50. Syarat pulihkan: lunasi tagihan atau DP komitmen."
                    value={buyerDraft.alasan_blokir || ''}
                    onChange={(e) =>
                      setBuyerDraft({ ...buyerDraft, alasan_blokir: e.target.value })
                    }
                    className="w-full rounded-lg border border-rose-300 bg-rose-50/40 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-rose-600 focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowBuyerForm(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Simpan Buyer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verification & A6 Packing Label Modal for Parked Items */}
      {shipTargetGroup && (
        <ShippingLabelModal
          open={Boolean(shipTargetGroup)}
          title="Cek Barang Parkir & Cetak Resi Packing (A6)"
          subtitle={`Pengecekan ulang seluruh barang parkir milik @${shipTargetGroup.username_ig} sebelum diproses Kirim & saldo ongkir di-reset Rp 0.`}
          confirmLabel="Konfirmasi Proses Kirim"
          labelTitle="KIRIM PARKIR"
          usernameIg={shipTargetGroup.username_ig}
          initialSenderName={db.pengaturan_toko.nama_toko}
          initialSenderPhone={db.pengaturan_toko.no_hp_toko}
          initialReceiverName={shipTargetGroup.buyer?.nama_penerima || ''}
          initialReceiverPhone={shipTargetGroup.buyer?.no_wa || ''}
          initialReceiverAddress={shipReceiverAddress}
          items={shipLabelItems}
          onConfirm={() => {
            onShipParkedBuyer(shipTargetGroup.username_ig);
            onToast(
              'success',
              `Barang parkir @${shipTargetGroup.username_ig} diproses Kirim & saldo ongkir di-reset Rp 0.`
            );
            setShipTargetUser(null);
          }}
          onCancel={() => setShipTargetUser(null)}
          onToast={onToast}
        />
      )}

      {/* Confirm Delete Buyer */}
      <ConfirmModal
        open={Boolean(deleteBuyerTarget)}
        title="Hapus Data Buyer?"
        description={
          deleteBuyerTarget
            ? `Data alamat @${deleteBuyerTarget.username_ig} akan dihapus dari Database Buyer. Riwayat transaksi lama tetap aman.`
            : ''
        }
        confirmLabel="Hapus Buyer"
        tone="danger"
        onConfirm={() => {
          if (deleteBuyerTarget) {
            onDeleteBuyer(deleteBuyerTarget.username_ig);
            onToast('info', `Buyer @${deleteBuyerTarget.username_ig} dihapus.`);
          }
          setDeleteBuyerTarget(null);
        }}
        onCancel={() => setDeleteBuyerTarget(null)}
      />

      {/* Block Buyer Modal with Reason */}
      {blockTargetBuyer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="block-buyer-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="block-buyer-title" className="text-base font-bold text-slate-900">
                  Blokir Buyer @{blockTargetBuyer.username_ig}?
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Catat alasan pemblokiran &amp; syarat yang harus dipenuhi buyer agar akunnya bisa
                  dipulihkan di masa depan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBlockTargetBuyer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-500">Pilih Alasan Cepat:</p>
              <div className="flex flex-wrap gap-1.5">
                {BLOCK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBlockReasonInput(preset)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-block-reason"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Keterangan / Alasan Blokir *
              </label>
              <textarea
                id="manual-block-reason"
                rows={3}
                value={blockReasonInput}
                onChange={(e) => setBlockReasonInput(e.target.value)}
                placeholder="Tulis penyebab buyer diblokir serta syarat pemulihannya..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/15"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBlockTargetBuyer(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const trimmed = blockReasonInput.trim();
                  if (!trimmed) {
                    onToast('error', 'Harap isi keterangan alasan blokir terlebih dahulu.');
                    return;
                  }
                  onToggleBuyerStatus(blockTargetBuyer.username_ig, 'Blokir', trimmed);
                  onToast(
                    'info',
                    `Buyer @${blockTargetBuyer.username_ig} dimasukkan ke daftar blokir.`
                  );
                  setBlockTargetBuyer(null);
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Konfirmasi Blokir Buyer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore / Validate Blocked Buyer Modal */}
      {restoreTargetBuyer && (() => {
        const cancelledList = cancelledByBuyerMap.get(restoreTargetBuyer.username_ig) || [];
        const totalCancelledValue = cancelledList.reduce((sum, item) => sum + item.subtotal, 0);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-buyer-title"
          >
            <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                    <AlertCircle className="h-3 w-3" />
                    Validasi Pemulihan Akun Terblokir
                  </span>
                  <h3 id="restore-buyer-title" className="mt-1.5 font-mono text-base font-bold text-slate-900">
                    @{restoreTargetBuyer.username_ig}
                    {restoreTargetBuyer.nama_penerima && (
                      <span className="ml-2 font-sans text-xs font-medium text-slate-600">
                        ({restoreTargetBuyer.nama_penerima}
                        {restoreTargetBuyer.no_wa ? ` · ${restoreTargetBuyer.no_wa}` : ''})
                      </span>
                    )}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRestoreTargetBuyer(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Tutup dialog"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Recorded Block Reason */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 space-y-1.5">
                <p className="text-xs font-bold text-rose-900">
                  Keterangan / Alasan Terblokir:
                </p>
                <p className="text-xs leading-relaxed text-rose-800 whitespace-pre-line">
                  {restoreTargetBuyer.alasan_blokir ||
                    'Belum ada catatan alasan manual yang disimpan untuk akun ini.'}
                </p>
              </div>

              {/* Cancelled Orders History from Transactions */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-800">
                    Riwayat Pesanan Batal Terkait ({cancelledList.length} item)
                  </p>
                  {totalCancelledValue > 0 && (
                    <span className="font-mono text-xs font-bold text-rose-700 tabular-nums">
                      Total Batal: {formatRupiah(totalCancelledValue)}
                    </span>
                  )}
                </div>

                {cancelledList.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Tidak ada transaksi berstatus Batal di log transaksi (diblokir manual oleh
                    seller atau riwayat sale sudah dihapus).
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                    {cancelledList.map((item) => {
                      const saleInfo = saleLookup.get(item.id_sale);
                      return (
                        <li
                          key={item.id_trx}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">
                              {item.nama_item}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {saleInfo?.nama_sale || item.id_sale}
                              {saleInfo?.tanggal ? ` · ${formatTanggal(saleInfo.tanggal)}` : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0 font-mono">
                            <span className="text-slate-600">{item.qty}x · </span>
                            <span className="font-bold text-slate-900">
                              {formatRupiah(item.subtotal)}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500">
                Pastikan buyer sudah memenuhi syarat validasi di atas (misalnya konfirmasi transfer,
                pelunasan, atau komitmen ulang) sebelum memulihkan akun menjadi{' '}
                <span className="font-semibold text-emerald-700">Aktif</span>.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    const target = restoreTargetBuyer;
                    setRestoreTargetBuyer(null);
                    openEditBuyer(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit Keterangan
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRestoreTargetBuyer(null)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleBuyerStatus(restoreTargetBuyer.username_ig, 'Aktif');
                      onToast(
                        'success',
                        `Blokir @${restoreTargetBuyer.username_ig} divalidasi & berhasil dipulihkan menjadi Aktif.`
                      );
                      setRestoreTargetBuyer(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Validasi &amp; Pulihkan Akun
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
