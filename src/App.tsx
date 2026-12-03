import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileText,
  HardDrive,
  Info,
  LayoutDashboard,
  Lock,
  Menu,
  Package,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { AboutView } from './components/AboutView';
import { AutoInvoiceView } from './components/AutoInvoiceView';
import { DashboardView } from './components/DashboardView';
import { LegalView } from './components/LegalView';
import { ParkirBuyerView } from './components/ParkirBuyerView';
import { PengaturanView } from './components/PengaturanView';
import { PengirimanResiView } from './components/PengirimanResiView';
import { RekapSaleView } from './components/RekapSaleView';
import { SmartResiAssignment } from './components/SmartResiModal';
import { TutorialView } from './components/TutorialView';
import { VerifikasiBayarView } from './components/VerifikasiBayarView';
import { WelcomeOnboarding } from './components/WelcomeOnboarding';
import { WhatsNewView } from './components/WhatsNewView';
import {
  APP_VERSION_LABEL,
  applySessionShipping,
  CURRENT_SCHEMA_VERSION,
  getLocalStorageUsage,
  isStoreProfileComplete,
  loadDatabase,
  LocalStorageUsage,
  mergeDatabases,
  saveDatabase,
} from './storage/db';
import {
  clearAllShippingActions,
  clearShippingActionForKey,
  loadShippingActions,
  markShippingActionInMap,
  ShippingActionsMap,
} from './storage/shippingActions';
import {
  hasUnreadWhatsNew,
  loadAndSyncWhatsNew,
  markWhatsNewAsSeen,
  WhatsNewSnapshot,
} from './storage/whatsNew';
import {
  BillCastDatabase,
  DatabaseBuyer,
  InvoiceActionStatus,
  MenuTab,
  PengaturanToko,
  StatusBuyer,
  ToastMessage,
  Transaksi,
} from './types';
import { formatRupiah, generateId, normalizeUsername } from './utils/format';

const NAV_ITEMS: Array<{
  id: MenuTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard Sale', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'rekap', label: 'Rekap Sale', shortLabel: 'Rekap', icon: ClipboardList },
  { id: 'invoice', label: 'Auto-Invoice', shortLabel: 'Invoice', icon: FileText },
  { id: 'verifikasi', label: 'Verifikasi Bayar', shortLabel: 'Verifikasi', icon: ShieldCheck },
  { id: 'pengiriman', label: 'Pengiriman & Resi', shortLabel: 'Kirim/Resi', icon: Truck },
  { id: 'parkir_buyer', label: 'Parkir & Buyer', shortLabel: 'Parkir', icon: Package },
  { id: 'pengaturan', label: 'Pengaturan & Backup', shortLabel: 'Pengaturan', icon: Settings },
];

const INFO_NAV_ITEMS: Array<{
  id: MenuTab;
  label: string;
  shortLabel: string;
  icon: typeof BookOpen;
}> = [
  { id: 'whats_new', label: "What's New", shortLabel: "What's New", icon: Sparkles },
  { id: 'tutorial', label: 'Tutorial & Fitur', shortLabel: 'Tutorial', icon: BookOpen },
  { id: 'about', label: 'Tentang (About)', shortLabel: 'About', icon: Info },
  { id: 'privacy', label: 'Privacy Policy', shortLabel: 'Privasi', icon: Shield },
  { id: 'terms', label: 'Terms & Conditions', shortLabel: 'Ketentuan', icon: FileCheck2 },
];

const ALL_NAV_ITEMS = [...NAV_ITEMS, ...INFO_NAV_ITEMS];

const HEADER_NOTIF_READ_KEY = 'billcast_header_notifications_read_v1';
const BACKUP_REMINDER_LAST_SHOWN_KEY = 'billcast_backup_reminder_last_shown_v1';

interface HeaderNotificationItem {
  id: string;
  title: string;
  description: string;
  targetTab: MenuTab;
}

const HEADER_NOTIFICATIONS: HeaderNotificationItem[] = [
  {
    id: 'whats-new-v3.1',
    title: 'Ada pembaruan fitur',
    description:
      'Download invoice di HP makin aman & tampilan nota makin rapi. Lihat detail di What\'s New →',
    targetTab: 'whats_new',
  },
];

function getTodayLocalDateKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shouldShowDailyBackupReminder(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const lastShownDate = localStorage.getItem(BACKUP_REMINDER_LAST_SHOWN_KEY);
    return lastShownDate !== getTodayLocalDateKey();
  } catch {
    return false;
  }
}

function markBackupReminderShownToday(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BACKUP_REMINDER_LAST_SHOWN_KEY, getTodayLocalDateKey());
  } catch {
    // Ignore localStorage quota/access error for daily reminder marker
  }
}

function loadReadNotificationIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(HEADER_NOTIF_READ_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function saveReadNotificationIds(ids: string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(HEADER_NOTIF_READ_KEY, JSON.stringify(ids));
  } catch {
    // Ignore localStorage quota/access error for lightweight notification read state
  }
}

