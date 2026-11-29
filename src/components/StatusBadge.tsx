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

export function BayarBadge({ status }: { status: StatusBayar }) {
  if (status === 'Lunas') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Lunas
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 whitespace-nowrap shrink-0">
      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
      Belum Bayar
    </span>
  );
}

export function KirimBadge({ status }: { status: StatusKirim }) {
  switch (status) {
    case 'Parkir':
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap shrink-0">
          <Package className="h-3.5 w-3.5" aria-hidden="true" />
          Parkir
        </span>
      );
    case 'Kirim':
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
          <Truck className="h-3.5 w-3.5" aria-hidden="true" />
          Kirim
        </span>
      );
    case 'Batal':
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-rose-200/70 bg-rose-50/60 px-2 py-0.5 text-xs font-medium text-rose-500 line-through whitespace-nowrap shrink-0">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Batal
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Menunggu Verifikasi
        </span>
      );
  }
}

export function SaleStatusBadge({ status }: { status: StatusSale }) {
  if (status === 'Aktif') {
    return (
      <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
        Aktif
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
      Selesai
    </span>
  );
}

export function BuyerStatusBadge({ status }: { status: StatusBuyer }) {
  if (status === 'Blokir') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800 whitespace-nowrap shrink-0">
        <Ban className="h-3 w-3" aria-hidden="true" />
        Diblokir
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      Aktif
    </span>
  );
}
