import { normalizeUsername } from './format';

export interface ParsedBuyerChat {
  username_ig: string;
  nama_penerima: string;
  no_wa: string;
  alamat_lengkap: string;
  kecamatan_kota: string;
  kode_pos: string;
  detectedFields: string[];
}

const GREETING_PATTERNS = [
  /^(halo|hai|hi|hello|permisi|punten|assalamualaikum|pagi|siang|sore|malam)\b/i,
  /^(mau\s+)?(daftar|regist|registrasi|isi\s+data|data\s+buyer|format\s+order|form\s+buyer)\b/i,
];

const ADDRESS_HINT_REGEX =
  /\b(jl\.?|jalan|gg\.?|gang|blok|perum|perumahan|komp\.?|komplek|cluster|residence|apartemen|apt\.?|rt\.?\s*\d|rw\.?\s*\d|no\.?\s*\d|kel\.?|kelurahan|desa|kec\.?|kecamatan|kab\.?|kabupaten|kota|provinsi|jateng|jatim|jabar|dki|diy|banten|sumatera|kalimantan|sulawesi|bali)\b/i;

function stripLabelPrefix(line: string, labelPattern: RegExp): string | null {
  const match = line.match(labelPattern);
  if (!match) return null;
  return line.slice(match[0].length).trim();
}

function cleanPhoneNumber(raw: string): string {
  const digitsOnly = raw.replace(/[^\d+]/g, '');
  if (!digitsOnly) return '';
  if (digitsOnly.startsWith('+62')) {
    return '0' + digitsOnly.slice(3);
  }
  if (digitsOnly.startsWith('62') && digitsOnly.length >= 10) {
    return '0' + digitsOnly.slice(2);
  }
  return digitsOnly;
}

function extractPhoneFromText(text: string): { phone: string; matchedRaw: string } | null {
  const match = text.match(/(?:\+?62|0)[\s.-]?8[\d\s.-]{6,14}\d/);
  if (!match) return null;
  const cleaned = cleanPhoneNumber(match[0]);
  if (cleaned.length < 9 || cleaned.length > 15) return null;
  return { phone: cleaned, matchedRaw: match[0] };
}

function isLikelyGreeting(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  return GREETING_PATTERNS.some((re) => re.test(trimmed));
}

