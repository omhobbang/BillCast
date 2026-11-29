import { APP_VERSION } from './migrations';

export type WhatsNewCategory = 'Baru' | 'Peningkatan' | 'Perbaikan';

export interface WhatsNewHighlight {
  kategori: WhatsNewCategory;
  judul: string;
  ringkasan: string;
}

export interface WhatsNewSnapshot {
  app_version: string;
  released_at: string;
  headline: string;
  summary: string;
  highlights: WhatsNewHighlight[];
  last_seen_version?: string;
}

/**
 * Key penyimpanan terpisah khusus "What's New" agar tidak bercampur dengan
 * database utama (`billcast_local_db_v1`) maupun file backup/export bisnis.
 */
export const WHATS_NEW_STORAGE_KEY = 'billcast_whats_new_v1';

/**
 * Konten aktif "What's New" untuk rilis saat ini.
 * Setiap kali ada pembaruan aplikasi berikutnya, cukup perbarui konten ini —
 * snapshot pada localStorage akan otomatis menimpa versi sebelumnya tanpa
 * menumpuk riwayat versi lama.
 */
export const CURRENT_WHATS_NEW: Omit<WhatsNewSnapshot, 'last_seen_version'> = {
  app_version: APP_VERSION,
  released_at: '2026-11-27',
  headline: 'BillCast v3 — Menu Pengiriman & Resi, Flag Terinfo Resi, & Smart Upload PDF',
  summary:
    'Pembaruan ke BillCast v3 (skema data v3) memusatkan alur pengiriman akhir di menu "Pengiriman & Resi", menambahkan field ekspedisi + nomor resi berbarengan, status flag salin resi/chat ("Belum Terinfo Resi"), serta migrasi aman v1/v2 ke v3.',
  highlights: [
    {
      kategori: 'Baru',
      judul: 'Menu Baru "Pengiriman & Resi" di Bawah Verifikasi Bayar',
      ringkasan:
        'Pusat pengelolaan paket berstatus Lunas & Kirim yang menampilkan data pembeli, rincian barang dikirim, nama ekspedisi, nomor resi, salin format chat, hingga cetak label A6.',
    },
    {
      kategori: 'Baru',
      judul: 'Flag Status & Filter "Belum Terinfo Resi"',
      ringkasan:
        'Menampilkan penanda "Sudah Salin Resi", "Sudah Salin Info Chat Buyer", dan "Belum Terinfo Resi" layaknya menu Auto-Invoice lengkap dengan tab filter "Belum Terinfo Resi" tanpa mengubah skema data utama.',
    },
    {
      kategori: 'Peningkatan',
      judul: 'Smart Upload Resi PDF Lebih Fokus & Deteksi Ekspedisi Otomatis',
      ringkasan:
        'Kini otomatis membaca ekspedisi dari kode resi, header/footer halaman PDF, hingga nama file PDF, serta hanya mencocokkan buyer yang berstatus Menunggu Input Ekspedisi & Resi.',
    },
    {
      kategori: 'Peningkatan',
      judul: 'Migrasi Otomatis Skema v1 / v2 ke v3 & Penyimpanan Hemat',
      ringkasan:
        'Data lama v1 atau v2 dimigrasikan bertahap ke skema v3 tanpa menghapus data lama, sementara What\'s New tetap terpisah dan menimpa catatan versi sebelumnya agar localStorage tetap hemat.',
    },
  ],
};

function isValidHighlight(item: unknown): item is WhatsNewHighlight {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Partial<WhatsNewHighlight>;
  return (
    (candidate.kategori === 'Baru' ||
      candidate.kategori === 'Peningkatan' ||
      candidate.kategori === 'Perbaikan') &&
    typeof candidate.judul === 'string' &&
    typeof candidate.ringkasan === 'string'
  );
}

function buildLatestSnapshot(lastSeenVersion?: string): WhatsNewSnapshot {
  return {
    app_version: CURRENT_WHATS_NEW.app_version,
    released_at: CURRENT_WHATS_NEW.released_at,
    headline: CURRENT_WHATS_NEW.headline,
    summary: CURRENT_WHATS_NEW.summary,
    highlights: CURRENT_WHATS_NEW.highlights.map((h) => ({ ...h })),
    ...(lastSeenVersion ? { last_seen_version: lastSeenVersion } : {}),
  };
}

function writeWhatsNewSafely(snapshot: WhatsNewSnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WHATS_NEW_STORAGE_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.warn('Gagal menyimpan ringkasan What\'s New ke localStorage:', err);
  }
}

/**
 * Memuat data What's New dari penyimpanan terpisah.
 * - Jika belum ada, rusak/gagal parse, atau berasal dari versi/konten lama,
 *   otomatis menimpa localStorage dengan snapshot versi aktif terbaru (`CURRENT_WHATS_NEW`).
 */
export function loadAndSyncWhatsNew(): WhatsNewSnapshot {
  const fallback = buildLatestSnapshot();

  try {
    if (typeof localStorage === 'undefined') {
      return fallback;
    }

    const raw = localStorage.getItem(WHATS_NEW_STORAGE_KEY);
    if (!raw) {
      writeWhatsNewSafely(fallback);
      return fallback;
    }

    const parsed = JSON.parse(raw) as Partial<WhatsNewSnapshot>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      writeWhatsNewSafely(fallback);
      return fallback;
    }

    const existingLastSeen =
      typeof parsed.last_seen_version === 'string' ? parsed.last_seen_version : undefined;

    const highlightsMatch =
      Array.isArray(parsed.highlights) &&
      parsed.highlights.length === CURRENT_WHATS_NEW.highlights.length &&
      parsed.highlights.every((h) => isValidHighlight(h)) &&
      JSON.stringify(parsed.highlights) === JSON.stringify(CURRENT_WHATS_NEW.highlights);

    const isUpToDate =
      parsed.app_version === CURRENT_WHATS_NEW.app_version &&
      parsed.released_at === CURRENT_WHATS_NEW.released_at &&
      parsed.headline === CURRENT_WHATS_NEW.headline &&
      parsed.summary === CURRENT_WHATS_NEW.summary &&
      highlightsMatch;

    if (isUpToDate) {
      return buildLatestSnapshot(existingLastSeen);
    }

    // Versi atau ringkasan berubah: timpa total isi lama agar hemat localStorage
    const nextSnapshot = buildLatestSnapshot(existingLastSeen);
    writeWhatsNewSafely(nextSnapshot);
    return nextSnapshot;
  } catch {
    writeWhatsNewSafely(fallback);
    return fallback;
  }
}

export function markWhatsNewAsSeen(current: WhatsNewSnapshot): WhatsNewSnapshot {
  const updated = buildLatestSnapshot(CURRENT_WHATS_NEW.app_version);
  if (current.last_seen_version !== CURRENT_WHATS_NEW.app_version) {
    writeWhatsNewSafely(updated);
  }
  return updated;
}

export function hasUnreadWhatsNew(snapshot: WhatsNewSnapshot): boolean {
  return snapshot.last_seen_version !== CURRENT_WHATS_NEW.app_version;
}
