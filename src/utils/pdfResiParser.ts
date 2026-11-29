import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { StatusBayar, StatusKirim } from '../types';
import { generateId, normalizeUsername } from './format';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ActiveSaleBuyerCandidate {
  username_ig: string;
  idSale?: string;
  nama_penerima: string;
  no_wa: string;
  itemCount: number;
  hasLunas: boolean;
  hasKirim: boolean;
  statusSummary: string;
  latestBayar: StatusBayar;
  latestKirim: StatusKirim;
}

export type ResiMatchStatus = 'exact' | 'fuzzy' | 'conflict' | 'unmatched';

export interface ResiPreviewRow {
  id: string;
  pageNumber: number;
  pdfName: string;
  courier: string;
  trackingNumber: string;
  matchStatus: ResiMatchStatus;
  selectedUsername: string;
  candidateUsernames: string[];
}

export interface PdfResiExtractionResult {
  totalPages: number;
  isImageOnly: boolean;
  detectedCourierHint: string;
  rows: ResiPreviewRow[];
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

interface ReconstructedLine {
  y: number;
  text: string;
  cells: string[];
}

const HONORIFIC_PREFIXES = new Set([
  'bpk',
  'bapak',
  'bp',
  'ibu',
  'bu',
  'kak',
  'kakak',
  'mas',
  'mbak',
  'mba',
  'sdr',
  'sdri',
  'yth',
  'mr',
  'mrs',
  'ms',
  'dr',
  'pak',
  'om',
  'bang',
  'abg',
]);

export function normalizePersonName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/@[a-z0-9._]+/g, ' ')
    .replace(/(\+?62|0)8\d{6,}/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const tokens = cleaned
    .split(' ')
    .filter((t) => t.length > 0 && !HONORIFIC_PREFIXES.has(t));

  return tokens.join(' ').trim();
}

function bigrams(str: string): string[] {
  const s = str.replace(/\s+/g, '');
  if (s.length < 2) return s ? [s] : [];
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) {
    out.push(s.slice(i, i + 2));
  }
  return out;
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bgA = bigrams(a);
  const bgB = bigrams(b);
  if (bgA.length === 0 || bgB.length === 0) return 0;

  const counts = new Map<string, number>();
  bgA.forEach((bg) => counts.set(bg, (counts.get(bg) || 0) + 1));

  let overlap = 0;
  bgB.forEach((bg) => {
    const c = counts.get(bg) || 0;
    if (c > 0) {
      overlap += 1;
      counts.set(bg, c - 1);
    }
  });

  return (2 * overlap) / (bgA.length + bgB.length);
}

