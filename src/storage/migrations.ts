export const APP_VERSION = '3.1';
export const APP_VERSION_LABEL = `v${APP_VERSION}`;
export const CURRENT_SCHEMA_VERSION = 3;

export interface MigrationResult {
  data: Record<string, unknown>;
  fromVersion: number;
  toVersion: number;
  migrated: boolean;
  needsVersionStamp: boolean;
}

type MigrationStep = (data: Record<string, unknown>) => Record<string, unknown>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Deteksi versi skema dari data localStorage maupun file backup JSON.
 * Data lama dari key `billcast_local_db_v1` tanpa `schema_version` atau
 * backup JSON v1 (`backup_version: 1`) dianggap sebagai versi awal (`1`).
 */
export function detectSchemaVersion(raw: unknown): number {
  if (!isPlainObject(raw)) return 1;

  const explicitSchema = Number(raw.schema_version);
  if (Number.isFinite(explicitSchema) && explicitSchema >= 1) {
    return Math.floor(explicitSchema);
  }

  const legacyBackupVersion = Number(raw.backup_version);
  if (Number.isFinite(legacyBackupVersion) && legacyBackupVersion >= 1) {
    return Math.floor(legacyBackupVersion);
  }

  return 1;
}

/**
 * Migrasi berjenjang v1 -> v2:
 * - Mempertahankan seluruh field lama pada agenda_sale, database_buyer, transaksi, dan pengaturan_toko.
 * - Menambahkan field baru v2 dengan nilai default aman tanpa menimpa data yang sudah terisi:
 *   * `transaksi[].resi` (default: "")
 *   * `transaksi[].id_sale_dikirim` (default: null)
 *   * `database_buyer[].alasan_blokir` (default: "")
 *   * `pengaturan_toko.logo_data_url` & field profil toko lainnya (default: "")
 *   * `invoice_actions` (default: {})
 */
function migrateV1ToV2(raw: Record<string, unknown>): Record<string, unknown> {
  const rawSales = Array.isArray(raw.agenda_sale) ? raw.agenda_sale : [];
  const agenda_sale = rawSales.map((item) => {
    if (!isPlainObject(item)) return item;
    return {
      ...item,
      tanggal:
        typeof item.tanggal === 'string' && item.tanggal.trim()
          ? item.tanggal
          : new Date().toISOString().slice(0, 10),
      status_sale: item.status_sale === 'Selesai' ? 'Selesai' : 'Aktif',
    };
  });

  const rawBuyers = Array.isArray(raw.database_buyer) ? raw.database_buyer : [];
  const database_buyer = rawBuyers.map((item) => {
    if (!isPlainObject(item)) return item;

    const statusBuyer = item.status_buyer === 'Blokir' ? 'Blokir' : 'Aktif';
    const alasanBlokir =
      statusBuyer === 'Blokir' && typeof item.alasan_blokir === 'string'
        ? item.alasan_blokir.trim()
        : '';

    return {
      ...item,
      nama_penerima: typeof item.nama_penerima === 'string' ? item.nama_penerima : '',
      no_wa: typeof item.no_wa === 'string' ? item.no_wa : '',
      alamat_lengkap: typeof item.alamat_lengkap === 'string' ? item.alamat_lengkap : '',
      kecamatan_kota: typeof item.kecamatan_kota === 'string' ? item.kecamatan_kota : '',
      kode_pos: typeof item.kode_pos === 'string' ? item.kode_pos : '',
      saldo_ongkir_parkir: Number.isFinite(Number(item.saldo_ongkir_parkir))
        ? Math.max(0, Number(item.saldo_ongkir_parkir))
        : 0,
      status_buyer: statusBuyer,
      alasan_blokir: alasanBlokir,
    };
  });

  const rawTrx = Array.isArray(raw.transaksi) ? raw.transaksi : [];
  const transaksi = rawTrx.map((item) => {
    if (!isPlainObject(item)) return item;

    const qty = Math.max(1, Math.round(Number(item.qty) || 1));
    const hargaSatuan = Math.max(0, Math.round(Number(item.harga_satuan) || 0));
    const rawResi =
      typeof item.resi === 'string'
        ? item.resi
        : typeof item.trackingNumber === 'string'
        ? item.trackingNumber
        : typeof item.no_resi === 'string'
        ? item.no_resi
        : '';

    return {
      ...item,
      qty,
      harga_satuan: hargaSatuan,
      subtotal: Number.isFinite(Number(item.subtotal))
        ? Math.max(0, Math.round(Number(item.subtotal)))
        : qty * hargaSatuan,
      ongkir_dibayar_sesi: Number.isFinite(Number(item.ongkir_dibayar_sesi))
        ? Math.max(0, Math.round(Number(item.ongkir_dibayar_sesi)))
        : 0,
      status_bayar: item.status_bayar === 'Lunas' ? 'Lunas' : 'Belum Bayar',
      status_kirim:
        item.status_kirim === 'Parkir' ||
        item.status_kirim === 'Kirim' ||
        item.status_kirim === 'Batal'
          ? item.status_kirim
          : 'Menunggu Verifikasi',
      id_sale_dikirim: typeof item.id_sale_dikirim === 'string' ? item.id_sale_dikirim : null,
      resi: rawResi.trim(),
    };
  });

  const rawToko = isPlainObject(raw.pengaturan_toko) ? raw.pengaturan_toko : {};
  const pengaturan_toko = {
    ...rawToko,
    nama_toko: typeof rawToko.nama_toko === 'string' ? rawToko.nama_toko : '',
    no_hp_toko: typeof rawToko.no_hp_toko === 'string' ? rawToko.no_hp_toko : '',
    tagline_header: typeof rawToko.tagline_header === 'string' ? rawToko.tagline_header : '',
    info_rekening: typeof rawToko.info_rekening === 'string' ? rawToko.info_rekening : '',
    catatan_kaki: typeof rawToko.catatan_kaki === 'string' ? rawToko.catatan_kaki : '',
    logo_data_url: typeof rawToko.logo_data_url === 'string' ? rawToko.logo_data_url : '',
  };

  const invoice_actions = isPlainObject(raw.invoice_actions) ? raw.invoice_actions : {};

  return {
    ...raw,
    agenda_sale,
    database_buyer,
    transaksi,
    pengaturan_toko,
    invoice_actions,
    schema_version: 2,
    app_version: APP_VERSION,
  };
}

