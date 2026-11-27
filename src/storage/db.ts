import { createEmptyDatabase, createSeedDatabase } from '../data/seedData';
import {
  AgendaSale,
  BillCastDatabase,
  DatabaseBuyer,
  InvoiceActionStatus,
  PengaturanToko,
  Transaksi,
} from '../types';
import { normalizeUsername } from '../utils/format';

const STORAGE_KEY = 'billcast_local_db_v1';

export function loadDatabase(): BillCastDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDatabase();
      saveDatabase(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<BillCastDatabase>;
    return sanitizeDatabase(parsed);
  } catch {
    const seed = createSeedDatabase();
    saveDatabase(seed);
    return seed;
  }
}

export function saveDatabase(db: BillCastDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Gagal menyimpan database ke localStorage:', err);
  }
}

export function sanitizeDatabase(raw: Partial<BillCastDatabase>): BillCastDatabase {
  const fallback = createEmptyDatabase();

  const agenda_sale: AgendaSale[] = Array.isArray(raw.agenda_sale)
    ? raw.agenda_sale
        .filter((s) => s && typeof s.id_sale === 'string' && typeof s.nama_sale === 'string')
        .map((s) => ({
          id_sale: s.id_sale,
          nama_sale: s.nama_sale,
          tanggal: typeof s.tanggal === 'string' ? s.tanggal : new Date().toISOString().slice(0, 10),
          status_sale: s.status_sale === 'Selesai' ? 'Selesai' : 'Aktif',
        }))
    : fallback.agenda_sale;

  const buyerMap = new Map<string, DatabaseBuyer>();
  if (Array.isArray(raw.database_buyer)) {
    for (const b of raw.database_buyer) {
      if (!b || typeof b.username_ig !== 'string') continue;
      const pk = normalizeUsername(b.username_ig);
      if (!pk) continue;
      const statusBuyer = b.status_buyer === 'Blokir' ? 'Blokir' : 'Aktif';
      buyerMap.set(pk, {
        username_ig: pk,
        nama_penerima: typeof b.nama_penerima === 'string' ? b.nama_penerima : '',
        no_wa: typeof b.no_wa === 'string' ? b.no_wa : '',
        alamat_lengkap: typeof b.alamat_lengkap === 'string' ? b.alamat_lengkap : '',
        kecamatan_kota: typeof b.kecamatan_kota === 'string' ? b.kecamatan_kota : '',
        kode_pos: typeof b.kode_pos === 'string' ? b.kode_pos : '',
        saldo_ongkir_parkir: Number.isFinite(Number(b.saldo_ongkir_parkir))
          ? Math.max(0, Number(b.saldo_ongkir_parkir))
          : 0,
        status_buyer: statusBuyer,
        alasan_blokir:
          statusBuyer === 'Blokir' && typeof b.alasan_blokir === 'string'
            ? b.alasan_blokir.trim()
            : '',
      });
    }
  }

  const transaksi: Transaksi[] = Array.isArray(raw.transaksi)
    ? raw.transaksi
        .filter((t) => t && typeof t.id_trx === 'string' && typeof t.id_sale === 'string')
        .map((t): Transaksi => {
          const qty = Math.max(1, Math.round(Number(t.qty) || 1));
          const harga_satuan = Math.max(0, Math.round(Number(t.harga_satuan) || 0));
          return {
            id_trx: t.id_trx,
            id_sale: t.id_sale,
            waktu_input: typeof t.waktu_input === 'string' ? t.waktu_input : new Date().toISOString(),
            username_ig: normalizeUsername(String(t.username_ig || '')),
            nama_item: String(t.nama_item || ''),
            qty,
            harga_satuan,
            subtotal: qty * harga_satuan,
            ongkir_dibayar_sesi: Math.max(0, Math.round(Number(t.ongkir_dibayar_sesi) || 0)),
            status_bayar: t.status_bayar === 'Lunas' ? 'Lunas' : 'Belum Bayar',
            status_kirim:
              t.status_kirim === 'Parkir' ||
              t.status_kirim === 'Kirim' ||
              t.status_kirim === 'Batal'
                ? t.status_kirim
                : 'Menunggu Verifikasi',
            id_sale_dikirim: typeof t.id_sale_dikirim === 'string' ? t.id_sale_dikirim : null,
          };
        })
        .filter((t) => t.username_ig.length > 0 && t.nama_item.length > 0)
    : fallback.transaksi;

  const rawToko = (raw.pengaturan_toko || {}) as Partial<PengaturanToko>;
  const rawPhone = typeof rawToko.no_hp_toko === 'string' ? rawToko.no_hp_toko : '';
  const isLegacyPlaceholder =
    Boolean(raw.is_demo_data) &&
    !rawPhone.trim() &&
    (rawToko.nama_toko === 'Garasi Diecast Nusantara' || rawToko.nama_toko === 'Toko Diecast Saya');

  const pengaturan_toko: PengaturanToko = isLegacyPlaceholder
    ? { ...fallback.pengaturan_toko }
    : {
        nama_toko:
          typeof rawToko.nama_toko === 'string' ? rawToko.nama_toko : fallback.pengaturan_toko.nama_toko,
        no_hp_toko: rawPhone,
        tagline_header:
          typeof rawToko.tagline_header === 'string'
            ? rawToko.tagline_header
            : fallback.pengaturan_toko.tagline_header,
        info_rekening:
          typeof rawToko.info_rekening === 'string'
            ? rawToko.info_rekening
            : fallback.pengaturan_toko.info_rekening,
        catatan_kaki:
          typeof rawToko.catatan_kaki === 'string'
            ? rawToko.catatan_kaki
            : fallback.pengaturan_toko.catatan_kaki,
        logo_data_url: typeof rawToko.logo_data_url === 'string' ? rawToko.logo_data_url : '',
      };

  const demoRakaReason =
    'Batal / tidak bayar pesanan di Sale #50 — JDM & Civic Night (Tomica Premium Toyota Supra A80 · Rp 120.000). Syarat pulihkan: lunasi tagihan / DP komitmen sebelum ikut sale berikutnya.';
  const demoDimasReason =
    'Batal / tidak bayar pesanan di Sale #51 — Weekend Mini GT & Tomica (Mini GT Porsche 911 GT3 RS Weissach · Rp 210.000). Syarat pulihkan: konfirmasi pelunasan atau kesepakatan ulang ke seller.';

  if (raw.is_demo_data && !buyerMap.has('raka_jdm')) {
    buyerMap.set('raka_jdm', {
      username_ig: 'raka_jdm',
      nama_penerima: 'Raka Wijaya',
      no_wa: '089600112233',
      alamat_lengkap: 'Jl. Merdeka No. 10',
      kecamatan_kota: 'Bogor Tengah, Kota Bogor',
      kode_pos: '16121',
      saldo_ongkir_parkir: 0,
      status_buyer: 'Blokir',
      alasan_blokir: demoRakaReason,
    });
  } else if (raw.is_demo_data) {
    const existingRaka = buyerMap.get('raka_jdm');
    if (existingRaka && existingRaka.status_buyer === 'Blokir' && !existingRaka.alasan_blokir) {
      buyerMap.set('raka_jdm', { ...existingRaka, alasan_blokir: demoRakaReason });
    }
  }

  let migratedTransaksi = transaksi;
  if (raw.is_demo_data) {
    const untouchedDimasTrx = transaksi.find(
      (t) =>
        t.id_trx === 'trx_51_4' &&
        t.username_ig === 'dimas_mini' &&
        t.status_bayar === 'Belum Bayar' &&
        t.status_kirim === 'Menunggu Verifikasi'
    );
    if (untouchedDimasTrx) {
      migratedTransaksi = transaksi.map((t) =>
        t.id_trx === 'trx_51_4'
          ? { ...t, ongkir_dibayar_sesi: 0, status_kirim: 'Batal' as const }
          : t
      );
      const dimas = buyerMap.get('dimas_mini');
      if (dimas) {
        buyerMap.set('dimas_mini', {
          ...dimas,
          status_buyer: 'Blokir',
          alasan_blokir: dimas.alasan_blokir || demoDimasReason,
        });
      }
    } else {
      const existingDimas = buyerMap.get('dimas_mini');
      if (existingDimas && existingDimas.status_buyer === 'Blokir' && !existingDimas.alasan_blokir) {
        buyerMap.set('dimas_mini', { ...existingDimas, alasan_blokir: demoDimasReason });
      }
    }
  }

  const activeUnpaidKeys = new Set(
    migratedTransaksi
      .filter((t) => t.status_kirim !== 'Batal' && t.status_bayar === 'Belum Bayar')
      .map((t) => `${t.id_sale}::${t.username_ig}`)
  );

  const invoice_actions: Record<string, InvoiceActionStatus> = {};
  if (raw.invoice_actions && typeof raw.invoice_actions === 'object') {
    for (const [key, val] of Object.entries(raw.invoice_actions)) {
      if (!key || !val || typeof val !== 'object') continue;
      if (!activeUnpaidKeys.has(key)) continue;
      invoice_actions[key] = {
        text_copied: Boolean(val.text_copied),
        image_saved: Boolean(val.image_saved),
      };
    }
  }

  return {
    agenda_sale,
    transaksi: migratedTransaksi,
    database_buyer: Array.from(buyerMap.values()),
    pengaturan_toko,
    invoice_actions,
    is_demo_data: Boolean(raw.is_demo_data),
  };
}

