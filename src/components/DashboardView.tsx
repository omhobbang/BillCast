import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { BillCastDatabase, MenuTab } from '../types';
import { formatRupiah, formatTanggal } from '../utils/format';
import { BayarBadge, KirimBadge, SaleStatusBadge } from './StatusBadge';

interface DashboardViewProps {
  db: BillCastDatabase;
  selectedSaleId: string;
  onSelectSaleId: (id: string) => void;
  onNavigate: (tab: MenuTab) => void;
  onRequestClearDemo: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  db,
  selectedSaleId,
  onSelectSaleId,
  onNavigate,
  onRequestClearDemo,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'sale'>('all');

  const activeSaleFilterId =
    filterMode === 'sale'
      ? selectedSaleId || db.agenda_sale[db.agenda_sale.length - 1]?.id_sale || ''
      : '';

  const filteredTransactions = useMemo(() => {
    if (filterMode === 'all' || !activeSaleFilterId) return db.transaksi;
    return db.transaksi.filter((t) => t.id_sale === activeSaleFilterId);
  }, [db.transaksi, filterMode, activeSaleFilterId]);

  const metrics = useMemo(() => {
    const activeItems = filteredTransactions.filter((t) => t.status_kirim !== 'Batal');
    const paidItems = activeItems.filter((t) => t.status_bayar === 'Lunas');
    const unpaidItems = activeItems.filter((t) => t.status_bayar === 'Belum Bayar');
    const parkedItems = activeItems.filter((t) => t.status_kirim === 'Parkir');
    const globalParkedItems = db.transaksi.filter((t) => t.status_kirim === 'Parkir');
    const globalParkedBuyers = new Set(globalParkedItems.map((t) => t.username_ig)).size;

    const totalQtyActive = activeItems.reduce((s, t) => s + t.qty, 0);
    const totalNilaiActive = activeItems.reduce((s, t) => s + t.subtotal, 0);
    const activeBuyerCount = new Set(activeItems.map((t) => t.username_ig)).size;

    const totalQtyPaid = paidItems.reduce((s, t) => s + t.qty, 0);
    const totalNilaiPaid = paidItems.reduce((s, t) => s + t.subtotal, 0);
    const paidBuyerCount = new Set(paidItems.map((t) => t.username_ig)).size;

    const totalQtyUnpaid = unpaidItems.reduce((s, t) => s + t.qty, 0);
    const totalNilaiUnpaid = unpaidItems.reduce((s, t) => s + t.subtotal, 0);
    const unpaidBuyerCount = new Set(unpaidItems.map((t) => `${t.id_sale}::${t.username_ig}`)).size;

    const totalQtyParked = parkedItems.reduce((s, t) => s + t.qty, 0);
    const totalNilaiParked = parkedItems.reduce((s, t) => s + t.subtotal, 0);
    const parkedBuyerCount = new Set(parkedItems.map((t) => t.username_ig)).size;

    const cancelledCount = filteredTransactions.filter((t) => t.status_kirim === 'Batal').length;

    return {
      activeCount: activeItems.length,
      activeBuyerCount,
      totalQtyActive,
      totalNilaiActive,
      paidCount: paidItems.length,
      paidBuyerCount,
      totalQtyPaid,
      totalNilaiPaid,
      unpaidCount: unpaidItems.length,
      totalQtyUnpaid,
      totalNilaiUnpaid,
      unpaidBuyerCount,
      parkedCount: parkedItems.length,
      totalQtyParked,
      totalNilaiParked,
      parkedBuyerCount,
      globalParkedCount: globalParkedItems.length,
      globalParkedBuyerCount: globalParkedBuyers,
      cancelledCount,
    };
  }, [filteredTransactions, db.transaksi]);

  const saleSummaries = useMemo(() => {
    return [...db.agenda_sale]
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
      .map((sale) => {
        const rows = db.transaksi.filter(
          (t) => t.id_sale === sale.id_sale && t.status_kirim !== 'Batal'
        );
        const lunas = rows.filter((t) => t.status_bayar === 'Lunas');
        const pending = rows.filter((t) => t.status_bayar === 'Belum Bayar');
        const parkir = rows.filter((t) => t.status_kirim === 'Parkir');

        return {
          sale,
          totalRows: rows.length,
          totalBuyers: new Set(rows.map((t) => t.username_ig)).size,
          totalValue: rows.reduce((s, t) => s + t.subtotal, 0),
          lunasValue: lunas.reduce((s, t) => s + t.subtotal, 0),
          pendingValue: pending.reduce((s, t) => s + t.subtotal, 0),
          pendingBuyers: new Set(pending.map((t) => t.username_ig)).size,
          parkirCount: parkir.length,
          parkedBuyers: new Set(parkir.map((t) => t.username_ig)).size,
        };
      });
  }, [db.agenda_sale, db.transaksi]);

