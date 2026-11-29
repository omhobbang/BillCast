import * as XLSX from 'xlsx';
import { BillCastDatabase } from '../types';
import { buildExportFilename } from './exportFilename';
import { formatTanggal, formatWaktuSingkat } from './format';

function autoFitColumns(rows: Record<string, string | number>[], minWidth = 10, maxWidth = 42) {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let longest = key.length;
    for (const row of rows) {
      const val = row[key];
      const len = val !== undefined && val !== null ? String(val).length : 0;
      if (len > longest) longest = len;
    }
    return { wch: Math.min(maxWidth, Math.max(minWidth, longest + 3)) };
  });
}

function appendSheet(
  wb: XLSX.WorkBook,
  sheetName: string,
  rows: Record<string, string | number>[],
  emptyHeaders: string[]
) {
  const sheetData =
    rows.length > 0
      ? rows
      : [Object.fromEntries(emptyHeaders.map((h) => [h, '']))];
  const ws = XLSX.utils.json_to_sheet(sheetData);
  ws['!cols'] =
    rows.length > 0
      ? autoFitColumns(rows)
      : emptyHeaders.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
}

export function exportDatabaseToExcel(db: BillCastDatabase, saleId?: string): string {
  const wb = XLSX.utils.book_new();

  const saleMap = new Map(db.agenda_sale.map((s) => [s.id_sale, s]));
  const buyerMap = new Map(db.database_buyer.map((b) => [b.username_ig, b]));

  const targetSale = saleId ? saleMap.get(saleId) : undefined;
  const scopedSales = targetSale
    ? [targetSale]
    : [...db.agenda_sale].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  const scopedTransaksi = targetSale
    ? db.transaksi.filter((t) => t.id_sale === targetSale.id_sale)
    : db.transaksi;

  // Sheet 1: Ringkasan Sale
  const summaryRows = scopedSales.map((sale) => {
    const allSaleTrx = scopedTransaksi.filter((t) => t.id_sale === sale.id_sale);
    const activeTrx = allSaleTrx.filter((t) => t.status_kirim !== 'Batal');
    const lunasTrx = activeTrx.filter((t) => t.status_bayar === 'Lunas');
    const pendingTrx = activeTrx.filter((t) => t.status_bayar === 'Belum Bayar');
    const batalCount = allSaleTrx.filter((t) => t.status_kirim === 'Batal').length;
    const buyerCount = new Set(activeTrx.map((t) => t.username_ig)).size;
    const totalOngkir = activeTrx.reduce((s, t) => s + (t.ongkir_dibayar_sesi || 0), 0);

    return {
      'Nama Agenda Sale': sale.nama_sale,
      Tanggal: formatTanggal(sale.tanggal),
      'Status Sale': sale.status_sale,
      'Jumlah Buyer': buyerCount,
      'Item Aktif': activeTrx.length,
      'Total Direkap (Rp)': activeTrx.reduce((s, t) => s + t.subtotal, 0),
      'Total Ongkir Sesi (Rp)': totalOngkir,
      'Sudah Lunas (Rp)': lunasTrx.reduce((s, t) => s + t.subtotal, 0),
      'Belum Bayar (Rp)': pendingTrx.reduce((s, t) => s + t.subtotal, 0),
      'Item Batal': batalCount,
    };
  });
  appendSheet(wb, 'Ringkasan Sale', summaryRows, [
    'Nama Agenda Sale',
    'Tanggal',
    'Status Sale',
    'Jumlah Buyer',
    'Item Aktif',
    'Total Direkap (Rp)',
    'Total Ongkir Sesi (Rp)',
    'Sudah Lunas (Rp)',
    'Belum Bayar (Rp)',
    'Item Batal',
  ]);

  // Sheet 2: Transaksi
  const trxRows = [...scopedTransaksi]
    .sort((a, b) => b.waktu_input.localeCompare(a.waktu_input))
    .map((t) => {
      const sale = saleMap.get(t.id_sale);
      const buyer = buyerMap.get(t.username_ig);
      const shippedSale =
        t.id_sale_dikirim === 'KIRIM_LANGSUNG'
          ? 'Kirim Langsung (Menu Parkir)'
          : t.id_sale_dikirim
          ? saleMap.get(t.id_sale_dikirim)?.nama_sale || t.id_sale_dikirim
          : '-';

      return {
        'Waktu Input': formatWaktuSingkat(t.waktu_input),
        'Agenda Sale': sale?.nama_sale || t.id_sale,
        'Tanggal Sale': sale ? formatTanggal(sale.tanggal) : '-',
        'Username IG': `@${t.username_ig}`,
        'Nama Penerima': buyer?.nama_penerima || '-',
        'No. WA / HP': buyer?.no_wa || '-',
        'Nama Item': t.nama_item,
        Qty: t.qty || 1,
        'Harga Satuan (Rp)': t.harga_satuan ?? 0,
        'Subtotal (Rp)': t.subtotal ?? 0,
        'Ongkir Sesi (Rp)': t.ongkir_dibayar_sesi ?? 0,
        'Status Bayar': t.status_bayar || 'Belum Bayar',
        'Status Kirim': t.status_kirim || 'Menunggu Verifikasi',
        'Dikirim Pada': t.status_kirim === 'Kirim' ? shippedSale : '-',
        Ekspedisi:
          typeof t.ekspedisi === 'string' && t.ekspedisi.trim()
            ? t.ekspedisi.trim()
            : t.is_cod
            ? 'COD'
            : '-',
        'No. Resi': typeof t.resi === 'string' && t.resi.trim() ? t.resi.trim() : '-',
      };
    });
  appendSheet(wb, 'Transaksi', trxRows, [
    'Waktu Input',
    'Agenda Sale',
    'Tanggal Sale',
    'Username IG',
    'Nama Penerima',
    'No. WA / HP',
    'Nama Item',
    'Qty',
    'Harga Satuan (Rp)',
    'Subtotal (Rp)',
    'Ongkir Sesi (Rp)',
    'Status Bayar',
    'Status Kirim',
    'Dikirim Pada',
    'Ekspedisi',
    'No. Resi',
  ]);

  // Sheet 3: Barang Parkir
  const parkedRows = scopedTransaksi
    .filter((t) => t.status_kirim === 'Parkir')
    .sort((a, b) => a.username_ig.localeCompare(b.username_ig))
    .map((t) => {
      const buyer = buyerMap.get(t.username_ig);
      const sale = saleMap.get(t.id_sale);
      return {
        'Username IG': `@${t.username_ig}`,
        'Nama Penerima': buyer?.nama_penerima || '-',
        'No. WA / HP': buyer?.no_wa || '-',
        'Asal Agenda Sale': sale?.nama_sale || t.id_sale,
        'Nama Item': t.nama_item,
        Qty: t.qty,
        'Nilai Barang (Rp)': t.subtotal,
        'Saldo Ongkir Parkir Buyer (Rp)': buyer?.saldo_ongkir_parkir ?? 0,
        'Kecamatan / Kota': buyer?.kecamatan_kota || '-',
      };
    });
  appendSheet(wb, 'Barang Parkir', parkedRows, [
    'Username IG',
    'Nama Penerima',
    'No. WA / HP',
    'Asal Agenda Sale',
    'Nama Item',
    'Qty',
    'Nilai Barang (Rp)',
    'Saldo Ongkir Parkir Buyer (Rp)',
    'Kecamatan / Kota',
  ]);

  // Sheet 4: Database Buyer (if exporting single sale, filter buyers who participated in that sale)
  const participatingUsers = targetSale
    ? new Set(scopedTransaksi.map((t) => t.username_ig))
    : null;
  const scopedBuyers = (
    participatingUsers
      ? db.database_buyer.filter((b) => participatingUsers.has(b.username_ig))
      : [...db.database_buyer]
  ).sort((a, b) => a.username_ig.localeCompare(b.username_ig));

  const buyerRows = scopedBuyers.map((b) => ({
    'Username IG': `@${b.username_ig}`,
    'Status Buyer': b.status_buyer || 'Aktif',
    'Keterangan Blokir': b.status_buyer === 'Blokir' ? b.alasan_blokir || '-' : '-',
    'Nama Penerima': b.nama_penerima || '-',
    'No. WA / HP': b.no_wa || '-',
    'Alamat Lengkap': b.alamat_lengkap || '-',
    'Kecamatan / Kota': b.kecamatan_kota || '-',
    'Kode Pos': b.kode_pos || '-',
    'Saldo Ongkir Parkir (Rp)': b.saldo_ongkir_parkir ?? 0,
  }));
  appendSheet(wb, targetSale ? 'Data Buyer Sale Ini' : 'Database Buyer', buyerRows, [
    'Username IG',
    'Status Buyer',
    'Keterangan Blokir',
    'Nama Penerima',
    'No. WA / HP',
    'Alamat Lengkap',
    'Kecamatan / Kota',
    'Kode Pos',
    'Saldo Ongkir Parkir (Rp)',
  ]);

  const storeSegment = db.pengaturan_toko?.nama_toko || 'billcast';
  const saleSegment = targetSale
    ? targetSale.nama_sale || targetSale.id_sale
    : 'semua-sale';
  const fileName = buildExportFilename([storeSegment, 'rekap', saleSegment], 'xlsx');

  XLSX.writeFile(wb, fileName);
  return fileName;
}
