import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Package,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { getSessionShipping } from '../storage/db';
import { BillCastDatabase, Transaksi } from '../types';
import { formatRupiah, formatTanggal, parseNumericInput } from '../utils/format';
import { ShippingLabelItem } from '../utils/shippingLabelPdf';
import { ShippingLabelModal } from './ShippingLabelModal';

interface VerifikasiBayarViewProps {
  db: BillCastDatabase;
  selectedSaleId: string;
  onSelectSaleId: (id: string) => void;
  onVerifyParkir: (idSale: string, usernameIg: string, ongkirSesiIni: number) => void;
  onVerifyKirim: (
    idSale: string,
    usernameIg: string,
    ongkirSesiIni: number,
    mergeOldParked: boolean
  ) => void;
  onVerifyBatal: (idSale: string, usernameIg: string, alasanBlokir?: string) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const VerifikasiBayarView: React.FC<VerifikasiBayarViewProps> = ({
  db,
  selectedSaleId,
  onSelectSaleId,
  onVerifyParkir,
  onVerifyKirim,
  onVerifyBatal,
  onToast,
}) => {
  const [saleFilter, setSaleFilter] = useState<string>('all');
  const [searchIg, setSearchIg] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [ongkirByKey, setOngkirByKey] = useState<Record<string, string>>({});
  const [batalTargetKey, setBatalTargetKey] = useState<string | null>(null);
  const [batalReasonInput, setBatalReasonInput] = useState('');
  const [labelTargetKey, setLabelTargetKey] = useState<string | null>(null);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const saleNameMap = useMemo(() => {
    const map = new Map<string, string>();
    db.agenda_sale.forEach((s) => map.set(s.id_sale, s.nama_sale));
    return map;
  }, [db.agenda_sale]);

  // Count unpaid buyer sessions per Agenda Sale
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
    unpaidCountBySale.forEach((c) => {
      total += c;
    });
    return total;
  }, [unpaidCountBySale]);

  // Keep saleFilter valid if a specific sale was deleted
  useEffect(() => {
    if (saleFilter !== 'all' && !db.agenda_sale.some((s) => s.id_sale === saleFilter)) {
      setSaleFilter('all');
    }
  }, [db.agenda_sale, saleFilter]);

  const allUnpaidBuyers = useMemo(() => {
    const groups = new Map<
      string,
      { id_sale: string; username_ig: string; items: Transaksi[] }
    >();

    db.transaksi.forEach((t) => {
      if (
        (saleFilter === 'all' || t.id_sale === saleFilter) &&
        t.status_kirim !== 'Batal' &&
        t.status_bayar === 'Belum Bayar'
      ) {
        const key = `${t.id_sale}::${t.username_ig}`;
        const existing = groups.get(key);
        if (existing) {
          existing.items.push(t);
        } else {
          groups.set(key, {
            id_sale: t.id_sale,
            username_ig: t.username_ig,
            items: [t],
          });
        }
      }
    });

    return Array.from(groups.entries())
      .map(([key, group]) => {
        const buyer = db.database_buyer.find((b) => b.username_ig === group.username_ig);
        const subtotal = group.items.reduce((s, i) => s + i.subtotal, 0);
        const totalQty = group.items.reduce((s, i) => s + i.qty, 0);
        const ongkirSesi = getSessionShipping(
          db.transaksi,
          group.id_sale,
          group.username_ig,
          true
        );
        const oldParked = db.transaksi.filter(
          (t) => t.username_ig === group.username_ig && t.status_kirim === 'Parkir'
        );
        const saleName = saleNameMap.get(group.id_sale) || group.id_sale;
        const isCod = group.items.some((i) => Boolean(i.is_cod));
        return {
          key,
          id_sale: group.id_sale,
          saleName,
          username_ig: group.username_ig,
          items: group.items,
          buyer,
          subtotal,
          totalQty,
          ongkirSesi,
          oldParked,
          isCod,
        };
      })
      .sort((a, b) => {
        const bySale = a.id_sale.localeCompare(b.id_sale);
        return bySale !== 0 ? bySale : a.username_ig.localeCompare(b.username_ig);
      });
  }, [db.transaksi, db.database_buyer, saleFilter, saleNameMap]);

  const unpaidBuyers = useMemo(() => {
    const q = searchIg.trim().toLowerCase().replace(/^@/, '');
    if (!q) return allUnpaidBuyers;
    return allUnpaidBuyers.filter(
      (b) =>
        b.username_ig.includes(q) ||
        b.saleName.toLowerCase().includes(q) ||
        (b.buyer?.nama_penerima || '').toLowerCase().includes(q)
    );
  }, [allUnpaidBuyers, searchIg]);

  type UnpaidBuyerRow = (typeof allUnpaidBuyers)[number];

  const getOngkirStringForBuyer = (b: UnpaidBuyerRow) => {
    if (Object.prototype.hasOwnProperty.call(ongkirByKey, b.key)) {
      return ongkirByKey[b.key];
    }
    return b.ongkirSesi > 0 ? String(b.ongkirSesi) : '0';
  };

  const getNumericOngkirForBuyer = (b: UnpaidBuyerRow) => {
    return parseNumericInput(getOngkirStringForBuyer(b));
  };

  const batalTargetBuyer = useMemo(
    () => (batalTargetKey ? allUnpaidBuyers.find((b) => b.key === batalTargetKey) || null : null),
    [allUnpaidBuyers, batalTargetKey]
  );

  const labelTargetBuyer = useMemo(
    () => (labelTargetKey ? allUnpaidBuyers.find((b) => b.key === labelTargetKey) || null : null),
    [allUnpaidBuyers, labelTargetKey]
  );

  const shippingLabelItems = useMemo<ShippingLabelItem[]>(() => {
    if (!labelTargetBuyer) return [];
    const currentItems: ShippingLabelItem[] = labelTargetBuyer.items.map((item) => ({
      id_trx: item.id_trx,
      nama_item: item.nama_item,
      qty: item.qty,
      harga_satuan: item.harga_satuan,
      subtotal: item.subtotal,
      sourceLabel: labelTargetBuyer.saleName,
      isParked: false,
    }));
    const parkedItems: ShippingLabelItem[] = labelTargetBuyer.oldParked.map((item) => {
      const originName = saleNameMap.get(item.id_sale) || item.id_sale;
      return {
        id_trx: item.id_trx,
        nama_item: item.nama_item,
        qty: item.qty,
        harga_satuan: item.harga_satuan,
        subtotal: item.subtotal,
        sourceLabel: `Parkir · ${originName}`,
        isParked: true,
      };
    });
    return [...currentItems, ...parkedItems];
  }, [labelTargetBuyer, saleNameMap]);

  const receiverFullAddress = useMemo(() => {
    if (!labelTargetBuyer?.buyer) return '';
    return [
      labelTargetBuyer.buyer.alamat_lengkap,
      labelTargetBuyer.buyer.kecamatan_kota,
      labelTargetBuyer.buyer.kode_pos,
    ]
      .filter(Boolean)
      .join(', ');
  }, [labelTargetBuyer]);

  const handleConfirmParkir = (b: UnpaidBuyerRow) => {
    const numericOngkir = getNumericOngkirForBuyer(b);
    onVerifyParkir(b.id_sale, b.username_ig, numericOngkir);
    onToast(
      'success',
      `@${b.username_ig} Lunas & Parkir! ${
        numericOngkir > 0
          ? `Saldo ongkir parkir bertambah ${formatRupiah(numericOngkir)}.`
          : ''
      }`
    );
  };

  const handleConfirmKirim = (b: UnpaidBuyerRow) => {
    const numericOngkir = getNumericOngkirForBuyer(b);
    const hasOldParked = b.oldParked.length > 0;
    onVerifyKirim(b.id_sale, b.username_ig, numericOngkir, true);
    onToast(
      'success',
      hasOldParked
        ? `@${b.username_ig} Lunas & Kirim! ${b.oldParked.length} barang parkir lama ikut digabung kirim & saldo ongkir di-reset Rp 0.`
        : `@${b.username_ig} Lunas & Kirim untuk sesi ini!`
    );
  };

  const openBatalModal = (b: UnpaidBuyerRow) => {
    const numericOngkir = getNumericOngkirForBuyer(b);
    const itemListText = b.items
      .map((i) => `${i.nama_item}${i.qty > 1 ? ` (${i.qty}x)` : ''}`)
      .join(', ');
    setBatalReasonInput(
      `Batal / tidak bayar pesanan di ${b.saleName} (${itemListText} · ${formatRupiah(
        b.subtotal + numericOngkir
      )}).`
    );
    setBatalTargetKey(b.key);
  };

  const selectedSpecificSaleName =
    saleFilter !== 'all' ? saleNameMap.get(saleFilter) || selectedSaleId : '';

  return (
    <div className="space-y-4 w-full max-w-full min-w-0 overflow-x-clip">
      {/* Header & Search */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <label htmlFor="verif-sale-select" className="text-xs font-semibold text-slate-500 shrink-0">
            Agenda Sale:
          </label>
          <select
            id="verif-sale-select"
            value={saleFilter}
            onChange={(e) => {
              const val = e.target.value;
              setSaleFilter(val);
              if (val !== 'all') {
                onSelectSaleId(val);
              }
            }}
            className="w-full sm:w-auto max-w-full sm:max-w-[340px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">
              Semua Agenda Sale ({totalUnpaidAllSales} belum bayar)
            </option>
            {[...db.agenda_sale]
              .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
              .map((s) => {
                const count = unpaidCountBySale.get(s.id_sale) || 0;
                return (
                  <option key={s.id_sale} value={s.id_sale}>
                    {s.nama_sale} ({formatTanggal(s.tanggal)}) — {count} belum bayar
                  </option>
                );
              })}
          </select>
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Pencarian cepat @username_ig..."
            value={searchIg}
            onChange={(e) => setSearchIg(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-xs sm:text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          {searchIg && (
            <button
              type="button"
              onClick={() => setSearchIg('')}
              aria-label="Hapus kata kunci pencarian"
              title="Hapus pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {unpaidBuyers.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          {allUnpaidBuyers.length > 0 ? (
            <>
              <Search className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 text-base font-bold text-slate-900">
                Tidak Ada Buyer yang Cocok dengan Pencarian
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Kata kunci{' '}
                <span className="font-mono font-semibold text-slate-700">
                  &quot;{searchIg.trim()}&quot;
                </span>{' '}
                tidak ditemukan pada {allUnpaidBuyers.length} antrean Belum Bayar
                {saleFilter !== 'all' ? ` di ${selectedSpecificSaleName}` : ''}.
              </p>
              <button
                type="button"
                onClick={() => setSearchIg('')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                Hapus Pencarian
              </button>
            </>
          ) : saleFilter !== 'all' && totalUnpaidAllSales > 0 ? (
            <>
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
              <p className="mt-3 text-base font-bold text-slate-900">
                Tidak Ada Antrean Belum Bayar di {selectedSpecificSaleName}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Masih ada <span className="font-semibold text-rose-700">{totalUnpaidAllSales} buyer</span>{' '}
                yang berstatus Belum Bayar di agenda sale lainnya.
              </p>
              <button
                type="button"
                onClick={() => setSaleFilter('all')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
              >
                Tampilkan Semua Agenda Sale
              </button>
            </>
          ) : (
            <>
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
              <p className="mt-3 text-base font-bold text-slate-900">
                Semua Pembeli Sudah Terverifikasi Lunas
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Tidak ada antrean Belum Bayar pada agenda sale ini.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="w-full max-w-full min-w-0 rounded-xl border border-slate-200 bg-white overflow-x-clip">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
            <h2 className="text-xs font-bold text-slate-500">
              ANTREAN VERIFIKASI ({unpaidBuyers.length} SESI BUYER)
            </h2>
            <span className="text-[11px] text-slate-400">
              Klik baris untuk lihat rincian item &amp; ubah ongkir
            </span>
          </div>

          {(() => {
            const renderActionButtons = (b: UnpaidBuyerRow, variant: 'mobile' | 'desktop') => {
              const isMobile = variant === 'mobile';
              const baseBtn = isMobile
                ? 'inline-flex flex-1 sm:flex-initial min-w-[92px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition-colors whitespace-nowrap min-h-[38px]'
                : 'inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap';

              return (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={
                    isMobile
                      ? 'flex flex-wrap items-center gap-2'
                      : 'flex w-full max-w-full flex-wrap justify-end items-center gap-1.5'
                  }
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleConfirmParkir(b);
                    }}
                    title="Opsi 1: Lunas & Parkir (Keep Barang)"
                    className={`${baseBtn} border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100`}
                  >
                    <Package className="h-3.5 w-3.5 shrink-0" />
                    <span>Parkir</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLabelTargetKey(b.key);
                    }}
                    title="Opsi 2: Lunas & Kirim Sekarang"
                    className={`${baseBtn} bg-blue-700 text-white hover:bg-blue-800`}
                  >
                    <Truck className="h-3.5 w-3.5 shrink-0" />
                    <span>Kirim</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openBatalModal(b);
                    }}
                    title="Opsi 3: Tandai Batal (Tidak Bayar & Blokir Buyer)"
                    className={`${baseBtn} border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100`}
                  >
                    <Ban className="h-3.5 w-3.5 shrink-0" />
                    <span>Batal</span>
                  </button>
                </div>
              );
            };

            const renderExpandedVerification = (b: UnpaidBuyerRow) => {
              const ongkirInputVal = getOngkirStringForBuyer(b);
              const numericOngkir = getNumericOngkirForBuyer(b);
              const saldoOngkirParkir = b.buyer?.saldo_ongkir_parkir ?? 0;
              const totalTagihan = b.subtotal + numericOngkir;

              return (
                <div className="w-full max-w-full min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 space-y-4 shadow-xs">
                  <div className="flex flex-col gap-2 border-b border-slate-100 pb-3.5 sm:flex-row sm:items-center sm:justify-between min-w-0">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-500 break-words">
                        VERIFIKASI PEMBAYARAN ·{' '}
                        <span className="text-blue-700">{b.saleName}</span>
                      </p>
                      <h3 className="mt-0.5 font-mono text-base sm:text-lg font-bold text-slate-900 break-all sm:break-normal">
                        @{b.username_ig}
                        {b.buyer?.nama_penerima && (
                          <span className="ml-2 font-sans text-sm font-medium text-slate-600 break-words">
                            ({b.buyer.nama_penerima})
                          </span>
                        )}
                      </h3>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-xs text-slate-500">Total Transfer Diharapkan</p>
                      <p className="font-mono text-lg sm:text-xl font-bold text-blue-700 tabular-nums">
                        {formatRupiah(totalTagihan)}
                      </p>
                    </div>
                  </div>

                  {/* Current Session Items */}
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">
                      Ringkasan Item Sesi Ini ({b.items.length} item)
                    </h4>

                    {/* Mobile Item List */}
                    <ul className="sm:hidden divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/40">
                      {b.items.map((item) => (
                        <li key={item.id_trx} className="p-2.5 space-y-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-900 break-words">
                            {item.nama_item}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                            <span className="text-slate-600">
                              {item.qty}x · {formatRupiah(item.harga_satuan)}
                            </span>
                            <span className="font-bold text-slate-900">
                              {formatRupiah(item.subtotal)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>

                    {/* Desktop/Tablet Item Table */}
                    <div className="hidden sm:block overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-500">
                            <th className="px-3 py-2">Item</th>
                            <th className="px-2.5 py-2 text-right">Qty</th>
                            <th className="px-3 py-2 text-right">Harga</th>
                            <th className="px-3 py-2 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {b.items.map((item) => (
                            <tr key={item.id_trx}>
                              <td className="px-3 py-2 font-medium text-slate-800">
                                {item.nama_item}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono text-xs tabular-nums">
                                {item.qty}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                {formatRupiah(item.harga_satuan)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                {formatRupiah(item.subtotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Ongkir Confirmation */}
                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 sm:items-center">
                    <div className="min-w-0">
                      <label
                        htmlFor={`verif-ongkir-${b.key}`}
                        className="block text-xs font-bold text-slate-700 mb-1"
                      >
                        Nominal Ongkir yang Dibayar Sesi Ini
                      </label>
                      <input
                        id={`verif-ongkir-${b.key}`}
                        type="text"
                        inputMode="numeric"
                        value={ongkirInputVal}
                        onChange={(e) =>
                          setOngkirByKey((prev) => ({
                            ...prev,
                            [b.key]: e.target.value.replace(/[^\d]/g, ''),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div className="text-xs text-slate-600 space-y-1 min-w-0">
                      <p>
                        Subtotal barang sesi ini:{' '}
                        <span className="font-mono font-bold text-slate-900">
                          {formatRupiah(b.subtotal)}
                        </span>
                      </p>
                      <p>
                        Saldo ongkir parkir tersimpan saat ini:{' '}
                        <span className="font-mono font-bold text-emerald-700">
                          {formatRupiah(saldoOngkirParkir)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Existing Parked Items */}
                  {b.oldParked.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-3.5 space-y-2.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-900">
                          Barang Parkir Lama Milik @{b.username_ig} ({b.oldParked.length} item)
                        </span>
                        <span className="font-mono text-xs font-semibold text-amber-800">
                          Saldo Ongkir: {formatRupiah(saldoOngkirParkir)}
                        </span>
                      </div>
                      <ul className="space-y-1 text-xs text-amber-950">
                        {b.oldParked.map((p) => {
                          const originName =
                            db.agenda_sale.find((s) => s.id_sale === p.id_sale)?.nama_sale ||
                            p.id_sale;
                          return (
                            <li
                              key={p.id_trx}
                              className="flex flex-wrap items-center justify-between gap-2"
                            >
                              <span className="min-w-0 break-words">
                                • {p.nama_item} ({p.qty}x)
                              </span>
                              <span className="text-amber-700 shrink-0">{originName}</span>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="pt-1 text-[11px] font-medium text-amber-800">
                        Semua barang parkir di atas otomatis ikut dikirim bersama sesi ini
                        saat memilih{' '}
                        <span className="font-bold">Opsi 2: Lunas &amp; Kirim Sekarang</span>.
                      </p>
                    </div>
                  )}

                  {/* 3 Main Decision Buttons */}
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmParkir(b)}
                        className="flex flex-col items-start gap-1 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-left hover:bg-amber-100 transition-colors min-w-0"
                      >
                        <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                          <Package className="h-4 w-4 shrink-0" />
                          <span>Opsi 1: Lunas &amp; Parkir (Keep Barang)</span>
                        </div>
                        <p className="text-xs text-amber-800">
                          Item sesi ini jadi Lunas &amp; Parkir. Ongkir sesi (
                          {formatRupiah(numericOngkir)}) diakumulasi ke saldo ongkir parkir
                          buyer.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLabelTargetKey(b.key)}
                        className="flex flex-col items-start gap-1 rounded-xl bg-blue-700 p-3.5 text-left text-white hover:bg-blue-800 transition-colors min-w-0"
                      >
                        <div className="flex items-center gap-2 font-bold text-sm">
                          <Truck className="h-4 w-4 shrink-0" />
                          <span>Opsi 2: Lunas &amp; Kirim Sekarang</span>
                        </div>
                        <p className="text-xs text-blue-100">
                          {b.oldParked.length > 0
                            ? `Kirim item sesi ini + ${b.oldParked.length} barang parkir lama, lalu reset saldo ongkir ke Rp 0.`
                            : 'Tandai seluruh item sesi ini Lunas & Kirim pada agenda sale ini.'}
                        </p>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => openBatalModal(b)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-left hover:bg-rose-100/80 transition-colors min-w-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                          <Ban className="h-4 w-4 shrink-0" />
                          <span>Opsi 3: Tandai Batal (Tidak Bayar &amp; Blokir Buyer)</span>
                        </div>
                        <p className="mt-0.5 text-xs text-rose-700 break-words">
                          Batalkan semua tagihan sesi ini karena buyer tidak bayar dan masukkan @
                          {b.username_ig} ke daftar blokir beserta catatan alasannya.
                        </p>
                      </div>
                    </button>
                  </div>
                </div>
              );
            };

            const renderBillingSummary = (
              b: UnpaidBuyerRow,
              numericOngkir: number,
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
                      {formatRupiah(b.subtotal)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="text-slate-500 whitespace-nowrap">Ongkir sesi ini:</span>
                    <span
                      className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                        b.isCod ? 'text-emerald-700' : 'text-slate-700'
                      }`}
                    >
                      {formatRupiah(numericOngkir)}
                    </span>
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
                  {unpaidBuyers.map((b) => {
                    const isExpanded = Boolean(expandedKeys[b.key]);
                    const numericOngkir = getNumericOngkirForBuyer(b);
                    const saldoOngkirParkir = b.buyer?.saldo_ongkir_parkir ?? 0;
                    const totalTagihan = b.subtotal + numericOngkir;

                    return (
                      <div
                        key={b.key}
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
                            onClick={() => toggleExpand(b.key)}
                            className={`w-full max-w-full min-w-0 p-3.5 sm:p-4 space-y-3 cursor-pointer ${
                              isExpanded
                                ? 'bg-blue-50/75 border-b border-blue-200/80'
                                : 'bg-white hover:bg-slate-50/70'
                            }`}
                          >
                            {/* Top: Buyer & Agenda + 3-Line Billing Summary */}
                            <div className="flex flex-col gap-2.5 min-[520px]:flex-row min-[520px]:items-start min-[520px]:justify-between min-w-0">
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpand(b.key);
                                  }}
                                  aria-expanded={isExpanded}
                                  aria-label={
                                    isExpanded
                                      ? `Tutup rincian verifikasi @${b.username_ig}`
                                      : `Buka rincian verifikasi @${b.username_ig}`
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
                                    @{b.username_ig}
                                  </p>
                                  {b.buyer?.nama_penerima && (
                                    <p className="text-[11px] text-slate-500 break-words">
                                      {b.buyer.nama_penerima}
                                    </p>
                                  )}
                                  <p className="text-[11px] font-semibold text-blue-700 break-words">
                                    {b.saleName}
                                  </p>
                                </div>
                              </div>

                              {renderBillingSummary(b, numericOngkir, totalTagihan, 'mobile')}
                            </div>

                            {/* Middle: COD & Parked Info (only when applicable) */}
                            {(b.isCod || b.oldParked.length > 0) && (
                              <div className="flex w-full max-w-full flex-wrap items-center gap-1.5 min-w-0">
                                {b.isCod && (
                                  <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 whitespace-nowrap">
                                    COD
                                  </span>
                                )}
                                {b.oldParked.length > 0 && (
                                  <span className="inline-flex max-w-full items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 leading-tight">
                                    +{b.oldParked.length} parkir lama (saldo{' '}
                                    {formatRupiah(saldoOngkirParkir)})
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Bottom: Action Buttons */}
                            <div className="pt-0.5 w-full max-w-full min-w-0">
                              {renderActionButtons(b, 'mobile')}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="w-full max-w-full min-w-0 bg-blue-50/35 p-3 sm:p-4">
                              {renderExpandedVerification(b)}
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
                        <th className="w-[24%] pl-3.5 pr-2 py-2.5">Buyer &amp; Agenda</th>
                        <th className="w-[28%] px-2.5 py-2.5">Rincian Tagihan</th>
                        <th className="w-[21%] px-2.5 py-2.5">Info &amp; Metode</th>
                        <th className="w-[27%] border-l border-slate-100 pl-2.5 pr-3.5 py-2.5 text-right">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {unpaidBuyers.map((b, idx) => {
                        const isExpanded = Boolean(expandedKeys[b.key]);
                        const prevExpanded =
                          idx > 0 && Boolean(expandedKeys[unpaidBuyers[idx - 1].key]);
                        const isLast = idx === unpaidBuyers.length - 1;
                        const numericOngkir = getNumericOngkirForBuyer(b);
                        const saldoOngkirParkir = b.buyer?.saldo_ongkir_parkir ?? 0;
                        const totalTagihan = b.subtotal + numericOngkir;

                        return (
                          <React.Fragment key={b.key}>
                            {isExpanded && idx > 0 && !prevExpanded && (
                              <tr aria-hidden="true" className="bg-slate-100/85">
                                <td colSpan={4} className="h-2.5 border-b border-blue-200 p-0" />
                              </tr>
                            )}
                            <tr
                              onClick={() => toggleExpand(b.key)}
                              className={`group cursor-pointer transition-colors ${
                                isExpanded
                                  ? 'bg-blue-50/75 border-b border-blue-200/80'
                                  : `bg-white hover:bg-slate-50 ${
                                      !isLast ? 'border-b border-slate-100' : ''
                                    }`
                              }`}
                            >
                              {/* Buyer & Agenda */}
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
                                      toggleExpand(b.key);
                                    }}
                                    aria-expanded={isExpanded}
                                    aria-label={
                                      isExpanded
                                        ? `Tutup rincian verifikasi @${b.username_ig}`
                                        : `Buka rincian verifikasi @${b.username_ig}`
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
                                      @{b.username_ig}
                                    </p>
                                    {b.buyer?.nama_penerima && (
                                      <p className="text-[11px] text-slate-500 break-words">
                                        {b.buyer.nama_penerima}
                                      </p>
                                    )}
                                    <p className="text-[11px] font-semibold text-blue-700 break-words">
                                      {b.saleName}
                                    </p>
                                  </div>
                                </div>
                              </td>

                              {/* Rincian Tagihan (3 baris terstruktur) */}
                              <td
                                className={`px-2.5 py-2.5 align-middle min-w-0 ${
                                  isExpanded ? 'border-t border-t-blue-200' : ''
                                }`}
                              >
                                {renderBillingSummary(b, numericOngkir, totalTagihan, 'desktop')}
                              </td>

                              {/* Info & Metode */}
                              <td
                                className={`px-2.5 py-2.5 align-middle min-w-0 ${
                                  isExpanded ? 'border-t border-t-blue-200' : ''
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0 w-full">
                                  {b.isCod && (
                                    <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                      COD
                                    </span>
                                  )}
                                  {b.oldParked.length > 0 && (
                                    <span className="inline-flex max-w-full items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 leading-tight">
                                      +{b.oldParked.length} parkir lama (saldo{' '}
                                      {formatRupiah(saldoOngkirParkir)})
                                    </span>
                                  )}
                                  {!b.isCod && b.oldParked.length === 0 && (
                                    <span className="text-[11px] text-slate-400">—</span>
                                  )}
                                </div>
                              </td>

                              {/* Row Actions */}
                              <td
                                onClick={(e) => e.stopPropagation()}
                                className={`pl-2.5 pr-3.5 py-2.5 text-right align-middle min-w-0 transition-colors ${
                                  isExpanded
                                    ? 'border-l border-l-blue-200/80 border-t border-t-blue-200 border-r border-r-blue-200 bg-blue-50/75'
                                    : 'border-l border-slate-100 bg-white group-hover:bg-slate-50'
                                }`}
                              >
                                {renderActionButtons(b, 'desktop')}
                              </td>
                            </tr>

                            {/* Expanded Verification Detail */}
                            {isExpanded && (
                              <>
                                <tr className="bg-blue-50/40">
                                  <td
                                    colSpan={4}
                                    className="border-l-4 border-l-blue-600 border-r border-r-blue-200 border-b-2 border-b-blue-300 px-3.5 pt-3.5 pb-4 sm:px-4 sm:pt-4 sm:pb-5"
                                  >
                                    {renderExpandedVerification(b)}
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
          })()}
        </div>
      )}

      {/* Confirm Cancel & Blacklist Buyer with Reason */}
      {batalTargetBuyer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batal-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="batal-modal-title" className="text-base font-bold text-slate-900">
                  Tandai Batal &amp; Blokir @{batalTargetBuyer.username_ig}?
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Seluruh {batalTargetBuyer.items.length} item pada{' '}
                  <span className="font-semibold text-slate-800">{batalTargetBuyer.saleName}</span>{' '}
                  akan ditandai Batal dan akun masuk daftar blokir di Database Buyer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatalTargetKey(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label
                htmlFor="batal-reason-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Keterangan / Alasan Blokir &amp; Syarat Pemulihan
              </label>
              <textarea
                id="batal-reason-input"
                rows={3}
                value={batalReasonInput}
                onChange={(e) => setBatalReasonInput(e.target.value)}
                placeholder="Contoh: Tidak bayar sampai batas waktu / DP hangus. Syarat pulihkan: lunasi tagihan..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/15"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Catatan ini tampil di Database Buyer untuk memvalidasi syarat pemulihan akun jika
                buyer ingin dibukakan blokirnya nanti.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBatalTargetKey(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onVerifyBatal(
                    batalTargetBuyer.id_sale,
                    batalTargetBuyer.username_ig,
                    batalReasonInput
                  );
                  onToast(
                    'info',
                    `Pesanan @${batalTargetBuyer.username_ig} (${batalTargetBuyer.saleName}) ditandai Batal dan buyer masuk daftar Blokir.`
                  );
                  setBatalTargetKey(null);
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Ya, Tandai Batal &amp; Blokir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Verification & A6 Packing Label Modal (Opsi 2: Lunas & Kirim Sekarang) */}
      {labelTargetBuyer && (
        <ShippingLabelModal
          open={Boolean(labelTargetBuyer)}
          title="Cek Barang & Cetak Resi Packing (A6)"
          subtitle={`Verifikasi ulang pengiriman langsung @${labelTargetBuyer.username_ig} (${labelTargetBuyer.saleName}) sebelum menandai Lunas & Kirim.`}
          confirmLabel="Konfirmasi Lunas & Kirim"
          labelTitle="LUNAS & KIRIM"
          usernameIg={labelTargetBuyer.username_ig}
          initialSenderName={db.pengaturan_toko.nama_toko}
          initialSenderPhone={db.pengaturan_toko.no_hp_toko}
          initialReceiverName={labelTargetBuyer.buyer?.nama_penerima || ''}
          initialReceiverPhone={labelTargetBuyer.buyer?.no_wa || ''}
          initialReceiverAddress={receiverFullAddress}
          items={shippingLabelItems}
          isCod={
            labelTargetBuyer.items.some(
              (i) => Boolean(i.is_cod) || i.ekspedisi?.trim().toUpperCase() === 'COD'
            ) ||
            labelTargetBuyer.oldParked.some(
              (i) => Boolean(i.is_cod) || i.ekspedisi?.trim().toUpperCase() === 'COD'
            )
          }
          onConfirm={() => {
            handleConfirmKirim(labelTargetBuyer);
            setLabelTargetKey(null);
          }}
          onCancel={() => setLabelTargetKey(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
