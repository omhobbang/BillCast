export interface ShippingActionEntry {
  resi_copied: boolean;
  chat_copied: boolean;
  tracking_sig: string;
}

export type ShippingActionsMap = Record<string, ShippingActionEntry>;

/**
 * Key penyimpanan terpisah untuk status aksi salin di menu Pengiriman & Resi.
 * Sengaja dipisah dari database utama (`billcast_local_db_v1`) agar tidak mengubah
 * `schema_version = 3` maupun struktur data transaksi/backup pengguna.
 */
export const SHIPPING_ACTIONS_STORAGE_KEY = 'billcast_shipping_actions_v1';

export function makeTrackingSig(ekspedisi: string, resi: string): string {
  const cleanEkspedisi = ekspedisi.trim().toUpperCase();
  const cleanResi = resi.trim().toUpperCase();
  if (!cleanEkspedisi || !cleanResi) return '';
  return `${cleanEkspedisi}::${cleanResi}`;
}

export function loadShippingActions(): ShippingActionsMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(SHIPPING_ACTIONS_STORAGE_KEY);
    if (!raw || raw.trim() === '') return {};

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const sanitized: ShippingActionsMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!key || !val || typeof val !== 'object' || Array.isArray(val)) continue;
      const candidate = val as Partial<ShippingActionEntry>;
      const trackingSig =
        typeof candidate.tracking_sig === 'string' ? candidate.tracking_sig.trim() : '';
      if (!trackingSig) continue;
      sanitized[key] = {
        resi_copied: Boolean(candidate.resi_copied),
        chat_copied: Boolean(candidate.chat_copied),
        tracking_sig: trackingSig,
      };
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function saveShippingActions(actions: ShippingActionsMap): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SHIPPING_ACTIONS_STORAGE_KEY, JSON.stringify(actions));
  } catch (err) {
    console.warn('Gagal menyimpan status aksi salin resi ke localStorage:', err);
  }
}

export function clearAllShippingActions(): ShippingActionsMap {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SHIPPING_ACTIONS_STORAGE_KEY);
    }
  } catch (err) {
    console.warn('Gagal membersihkan status aksi salin resi:', err);
  }
  return {};
}

export function getShippingActionStatus(
  actions: ShippingActionsMap,
  groupKey: string,
  ekspedisi: string,
  resi: string
): {
  resiCopied: boolean;
  chatCopied: boolean;
  isFullyInformed: boolean;
} {
  const sig = makeTrackingSig(ekspedisi, resi);
  if (!sig) {
    return { resiCopied: false, chatCopied: false, isFullyInformed: false };
  }
  const entry = actions[groupKey];
  if (!entry || entry.tracking_sig !== sig) {
    return { resiCopied: false, chatCopied: false, isFullyInformed: false };
  }
  const resiCopied = Boolean(entry.resi_copied);
  const chatCopied = Boolean(entry.chat_copied);
  return {
    resiCopied,
    chatCopied,
    isFullyInformed: chatCopied,
  };
}

export function markShippingActionInMap(
  prev: ShippingActionsMap,
  groupKey: string,
  action: 'resi' | 'chat',
  ekspedisi: string,
  resi: string
): ShippingActionsMap {
  const sig = makeTrackingSig(ekspedisi, resi);
  if (!groupKey || !sig) return prev;

  const existing = prev[groupKey];
  const base: ShippingActionEntry =
    existing && existing.tracking_sig === sig
      ? existing
      : { resi_copied: false, chat_copied: false, tracking_sig: sig };

  const next: ShippingActionsMap = {
    ...prev,
    [groupKey]: {
      tracking_sig: sig,
      resi_copied: base.resi_copied || action === 'resi',
      chat_copied: base.chat_copied || action === 'chat',
    },
  };
  saveShippingActions(next);
  return next;
}

export function clearShippingActionForKey(
  prev: ShippingActionsMap,
  groupKey: string
): ShippingActionsMap {
  if (!groupKey || !(groupKey in prev)) return prev;
  const next = { ...prev };
  delete next[groupKey];
  saveShippingActions(next);
  return next;
}