function isLikelyTrackingNumber(rawToken: string): boolean {
  const token = rawToken.trim().replace(/^[:#\-\s]+|[,.;:\s]+$/g, '');
  if (token.length < 7 || token.length > 26) return false;
  if (!/^[A-Za-z0-9-]+$/.test(token)) return false;

  const digitCount = (token.match(/\d/g) || []).length;
  if (digitCount < 4) return false;

  // Reject Indonesian phone numbers
  const digitsOnly = token.replace(/\D/g, '');
  if (/^(08|628)\d{7,13}$/.test(digitsOnly)) return false;

  // Reject date formats like 26-11-2026 or 2026-11-26
  if (/^\d{2,4}-\d{2}-\d{2,4}$/.test(token)) return false;

  // Reject pure 5-6 digit postal codes or tiny numbers
  if (/^\d{1,7}$/.test(token)) return false;

  // Strong courier prefixes or mixed alpha+digit code
  const hasLetters = /[A-Za-z]/.test(token);
  const hasDigits = /\d/.test(token);
  if (hasLetters && hasDigits) return true;

  // Pure numeric tracking numbers (e.g., SiCepat 00..., Anteraja 1000..., JNE numeric)
  if (/^\d{10,18}$/.test(token)) return true;

  return false;
}

function extractTrackingFromText(line: string): string | null {
  // 1. Explicit label match first (e.g., "No. Resi: JP1234567890", "AWB : SPXID123456")
  const labeledMatch = line.match(
    /(?:no\.?\s*resi|nomor\s*resi|resi|no\.?\s*awb|awb|waybill|tracking(?:\s*(?:no|number))?|kode\s*booking|no\.?\s*pengiriman)\s*[:#=\-]?\s*([A-Za-z0-9-]{7,26})/i
  );
  if (labeledMatch && isLikelyTrackingNumber(labeledMatch[1])) {
    return labeledMatch[1].toUpperCase();
  }

  // 2. Known Indonesian courier AWB patterns anywhere in line
  const courierPatterns: RegExp[] = [
    /\b(SPXID[A-Za-z0-9]{7,18})\b/i,
    /\b((?:JP|JD|JX|JT)\d{8,15})\b/i,
    /\b(JNE[A-Za-z0-9]{6,18})\b/i,
    /\b(TLJR[A-Za-z0-9]{6,16})\b/i,
    /\b(IDE[A-Za-z0-9]{8,16})\b/i,
    /\b((?:11|88|99)LP\d{7,15})\b/i,
    /\b(NVID[A-Za-z0-9]{6,16})\b/i,
    /\b(CM\d{10,16})\b/i,
    /\b(ID\d{10,16}[A-Za-z0-9]*)\b/i,
  ];
  for (const regex of courierPatterns) {
    const m = line.match(regex);
    if (m && isLikelyTrackingNumber(m[1])) {
      return m[1].toUpperCase();
    }
  }

  // 3. Generic alphanumeric/long-digit token scan
  const tokens = line.split(/[\s|,;()[\]]+/);
  for (const tok of tokens) {
    if (isLikelyTrackingNumber(tok)) {
      return tok.toUpperCase();
    }
  }

  return null;
}

function normalizeTextForCourierMatch(raw: string): string {
  return raw
    .replace(/\.pdf$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-./\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectCourierFromText(text: string): string {
  const ctx = normalizeTextForCourierMatch(text).toLowerCase();
  if (!ctx) return '';

  if (/\b(?:spx(?:\s*express)?|shopee\s*(?:xpress|express))\b/i.test(ctx)) return 'SPX Express';
  if (/(?:^|[^a-z0-9])(?:j\s*&\s*t|jnt|j\s*n\s*t)(?:\s*(?:express|ekspres|cargo))?(?:[^a-z0-9]|$)/i.test(ctx)) {
    return 'J&T Express';
  }
  if (/\b(?:sicepat|si\s*cepat)(?:\s*(?:ekspres|express|reg|halu|best|gokil|cargo))?\b/i.test(ctx)) {
    return 'SiCepat';
  }
  if (/\b(?:anteraja|anter\s*aja)\b/i.test(ctx)) return 'Anteraja';
  if (/\bjne(?:\s*(?:express|ekspres|reg|yes|oke|jtr|cargo))?\b/i.test(ctx)) return 'JNE';
  if (/\bninja(?:\s*(?:xpress|express|van))?\b/i.test(ctx)) return 'Ninja Xpress';
  if (/\blion\s*parcel\b/i.test(ctx)) return 'Lion Parcel';
  if (/\b(?:id\s*express|idexpress)\b/i.test(ctx)) return 'ID Express';
  if (/\b(?:pos\s*indonesia|posaja|pt\s*pos|kantor\s*pos)\b/i.test(ctx)) return 'POS Indonesia';
  if (/\btiki\b/i.test(ctx)) return 'TIKI';
  if (/\bwahana(?:\s*(?:express|prestasi))?\b/i.test(ctx)) return 'Wahana';
  if (/\bpaxel\b/i.test(ctx)) return 'Paxel';

  return '';
}

export function detectCourier(
  contextText: string,
  trackingNumber: string,
  fallbackCourier = ''
): string {
  const awb = trackingNumber.trim().toUpperCase();
  if (/^SPXID/i.test(awb)) return 'SPX Express';
  if (/^(JP|JD|JX|JT)\d/i.test(awb)) return 'J&T Express';
  if (/^JNE/i.test(awb)) return 'JNE';
  if (/^TLJR/i.test(awb)) return 'Anteraja';
  if (/^IDE/i.test(awb)) return 'ID Express';
  if (/^NVID/i.test(awb)) return 'Ninja Xpress';
  if (/^(11|88|99)LP/i.test(awb)) return 'Lion Parcel';

  return detectCourierFromText(contextText) || fallbackCourier;
}

function cleanExtractedName(raw: string): string {
  let name = raw
    .replace(
      /^(?:nama\s*penerima|penerima|kepada\s*yth\.?|kepada|tujuan|nama\s*pembeli|pembeli|buyer|recipient|consignee|ship\s*to)\s*[:\-]?\s*/i,
      ''
    )
    .replace(/(\+?62|0)8\d{6,}/g, ' ')
    .replace(/\([^)]*\d{4,}[^)]*\)/g, ' ')
    .replace(/\s*\/\s*.*$/, '')
    .replace(/,\s*(?:jl\.?|jalan|kec\.?|kecamatan|kel\.?|kab\.?|kota|prov\.?|rt\s*\d|rw\s*\d|blok|perum|komp\.?|gang|gg\.?|no\.?\s*\d).*$/i, '')
    .replace(/\b(?:cod|reguler|express|hemat|kargo|cargo|yes|oke|best|sameday|instant)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  name = name.replace(/^[:\-.,]+|[:\-.,]+$/g, '').trim();
  return name;
}

function isHeaderOrNoiseLine(text: string): boolean {
  const lower = text.toLowerCase().trim();
  if (!lower || lower.length < 2) return true;
  if (/^(no\.?|#|nama|penerima|alamat|kurir|ekspedisi|resi|no\.?\s*resi|status|qty|item|berat|ongkir|total|catatan|pengirim|sender)$/.test(lower)) {
    return true;
  }
  if (/^(halaman|page)\s+\d+/i.test(lower)) return true;
  if (/^\d+$/.test(lower)) return true;
  return false;
}

function reconstructLines(items: PositionedTextItem[]): ReconstructedLine[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(b.y - a.y) > 4) return b.y - a.y;
    return a.x - b.x;
  });

  const rows: PositionedTextItem[][] = [];
  for (const item of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - item.y) <= 4) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }

  return rows
    .map((rowItems) => {
      rowItems.sort((a, b) => a.x - b.x);
      const cells: string[] = [];
      let currentCell = '';
      let prevEndX: number | null = null;

      for (const it of rowItems) {
        const piece = it.str;
        if (!piece.trim()) {
          if (currentCell && !currentCell.endsWith(' ')) currentCell += ' ';
          prevEndX = it.x + it.width;
          continue;
        }
        if (prevEndX !== null && it.x - prevEndX > 28) {
          if (currentCell.trim()) cells.push(currentCell.trim());
          currentCell = piece.trim();
        } else if (prevEndX !== null && it.x - prevEndX > 2) {
          currentCell = `${currentCell.trimEnd()} ${piece.trimStart()}`;
        } else {
          currentCell += piece;
        }
        prevEndX = it.x + it.width;
      }

      if (currentCell.trim()) {
        cells.push(currentCell.trim());
      }

      const text = cells.join(' | ').replace(/\s+/g, ' ').trim();
      return {
        y: rowItems[0].y,
        text,
        cells,
      };
    })
    .filter((line) => line.text.length > 0);
}

