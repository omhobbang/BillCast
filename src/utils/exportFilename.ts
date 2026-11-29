/**
 * Format stempel waktu ekspor konsisten dan aman untuk nama file di semua OS & browser:
 * tgl-DD-MM-YYYY_jam-HH-mm-ss (waktu lokal 2 digit).
 */
export function formatExportTimestamp(date: Date = new Date()): string {
  const pad2 = (value: number): string => String(value).padStart(2, '0');
  const day = pad2(date.getDate());
  const month = pad2(date.getMonth() + 1);
  const year = String(date.getFullYear());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());
  return `tgl-${day}-${month}-${year}_jam-${hours}-${minutes}-${seconds}`;
}

/**
 * Membersihkan segmen nama file dari spasi maupun karakter ilegal (:, /, \, *, ?, ", <, >, |, dll).
 */
export function sanitizeFileSegment(raw: string, fallback = 'file'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/[-_]{2,}/g, (match) => match[0])
    .replace(/^[-_]+|[-_]+$/g, '');
  return cleaned || fallback;
}

/**
 * Menyusun nama file ekspor konsisten dengan pola `<prefix>-tgl-DD-MM-YYYY_jam-HH-mm-ss.<ext>`.
 */
export function buildExportFilename(
  segments: Array<string | undefined | null>,
  extension: string,
  date: Date = new Date()
): string {
  const safeSegments = segments
    .map((segment) => (segment ? sanitizeFileSegment(segment, '') : ''))
    .filter(Boolean);
  const prefix = safeSegments.length > 0 ? safeSegments.join('-') : 'billcast-export';
  const cleanExt = extension.replace(/^\.+/, '').toLowerCase() || 'dat';
  return `${prefix}-${formatExportTimestamp(date)}.${cleanExt}`;
}
