import {
  AgendaSale,
  BillCastDatabase,
  DatabaseBuyer,
  InvoiceActionStatus,
  PengaturanToko,
  Transaksi,
} from '../types';
import { normalizeUsername } from '../utils/format';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
  CURRENT_SCHEMA_VERSION,
  runSchemaMigrations,
} from './migrations';

export { APP_VERSION, APP_VERSION_LABEL, CURRENT_SCHEMA_VERSION };

const STORAGE_KEY = 'billcast_local_db_v1';
const LEGACY_STORAGE_KEYS = ['billcast_local_db'] as const;

export function createEmptyDatabase(): BillCastDatabase {
  return {
    schema_version: CURRENT_SCHEMA_VERSION,
    app_version: APP_VERSION,
    is_demo_data: false,
    agenda_sale: [],
    transaksi: [],
    database_buyer: [],
    pengaturan_toko: {
      nama_toko: '',
      no_hp_toko: '',
      tagline_header: '',
      info_rekening: '',
      catatan_kaki: '',
      logo_data_url: '',
    },
    invoice_actions: {},
  };
}

export interface MigratedDatabaseResult {
  db: BillCastDatabase;
  fromVersion: number;
  toVersion: number;
  migrated: boolean;
  needsVersionStamp: boolean;
}

export function migrateAndSanitizeDatabase(raw: unknown): MigratedDatabaseResult {
  const migration = runSchemaMigrations(raw);
  const sanitized = sanitizeDatabase(migration.data as Partial<BillCastDatabase>);
  return {
    db: {
      ...sanitized,
      schema_version: CURRENT_SCHEMA_VERSION,
      app_version: APP_VERSION,
    },
    fromVersion: migration.fromVersion,
    toVersion: migration.toVersion,
    migrated: migration.migrated,
    needsVersionStamp: migration.needsVersionStamp,
  };
}

function readRawStoredString(): { raw: string | null; fromLegacyKey: boolean } {
  try {
    const primary = localStorage.getItem(STORAGE_KEY);
    if (primary !== null && primary.trim() !== '') {
      return { raw: primary, fromLegacyKey: false };
    }
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyVal = localStorage.getItem(legacyKey);
      if (legacyVal !== null && legacyVal.trim() !== '') {
        return { raw: legacyVal, fromLegacyKey: true };
      }
    }
    return { raw: null, fromLegacyKey: false };
  } catch (err) {
    console.error('Gagal membaca database dari localStorage:', err);
    return { raw: null, fromLegacyKey: false };
  }
}

export function loadDatabase(): BillCastDatabase {
  try {
    const { raw, fromLegacyKey } = readRawStoredString();
    if (!raw) {
      const emptyDb = createEmptyDatabase();
      saveDatabase(emptyDb);
      return emptyDb;
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const emptyDb = createEmptyDatabase();
      saveDatabase(emptyDb);
      return emptyDb;
    }

    if ((parsed as Partial<BillCastDatabase>).is_demo_data === true) {
      const preservedToko = sanitizeDatabase({
        pengaturan_toko: (parsed as Partial<BillCastDatabase>).pengaturan_toko,
      }).pengaturan_toko;
      const freshDb: BillCastDatabase = {
        ...createEmptyDatabase(),
        pengaturan_toko: preservedToko,
      };
      saveDatabase(freshDb);
      return freshDb;
    }

    const result = migrateAndSanitizeDatabase(parsed);
    if (result.migrated || result.needsVersionStamp || fromLegacyKey) {
      saveDatabase(result.db);
    }
    return result.db;
  } catch (err) {
    console.error('Gagal memuat / memigrasikan database dari localStorage:', err);
    const emptyDb = createEmptyDatabase();
    saveDatabase(emptyDb);
    return emptyDb;
  }
}

export function saveDatabase(db: BillCastDatabase): boolean {
  try {
    const payload: BillCastDatabase = {
      ...db,
      schema_version: CURRENT_SCHEMA_VERSION,
      app_version: APP_VERSION,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.error('Gagal menyimpan database ke localStorage:', err);
    return false;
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
          const cleanResi = typeof t.resi === 'string' ? t.resi.trim() : '';
          const cleanEkspedisi = typeof t.ekspedisi === 'string' ? t.ekspedisi.trim() : '';
          const isCod = Boolean(t.is_cod);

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
            ekspedisi: cleanEkspedisi,
            resi: cleanResi,
            ...(isCod ? { is_cod: true } : {}),
          };
        })
        .filter((t) => t.username_ig.length > 0 && t.nama_item.length > 0)
    : fallback.transaksi;

  const rawToko = (raw.pengaturan_toko || {}) as Partial<PengaturanToko>;
  const rawPhone = typeof rawToko.no_hp_toko === 'string' ? rawToko.no_hp_toko : '';

  const pengaturan_toko: PengaturanToko = {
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

  const activeUnpaidKeys = new Set(
    transaksi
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
    schema_version: CURRENT_SCHEMA_VERSION,
    app_version: APP_VERSION,
    agenda_sale,
    transaksi,
    database_buyer: Array.from(buyerMap.values()),
    pengaturan_toko,
    invoice_actions,
    is_demo_data: false,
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

  return sanitizeDatabase({
    schema_version: CURRENT_SCHEMA_VERSION,
    app_version: APP_VERSION,
    agenda_sale: Array.from(saleMap.values()),
    transaksi: Array.from(trxMap.values()),
    database_buyer: Array.from(buyerMap.values()),
    pengaturan_toko: incoming.pengaturan_toko?.nama_toko
      ? incoming.pengaturan_toko
      : current.pengaturan_toko,
    invoice_actions: mergedInvoiceActions,
    is_demo_data: false,
  });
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
    schema_version: CURRENT_SCHEMA_VERSION,
    app_version: APP_VERSION,
    backup_version: CURRENT_SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    is_demo_data: false,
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
  migratedFromVersion?: number;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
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

    const result = migrateAndSanitizeDatabase({
      ...parsed,
      is_demo_data: false,
    });
    return {
      db: result.db,
      migratedFromVersion:
        result.fromVersion < CURRENT_SCHEMA_VERSION ? result.fromVersion : undefined,
    };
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