/**
 * Migrasi berjenjang v2 -> v3:
 * - Mempertahankan seluruh field lama pada agenda_sale, database_buyer, transaksi, pengaturan_toko, dan invoice_actions.
 * - Menambahkan field `ekspedisi` dan `resi` (nomor resi) yang belum ada dengan nilai default aman ("")
 *   tanpa menimpa data yang sudah terisi.
 */
function migrateV2ToV3(raw: Record<string, unknown>): Record<string, unknown> {
  const rawTrx = Array.isArray(raw.transaksi) ? raw.transaksi : [];
  const transaksi = rawTrx.map((item) => {
    if (!isPlainObject(item)) return item;

    const existingResi =
      typeof item.resi === 'string'
        ? item.resi.trim()
        : typeof item.no_resi === 'string'
        ? item.no_resi.trim()
        : '';

    const existingEkspedisi =
      typeof item.ekspedisi === 'string' ? item.ekspedisi.trim() : '';

    return {
      ...item,
      ekspedisi: existingEkspedisi,
      resi: existingResi,
    };
  });

  return {
    ...raw,
    transaksi,
    schema_version: 3,
    app_version: APP_VERSION,
  };
}

/**
 * Registri migrasi bertahap berdasarkan target versi skema.
 * Untuk menambah migrasi versi berikutnya (mis. v4, v5), cukup tambahkan:
 *   4: migrateV3ToV4,
 */
const MIGRATIONS: Record<number, MigrationStep> = {
  2: migrateV1ToV2,
  3: migrateV2ToV3,
};

/**
 * Menjalankan migrasi skema secara berjenjang (`step-by-step`) dari versi awal data
 * hingga mencapai `CURRENT_SCHEMA_VERSION`.
 */
export function runSchemaMigrations(raw: unknown): MigrationResult {
  let working: Record<string, unknown> = isPlainObject(raw) ? { ...raw } : {};
  const detectedVersion = detectSchemaVersion(working);
  const fromVersion = detectedVersion < 1 ? 1 : detectedVersion;

  const hasCurrentSchema =
    isPlainObject(raw) && Number(raw.schema_version) === CURRENT_SCHEMA_VERSION;
  const hasCurrentAppVersion =
    isPlainObject(raw) && raw.app_version === APP_VERSION;

  let currentVersion = fromVersion;
  let migrated = false;

  while (currentVersion < CURRENT_SCHEMA_VERSION) {
    const nextVersion = currentVersion + 1;
    const step = MIGRATIONS[nextVersion];
    if (step) {
      working = step(working);
    }
    working.schema_version = nextVersion;
    working.app_version = APP_VERSION;
    currentVersion = nextVersion;
    migrated = true;
  }

  working.schema_version = Math.max(CURRENT_SCHEMA_VERSION, currentVersion);
  working.app_version = APP_VERSION;

  return {
    data: working,
    fromVersion,
    toVersion: Number(working.schema_version),
    migrated,
    needsVersionStamp: !hasCurrentSchema || !hasCurrentAppVersion,
  };
}
