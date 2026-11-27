import React, { useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, Package, Search, Truck, X } from 'lucide-react';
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
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [ongkirInput, setOngkirInput] = useState('');
  const [confirmBatalBuyer, setConfirmBatalBuyer] = useState(false);
  const [batalReasonInput, setBatalReasonInput] = useState('');
  const [showShippingLabelModal, setShowShippingLabelModal] = useState(false);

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

  const unpaidBuyers = useMemo(() => {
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

    const q = searchIg.trim().toLowerCase().replace(/^@/, '');
    return Array.from(groups.entries())
      .map(([key, group]) => {
        const buyer = db.database_buyer.find((b) => b.username_ig === group.username_ig);
        const subtotal = group.items.reduce((s, i) => s + i.subtotal, 0);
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
        return {
          key,
          id_sale: group.id_sale,
          saleName,
          username_ig: group.username_ig,
          items: group.items,
          buyer,
          subtotal,
          ongkirSesi,
          oldParked,
        };
      })
      .filter((b) => {
        if (!q) return true;
        return (
          b.username_ig.includes(q) ||
          b.saleName.toLowerCase().includes(q) ||
          (b.buyer?.nama_penerima || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const bySale = a.id_sale.localeCompare(b.id_sale);
        return bySale !== 0 ? bySale : a.username_ig.localeCompare(b.username_ig);
      });
  }, [db.transaksi, db.database_buyer, saleFilter, searchIg, saleNameMap]);

  useEffect(() => {
    if (unpaidBuyers.length === 0) {
      setSelectedKey('');
      return;
    }
    if (!unpaidBuyers.some((b) => b.key === selectedKey)) {
      setSelectedKey(unpaidBuyers[0].key);
    }
  }, [unpaidBuyers, selectedKey]);

  const currentBuyer = useMemo(
    () => unpaidBuyers.find((b) => b.key === selectedKey) || null,
    [unpaidBuyers, selectedKey]
  );

  useEffect(() => {
    if (currentBuyer) {
      setOngkirInput(currentBuyer.ongkirSesi > 0 ? String(currentBuyer.ongkirSesi) : '0');
    }
    setShowShippingLabelModal(false);
  }, [currentBuyer?.key]);

  const shippingLabelItems = useMemo<ShippingLabelItem[]>(() => {
    if (!currentBuyer) return [];
    const currentItems: ShippingLabelItem[] = currentBuyer.items.map((item) => ({
      id_trx: item.id_trx,
      nama_item: item.nama_item,
      qty: item.qty,
      harga_satuan: item.harga_satuan,
      subtotal: item.subtotal,
      sourceLabel: currentBuyer.saleName,
      isParked: false,
    }));
    const parkedItems: ShippingLabelItem[] = currentBuyer.oldParked.map((item) => {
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
  }, [currentBuyer, saleNameMap]);

  const receiverFullAddress = useMemo(() => {
    if (!currentBuyer?.buyer) return '';
    return [
      currentBuyer.buyer.alamat_lengkap,
      currentBuyer.buyer.kecamatan_kota,
      currentBuyer.buyer.kode_pos,
    ]
      .filter(Boolean)
      .join(', ');
  }, [currentBuyer]);

  const numericOngkir = parseNumericInput(ongkirInput);
  const saldoOngkirParkir = currentBuyer?.buyer?.saldo_ongkir_parkir ?? 0;

  const handleConfirmParkir = () => {
    if (!currentBuyer) return;
    onVerifyParkir(currentBuyer.id_sale, currentBuyer.username_ig, numericOngkir);
    onToast(
      'success',
      `@${currentBuyer.username_ig} Lunas & Parkir! ${
        numericOngkir > 0
          ? `Saldo ongkir parkir bertambah ${formatRupiah(numericOngkir)}.`
          : ''
      }`
    );
  };

  const handleConfirmKirim = () => {
    if (!currentBuyer) return;
    const hasOldParked = currentBuyer.oldParked.length > 0;
    onVerifyKirim(currentBuyer.id_sale, currentBuyer.username_ig, numericOngkir, true);
    onToast(
      'success',
      hasOldParked
        ? `@${currentBuyer.username_ig} Lunas & Kirim! ${currentBuyer.oldParked.length} barang parkir lama ikut digabung kirim & saldo ongkir di-reset Rp 0.`
        : `@${currentBuyer.username_ig} Lunas & Kirim untuk sesi ini!`
    );
  };

  const selectedSpecificSaleName =
    saleFilter !== 'all' ? saleNameMap.get(saleFilter) || selectedSaleId : '';

  return (
    <div className="space-y-5">
      {/* Header & Search */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="verif-sale-select" className="text-xs font-semibold text-slate-500">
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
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

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Pencarian cepat @username_ig..."
            value={searchIg}
            onChange={(e) => setSearchIg(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {unpaidBuyers.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
          {saleFilter !== 'all' && totalUnpaidAllSales > 0 ? (
            <>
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
              <p className="mt-3 text-base font-bold text-slate-900">
                Semua Pembeli Sudah Terverifikasi Lunas
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Tidak ada antrean Belum Bayar yang cocok pada agenda sale ini.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Buyer List */}
          <aside className="rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-xs font-bold text-slate-500">
                ANTREAN VERIFIKASI ({unpaidBuyers.length} SESI BUYER)
              </h2>
            </div>
            <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
              {unpaidBuyers.map((b) => {
                const isSelected = b.key === selectedKey;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => setSelectedKey(b.key)}
                    className={`w-full px-4 py-3.5 text-left transition-colors ${
                      isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-sm font-bold ${
                          isSelected ? 'text-blue-800' : 'text-slate-900'
                        }`}
                      >
                        @{b.username_ig}
                      </span>
                      <span className="font-mono text-xs font-bold text-rose-700 tabular-nums">
                        {formatRupiah(b.subtotal + b.ongkirSesi)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-semibold text-blue-700 truncate">
                      {b.saleName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {b.items.length} item sesi ini · Ongkir sesi {formatRupiah(b.ongkirSesi)}
                    </p>
                    {b.oldParked.length > 0 && (
                      <p className="mt-1 text-[11px] font-semibold text-amber-700">
                        + {b.oldParked.length} barang parkir lama (saldo{' '}
                        {formatRupiah(b.buyer?.saldo_ongkir_parkir || 0)})
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Verification Detail & 3 Decision Buttons */}
          {currentBuyer && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-8 space-y-6">
              <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    VERIFIKASI PEMBAYARAN ·{' '}
                    <span className="text-blue-700">{currentBuyer.saleName}</span>
                  </p>
                  <h3 className="mt-0.5 font-mono text-xl font-bold text-slate-900">
                    @{currentBuyer.username_ig}
                    {currentBuyer.buyer?.nama_penerima && (
                      <span className="ml-2 font-sans text-sm font-medium text-slate-600">
                        ({currentBuyer.buyer.nama_penerima})
                      </span>
                    )}
                  </h3>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs text-slate-500">Total Transfer Diharapkan</p>
                  <p className="font-mono text-2xl font-bold text-blue-700 tabular-nums">
                    {formatRupiah(currentBuyer.subtotal + numericOngkir)}
                  </p>
                </div>
              </div>

              {/* Current Session Items */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2.5">
                  Ringkasan Item Sesi Ini ({currentBuyer.items.length} item)
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                        <th className="px-4 py-2.5">Item</th>
                        <th className="px-3 py-2.5 text-right">Qty</th>
                        <th className="px-4 py-2.5 text-right">Harga</th>
                        <th className="px-4 py-2.5 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {currentBuyer.items.map((item) => (
                        <tr key={item.id_trx}>
                          <td className="px-4 py-2.5 font-medium text-slate-800">
                            {item.nama_item}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                            {item.qty}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                            {formatRupiah(item.harga_satuan)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                            {formatRupiah(item.subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Ongkir Confirmation */}
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 sm:items-center">
                <div>
                  <label
                    htmlFor="verif-ongkir"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Nominal Ongkir yang Dibayar Sesi Ini
                  </label>
                  <input
                    id="verif-ongkir"
                    type="text"
                    inputMode="numeric"
                    value={ongkirInput}
                    onChange={(e) => setOngkirInput(e.target.value.replace(/[^\d]/g, ''))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <p>
                    Subtotal barang sesi ini:{' '}
                    <span className="font-mono font-bold text-slate-900">
                      {formatRupiah(currentBuyer.subtotal)}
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
              {currentBuyer.oldParked.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-900">
                      Barang Parkir Lama Milik @{currentBuyer.username_ig} (
                      {currentBuyer.oldParked.length} item)
                    </span>
                    <span className="font-mono text-xs font-semibold text-amber-800">
                      Saldo Ongkir: {formatRupiah(saldoOngkirParkir)}
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs text-amber-950">
                    {currentBuyer.oldParked.map((p) => {
                      const originName =
                        db.agenda_sale.find((s) => s.id_sale === p.id_sale)?.nama_sale || p.id_sale;
                      return (
                        <li key={p.id_trx} className="flex items-center justify-between gap-2">
                          <span>
                            • {p.nama_item} ({p.qty}x)
                          </span>
                          <span className="text-amber-700 shrink-0">{originName}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="pt-1 text-[11px] font-medium text-amber-800">
                    Semua barang parkir di atas otomatis ikut dikirim bersama sesi ini saat memilih{' '}
                    <span className="font-bold">Opsi 2: Lunas &amp; Kirim Sekarang</span>.
                  </p>
                </div>
              )}

              {/* 3 Main Decision Buttons */}
              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleConfirmParkir}
                    className="flex flex-col items-start gap-1 rounded-xl border border-amber-300 bg-amber-50 p-4 text-left hover:bg-amber-100 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                      <Package className="h-4 w-4" />
                      Opsi 1: Lunas &amp; Parkir (Keep Barang)
                    </div>
                    <p className="text-xs text-amber-800">
                      Item sesi ini jadi Lunas &amp; Parkir. Ongkir sesi (
                      {formatRupiah(numericOngkir)}) diakumulasi ke saldo ongkir parkir buyer.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowShippingLabelModal(true)}
                    className="flex flex-col items-start gap-1 rounded-xl bg-blue-700 p-4 text-left text-white hover:bg-blue-800 transition-colors"
                  >
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <Truck className="h-4 w-4" />
                      Opsi 2: Lunas &amp; Kirim Sekarang
                    </div>
                    <p className="text-xs text-blue-100">
                      {currentBuyer.oldParked.length > 0
                        ? `Kirim item sesi ini + ${currentBuyer.oldParked.length} barang parkir lama, lalu reset saldo ongkir ke Rp 0.`
                        : 'Tandai seluruh item sesi ini Lunas & Kirim pada agenda sale ini.'}
                    </p>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const itemListText = currentBuyer.items
                      .map((i) => `${i.nama_item}${i.qty > 1 ? ` (${i.qty}x)` : ''}`)
                      .join(', ');
                    setBatalReasonInput(
                      `Batal / tidak bayar pesanan di ${currentBuyer.saleName} (${itemListText} · ${formatRupiah(
                        currentBuyer.subtotal + numericOngkir
                      )}).`
                    );
                    setConfirmBatalBuyer(true);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-left hover:bg-rose-100/80 transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                      <Ban className="h-4 w-4" />
                      Opsi 3: Tandai Batal (Tidak Bayar &amp; Blokir Buyer)
                    </div>
                    <p className="mt-0.5 text-xs text-rose-700">
                      Batalkan semua tagihan sesi ini karena buyer tidak bayar dan masukkan @
                      {currentBuyer.username_ig} ke daftar blokir beserta catatan alasannya.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirm Cancel & Blacklist Buyer with Reason */}
      {confirmBatalBuyer && currentBuyer && (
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
                  Tandai Batal &amp; Blokir @{currentBuyer.username_ig}?
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Seluruh {currentBuyer.items.length} item pada{' '}
                  <span className="font-semibold text-slate-800">{currentBuyer.saleName}</span>{' '}
                  akan ditandai Batal dan akun masuk daftar blokir di Database Buyer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmBatalBuyer(false)}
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
                onClick={() => setConfirmBatalBuyer(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onVerifyBatal(
                    currentBuyer.id_sale,
                    currentBuyer.username_ig,
                    batalReasonInput
                  );
                  onToast(
                    'info',
                    `Pesanan @${currentBuyer.username_ig} (${currentBuyer.saleName}) ditandai Batal dan buyer masuk daftar Blokir.`
                  );
                  setConfirmBatalBuyer(false);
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
      {currentBuyer && (
        <ShippingLabelModal
          open={showShippingLabelModal}
          title="Cek Barang & Cetak Resi Packing (A6)"
          subtitle={`Verifikasi ulang pengiriman langsung @${currentBuyer.username_ig} (${currentBuyer.saleName}) sebelum menandai Lunas & Kirim.`}
          confirmLabel="Konfirmasi Lunas & Kirim"
          labelTitle="LUNAS & KIRIM"
          usernameIg={currentBuyer.username_ig}
          initialSenderName={db.pengaturan_toko.nama_toko}
          initialSenderPhone={db.pengaturan_toko.no_hp_toko}
          initialReceiverName={currentBuyer.buyer?.nama_penerima || ''}
          initialReceiverPhone={currentBuyer.buyer?.no_wa || ''}
          initialReceiverAddress={receiverFullAddress}
          items={shippingLabelItems}
          onConfirm={() => {
            handleConfirmKirim();
            setShowShippingLabelModal(false);
          }}
          onCancel={() => setShowShippingLabelModal(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
