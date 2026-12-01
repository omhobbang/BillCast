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
  released_at: '2026-12-01',
  headline:
    'BillCast v3.1 — Download Invoice Lebih Aman di HP, Nota Gambar Lebih Rapi & Lonceng Notifikasi',
  summary:
    'Pembaruan ringan BillCast v3.1 (tetap pada skema data v3) menghadirkan alur download gambar invoice yang lebih stabil di Safari iPhone & browser bawaan HP, merapikan jarak kolom HARGA dan SUBTOTAL di nota gambar, serta menambahkan lonceng notifikasi pembaruan di header.',
  highlights: [
    {
      kategori: 'Peningkatan',
      judul:
        'Download Gambar Invoice Berbasis Blob + Preview Otomatis untuk Safari iOS & Vivo Browser',
      ringkasan:
        'Download gambar PNG/JPG kini memakai Blob dan URL.createObjectURL() (tanpa base64 panjang dan tanpa Web Share API). Chrome Desktop & Chrome Android tetap mengunduh langsung seperti biasa, sedangkan Safari iOS dan browser bawaan HP seperti Vivo Browser otomatis membuka Modal Preview Gambar dengan panduan tekan & tahan ke Foto/Galeri, info lokasi Files > Downloads di iPhone, tombol Unduh Langsung, serta pembersihan URL.revokeObjectURL agar memori tetap aman.',
    },
    {
      kategori: 'Perbaikan',
      judul: 'Perbaikan Posisi & Jarak Kolom HARGA dan SUBTOTAL pada Nota Canvas',
      ringkasan:
        'Koordinat dan lebar kolom QTY, HARGA, serta SUBTOTAL pada rincian item invoice dihitung otomatis dan diratakan kanan dengan jarak aman sehingga nominal ratusan ribu hingga jutaan tidak lagi saling tumpang tindih.',
    },
    {
      kategori: 'Baru',
      judul: 'Lonceng Notifikasi Pembaruan di Header Kanan Atas',
      ringkasan:
        'Tersedia ikon lonceng notifikasi di sebelah kiri tombol + Catat Sale Cepat dengan penanda belum dibaca, popover daftar pembaruan, tombol Tandai semua dibaca, serta penyimpanan status baca di localStorage.',
    },
    {
      kategori: 'Perbaikan',
      judul: 'Tampilan Responsif Auto-Invoice di Mobile (Portrait & Landscape)',
      ringkasan:
        'Susunan daftar buyer pada menu Auto-Invoice kini ditata ulang untuk layar HP mode portrait maupun landscape: detail buyer tampil di atas dan tombol aksi (Salin Teks, Salin Gambar, Download JPG, Download PNG) tersusun rapi di bawahnya tanpa menutupi data buyer maupun terpotong di tepi layar.',
    },
    {
      kategori: 'Peningkatan',
      judul: 'Penyeragaman List Responsif Mobile di Rekap Sale, Verifikasi Bayar & Pengiriman Resi',
      ringkasan:
        'Menu Rekap Sale, Antrean Verifikasi Bayar, dan Pengiriman & Resi kini memakai pola list kartu bertumpuk yang konsisten dengan Auto-Invoice pada layar HP portrait maupun landscape: detail buyer & status tampil utuh di bagian atas, rincian item dapat dibuka-tutup, dan tombol aksi tersusun rapi di bawah tanpa tumpang tindih atau terpotong.',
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