interface RawPair {
  pageNumber: number;
  pdfName: string;
  courier: string;
  trackingNumber: string;
  usernameHint?: string;
}

function extractPairsFromLines(
  lines: ReconstructedLine[],
  pageNumber: number,
  buyers: ActiveSaleBuyerCandidate[],
  pageCourierFallback = ''
): RawPair[] {
  const pairs: RawPair[] = [];
  const seenKey = new Set<string>();

  const pushPair = (
    pdfName: string,
    trackingNumber: string,
    contextText: string,
    usernameHint?: string
  ) => {
    const cleanTracking = trackingNumber.trim().toUpperCase();
    const cleanName = cleanExtractedName(pdfName);
    if (!cleanTracking) return;
    if (!cleanName && !usernameHint) return;

    const dedupeKey = `${cleanTracking}::${normalizePersonName(cleanName || usernameHint || '')}`;
    if (seenKey.has(dedupeKey)) return;
    seenKey.add(dedupeKey);

    pairs.push({
      pageNumber,
      pdfName: cleanName || (usernameHint ? `@${usernameHint}` : ''),
      courier: detectCourier(contextText, cleanTracking, pageCourierFallback),
      trackingNumber: cleanTracking,
      usernameHint,
    });
  };

  // Strategy A: Tabular / Same-line extraction (e.g., "Andi Pratama | JP1234567890" or "Andi Pratama - SPXID1234")
  const consumedTrackingOnLine = new Set<number>();
  lines.forEach((line, idx) => {
    const tracking = extractTrackingFromText(line.text);
    if (!tracking) return;

    // Check if there's an @username on the same line
    const igMatch = line.text.match(/@([a-zA-Z0-9._]+)/);
    const usernameHint = igMatch ? normalizeUsername(igMatch[1]) : undefined;

    // Look at cells on the same line that do NOT contain the tracking number and look like a receiver name
    const candidateCells = line.cells
      .map((c) => c.trim())
      .filter((c) => {
        if (!c || c.toUpperCase().includes(tracking)) return false;
        if (isHeaderOrNoiseLine(c)) return false;
        if (/^\d+[.)]?$/.test(c)) return false; // row number like "1" or "1."
        if (/^(?:no\.?\s*resi|resi|awb|waybill|tracking|kurir|ekspedisi|status)\b/i.test(c)) {
          return false;
        }
        return /[a-zA-Z]{2,}/.test(c);
      });

    if (candidateCells.length > 0) {
      // Remove leading row numbering or courier words
      const preferred =
        candidateCells.find((c) => !/^(jne|j&t|jnt|sicepat|anteraja|spx|shopee|lion|ninja|id express|pos|tiki)$/i.test(c)) ||
        candidateCells[0];
      const cleaned = cleanExtractedName(preferred);
      if (cleaned.length >= 2 && /[a-zA-Z]{2,}/.test(cleaned)) {
        // Make sure it's not just the label keyword like "No. Resi"
        if (!/^(?:no\.?\s*resi|nomor\s*resi|awb|waybill|kode\s*booking)$/i.test(cleaned)) {
          const nearbyCtx = lines
            .slice(Math.max(0, idx - 2), Math.min(lines.length, idx + 3))
            .map((l) => l.text)
            .join(' ');
          pushPair(cleaned, tracking, nearbyCtx, usernameHint);
          consumedTrackingOnLine.add(idx);
          return;
        }
      }
    }

    // Also handle single-cell lines with separator e.g. "1. Andi Pratama - JP123456789"
    const withoutTracking = line.text
      .replace(new RegExp(tracking.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')
      .replace(/\|/g, ' ')
      .replace(/^\d+[.)]\s*/, '')
      .trim();
    if (
      withoutTracking.length >= 3 &&
      /[a-zA-Z]{2,}/.test(withoutTracking) &&
      !/(?:no\.?\s*resi|nomor\s*resi|awb|waybill|tracking|kode\s*booking|penerima|kepada|pengirim)/i.test(
        withoutTracking
      )
    ) {
      const cleaned = cleanExtractedName(withoutTracking);
      if (cleaned.length >= 2) {
        const nearbyCtx = lines
          .slice(Math.max(0, idx - 2), Math.min(lines.length, idx + 3))
          .map((l) => l.text)
          .join(' ');
        pushPair(cleaned, tracking, nearbyCtx, usernameHint);
        consumedTrackingOnLine.add(idx);
      }
    }
  });

  // Strategy B: Multi-line shipping label blocks (Penerima: ... + No. Resi: ...)
  const receiverPositions: Array<{ idx: number; name: string; usernameHint?: string }> = [];
  const trackingPositions: Array<{ idx: number; tracking: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i].text.replace(/\s*\|\s*/g, ' ').trim();

    const receiverLabelMatch = lineText.match(
      /(?:nama\s*penerima|penerima|kepada\s*yth\.?|kepada|tujuan|nama\s*pembeli|recipient|consignee|ship\s*to)\s*[:\-]?\s*(.*)$/i
    );
    if (receiverLabelMatch) {
      let rawReceiver = (receiverLabelMatch[1] || '').trim();
      // If label was alone on the line (e.g. "Penerima:"), grab the next non-empty line
      if ((!rawReceiver || /^[:\-]+$/.test(rawReceiver)) && i + 1 < lines.length) {
        rawReceiver = lines[i + 1].text.replace(/\s*\|\s*/g, ' ').trim();
      }
      const igMatch = rawReceiver.match(/@([a-zA-Z0-9._]+)/);
      const cleaned = cleanExtractedName(rawReceiver);
      if (cleaned.length >= 2 && /[a-zA-Z]{2,}/.test(cleaned)) {
        receiverPositions.push({
          idx: i,
          name: cleaned,
          usernameHint: igMatch ? normalizeUsername(igMatch[1]) : undefined,
        });
      }
    }

    if (!consumedTrackingOnLine.has(i)) {
      let tracking = extractTrackingFromText(lineText);
      // If a line says "No. Resi:" with value on next line
      if (
        !tracking &&
        /(?:no\.?\s*resi|nomor\s*resi|resi|awb|waybill|tracking)/i.test(lineText) &&
        i + 1 < lines.length
      ) {
        tracking = extractTrackingFromText(lines[i + 1].text.replace(/\s*\|\s*/g, ' '));
      }
      if (tracking) {
        trackingPositions.push({ idx: i, tracking });
      }
    }
  }

  // Pair each unconsumed tracking number with its nearest receiver label on the same page
  const usedReceiverIdx = new Set<number>();
  for (const tp of trackingPositions) {
    let bestReceiver: { idx: number; name: string; usernameHint?: string } | null = null;
    let bestDist = Infinity;

    for (const rp of receiverPositions) {
      if (usedReceiverIdx.has(rp.idx) && receiverPositions.length > 1) continue;
      const dist = Math.abs(rp.idx - tp.idx);
      if (dist < bestDist) {
        bestDist = dist;
        bestReceiver = rp;
      }
    }

    const fullPageText = lines.map((l) => l.text).join(' ');
    if (bestReceiver) {
      usedReceiverIdx.add(bestReceiver.idx);
      const localCtx = lines
        .slice(
          Math.max(0, Math.min(bestReceiver.idx, tp.idx) - 3),
          Math.min(lines.length, Math.max(bestReceiver.idx, tp.idx) + 4)
        )
        .map((l) => l.text)
        .join(' ');
      pushPair(bestReceiver.name, tp.tracking, `${localCtx} ${fullPageText}`, bestReceiver.usernameHint);
    } else {
      // Strategy C: Check if any active-sale buyer name or @username appears in the page lines
      const normPage = ` ${normalizePersonName(fullPageText)} `;
      const matchedBuyer = buyers.find((b) => {
        const normBuyer = normalizePersonName(b.nama_penerima);
        if (normBuyer.length >= 4 && normPage.includes(` ${normBuyer} `)) return true;
        if (b.username_ig && fullPageText.toLowerCase().includes(`@${b.username_ig}`)) return true;
        return false;
      });
      if (matchedBuyer) {
        pushPair(
          matchedBuyer.nama_penerima || `@${matchedBuyer.username_ig}`,
          tp.tracking,
          fullPageText,
          matchedBuyer.username_ig
        );
      } else {
        // Still surface tracking number so seller can assign buyer manually in Preview
        pushPair('Tidak terdeteksi nama', tp.tracking, fullPageText);
      }
    }
  }

  return pairs;
}

