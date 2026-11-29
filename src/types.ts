export type StatusSale = 'Aktif' | 'Selesai';
export type StatusBayar = 'Belum Bayar' | 'Lunas';
export type StatusKirim = 'Menunggu Verifikasi' | 'Parkir' | 'Kirim' | 'Batal';
export type StatusBuyer = 'Aktif' | 'Blokir';

export interface AgendaSale {
  id_sale: string;
  nama_sale: string;
  tanggal: string; // YYYY-MM-DD
  status_sale: StatusSale;
}

export interface Transaksi {
  id_trx: string;
  id_sale: string;
  waktu_input: string; // ISO string
  username_ig: string; // normalized lowercase without @ or spaces
  nama_item: string;
  qty: number;
  harga_satuan: number;
  subtotal: number;
  ongkir_dibayar_sesi: number;
  status_bayar: StatusBayar;
  status_kirim: StatusKirim;
  id_sale_dikirim: string | null;
  ekspedisi?: string;
  resi?: string;
  is_cod?: boolean;
}

export interface DatabaseBuyer {
  username_ig: string; // Primary Key, normalized
  nama_penerima: string;
  no_wa: string;
  alamat_lengkap: string;
  kecamatan_kota: string;
  kode_pos: string;
  saldo_ongkir_parkir: number;
  status_buyer: StatusBuyer;
  alasan_blokir?: string;
}

export interface PengaturanToko {
  nama_toko: string;
  no_hp_toko: string;
  tagline_header: string;
  info_rekening: string;
  catatan_kaki: string;
  logo_data_url: string;
}

export interface InvoiceActionStatus {
  text_copied: boolean;
  image_saved: boolean;
}

export interface BillCastDatabase {
  schema_version?: number;
  app_version?: string;
  agenda_sale: AgendaSale[];
  transaksi: Transaksi[];
  database_buyer: DatabaseBuyer[];
  pengaturan_toko: PengaturanToko;
  invoice_actions?: Record<string, InvoiceActionStatus>;
  is_demo_data?: boolean;
}

export type MenuTab =
  | 'dashboard'
  | 'rekap'
  | 'invoice'
  | 'verifikasi'
  | 'pengiriman'
  | 'parkir_buyer'
  | 'pengaturan'
  | 'whats_new'
  | 'tutorial'
  | 'about'
  | 'privacy'
  | 'terms';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