export function mergeDatabases(
  current: BillCastDatabase,
  incoming: BillCastDatabase
): BillCastDatabase {
  const saleMap = new Map<string, AgendaSale>();
  current.agenda_sale.forEach((s) => saleMap.set(s.id_sale, s));
  incoming.agenda_sale.forEach((s) => saleMap.set(s.id_sale, s));

  const trxMap = new Map<string, Transaksi>();
  current.transaksi.forEach((t) => trxMap.set(t.id_trx, t));
  incoming.transaksi.forEach((t) => trxMap.set(t.id_trx, t));

  const buyerMap = new Map<string, DatabaseBuyer>();
  current.database_buyer.forEach((b) => buyerMap.set(normalizeUsername(b.username_ig), b));
  incoming.database_buyer.forEach((b) =>
    buyerMap.set(normalizeUsername(b.username_ig), {
      ...b,
      username_ig: normalizeUsername(b.username_ig),
    })
  );

  const mergedInvoiceActions: Record<string, InvoiceActionStatus> = {
    ...(current.invoice_actions || {}),
  };
  if (incoming.invoice_actions) {
    for (const [key, val] of Object.entries(incoming.invoice_actions)) {
      const existing = mergedInvoiceActions[key];
      mergedInvoiceActions[key] = {
        text_copied: Boolean(existing?.text_copied || val.text_copied),
        image_saved: Boolean(existing?.image_saved || val.image_saved),
      };
    }
  }

  return {
    agenda_sale: Array.from(saleMap.values()),
    transaksi: Array.from(trxMap.values()),
    database_buyer: Array.from(buyerMap.values()),
    pengaturan_toko: incoming.pengaturan_toko.nama_toko
      ? incoming.pengaturan_toko
      : current.pengaturan_toko,
    invoice_actions: mergedInvoiceActions,
    is_demo_data: false,
  };
}