function matchPairToBuyers(
  pair: RawPair,
  buyers: ActiveSaleBuyerCandidate[]
): Omit<ResiPreviewRow, 'id' | 'pageNumber' | 'pdfName' | 'courier' | 'trackingNumber'> {
  const normPdf = normalizePersonName(pair.pdfName);

  // 1. Direct @username_ig hint match if present in PDF
  if (pair.usernameHint) {
    const exactHandleMatches = buyers.filter((b) => b.username_ig === pair.usernameHint);
    if (exactHandleMatches.length === 1) {
      return {
        matchStatus: 'exact',
        selectedUsername: exactHandleMatches[0].username_ig,
        candidateUsernames: [exactHandleMatches[0].username_ig],
      };
    }
  }

  if (!normPdf || pair.pdfName === 'Tidak terdeteksi nama') {
    return {
      matchStatus: 'unmatched',
      selectedUsername: '',
      candidateUsernames: [],
    };
  }

  // 2. Exact normalized receiver name match
  const exactMatches = buyers.filter((b) => {
    const normBuyer = normalizePersonName(b.nama_penerima);
    return normBuyer.length > 0 && normBuyer === normPdf;
  });

  if (exactMatches.length === 1) {
    return {
      matchStatus: 'exact',
      selectedUsername: exactMatches[0].username_ig,
      candidateUsernames: [exactMatches[0].username_ig],
    };
  }

  if (exactMatches.length > 1) {
    return {
      matchStatus: 'conflict',
      selectedUsername: '',
      candidateUsernames: exactMatches.map((b) => b.username_ig),
    };
  }

  // 3. Tolerant / Fuzzy match (token inclusion or Dice similarity >= 0.72)
  const pdfTokens = normPdf.split(' ').filter((t) => t.length >= 2);
  const fuzzyScored: Array<{ buyer: ActiveSaleBuyerCandidate; score: number }> = [];

  for (const buyer of buyers) {
    const normBuyer = normalizePersonName(buyer.nama_penerima);
    if (!normBuyer) continue;

    const buyerTokens = normBuyer.split(' ').filter((t) => t.length >= 2);
    const sharedExactTokens = pdfTokens.filter((pt) => buyerTokens.includes(pt));
    const allShorterTokensMatch =
      pdfTokens.length > 0 &&
      buyerTokens.length > 0 &&
      (pdfTokens.every((pt) => buyerTokens.includes(pt)) ||
        buyerTokens.every((bt) => pdfTokens.includes(bt)));

    const dice = diceSimilarity(normPdf, normBuyer);
    const tokenScore =
      Math.max(pdfTokens.length, buyerTokens.length) > 0
        ? sharedExactTokens.length / Math.max(pdfTokens.length, buyerTokens.length)
        : 0;

    const combinedScore = Math.max(dice, allShorterTokensMatch ? 0.85 : tokenScore * 0.9);
    if (combinedScore >= 0.72 || (allShorterTokensMatch && sharedExactTokens.some((t) => t.length >= 4))) {
      fuzzyScored.push({ buyer, score: combinedScore });
    }
  }

  if (fuzzyScored.length === 1) {
    return {
      matchStatus: 'fuzzy',
      selectedUsername: fuzzyScored[0].buyer.username_ig,
      candidateUsernames: [fuzzyScored[0].buyer.username_ig],
    };
  }

  if (fuzzyScored.length > 1) {
    fuzzyScored.sort((a, b) => b.score - a.score);
    return {
      matchStatus: 'conflict',
      selectedUsername: '',
      candidateUsernames: fuzzyScored.map((s) => s.buyer.username_ig),
    };
  }

  return {
    matchStatus: 'unmatched',
    selectedUsername: '',
    candidateUsernames: [],
  };
}