export function parseBuyerChatText(rawText: string): ParsedBuyerChat {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  if (!text) {
    return {
      username_ig: '',
      nama_penerima: '',
      no_wa: '',
      alamat_lengkap: '',
      kecamatan_kota: '',
      kode_pos: '',
      detectedFields: [],
    };
  }

  let username_ig = '';
  let nama_penerima = '';
  let no_wa = '';
  let alamat_lengkap = '';
  let kecamatan_kota = '';
  let kode_pos = '';

  const rawLines = text
    .split('\n')
    .map((l) => l.replace(/^[\s•\-*]+/, '').trim())
    .filter(Boolean);

  const leftoverLines: string[] = [];

  for (const line of rawLines) {
    // 1. Labeled Username IG
    const igVal = stripLabelPrefix(
      line,
      /^(?:username\s*ig|user\s*ig|akun\s*ig|id\s*ig|instagram|ig)\s*[:=\-]\s*/i
    );
    if (igVal !== null) {
      const token = igVal.split(/[\s,;]+/)[0] || '';
      const cleanIg = normalizeUsername(token);
      if (cleanIg && !username_ig) {
        username_ig = cleanIg;
      }
      continue;
    }

    // 2. Labeled Nama Penerima
    const nameVal = stripLabelPrefix(
      line,
      /^(?:nama\s*penerima|nama\s*lengkap|penerima|nama|a\.?n\.?)\s*[:=\-]\s*/i
    );
    if (nameVal !== null) {
      if (nameVal && !nama_penerima) {
        nama_penerima = nameVal;
      }
      continue;
    }

    // 3. Labeled No. HP / WA
    const phoneVal = stripLabelPrefix(
      line,
      /^(?:no\.?\s*wa|no\.?\s*hp|no\.?\s*telp|no\.?\s*telepon|whatsapp|wa|hp|telp|telepon|handphone|kontak)\s*[:=\-]\s*/i
    );
    if (phoneVal !== null) {
      const extracted = extractPhoneFromText(phoneVal);
      if (extracted) {
        no_wa = extracted.phone;
      } else {
        const digits = cleanPhoneNumber(phoneVal);
        if (digits.length >= 8) no_wa = digits;
      }
      continue;
    }

    // 4. Labeled Kode Pos
    const posVal = stripLabelPrefix(line, /^(?:kode\s*pos|kodepos|pos)\s*[:=\-]\s*/i);
    if (posVal !== null) {
      const matchPos = posVal.match(/\b([1-9]\d{4})\b/);
      if (matchPos) kode_pos = matchPos[1];
      continue;
    }

    // 5. Labeled Kecamatan / Kota
    const kecVal = stripLabelPrefix(
      line,
      /^(?:kecamatan\s*\/?\s*kota|kota\s*\/?\s*kab(?:upaten)?|kec\.?|kecamatan|kota|kab\.?|kabupaten)\s*[:=\-]\s*/i
    );
    if (kecVal !== null) {
      const matchPos = kecVal.match(/\b([1-9]\d{4})\b/);
      if (matchPos && !kode_pos) {
        kode_pos = matchPos[1];
      }
      const cleanKec = kecVal.replace(/\b[1-9]\d{4}\b/, '').replace(/[,\s]+$/, '').trim();
      if (cleanKec) {
        kecamatan_kota = kecamatan_kota ? `${kecamatan_kota}, ${cleanKec}` : cleanKec;
      }
      continue;
    }

    // 6. Labeled Alamat Lengkap
    const addrVal = stripLabelPrefix(
      line,
      /^(?:alamat\s*lengkap|alamat\s*kirim|alamat\s*pengiriman|alamat)\s*[:=\-]\s*/i
    );
    if (addrVal !== null) {
      if (addrVal) {
        alamat_lengkap = alamat_lengkap ? `${alamat_lengkap}, ${addrVal}` : addrVal;
      }
      continue;
    }

    leftoverLines.push(line);
  }

  // Fallback extraction on unlabeled lines
  const addressParts: string[] = [];

  for (const line of leftoverLines) {
    let remaining = line;

    // Check inline @username (avoid emails)
    if (!username_ig) {
      const atMatch = remaining.match(/(?:^|\s)@([a-zA-Z0-9._]{2,30})\b/);
      if (atMatch) {
        username_ig = normalizeUsername(atMatch[1]);
        remaining = remaining.replace(atMatch[0], ' ').trim();
      }
    }

    // Check inline phone number
    if (!no_wa) {
      const extracted = extractPhoneFromText(remaining);
      if (extracted) {
        no_wa = extracted.phone;
        remaining = remaining.replace(extracted.matchedRaw, ' ').trim();
      }
    }

    if (!remaining) continue;
    if (isLikelyGreeting(remaining)) continue;

    // Check standalone 5-digit postal code
    if (!kode_pos && /^[1-9]\d{4}$/.test(remaining)) {
      kode_pos = remaining;
      continue;
    }

    // Decide whether remaining is nama_penerima or address
    const looksLikeAddress =
      ADDRESS_HINT_REGEX.test(remaining) ||
      remaining.includes(',') ||
      /\d{2,}/.test(remaining) ||
      remaining.length > 42;

    if (!nama_penerima && !looksLikeAddress) {
      // Also strip common leading label words without colon e.g. "IG andi_cast" or "Nama Andi"
      const spaceIg = remaining.match(/^(?:username\s*ig|user\s*ig|ig)\s+([a-zA-Z0-9._@]+)$/i);
      if (spaceIg && !username_ig) {
        username_ig = normalizeUsername(spaceIg[1]);
        continue;
      }
      const spaceName = remaining.match(/^(?:nama(?:\s+penerima)?)\s+(.+)$/i);
      if (spaceName) {
        nama_penerima = spaceName[1].trim();
        continue;
      }
      nama_penerima = remaining;
    } else {
      // Strip loose "Alamat " prefix without colon
      const looseAddr = remaining.replace(/^(?:alamat(?:\s+lengkap)?)\s+/i, '').trim();
      if (looseAddr) {
        addressParts.push(looseAddr);
      }
    }
  }

  if (addressParts.length > 0) {
    const joined = addressParts.join(', ');
    alamat_lengkap = alamat_lengkap ? `${alamat_lengkap}, ${joined}` : joined;
  }

  // Extract postal code embedded at end of alamat_lengkap if still missing
  if (!kode_pos && alamat_lengkap) {
    const posMatches = alamat_lengkap.match(/\b([1-9]\d{4})\b/g);
    if (posMatches && posMatches.length > 0) {
      kode_pos = posMatches[posMatches.length - 1];
      alamat_lengkap = alamat_lengkap
        .replace(new RegExp(`[,\\s]*\\b${kode_pos}\\b[,\\s]*$`), '')
        .trim();
    }
  }

  // If kecamatan_kota is still empty and alamat_lengkap has comma-separated city/district suffix
  if (!kecamatan_kota && alamat_lengkap) {
    const segments = alamat_lengkap
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length >= 3) {
      const tail = segments.slice(-2);
      kecamatan_kota = tail.join(', ');
      alamat_lengkap = segments.slice(0, -2).join(', ');
    } else if (segments.length === 2 && /\b(kec|kota|kab)\b/i.test(segments[1])) {
      kecamatan_kota = segments[1];
      alamat_lengkap = segments[0];
    }
  }

  const detectedFields: string[] = [];
  if (username_ig) detectedFields.push('Username IG');
  if (nama_penerima) detectedFields.push('Nama Penerima');
  if (no_wa) detectedFields.push('No. HP/WA');
  if (alamat_lengkap) detectedFields.push('Alamat Lengkap');
  if (kecamatan_kota) detectedFields.push('Kecamatan/Kota');
  if (kode_pos) detectedFields.push('Kode Pos');

  return {
    username_ig,
    nama_penerima,
    no_wa,
    alamat_lengkap,
    kecamatan_kota,
    kode_pos,
    detectedFields,
  };
}