/**
 * Helper to get session shipping amount for (id_sale, username_ig) across unpaid or active rows.
 * Stored on the first matching non-Batal row so sums never double-count across multiple items.
 */
export function getSessionShipping(
  transaksiList: Transaksi[],
  idSale: string,
  usernameIg: string,
  onlyUnpaid = true
): number {
  const pk = normalizeUsername(usernameIg);
  return transaksiList
    .filter(
      (t) =>
        t.id_sale === idSale &&
        t.username_ig === pk &&
        t.status_kirim !== 'Batal' &&
        (!onlyUnpaid || t.status_bayar === 'Belum Bayar')
    )
    .reduce((sum, t) => sum + (t.ongkir_dibayar_sesi || 0), 0);
}

/**
 * Updates `ongkir_dibayar_sesi` cleanly on the first active unpaid row for `(id_sale, username_ig)`
 * and zeroes out siblings in the same session so total session shipping equals `amount`.
 */
export function applySessionShipping(
  transaksiList: Transaksi[],
  idSale: string,
  usernameIg: string,
  amount: number
): Transaksi[] {
  const pk = normalizeUsername(usernameIg);
  const cleanAmount = Math.max(0, Math.round(amount));
  let assigned = false;
  return transaksiList.map((t) => {
    if (
      t.id_sale === idSale &&
      t.username_ig === pk &&
      t.status_kirim !== 'Batal' &&
      t.status_bayar === 'Belum Bayar'
    ) {
      if (!assigned) {
        assigned = true;
        return { ...t, ongkir_dibayar_sesi: cleanAmount };
      }
      return { ...t, ongkir_dibayar_sesi: 0 };
    }
    return t;
  });
}

export function isStoreProfileComplete(toko: PengaturanToko): boolean {
  return Boolean(
    toko.nama_toko.trim() &&
      toko.no_hp_toko.trim() &&
      toko.tagline_header.trim() &&
      toko.info_rekening.trim() &&
      toko.catatan_kaki.trim()
  );
}

export function createBackupJsonString(db: BillCastDatabase): string {
  const sanitized = sanitizeDatabase(db);
  const payload = {
    backup_version: 1,
    exported_at: new Date().toISOString(),
    is_demo_data: Boolean(sanitized.is_demo_data),
    pengaturan_toko: sanitized.pengaturan_toko,
    agenda_sale: sanitized.agenda_sale,
    transaksi: sanitized.transaksi,
    database_buyer: sanitized.database_buyer,
    invoice_actions: sanitized.invoice_actions || {},
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(rawText: string): {
  db: BillCastDatabase | null;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.agenda_sale) ||
      !Array.isArray(parsed.transaksi) ||
      !Array.isArray(parsed.database_buyer)
    ) {
      return {
        db: null,
        error:
          'Format file JSON tidak valid untuk BillCast. Pastikan memilih file hasil Export Backup Sistem (.json).',
      };
    }

    const sanitized = sanitizeDatabase({
      ...parsed,
      is_demo_data: false,
    });
    return { db: sanitized };
  } catch {
    return {
      db: null,
      error: 'Gagal membaca file JSON. Pastikan file tidak rusak dan berformat .json.',
    };
  }
}

export interface LocalStorageUsage {
  usedBytes: number;
  usedMb: number;
  quotaMb: number;
  percent: number;
}

export function getLocalStorageUsage(): LocalStorageUsage {
  const QUOTA_MB = 5;
  const QUOTA_BYTES = QUOTA_MB * 1024 * 1024;
  let usedBytes = 0;

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const val = localStorage.getItem(key) || '';
      usedBytes += new Blob([key, val]).size;
    }
  } catch {
    usedBytes = 0;
  }

  const usedMb = usedBytes / (1024 * 1024);
  const percent = Math.min(100, (usedBytes / QUOTA_BYTES) * 100);

  return {
    usedBytes,
    usedMb,
    quotaMb: QUOTA_MB,
    percent,
  };
}