export async function extractResiFromPdfFile(
  file: File,
  activeBuyers: ActiveSaleBuyerCandidate[]
): Promise<PdfResiExtractionResult> {
  const fileNameCourier = detectCourierFromText(file.name);
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;

  const totalPages = pdfDoc.numPages;
  let totalAlphaNumChars = 0;
  let docHeaderFooterCourier = '';
  const rawPairs: RawPair[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const items: PositionedTextItem[] = [];
    for (const rawItem of textContent.items) {
      if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
      const str = rawItem.str;
      totalAlphaNumChars += str.replace(/[^a-zA-Z0-9]/g, '').length;
      const transform = rawItem.transform as number[];
      items.push({
        str,
        x: transform[4] ?? 0,
        y: transform[5] ?? 0,
        width: rawItem.width ?? 0,
      });
    }

    if (items.length === 0) continue;

    // Extract page-level header & footer courier before any left/right label split
    const fullPageLines = reconstructLines(items);
    const edgeLineCount = Math.min(6, Math.max(1, Math.ceil(fullPageLines.length * 0.2)));
    const headerText = fullPageLines
      .slice(0, edgeLineCount)
      .map((l) => l.text)
      .join(' ');
    const footerText = fullPageLines
      .slice(Math.max(0, fullPageLines.length - edgeLineCount))
      .map((l) => l.text)
      .join(' ');
    const fullPageText = fullPageLines.map((l) => l.text).join(' ');

    const headerCourier = detectCourierFromText(headerText);
    const footerCourier = detectCourierFromText(footerText);
    const pageWideCourier = detectCourierFromText(fullPageText);
    if (!docHeaderFooterCourier) {
      docHeaderFooterCourier = headerCourier || footerCourier || pageWideCourier;
    }

    const pageCourierFallback =
      headerCourier || footerCourier || pageWideCourier || docHeaderFooterCourier || fileNameCourier;

    // Check if page is split into 2 side-by-side label columns (e.g. 2 A6 labels side-by-side)
    const midX = viewport.width * 0.49;
    const leftItems = items.filter((it) => it.x + it.width * 0.5 < midX);
    const rightItems = items.filter((it) => it.x + it.width * 0.5 >= midX);

    const leftLines = reconstructLines(leftItems);
    const rightLines = reconstructLines(rightItems);
    const leftHasTracking = leftLines.some((l) => Boolean(extractTrackingFromText(l.text)));
    const rightHasTracking = rightLines.some((l) => Boolean(extractTrackingFromText(l.text)));
    const hasSplitLabels =
      leftItems.length > 3 &&
      rightItems.length > 3 &&
      leftHasTracking &&
      rightHasTracking;

    if (hasSplitLabels) {
      rawPairs.push(...extractPairsFromLines(leftLines, pageNum, activeBuyers, pageCourierFallback));
      rawPairs.push(...extractPairsFromLines(rightLines, pageNum, activeBuyers, pageCourierFallback));
    } else {
      rawPairs.push(...extractPairsFromLines(fullPageLines, pageNum, activeBuyers, pageCourierFallback));
    }
  }

  await pdfDoc.cleanup();
  await loadingTask.destroy();

  const globalCourierHint = docHeaderFooterCourier || fileNameCourier;

  if (totalAlphaNumChars < 12) {
    return {
      totalPages,
      isImageOnly: true,
      detectedCourierHint: fileNameCourier,
      rows: [],
    };
  }

  const rows: ResiPreviewRow[] = rawPairs.map((pair) => {
    const matched = matchPairToBuyers(pair, activeBuyers);
    return {
      id: generateId('resi_row'),
      pageNumber: pair.pageNumber,
      pdfName: pair.pdfName,
      courier: pair.courier || globalCourierHint,
      trackingNumber: pair.trackingNumber,
      ...matched,
    };
  });

  const detectedCourierHint =
    globalCourierHint || rows.find((r) => r.courier.trim())?.courier.trim() || '';

  return {
    totalPages,
    isImageOnly: false,
    detectedCourierHint,
    rows,
  };
}