  const unpaidBuyerQueue = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        id_sale: string;
        username_ig: string;
        items: typeof filteredTransactions;
        totalQty: number;
        totalSubtotal: number;
        latestTime: string;
      }
    >();

    filteredTransactions.forEach((t) => {
      if (t.status_kirim === 'Batal' || t.status_bayar !== 'Belum Bayar') return;
      const key = `${t.id_sale}::${t.username_ig}`;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(t);
        existing.totalQty += t.qty;
        existing.totalSubtotal += t.subtotal;
        if (t.waktu_input > existing.latestTime) {
          existing.latestTime = t.waktu_input;
        }
      } else {
        groups.set(key, {
          key,
          id_sale: t.id_sale,
          username_ig: t.username_ig,
          items: [t],
          totalQty: t.qty,
          totalSubtotal: t.subtotal,
          latestTime: t.waktu_input,
        });
      }
    });

    return Array.from(groups.values())
      .map((g) => {
        const buyer = db.database_buyer.find((b) => b.username_ig === g.username_ig);
        const saleName =
          db.agenda_sale.find((s) => s.id_sale === g.id_sale)?.nama_sale || g.id_sale;
        return {
          ...g,
          buyerName: buyer?.nama_penerima || '',
          saleName,
        };
      })
      .sort((a, b) => b.latestTime.localeCompare(a.latestTime))
      .slice(0, 6);
  }, [filteredTransactions, db.database_buyer, db.agenda_sale]);

  const conversionPercent =
    metrics.totalNilaiActive > 0
      ? Math.round((metrics.totalNilaiPaid / metrics.totalNilaiActive) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {db.is_demo_data && (
        <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-900">
              Data Contoh Aktif (Siklus Sale #50 → Sale #51 → Sale #52)
            </p>
            <p className="text-xs text-slate-600">
              Coba buat invoice atau verifikasi pembayaran buyer seperti @andi_cast untuk melihat
              logika gabungan barang parkir, atau hapus data contoh saat siap mulai berjualan.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestClearDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus Data Contoh
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filterMode === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Sale
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('sale');
                if (!selectedSaleId && db.agenda_sale.length > 0) {
                  onSelectSaleId(db.agenda_sale[db.agenda_sale.length - 1].id_sale);
                }
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filterMode === 'sale'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Per Agenda Sale
            </button>
          </div>

          {filterMode === 'sale' && (
            <select
              value={activeSaleFilterId}
              onChange={(e) => onSelectSaleId(e.target.value)}
              aria-label="Pilih Agenda Sale"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              {db.agenda_sale.length === 0 ? (
                <option value="">Belum ada Agenda Sale</option>
              ) : (
                [...db.agenda_sale]
                  .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
                  .map((s) => (
                    <option key={s.id_sale} value={s.id_sale}>
                      {s.nama_sale} ({s.status_sale})
                    </option>
                  ))
              )}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>Pembayaran Lunas:</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {conversionPercent}%
          </span>
          <span aria-hidden="true">·</span>
          <span>Baris Batal:</span>
          <span className="font-mono font-semibold text-slate-700 tabular-nums">
            {metrics.cancelledCount}
          </span>
        </div>
      </div>

      {/* 4 Buyer-Oriented Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Total Direkap (Terambil)
            </span>
            <ShoppingBag className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatRupiah(metrics.totalNilaiActive)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            <span className="font-semibold text-slate-800">{metrics.activeBuyerCount} buyer</span> ·{' '}
            {metrics.activeCount} item ({metrics.totalQtyActive} pcs)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-700">
              Sudah Lunas (Uang Masuk)
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {formatRupiah(metrics.totalNilaiPaid)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            <span className="font-semibold text-emerald-800">{metrics.paidBuyerCount} buyer</span> ·{' '}
            {metrics.paidCount} item ({metrics.totalQtyPaid} pcs)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-700">
              Buyer Belum Bayar (Pending)
            </span>
            <Clock className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-rose-700 tabular-nums">
            {formatRupiah(metrics.totalNilaiUnpaid)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            <span className="font-semibold text-rose-800">
              {metrics.unpaidBuyerCount} sesi buyer
            </span>{' '}
            · {metrics.unpaidCount} item ({metrics.totalQtyUnpaid} pcs)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-800">
              Buyer Sedang Parkir (Keep)
            </span>
            <Package className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-amber-800 tabular-nums">
            {metrics.parkedBuyerCount} Buyer
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {metrics.parkedCount} item ({metrics.totalQtyParked} pcs) · Nilai{' '}
            {formatRupiah(metrics.totalNilaiParked)}
          </p>
        </div>
      </div>

      {/* Main Content Split: Agenda Summary & Unpaid Buyer Queue */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Per Agenda Sale Comparison Table */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Ringkasan Per Agenda Sale</h2>
              <p className="text-xs text-slate-500">
                Bandingkan nilai rekap terjual vs pembayaran yang sudah lunas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rekap')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Sale
            </button>
          </div>

          {saleSummaries.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">Belum ada Agenda Sale tercatat.</p>
              <p className="mt-1 text-xs text-slate-500">
                Buat agenda sale pertama Anda untuk mulai merekap pesanan buyer.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('rekap')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors"
              >
                Buat Agenda Sale
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-3">Agenda Sale</th>
                    <th className="px-4 py-3 text-right">Direkap</th>
                    <th className="px-4 py-3 text-right">Lunas</th>
                    <th className="px-4 py-3 text-right">Pending</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {saleSummaries.map((row) => (
                    <tr key={row.sale.id_sale} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{row.sale.nama_sale}</span>
                          <SaleStatusBadge status={row.sale.status_sale} />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatTanggal(row.sale.tanggal)} · {row.totalBuyers} buyer ({row.totalRows}{' '}
                          item)
                          {row.parkedBuyers > 0 ? ` · ${row.parkedBuyers} buyer parkir` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatRupiah(row.totalValue)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatRupiah(row.lunasValue)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                        <div>{formatRupiah(row.pendingValue)}</div>
                        {row.pendingBuyers > 0 && (
                          <div className="text-[10px] font-medium text-rose-600">
                            {row.pendingBuyers} buyer
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSaleId(row.sale.id_sale);
                            onNavigate(row.pendingBuyers > 0 ? 'verifikasi' : 'rekap');
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          Buka
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Pending Payments Preview (Grouped Per Buyer) */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Antrean Buyer Belum Bayar
              </h2>
              <p className="text-xs text-slate-500">
                Daftar pembeli yang menunggu tagihan &amp; verifikasi transfer.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('verifikasi')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              Verifikasi →
            </button>
          </div>

          {unpaidBuyerQueue.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">Semua buyer sudah lunas!</p>
              <p className="mt-1 text-xs text-slate-500">
                Tidak ada tagihan pending pada filter saat ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {unpaidBuyerQueue.map((group) => {
                const firstItem = group.items[0]?.nama_item || '';
                const extraCount = group.items.length - 1;
                return (
                  <button
                    key={group.key}
                    type="button"
                    onClick={() => {
                      onSelectSaleId(group.id_sale);
                      onNavigate('verifikasi');
                    }}
                    className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          @{group.username_ig}
                        </span>
                        {group.buyerName && (
                          <span className="truncate text-xs text-slate-500">
                            ({group.buyerName})
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {group.saleName} ·{' '}
                        <span className="font-semibold text-slate-700">
                          {group.items.length} item ({group.totalQty} pcs)
                        </span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-600">
                        {firstItem}
                        {extraCount > 0 ? ` +${extraCount} item lainnya` : ''}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <BayarBadge status="Belum Bayar" />
                        <KirimBadge status="Menunggu Verifikasi" />
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-rose-700 tabular-nums">
                        {formatRupiah(group.totalSubtotal)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {(unpaidBuyerQueue.length > 0 || metrics.globalParkedBuyerCount > 0) && (
            <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-3 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onNavigate('invoice')}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Buat Auto-Invoice Tagihan →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('parkir_buyer')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cek {metrics.globalParkedBuyerCount} Buyer Parkir ({metrics.globalParkedCount} item)
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