export default function App() {
  const [db, setDb] = useState<BillCastDatabase>(() => loadDatabase());
  const [shippingActions, setShippingActions] = useState<ShippingActionsMap>(() =>
    loadShippingActions()
  );
  const [whatsNew, setWhatsNew] = useState<WhatsNewSnapshot>(() => loadAndSyncWhatsNew());
  const [activeTab, setActiveTab] = useState<MenuTab>('dashboard');
  const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(() =>
    isStoreProfileComplete(db.pengaturan_toko)
  );
  const [showProfileUnlockedModal, setShowProfileUnlockedModal] = useState(false);
  const [showBackupReminderModal, setShowBackupReminderModal] = useState<boolean>(() =>
    shouldShowDailyBackupReminder()
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [storageUsage, setStorageUsage] = useState<LocalStorageUsage>(() =>
    getLocalStorageUsage()
  );
  const [readNotifIds, setReadNotifIds] = useState<string[]>(() => loadReadNotificationIds());
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const desktopNotifRef = useRef<HTMLDivElement>(null);
  const mobileNotifRef = useRef<HTMLDivElement>(null);
  const unreadWhatsNew = hasUnreadWhatsNew(whatsNew);
  const unreadNotifCount = HEADER_NOTIFICATIONS.filter(
    (n) => !readNotifIds.includes(n.id)
  ).length;

  const profileComplete = isStoreProfileComplete(db.pengaturan_toko);
  const currentTab: MenuTab = profileComplete ? activeTab : 'pengaturan';

  const [selectedSaleId, setSelectedSaleId] = useState<string>(() =>
    db.agenda_sale.length > 0 ? 'ALL' : ''
  );

  // Persist every state change immediately to localStorage and refresh usage meter
  useEffect(() => {
    saveDatabase(db);
    setStorageUsage(getLocalStorageUsage());
  }, [db]);

  // Keep user on store settings until mandatory store profile is filled
  useEffect(() => {
    if (!profileComplete && activeTab !== 'pengaturan') {
      setActiveTab('pengaturan');
    }
  }, [profileComplete, activeTab]);

  // Keep selectedSaleId valid when agenda_sale changes (defaulting to 'ALL')
  useEffect(() => {
    if (db.agenda_sale.length === 0) {
      if (selectedSaleId) setSelectedSaleId('');
      return;
    }
    if (selectedSaleId === 'ALL') return;
    if (!selectedSaleId || !db.agenda_sale.some((s) => s.id_sale === selectedSaleId)) {
      setSelectedSaleId('ALL');
    }
  }, [db.agenda_sale, selectedSaleId]);

  const addToast = (type: ToastMessage['type'], text: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  };

  const navigateTo = (tab: MenuTab) => {
    if (!profileComplete && tab !== 'pengaturan') {
      addToast(
        'error',
        'Lengkapi dan simpan Profil Toko & Template Invoice terlebih dahulu untuk membuka semua menu.'
      );
      setActiveTab('pengaturan');
      return;
    }
    if (tab === 'whats_new') {
      setWhatsNew((prev) => markWhatsNewAsSeen(prev));
    }
    setActiveTab(tab);
  };

  // Record today's local date once the daily backup reminder is eligible to show in the main app
  useEffect(() => {
    if (!showBackupReminderModal) return;
    if (!profileComplete && !welcomeDismissed) return;
    if (showProfileUnlockedModal) return;
    markBackupReminderShownToday();
  }, [showBackupReminderModal, profileComplete, welcomeDismissed, showProfileUnlockedModal]);

  const handleCloseBackupReminder = () => {
    markBackupReminderShownToday();
    setShowBackupReminderModal(false);
  };

  useEffect(() => {
    if (!showBackupReminderModal || showProfileUnlockedModal) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleCloseBackupReminder();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showBackupReminderModal, showProfileUnlockedModal]);

  useEffect(() => {
    if (!notifPopoverOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideDesktop = desktopNotifRef.current?.contains(target);
      const insideMobile = mobileNotifRef.current?.contains(target);
      if (!insideDesktop && !insideMobile) {
        setNotifPopoverOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotifPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [notifPopoverOpen]);

  const markNotificationRead = (notifId: string) => {
    setReadNotifIds((prev) => {
      if (prev.includes(notifId)) return prev;
      const next = [...prev, notifId];
      saveReadNotificationIds(next);
      return next;
    });
  };

  const handleMarkAllNotificationsRead = () => {
    const allIds = HEADER_NOTIFICATIONS.map((n) => n.id);
    setReadNotifIds(allIds);
    saveReadNotificationIds(allIds);
  };

  const handleOpenNotificationItem = (item: HeaderNotificationItem) => {
    markNotificationRead(item.id);
    setNotifPopoverOpen(false);
    setMobileMenuOpen(false);
    navigateTo(item.targetTab);
  };

  const renderNotificationPopover = () => (
    <div
      role="dialog"
      aria-label="Daftar notifikasi pembaruan"
      className="absolute right-0 top-full mt-2 z-50 w-80 sm:w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-900">Notifikasi</span>
          {unreadNotifCount > 0 && (
            <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700">
              {unreadNotifCount} belum dibaca
            </span>
          )}
        </div>
        {unreadNotifCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllNotificationsRead}
            className="text-[11px] font-semibold text-blue-700 hover:text-blue-800 hover:underline"
          >
            Tandai semua dibaca
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto p-1.5">
        {HEADER_NOTIFICATIONS.map((item) => {
          const isUnread = !readNotifIds.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleOpenNotificationItem(item)}
              className={`w-full rounded-lg p-3 text-left transition-colors ${
                isUnread
                  ? 'bg-blue-50/70 hover:bg-blue-100/70'
                  : 'bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isUnread && (
                    <span className="h-2 w-2 rounded-full bg-blue-600 shrink-0" aria-hidden="true" />
                  )}
                  <span className="text-xs font-bold text-slate-900 truncate">{item.title}</span>
                </div>
                {isUnread && (
                  <span className="rounded border border-blue-200 bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 shrink-0">
                    Baru
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.description}</p>
            </button>
          );
        })}
      </div>
    </div>
  );

  // Global counts for navigation indicators (buyer-oriented)
  const navCounts = useMemo(() => {
    const unpaidSessionKeys = new Set<string>();
    const parkedBuyerSet = new Set<string>();
    const shipmentTrackingMap = new Map<string, boolean>();

    db.transaksi.forEach((t) => {
      const normalizedIg = normalizeUsername(t.username_ig);
      if (t.status_kirim !== 'Batal' && t.status_bayar === 'Belum Bayar') {
        unpaidSessionKeys.add(`${t.id_sale}::${normalizedIg}`);
      }
      if (t.status_kirim === 'Parkir') {
        parkedBuyerSet.add(normalizedIg);
      }
      if (t.status_bayar === 'Lunas' && t.status_kirim === 'Kirim') {
        const shippedScope = (t.id_sale_dikirim || t.id_sale || '').trim() || t.id_sale;
        const shipKey = `${shippedScope}::${normalizedIg}`;
        const hasBoth = Boolean(t.ekspedisi?.trim() && t.resi?.trim());
        shipmentTrackingMap.set(shipKey, Boolean(shipmentTrackingMap.get(shipKey)) || hasBoth);
      }
    });

    let uninvoicedBuyers = 0;
    unpaidSessionKeys.forEach((key) => {
      const actionStatus = db.invoice_actions?.[key];
      if (!actionStatus?.text_copied && !actionStatus?.image_saved) {
        uninvoicedBuyers += 1;
      }
    });

    let pendingResiShipments = 0;
    shipmentTrackingMap.forEach((hasComplete) => {
      if (!hasComplete) pendingResiShipments += 1;
    });

    return {
      unpaidBuyers: unpaidSessionKeys.size,
      parkedBuyers: parkedBuyerSet.size,
      uninvoicedBuyers,
      pendingResiShipments,
    };
  }, [db.transaksi, db.invoice_actions]);

  // Business Actions
  const handleCreateSale = (namaSale: string, tanggal: string): string => {
    const id_sale = generateId('sale');
    setDb((prev) => ({
      ...prev,
      agenda_sale: [
        ...prev.agenda_sale,
        { id_sale, nama_sale: namaSale, tanggal, status_sale: 'Aktif' },
      ],
    }));
    return id_sale;
  };

  const handleToggleSaleStatus = (idSale: string) => {
    setDb((prev) => ({
      ...prev,
      agenda_sale: prev.agenda_sale.map((s) =>
        s.id_sale === idSale
          ? { ...s, status_sale: s.status_sale === 'Aktif' ? 'Selesai' : 'Aktif' }
          : s
      ),
    }));
  };

  const handleDeleteSale = (idSale: string) => {
    setDb((prev) => {
      const nextActions: Record<string, InvoiceActionStatus> = {};
      if (prev.invoice_actions) {
        for (const [key, val] of Object.entries(prev.invoice_actions)) {
          if (!key.startsWith(`${idSale}::`)) {
            nextActions[key] = val;
          }
        }
      }
      return {
        ...prev,
        agenda_sale: prev.agenda_sale.filter((s) => s.id_sale !== idSale),
        transaksi: prev.transaksi.filter((t) => t.id_sale !== idSale),
        invoice_actions: nextActions,
      };
    });
  };

  const clearInvoiceActionKey = (
    actions: Record<string, InvoiceActionStatus> | undefined,
    idSale: string,
    usernameIg: string
  ): Record<string, InvoiceActionStatus> => {
    const next = { ...(actions || {}) };
    delete next[`${idSale}::${normalizeUsername(usernameIg)}`];
    return next;
  };

  const handleAddTransaction = (trx: Omit<Transaksi, 'id_trx' | 'waktu_input'>) => {
    const newTrx: Transaksi = {
      ...trx,
      id_trx: generateId('trx'),
      waktu_input: new Date().toISOString(),
      username_ig: normalizeUsername(trx.username_ig),
      ekspedisi: (trx.ekspedisi || '').trim(),
      resi: (trx.resi || '').trim(),
    };
    setDb((prev) => ({
      ...prev,
      transaksi: [...prev.transaksi, newTrx],
      invoice_actions: clearInvoiceActionKey(
        prev.invoice_actions,
        newTrx.id_sale,
        newTrx.username_ig
      ),
    }));
  };

  const handleUpdateTransaction = (idTrx: string, patch: Partial<Transaksi>) => {
    const isTrackingOnlyUpdate =
      (patch.resi !== undefined || patch.ekspedisi !== undefined) &&
      patch.username_ig === undefined &&
      patch.nama_item === undefined &&
      patch.qty === undefined &&
      patch.harga_satuan === undefined &&
      patch.subtotal === undefined &&
      patch.id_sale === undefined;

    setDb((prev) => {
      let nextActions = prev.invoice_actions;
      const nextTransaksi = prev.transaksi.map((t) => {
        if (t.id_trx !== idTrx) return t;
        const merged = { ...t, ...patch };
        if (patch.username_ig !== undefined) {
          merged.username_ig = normalizeUsername(patch.username_ig);
        }
        if (patch.ekspedisi !== undefined) {
          merged.ekspedisi = patch.ekspedisi.trim();
        }
        if (patch.resi !== undefined) {
          merged.resi = patch.resi.trim();
        }
        merged.subtotal = merged.qty * merged.harga_satuan;
        if (!isTrackingOnlyUpdate) {
          nextActions = clearInvoiceActionKey(nextActions, t.id_sale, t.username_ig);
          nextActions = clearInvoiceActionKey(nextActions, merged.id_sale, merged.username_ig);
        }
        return merged;
      });
      return {
        ...prev,
        transaksi: nextTransaksi,
        invoice_actions: nextActions,
      };
    });
  };

  const handleUpdateShipmentTracking = (
    idTrxList: string[],
    ekspedisi: string,
    resi: string
  ) => {
    const cleanEkspedisi = ekspedisi.trim();
    const cleanResi = resi.trim().toUpperCase();
    // Simultaneous rule: either both filled or both cleared
    const isClear = !cleanEkspedisi && !cleanResi;
    if (!isClear && (!cleanEkspedisi || !cleanResi)) return;

    const targetIds = new Set(idTrxList);
    if (targetIds.size === 0) return;

    setDb((prev) => ({
      ...prev,
      transaksi: prev.transaksi.map((t) => {
        if (
          !targetIds.has(t.id_trx) ||
          t.status_bayar !== 'Lunas' ||
          t.status_kirim !== 'Kirim'
        ) {
          return t;
        }
        if (isClear) {
          return {
            ...t,
            ekspedisi: t.is_cod ? 'COD' : '',
            resi: '',
          };
        }
        const nextIsCod = cleanEkspedisi.toUpperCase() === 'COD';
        const nextTrx: Transaksi = {
          ...t,
          ekspedisi: cleanEkspedisi,
          resi: cleanResi,
        };
        if (nextIsCod) {
          nextTrx.is_cod = true;
        } else {
          delete nextTrx.is_cod;
        }
        return nextTrx;
      }),
    }));
  };

  const handleApplyBatchResi = (
    defaultScopeId: string,
    assignments: SmartResiAssignment[]
  ) => {
    const scopedMap = new Map<string, { ekspedisi: string; resi: string }>();
    const fallbackByUser = new Map<string, { ekspedisi: string; resi: string }>();

    assignments.forEach((a) => {
      const pk = normalizeUsername(a.usernameIg);
      const cleanEkspedisi = a.ekspedisi.trim();
      const cleanResi = a.resi.trim().toUpperCase();
      if (!pk || !cleanEkspedisi || !cleanResi) return;

      const scope = a.idSale || (defaultScopeId !== 'ALL' ? defaultScopeId : '');
      if (scope) {
        scopedMap.set(`${scope}::${pk}`, { ekspedisi: cleanEkspedisi, resi: cleanResi });
      } else {
        fallbackByUser.set(pk, { ekspedisi: cleanEkspedisi, resi: cleanResi });
      }
    });

    if (scopedMap.size === 0 && fallbackByUser.size === 0) return;

    setDb((prev) => ({
      ...prev,
      transaksi: prev.transaksi.map((t) => {
        if (t.status_bayar !== 'Lunas' || t.status_kirim !== 'Kirim') {
          return t;
        }
        const shippedScope = (t.id_sale_dikirim || t.id_sale || '').trim() || t.id_sale;
        const match =
          scopedMap.get(`${shippedScope}::${t.username_ig}`) ||
          fallbackByUser.get(t.username_ig);
        if (!match) return t;
        return {
          ...t,
          ekspedisi: match.ekspedisi,
          resi: match.resi,
        };
      }),
    }));
  };

  const handleDeleteTransaction = (idTrx: string) => {
    setDb((prev) => {
      const target = prev.transaksi.find((t) => t.id_trx === idTrx);
      return {
        ...prev,
        transaksi: prev.transaksi.filter((t) => t.id_trx !== idTrx),
        invoice_actions: target
          ? clearInvoiceActionKey(prev.invoice_actions, target.id_sale, target.username_ig)
          : prev.invoice_actions,
      };
    });
  };

  const handleSaveSessionShipping = (idSale: string, usernameIg: string, amount: number) => {
    setDb((prev) => ({
      ...prev,
      transaksi: applySessionShipping(prev.transaksi, idSale, usernameIg, amount),
    }));
  };

  const handleSetSessionCod = (idSale: string, usernameIg: string, isCod: boolean) => {
    const pk = normalizeUsername(usernameIg);
    setDb((prev) => {
      const baseTransaksi = isCod
        ? applySessionShipping(prev.transaksi, idSale, pk, 0)
        : prev.transaksi;
      return {
        ...prev,
        transaksi: baseTransaksi.map((t) => {
          if (
            t.id_sale === idSale &&
            t.username_ig === pk &&
            t.status_kirim !== 'Batal' &&
            t.status_bayar === 'Belum Bayar'
          ) {
            if (isCod) {
              return { ...t, is_cod: true };
            }
            const next = { ...t };
            delete next.is_cod;
            return next;
          }
          return t;
        }),
      };
    });
  };

  const handleMarkShippingAction = (
    groupKey: string,
    action: 'resi' | 'chat',
    ekspedisi: string,
    resi: string
  ) => {
    setShippingActions((prev) => markShippingActionInMap(prev, groupKey, action, ekspedisi, resi));
    setStorageUsage(getLocalStorageUsage());
  };

  const handleClearShippingAction = (groupKey: string) => {
    setShippingActions((prev) => clearShippingActionForKey(prev, groupKey));
    setStorageUsage(getLocalStorageUsage());
  };

  const handleMarkInvoiceAction = (
    idSale: string,
    usernameIg: string,
    action: 'text' | 'image'
  ) => {
    const pk = normalizeUsername(usernameIg);
    if (!idSale || !pk) return;
    const key = `${idSale}::${pk}`;
    setDb((prev) => {
      const existing = prev.invoice_actions?.[key] || {
        text_copied: false,
        image_saved: false,
      };
      return {
        ...prev,
        invoice_actions: {
          ...(prev.invoice_actions || {}),
          [key]: {
            text_copied: existing.text_copied || action === 'text',
            image_saved: existing.image_saved || action === 'image',
          },
        },
      };
    });
  };

  const handleUpsertBuyer = (buyer: DatabaseBuyer) => {
    const pk = normalizeUsername(buyer.username_ig);
    if (!pk) return;
    const normalizedBuyer: DatabaseBuyer = {
      ...buyer,
      username_ig: pk,
      alasan_blokir: buyer.status_buyer === 'Blokir' ? (buyer.alasan_blokir || '').trim() : '',
    };
    setDb((prev) => {
      const exists = prev.database_buyer.some((b) => b.username_ig === pk);
      return {
        ...prev,
        database_buyer: exists
          ? prev.database_buyer.map((b) => (b.username_ig === pk ? normalizedBuyer : b))
          : [...prev.database_buyer, normalizedBuyer],
      };
    });
  };

  const handleDeleteBuyer = (usernameIg: string) => {
    const pk = normalizeUsername(usernameIg);
    setDb((prev) => ({
      ...prev,
      database_buyer: prev.database_buyer.filter((b) => b.username_ig !== pk),
    }));
  };

  const handleVerifyParkir = (idSale: string, usernameIg: string, ongkirSesiIni: number) => {
    const pk = normalizeUsername(usernameIg);
    const cleanOngkir = Math.max(0, Math.round(ongkirSesiIni));

    setDb((prev) => {
      const withShipping = applySessionShipping(prev.transaksi, idSale, pk, cleanOngkir);
      const nextTransaksi = withShipping.map((t) => {
        if (
          t.id_sale === idSale &&
          t.username_ig === pk &&
          t.status_kirim !== 'Batal' &&
          t.status_bayar === 'Belum Bayar'
        ) {
          return {
            ...t,
            status_bayar: 'Lunas' as const,
            status_kirim: 'Parkir' as const,
            id_sale_dikirim: null,
          };
        }
        return t;
      });

      const existingBuyer = prev.database_buyer.find((b) => b.username_ig === pk);
      const nextBuyers = existingBuyer
        ? prev.database_buyer.map((b) =>
            b.username_ig === pk
              ? { ...b, saldo_ongkir_parkir: (b.saldo_ongkir_parkir || 0) + cleanOngkir }
              : b
          )
        : [
            ...prev.database_buyer,
            {
              username_ig: pk,
              nama_penerima: '',
              no_wa: '',
              alamat_lengkap: '',
              kecamatan_kota: '',
              kode_pos: '',
              saldo_ongkir_parkir: cleanOngkir,
              status_buyer: 'Aktif' as const,
            },
          ];

      return {
        ...prev,
        transaksi: nextTransaksi,
        database_buyer: nextBuyers,
        invoice_actions: clearInvoiceActionKey(prev.invoice_actions, idSale, pk),
      };
    });
  };

  const handleVerifyKirim = (
    idSale: string,
    usernameIg: string,
    ongkirSesiIni: number,
    mergeOldParked: boolean
  ) => {
    const pk = normalizeUsername(usernameIg);
    const cleanOngkir = Math.max(0, Math.round(ongkirSesiIni));

    setDb((prev) => {
      const withShipping = applySessionShipping(prev.transaksi, idSale, pk, cleanOngkir);
      const sessionIsCod = withShipping.some(
        (t) =>
          t.id_sale === idSale &&
          t.username_ig === pk &&
          t.status_kirim !== 'Batal' &&
          t.status_bayar === 'Belum Bayar' &&
          Boolean(t.is_cod)
      );
      const nextTransaksi = withShipping.map((t) => {
        const isCurrentUnpaid =
          t.id_sale === idSale &&
          t.username_ig === pk &&
          t.status_kirim !== 'Batal' &&
          t.status_bayar === 'Belum Bayar';

        const isOldParked =
          mergeOldParked && t.username_ig === pk && t.status_kirim === 'Parkir';

        if (isCurrentUnpaid || isOldParked) {
          const itemIsCod = Boolean(t.is_cod) || sessionIsCod;
          return {
            ...t,
            status_bayar: 'Lunas' as const,
            status_kirim: 'Kirim' as const,
            id_sale_dikirim: idSale,
            ...(itemIsCod
              ? {
                  is_cod: true,
                  ekspedisi: t.ekspedisi?.trim() || 'COD',
                }
              : {}),
          };
        }
        return t;
      });

      const nextBuyers = mergeOldParked
        ? prev.database_buyer.map((b) =>
            b.username_ig === pk ? { ...b, saldo_ongkir_parkir: 0 } : b
          )
        : prev.database_buyer;

      return {
        ...prev,
        transaksi: nextTransaksi,
        database_buyer: nextBuyers,
        invoice_actions: clearInvoiceActionKey(prev.invoice_actions, idSale, pk),
      };
    });
  };

  const handleShipParkedBuyer = (usernameIg: string) => {
    const pk = normalizeUsername(usernameIg);
    setDb((prev) => {
      const parkedHasCod = prev.transaksi.some(
        (t) => t.username_ig === pk && t.status_kirim === 'Parkir' && Boolean(t.is_cod)
      );
      return {
        ...prev,
        transaksi: prev.transaksi.map((t) =>
          t.username_ig === pk && t.status_kirim === 'Parkir'
            ? {
                ...t,
                status_bayar: 'Lunas',
                status_kirim: 'Kirim',
                id_sale_dikirim: 'KIRIM_LANGSUNG',
                ...(parkedHasCod || t.is_cod
                  ? {
                      is_cod: true,
                      ekspedisi: t.ekspedisi?.trim() || 'COD',
                    }
                  : {}),
              }
            : t
        ),
        database_buyer: prev.database_buyer.map((b) =>
          b.username_ig === pk ? { ...b, saldo_ongkir_parkir: 0 } : b
        ),
      };
    });
  };

  const handleVerifyBatal = (idSale: string, usernameIg: string, alasanBlokir?: string) => {
    const pk = normalizeUsername(usernameIg);
    setDb((prev) => {
      const cancelledItems: Transaksi[] = [];
      const nextTransaksi = prev.transaksi.map((t) => {
        if (
          t.id_sale === idSale &&
          t.username_ig === pk &&
          t.status_kirim !== 'Batal' &&
          t.status_bayar === 'Belum Bayar'
        ) {
          cancelledItems.push(t);
          return {
            ...t,
            status_bayar: 'Belum Bayar' as const,
            status_kirim: 'Batal' as const,
            ongkir_dibayar_sesi: 0,
            id_sale_dikirim: null,
          };
        }
        return t;
      });

      const saleName =
        prev.agenda_sale.find((s) => s.id_sale === idSale)?.nama_sale || idSale;
      const itemSummary = cancelledItems
        .map((i) => `${i.nama_item}${i.qty > 1 ? ` (${i.qty}x)` : ''}`)
        .join(', ');
      const totalTagihan = cancelledItems.reduce((sum, i) => sum + i.subtotal, 0);
      const autoReason = `Batal / tidak bayar pesanan di ${saleName}${
        itemSummary ? ` (${itemSummary} · ${formatRupiah(totalTagihan)})` : ''
      }.`;
      const finalReason = (alasanBlokir || '').trim() || autoReason;

      const existingBuyer = prev.database_buyer.find((b) => b.username_ig === pk);
      const nextBuyers = existingBuyer
        ? prev.database_buyer.map((b) =>
            b.username_ig === pk
              ? { ...b, status_buyer: 'Blokir' as const, alasan_blokir: finalReason }
              : b
          )
        : [
            ...prev.database_buyer,
            {
              username_ig: pk,
              nama_penerima: '',
              no_wa: '',
              alamat_lengkap: '',
              kecamatan_kota: '',
              kode_pos: '',
              saldo_ongkir_parkir: 0,
              status_buyer: 'Blokir' as const,
              alasan_blokir: finalReason,
            },
          ];

      return {
        ...prev,
        transaksi: nextTransaksi,
        database_buyer: nextBuyers,
        invoice_actions: clearInvoiceActionKey(prev.invoice_actions, idSale, pk),
      };
    });
  };

  const handleToggleBuyerStatus = (
    usernameIg: string,
    status: StatusBuyer,
    alasanBlokir?: string
  ) => {
    const pk = normalizeUsername(usernameIg);
    setDb((prev) => ({
      ...prev,
      database_buyer: prev.database_buyer.map((b) =>
        b.username_ig === pk
          ? {
              ...b,
              status_buyer: status,
              alasan_blokir: status === 'Blokir' ? (alasanBlokir || '').trim() : '',
            }
          : b
      ),
    }));
  };

  const handleUpdateToko = (toko: PengaturanToko) => {
    const wasComplete = isStoreProfileComplete(db.pengaturan_toko);
    const nowComplete = isStoreProfileComplete(toko);
    setDb((prev) => ({ ...prev, pengaturan_toko: toko }));
    if (!wasComplete && nowComplete) {
      setShowProfileUnlockedModal(true);
    }
  };

  const handleImportDatabase = (incoming: BillCastDatabase, mode: 'overwrite' | 'merge') => {
    if (mode === 'overwrite') {
      const nextDb: BillCastDatabase = { ...incoming, is_demo_data: false };
      setDb(nextDb);
      setShippingActions(clearAllShippingActions());
      setSelectedSaleId(nextDb.agenda_sale.length > 0 ? 'ALL' : '');
    } else {
      setDb((prev) => mergeDatabases(prev, incoming));
    }
  };

  const handleRestoreFromWelcome = (restoredDb: BillCastDatabase) => {
    handleImportDatabase(restoredDb, 'overwrite');
    setWelcomeDismissed(true);
    if (isStoreProfileComplete(restoredDb.pengaturan_toko)) {
      setActiveTab('dashboard');
      addToast(
        'success',
        `Selamat datang kembali, ${restoredDb.pengaturan_toko.nama_toko}! Seluruh data backup berhasil dipulihkan.`
      );
    } else {
      setActiveTab('pengaturan');
      addToast(
        'info',
        'Data backup berhasil dipulihkan! Lengkapi kolom wajib profil toko yang tersisa untuk membuka semua menu.'
      );
    }
  };

  if (!profileComplete && !welcomeDismissed) {
    return (
      <WelcomeOnboarding
        onStart={() => {
          setWelcomeDismissed(true);
          setActiveTab('pengaturan');
        }}
        onRestoreBackup={handleRestoreFromWelcome}
      />
    );
  }

  const currentNavMeta = ALL_NAV_ITEMS.find((n) => n.id === currentTab) || NAV_ITEMS[0];

  const storageMbText = storageUsage.usedMb.toLocaleString('id-ID', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  const storagePctText = storageUsage.percent.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const storageTone =
    storageUsage.percent >= 85
      ? {
          text: 'text-rose-700',
          bar: 'bg-rose-600',
          box: 'border-rose-200 bg-rose-50 text-rose-800',
        }
      : storageUsage.percent >= 65
      ? {
          text: 'text-amber-700',
          bar: 'bg-amber-500',
          box: 'border-amber-200 bg-amber-50 text-amber-800',
        }
      : {
          text: 'text-slate-600',
          bar: 'bg-emerald-600',
          box: 'border-slate-200 bg-slate-50 text-slate-700',
        };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-100 px-4">
          {db.pengaturan_toko.logo_data_url ? (
            <img
              src={db.pengaturan_toko.logo_data_url}
              alt={db.pengaturan_toko.nama_toko}
              className="h-8 w-8 rounded-lg border border-slate-200 object-cover shrink-0"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white shrink-0">
              BC
            </div>
          )}
          <div className="min-w-0 flex items-center gap-1.5">
            <span className="block truncate text-base font-extrabold tracking-tight text-slate-900">
              BillCast
            </span>
            <button
              type="button"
              onClick={() => navigateTo('whats_new')}
              title={`BillCast ${APP_VERSION_LABEL} (Skema Data v${CURRENT_SCHEMA_VERSION}) — Klik untuk lihat What's New`}
              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600 hover:bg-blue-50 hover:text-blue-700 transition-colors"
            >
              {APP_VERSION_LABEL}
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5" aria-label="Menu Utama">
          <div className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              const isLocked = !profileComplete && item.id !== 'pengaturan';
              const badgeCount =
                item.id === 'invoice'
                  ? navCounts.uninvoicedBuyers
                  : item.id === 'verifikasi'
                  ? navCounts.unpaidBuyers
                  : item.id === 'pengiriman'
                  ? navCounts.pendingResiShipments
                  : item.id === 'parkir_buyer'
                  ? navCounts.parkedBuyers
                  : 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-disabled={isLocked}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                    isLocked
                      ? 'text-slate-400 bg-slate-50/50 cursor-not-allowed'
                      : isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isLocked ? 'text-slate-300' : isActive ? 'text-blue-700' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {isLocked ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  ) : (
                    badgeCount > 0 && (
                      <span
                        className={`font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                          isActive ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-1">
            <p className="px-3 pb-1 text-[10px] font-bold tracking-wider uppercase text-slate-400">
              Panduan &amp; Informasi
            </p>
            {INFO_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              const isLocked = !profileComplete;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-disabled={isLocked}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    isLocked
                      ? 'text-slate-400 bg-slate-50/50 cursor-not-allowed'
                      : isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isLocked ? 'text-slate-300' : isActive ? 'text-blue-700' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {isLocked ? (
                    <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                  ) : (
                    item.id === 'whats_new' &&
                    unreadWhatsNew && (
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                        Baru
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-slate-100 p-4 space-y-2.5">
          <div>
            <p className="truncate text-xs font-semibold text-slate-800">
              {db.pengaturan_toko.nama_toko || 'Profil Toko Belum Diisi'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Penyimpanan Lokal Browser</p>
          </div>

          <button
            type="button"
            onClick={() => navigateTo('pengaturan')}
            title="Klik untuk buka Pengaturan & Backup JSON"
            className={`w-full rounded-lg border p-2.5 text-left transition-colors hover:opacity-90 ${storageTone.box}`}
          >
            <div className="flex items-center justify-between gap-1.5 font-mono text-[11px] font-semibold tabular-nums">
              <span className="inline-flex items-center gap-1 truncate">
                <HardDrive className="h-3 w-3 shrink-0" />
                localStorage : {storageMbText} MB
              </span>
              <span className="shrink-0 font-bold">{storagePctText}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/80 border border-slate-200/70">
              <div
                className={`h-full transition-all duration-300 ${storageTone.bar}`}
                style={{ width: `${Math.max(2, Math.min(100, storageUsage.percent))}%` }}
              />
            </div>
            <p className="mt-1 text-[10px] text-slate-500">
              Kapasitas terpakai dari batas ~{storageUsage.quotaMb} MB
            </p>
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header + Always-Visible Storage Bar */}
      <div className="sticky top-0 z-30 bg-white lg:hidden">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <span className="inline-flex items-center gap-1.5 text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            BillCast
            <button
              type="button"
              onClick={() => navigateTo('whats_new')}
              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600"
              title={`BillCast ${APP_VERSION_LABEL} — Lihat What's New`}
            >
              {APP_VERSION_LABEL}
            </button>
          </span>
          <span className="text-xs font-semibold text-slate-500 truncate px-2">
            {currentNavMeta.label}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <div ref={mobileNotifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifPopoverOpen((v) => !v)}
                aria-label="Buka notifikasi pembaruan"
                aria-expanded={notifPopoverOpen}
                className="relative rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifCount > 0 && (
                  <span
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-600 ring-2 ring-white"
                    aria-hidden="true"
                  />
                )}
              </button>
              {notifPopoverOpen && renderNotificationPopover()}
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
              aria-label="Buka menu navigasi"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <button
          type="button"
          onClick={() => navigateTo('pengaturan')}
          className="flex w-full items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/95 px-4 py-1.5 text-[11px] font-mono tabular-nums"
        >
          <span className={`inline-flex items-center gap-1.5 font-semibold ${storageTone.text}`}>
            <HardDrive className="h-3 w-3 shrink-0" />
            localStorage : {storageMbText} MB
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="w-16 h-1.5 overflow-hidden rounded-full bg-slate-200">
              <span
                className={`block h-full ${storageTone.bar}`}
                style={{ width: `${Math.max(2, Math.min(100, storageUsage.percent))}%` }}
              />
            </span>
            <span className={`font-bold ${storageTone.text}`}>{storagePctText}%</span>
          </span>
        </button>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-x-0 top-[84px] z-40 max-h-[75vh] overflow-y-auto border-b border-slate-200 bg-white p-3 shadow-lg lg:hidden space-y-3">
          <nav className="grid grid-cols-2 gap-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              const isLocked = !profileComplete && item.id !== 'pengaturan';
              const badgeCount =
                item.id === 'invoice'
                  ? navCounts.uninvoicedBuyers
                  : item.id === 'verifikasi'
                  ? navCounts.unpaidBuyers
                  : item.id === 'pengiriman'
                  ? navCounts.pendingResiShipments
                  : item.id === 'parkir_buyer'
                  ? navCounts.parkedBuyers
                  : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTo(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-disabled={isLocked}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors ${
                    isLocked
                      ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                      : isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {isLocked ? (
                    <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                  ) : (
                    badgeCount > 0 && (
                      <span
                        className={`font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                          isActive ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-100 pt-2.5">
            <p className="px-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Panduan &amp; Informasi
            </p>
            <nav className="grid grid-cols-2 gap-2">
              {INFO_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                const isLocked = !profileComplete;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigateTo(item.id);
                      setMobileMenuOpen(false);
                    }}
                    aria-disabled={isLocked}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      isLocked
                        ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                        : isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {isLocked ? (
                      <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                    ) : (
                      item.id === 'whats_new' &&
                      unreadWhatsNew && (
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                          Baru
                        </span>
                      )
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0 overflow-x-hidden">
        {/* Desktop Top Bar */}
        <div className="hidden lg:flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 lg:px-6">
          <h1 className="text-base font-bold text-slate-900 whitespace-nowrap shrink-0">
            {currentNavMeta.label}
          </h1>

          <div className="flex items-center gap-3 text-xs font-medium text-slate-500 min-w-0">
            <span className="truncate max-w-[180px] xl:max-w-[240px]">
              {db.pengaturan_toko.nama_toko || 'Profil Toko Belum Diisi'}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              onClick={() => navigateTo('pengaturan')}
              title="Status kapasitas penyimpanan lokal browser (~5 MB). Klik untuk Backup JSON."
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors hover:opacity-90 whitespace-nowrap ${storageTone.box}`}
            >
              <HardDrive className="h-3.5 w-3.5 shrink-0" />
              <span>
                localStorage : {storageMbText} MB ({storagePctText}%)
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div ref={desktopNotifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifPopoverOpen((v) => !v)}
                aria-label="Buka notifikasi pembaruan"
                aria-expanded={notifPopoverOpen}
                title={
                  unreadNotifCount > 0
                    ? `${unreadNotifCount} notifikasi pembaruan belum dibaca`
                    : 'Notifikasi pembaruan'
                }
                className={`relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  notifPopoverOpen
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Bell className="h-4 w-4" />
                {unreadNotifCount > 0 && (
                  <span
                    className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white ring-2 ring-white"
                    aria-hidden="true"
                  >
                    {unreadNotifCount}
                  </span>
                )}
              </button>
              {notifPopoverOpen && renderNotificationPopover()}
            </div>

            <button
              type="button"
              onClick={() => navigateTo('rekap')}
              aria-disabled={!profileComplete}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                profileComplete
                  ? 'bg-blue-700 text-white hover:bg-blue-800'
                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }`}
            >
              {!profileComplete && <Lock className="h-3.5 w-3.5" />}
              + Catat Sale Cepat
            </button>
          </div>
        </div>

        <main className="flex-1 min-w-0 p-3.5 sm:p-5 lg:p-6 max-w-[1400px] w-full mx-auto pb-20 lg:pb-8">
          {currentTab === 'dashboard' && (
            <DashboardView
              db={db}
              selectedSaleId={selectedSaleId}
              onSelectSaleId={setSelectedSaleId}
              onNavigate={navigateTo}
            />
          )}

          {currentTab === 'rekap' && (
            <RekapSaleView
              db={db}
              selectedSaleId={selectedSaleId}
              shippingActions={shippingActions}
              onSelectSaleId={setSelectedSaleId}
              onCreateSale={handleCreateSale}
              onToggleSaleStatus={handleToggleSaleStatus}
              onDeleteSale={handleDeleteSale}
              onAddTransaction={handleAddTransaction}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onUpsertBuyer={handleUpsertBuyer}
              onOpenVerifikasi={() => navigateTo('verifikasi')}
              onOpenPengiriman={() => navigateTo('pengiriman')}
              onToast={addToast}
            />
          )}

          {currentTab === 'invoice' && (
            <AutoInvoiceView
              db={db}
              selectedSaleId={selectedSaleId}
              onSelectSaleId={setSelectedSaleId}
              onSaveSessionShipping={handleSaveSessionShipping}
              onSetSessionCod={handleSetSessionCod}
              onUpsertBuyer={handleUpsertBuyer}
              onMarkInvoiceAction={handleMarkInvoiceAction}
              onToast={addToast}
            />
          )}

          {currentTab === 'verifikasi' && (
            <VerifikasiBayarView
              db={db}
              selectedSaleId={selectedSaleId}
              onSelectSaleId={setSelectedSaleId}
              onVerifyParkir={handleVerifyParkir}
              onVerifyKirim={handleVerifyKirim}
              onVerifyBatal={handleVerifyBatal}
              onToast={addToast}
            />
          )}

          {currentTab === 'pengiriman' && (
            <PengirimanResiView
              db={db}
              selectedSaleId={selectedSaleId}
              shippingActions={shippingActions}
              onSelectSaleId={setSelectedSaleId}
              onOpenRekapSale={(saleId) => {
                setSelectedSaleId(saleId);
                navigateTo('rekap');
              }}
              onUpdateShipmentTracking={handleUpdateShipmentTracking}
              onApplyBatchResi={handleApplyBatchResi}
              onMarkShippingAction={handleMarkShippingAction}
              onClearShippingAction={handleClearShippingAction}
              onToast={addToast}
            />
          )}

          {currentTab === 'parkir_buyer' && (
            <ParkirBuyerView
              db={db}
              onShipParkedBuyer={handleShipParkedBuyer}
              onUpsertBuyer={handleUpsertBuyer}
              onDeleteBuyer={handleDeleteBuyer}
              onToggleBuyerStatus={handleToggleBuyerStatus}
              onToast={addToast}
            />
          )}

          {currentTab === 'pengaturan' && (
            <PengaturanView
              db={db}
              onUpdateToko={handleUpdateToko}
              onImportDatabase={handleImportDatabase}
              onDeleteSale={handleDeleteSale}
              onToast={addToast}
            />
          )}

          {currentTab === 'whats_new' && (
            <WhatsNewView snapshot={whatsNew} onNavigate={navigateTo} />
          )}

          {currentTab === 'tutorial' && <TutorialView onNavigate={navigateTo} />}

          {currentTab === 'about' && <AboutView />}

          {(currentTab === 'privacy' || currentTab === 'terms') && (
            <LegalView
              mode={currentTab}
              onSwitchMode={(nextMode) => navigateTo(nextMode)}
            />
          )}
        </main>

        {/* Website Standard Footer */}
        <footer className="border-t border-slate-200 bg-white/80 px-4 py-3.5 pb-20 sm:px-5 lg:px-6 lg:pb-3.5">
          <div className="max-w-[1400px] mx-auto flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                <span className="font-semibold text-slate-700">BillCast {APP_VERSION_LABEL}</span> · Dibuat dengan AI oleh{' '}
                <button
                  type="button"
                  onClick={() => navigateTo('about')}
                  className="font-semibold text-slate-800 hover:text-blue-700 hover:underline"
                >
                  Om Hobbang
                </button>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <a
                href="mailto:omhobbang@gmail.com"
                className="font-mono text-blue-700 hover:underline"
              >
                omhobbang@gmail.com
              </a>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <a
                href="https://www.instagram.com/om_hobbang/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-pink-700 hover:underline"
              >
                IG @om_hobbang
              </a>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <a
                href="https://www.tiktok.com/@bang_hobbang"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-slate-800 hover:underline"
              >
                TikTok @bang_hobbang
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => navigateTo('whats_new')}
                className="hover:text-slate-900 hover:underline"
              >
                What&apos;s New
              </button>
              <button
                type="button"
                onClick={() => navigateTo('tutorial')}
                className="hover:text-slate-900 hover:underline"
              >
                Tutorial
              </button>
              <button
                type="button"
                onClick={() => navigateTo('about')}
                className="hover:text-slate-900 hover:underline"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => navigateTo('privacy')}
                className="hover:text-slate-900 hover:underline"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => navigateTo('terms')}
                className="hover:text-slate-900 hover:underline"
              >
                Terms &amp; Conditions
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Quick Tabs (compact height <= 56px, well under 15% mobile height) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 flex h-14 items-center justify-around border-t border-slate-200 bg-white px-1 lg:hidden"
        aria-label="Navigasi Cepat"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          const isLocked = !profileComplete;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                navigateTo(item.id);
                setMobileMenuOpen(false);
              }}
              aria-disabled={isLocked}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold ${
                isLocked
                  ? 'text-slate-300 cursor-not-allowed'
                  : isActive
                  ? 'text-blue-700'
                  : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Stack (Top-Center, non-blocking) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-4 left-1/2 z-[60] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4 sm:top-5"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-none flex max-w-full items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold shadow-lg ${
              t.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : t.type === 'info'
                ? 'border-slate-200 bg-slate-900 text-white'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{t.text}</span>
          </div>
        ))}
      </div>

      {/* Celebratory Store Profile Unlocked Modal */}
      {showProfileUnlockedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-unlocked-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-emerald-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="profile-unlocked-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Profil Toko Tersimpan! Semua Menu Terbuka
                </h3>
                <p className="text-xs font-semibold text-emerald-700">
                  {db.pengaturan_toko.nama_toko} siap berjualan di BillCast
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 space-y-2">
              <p>
                Selamat! Profil toko dan template invoice Anda sudah lengkap. Sekarang Anda sudah
                bisa mengakses seluruh menu BillCast — mulai dari Dashboard Sale, Rekap Sale,
                Auto-Invoice, Verifikasi Bayar, Pengiriman &amp; Resi, hingga Parkir &amp; Buyer.
              </p>
              <p className="font-medium text-slate-800">
                Semoga dagangan diecast-nya laris manis, live sale-nya ramai, dan rekapannya selalu
                rapi tanpa drama!
              </p>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowProfileUnlockedModal(false);
                  setActiveTab('dashboard');
                }}
                className="w-full sm:w-auto rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 transition-colors"
              >
                Masuk ke Dashboard &amp; Mulai Kelola Sale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Backup Reminder Info Card Modal */}
      {showBackupReminderModal && !showProfileUnlockedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3.5 sm:p-4 backdrop-blur-[1px] overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="backup-reminder-title"
        >
          <div className="w-full max-w-md min-w-0 max-h-[90vh] overflow-y-auto rounded-2xl border border-amber-200 bg-white p-4 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 w-full max-w-full min-w-0">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
                  <HardDrive className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <h3
                    id="backup-reminder-title"
                    className="text-sm sm:text-base font-extrabold text-slate-900 break-words"
                  >
                    Pengingat Backup Data Harian
                  </h3>
                  <p className="text-[11px] sm:text-xs font-semibold text-amber-800 break-words">
                    Data tersimpan lokal di browser perangkat ini
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseBackupReminder}
                aria-label="Tutup pengingat backup data"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="w-full max-w-full min-w-0 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 sm:p-4 text-xs leading-relaxed text-slate-700 space-y-2">
              <p className="break-words">
                Jangan lupa untuk rutin melakukan <strong>backup data</strong> (ekspor file{' '}
                <span className="font-mono font-semibold text-slate-900">.json</span> atau Excel)
                melalui menu <strong>Pengaturan &amp; Backup</strong>.
              </p>
              <p className="break-words text-slate-600">
                Seluruh data rekap sale, transaksi, barang parkir, dan database buyer disimpan secara
                lokal di browser/perangkat Anda, sehingga cadangan rutin menjaga data tetap aman
                jika cache browser terhapus atau saat berpindah perangkat.
              </p>
            </div>

            <div className="flex w-full max-w-full min-w-0 justify-end pt-0.5">
              <button
                type="button"
                onClick={handleCloseBackupReminder}
                className="w-full sm:w-auto max-w-full rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition-colors min-h-[40px]"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
