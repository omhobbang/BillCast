import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  Package,
  Truck,
  XCircle,
} from 'lucide-react';
import { StatusBayar, StatusBuyer, StatusKirim, StatusSale } from '../types';

export function BayarBadge({
  status,
  compact = false,
}: {
  status: StatusBayar;
  compact?: boolean;
}) {
  const sizeClass = compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs';
  if (status === 'Lunas') {
    return (
      <span
        className={`inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 ${sizeClass} font-semibold text-emerald-700 leading-tight whitespace-normal text-left`}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">Lunas</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 ${sizeClass} font-semibold text-rose-700 leading-tight whitespace-normal text-left`}
    >
      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">Belum Bayar</span>
    </span>
  );
}

export function KirimBadge({
  status,
  compact = false,
}: {
  status: StatusKirim;
  compact?: boolean;
}) {
  const sizeClass = compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs';
  switch (status) {
    case 'Parkir':
      return (
        <span
          className={`inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 ${sizeClass} font-semibold text-amber-800 leading-tight whitespace-normal text-left`}
        >
          <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">Parkir</span>
        </span>
      );
    case 'Kirim':
      return (
        <span
          className={`inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 ${sizeClass} font-semibold text-blue-700 leading-tight whitespace-normal text-left`}
        >
          <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">Kirim</span>
        </span>
      );
    case 'Batal':
      return (
        <span
          className={`inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-rose-200/70 bg-rose-50/60 ${sizeClass} font-medium text-rose-500 line-through leading-tight whitespace-normal text-left`}
        >
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">Batal</span>
        </span>
      );
    default:
      return (
        <span
          className={`inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-100 ${sizeClass} font-medium text-slate-600 leading-tight whitespace-normal text-left`}
        >
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">Menunggu Verifikasi</span>
        </span>
      );
  }
}

export function SaleStatusBadge({ status }: { status: StatusSale }) {
  if (status === 'Aktif') {
    return (
      <span className="inline-flex max-w-full items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
        Aktif
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-full items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
      Selesai
    </span>
  );
}

export function BuyerStatusBadge({ status }: { status: StatusBuyer }) {
  if (status === 'Blokir') {
    return (
      <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800 leading-tight whitespace-normal">
        <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">Diblokir</span>
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 leading-tight whitespace-normal">
      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">Aktif</span>
    </span>
  );
}
