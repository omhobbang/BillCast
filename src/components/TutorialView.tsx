import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Lightbulb,
  Package,
  Settings,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { MenuTab } from '../types';

interface TutorialViewProps {
  onNavigate: (tab: MenuTab) => void;
}

interface MenuGuideItem {
  id: MenuTab;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
  features: Array<{ name: string; desc: string }>;
}

const MENU_GUIDES: MenuGuideItem[] = [
  {
    id: 'dashboard',
    title: '1. Dashboard Sale',
    subtitle: 'Ringkasan performa penjualan yang berfokus pada status pembayaran per pembeli.',
    icon: LayoutDashboard,
    features: [
      {
        name: 'Filter Semua Sale vs Per Agenda Sale',
        desc: 'Beralih antara ringkasan gabungan seluruh sesi jualan atau memantau satu agenda sale tertentu secara spesifik.',
      },
      {
        name: '4 Kartu Metrik Berorientasi Buyer',
        desc: 'Menampilkan Total Direkap (jumlah buyer & item aktif tanpa batal), Sudah Lunas (uang masuk), Buyer Belum Bayar (sesi buyer & nilai pending), serta Buyer Sedang Parkir (jumlah buyer keep, total item, dan nilai barang).',
      },
      {
        name: 'Ringkasan Per Agenda Sale',
        desc: 'Tabel perbandingan nilai direkap, lunas, dan pending pada setiap agenda sale lengkap dengan jumlah buyer dan tombol Buka langsung.',
      },
      {
        name: 'Antrean Buyer Belum Bayar',
        desc: 'Daftar pembeli yang masih memiliki tagihan tertunda (dikelompokkan per buyer per sale). Klik baris pembeli untuk langsung menuju halaman Verifikasi Bayar.',
      },
    ],
  },
  {
    id: 'rekap',
    title: '2. Rekap Sale',
    subtitle: 'Pencatatan cepat pesanan buyer saat live sale, post feed, story, maupun lelang.',
    icon: ClipboardList,
    features: [
      {
        name: 'Manajemen Agenda Sale',
        desc: 'Pilih agenda sale yang sedang dikelola, ubah status Aktif / Selesai dengan satu klik, buat Agenda Sale Baru, atau export Excel dan hapus agenda dalam bar kontrol yang sejajar rapi.',
      },
      {
        name: 'Input Cepat Keyboard-Friendly',
        desc: 'Isi Username IG, Nama Item Diecast, Qty, dan Harga Satuan angka polos (misal 85000), lalu tekan Enter untuk langsung menyimpan baris baru tanpa memindahkan tangan dari keyboard.',
      },
      {
        name: 'Normalisasi Otomatis & Autocomplete Terdaftar',
        desc: 'Username IG otomatis dinormalisasi (huruf kecil, tanpa spasi dan tanpa simbol @). Saran ketik (autocomplete) hanya mengambil buyer yang sudah terdaftar di Database Buyer.',
      },
      {
        name: 'Registrasi Cepat Buyer Baru',
        desc: 'Jika buyer belum terdaftar saat live sale, klik Daftarkan langsung dari form rekap untuk membuka modal registrasi lengkap dengan fitur Smart Paste DM IG.',
      },
      {
        name: 'Proteksi Buyer Diblokir & Belum Bayar Sale Lalu',
        desc: 'Jika buyer berstatus DIBLOKIR atau masih punya tagihan Belum Bayar di sale sebelumnya, nama akan ditandai jelas dan kolom input item otomatis terkunci agar seller tidak salah merekap.',
      },
      {
        name: 'Pencarian, Filter Status & Aksi Baris Ringkas',
        desc: 'Filter transaksi (Semua, Belum Bayar, Lunas, Batal), cari @username/item/resi, serta lakukan Edit Cepat inline atau Hapus permanen. Tabel tampil ringkas tanpa kolom waktu di layar (riwayat waktu tetap tersimpan aman di data lokal) serta bebas scroll kanan-kiri.',
      },
    ],
  },
  {
    id: 'invoice',
    title: '3. Auto-Invoice',
    subtitle: 'Pembuatan tagihan otomatis dalam format teks DM/WA maupun nota gambar digital.',
    icon: FileText,
    features: [
      {
        name: 'Antrean Tagihan & Rincian 3 Baris',
        desc: 'Otomatis mengelompokkan item Belum Bayar milik masing-masing buyer dengan rincian tagihan 3 baris yang jelas (Subtotal item, Ongkir sesi ini, dan Total tagihan) serta filter per agenda atau semua agenda sale.',
      },
      {
        name: 'Edit Cepat Alamat, Mode COD & Info Barang Parkir',
        desc: 'Lengkapi kontak/alamat buyer langsung dari kartu, aktifkan COD (ongkir Rp 0) jika ketemuan, atau isi ongkir sesi. Daftar Barang Terparkir Sebelumnya dan saldo ongkir parkir otomatis tampil rapi di desktop maupun mobile.',
      },
      {
        name: 'Status Invoice & Menunggu Verifikasi Bayar',
        desc: 'Invoice yang belum diproses berstatus Belum Cetak Invoice. Setelah aksi Salin Teks, Salin Gambar, atau Download JPG/PNG dijalankan, status otomatis menampilkan badge Menunggu Verifikasi Bayar agar alur ke tahap verifikasi pembayaran lebih jelas.',
      },
      {
        name: 'Output Ganda: Teks DM/WA & Nota Gambar PNG/JPG',
        desc: 'Salin format teks tagihan siap tempel ke DM IG/WhatsApp, atau salin/unduh nota gambar resolusi tinggi (termasuk preview simpan aman di HP/Safari iPhone) lengkap dengan logo toko, rincian item, info rekening, dan catatan kaki.',
      },
    ],
  },
  {
    id: 'verifikasi',
    title: '4. Verifikasi Bayar',
    subtitle: 'Konfirmasi transfer masuk dan keputusan kirim, parkir (keep), atau batal.',
    icon: ShieldCheck,
    features: [
      {
        name: 'Pantau Semua Agenda & Rincian Tagihan 3 Baris',
        desc: 'Menampilkan seluruh sesi buyer Belum Bayar lintas agenda (atau disaring per agenda sale) dengan format ringkasan tagihan 3 baris yang jelas (Subtotal item, Ongkir sesi ini, Total tagihan) pada tampilan desktop maupun mobile.',
      },
      {
        name: 'Konfirmasi Nominal Ongkir Sesi',
        desc: 'Pastikan nominal ongkir yang benar-benar dibayar buyer sesuai bukti transfer sebelum memvalidasi pembayaran.',
      },
      {
        name: 'Opsi 1: Lunas & Parkir (Keep Barang)',
        desc: 'Menandai item sesi ini menjadi Lunas & Parkir, serta otomatis menambahkan ongkir sesi ini ke Saldo Ongkir Parkir milik buyer.',
      },
      {
        name: 'Opsi 2: Lunas & Kirim Sekarang',
        desc: 'Menandai item sesi ini Lunas & Kirim, sekaligus otomatis menggabungkan seluruh barang parkir lama milik buyer tersebut untuk ikut dikirim bersama sesi ini dan me-reset saldo ongkir parkir menjadi Rp 0.',
      },
      {
        name: 'Opsi 3: Tandai Batal (Tidak Bayar & Blokir Buyer)',
        desc: 'Membatalkan seluruh tagihan sesi buyer yang tidak membayar dan otomatis memasukkan akun tersebut ke daftar Blokir di Database Buyer.',
      },
    ],
  },
  {
    id: 'pengiriman',
    title: '5. Pengiriman & Resi',
    subtitle: 'Pusat pengelolaan paket siap kirim (Lunas & Kirim), input ekspedisi + resi berbarengan, label A6, dan Smart Upload Resi PDF.',
    icon: Truck,
    features: [
      {
        name: 'Fokus Paket Lunas & Kirim (Ringkas & Responsif)',
        desc: 'Menampilkan seluruh paket yang sudah diverifikasi Lunas & Kirim dari Verifikasi Bayar maupun pengiriman langsung dari menu Parkir, lengkap dengan rincian barang, tujuan, dan status resi tanpa scroll kanan-kiri di desktop maupun mobile.',
      },
      {
        name: 'Input Ekspedisi & Nomor Resi Berbarengan',
        desc: 'Pengisian atau perubahan nama ekspedisi dan nomor resi selalu disimpan berbarengan (mendukung validasi COD) agar data pengiriman lengkap dan konsisten.',
      },
      {
        name: 'Smart Upload Resi PDF (100% di Browser)',
        desc: 'Unggah PDF label/manifest dari ekspedisi untuk mencocokkan nama penerima, nama kurir, dan nomor resi secara otomatis di RAM sebelum diterapkan ke database.',
      },
      {
        name: 'Cetak Label A6 & Pantau Status Info Buyer',
        desc: 'Cetak/simpan label packing A6 atau salin ringkasan ekspedisi dan nomor resi ke chat DM IG/WhatsApp; paket yang resinya belum dibagikan ke buyer ditandai Belum Terinfo Resi.',
      },
    ],
  },
  {
    id: 'parkir_buyer',
    title: '6. Parkir & Buyer',
    subtitle: 'Pusat pengelolaan titipan barang (keep) dan database pelanggan tetap.',
    icon: Package,
    features: [
      {
        name: 'Tab Barang Parkir (Dikelompokkan Per Buyer)',
        desc: 'Melihat daftar buyer yang sedang menitipkan barang lengkap dengan asal agenda sale setiap item, nilai barang, saldo ongkir parkir, dan kota tujuan dalam tampilan kartu mobile maupun tabel desktop tanpa scroll kanan-kiri.',
      },
      {
        name: 'Proses Kirim Sekarang (Dari Menu Parkir)',
        desc: 'Kirim seluruh barang parkir milik seorang buyer kapan saja tanpa harus menunggu buyer ikut agenda sale baru, dan saldo ongkir otomatis di-reset ke Rp 0.',
      },
      {
        name: 'Tab Database Buyer & Filter Status',
        desc: 'Kelola seluruh buyer terdaftar dengan filter Semua, Aktif, dan Diblokir serta pencarian berdasarkan username, nama, kota, atau nomor WA.',
      },
      {
        name: 'Smart Paste Chat DM IG (Auto-Generate)',
        desc: 'Tempel pesan pendaftaran buyer dari chat DM IG ke kolom Smart Paste di form Tambah/Edit Buyer untuk mengisi Username IG, Nama, No. HP, dan Alamat secara otomatis dengan kolom yang tetap bisa diedit dan peringatan cek ulang.',
      },
      {
        name: 'Blokir & Pulihkan Akses Buyer',
        desc: 'Buka blokir buyer yang sudah menyelesaikan kendalanya melalui tombol Pulihkan agar dapat kembali mengikuti agenda sale aktif.',
      },
    ],
  },
  {
    id: 'pengaturan',
    title: '7. Pengaturan & Backup',
    subtitle: 'Kustomisasi identitas toko, ekspor Excel siap pakai, serta cadangan database.',
    icon: Settings,
    features: [
      {
        name: 'Profil Toko & Upload Logo',
        desc: 'Atur Nama Toko, Tagline Header, Info Rekening Bank, Catatan Kaki Invoice, dan unggah Logo Toko (otomatis di-resize agar penyimpanan browser tetap ringan).',
      },
      {
        name: 'Download Data Excel (.xlsx)',
        desc: 'Unduh laporan rapi dalam format Excel siap pakai yang berisi 4 sheet lengkap: Ringkasan Sale, Transaksi, Barang Parkir, dan Database Buyer.',
      },
      {
        name: 'Export & Import Backup Sistem (.json)',
        desc: 'Unduh seluruh database aplikasi dalam satu file .json, lalu pulihkan kapan saja di perangkat baru dengan opsi Timpa Semua Data atau Gabung Data.',
      },
    ],
  },
];

export const TutorialView: React.FC<TutorialViewProps> = ({ onNavigate }) => {
  const [activeGuide, setActiveGuide] = useState<MenuTab | 'all'>('all');

  const visibleGuides =
    activeGuide === 'all'
      ? MENU_GUIDES
      : MENU_GUIDES.filter((g) => g.id === activeGuide);

  return (
    <div className="space-y-6 w-full max-w-full min-w-0 overflow-x-clip">
      {/* Intro & Alur Kerja Singkat */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700">
              <BookOpen className="h-3.5 w-3.5" />
              PANDUAN PENGGUNAAN BILLCAST
            </div>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              Alur Kerja Utama Penjualan Diecast
            </h2>
            <p className="text-xs text-slate-500">
              Ikuti 5 langkah berurutan ini agar pencatatan sale, titipan barang (parkir), dan
              penagihan berjalan rapi tanpa selisih.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {[
            {
              step: 'Langkah 1',
              title: 'Registrasi Buyer',
              desc: 'Daftarkan buyer di Parkir & Buyer (bisa pakai Smart Paste dari DM IG) agar siap direkap.',
              tab: 'parkir_buyer' as MenuTab,
            },
            {
              step: 'Langkah 2',
              title: 'Rekap Sale',
              desc: 'Buat Agenda Sale dan catat item yang dibeli per @username_ig secara cepat.',
              tab: 'rekap' as MenuTab,
            },
            {
              step: 'Langkah 3',
              title: 'Kirim Auto-Invoice',
              desc: 'Isi ongkir sesi lalu salin teks atau unduh nota PNG/JPG; status otomatis menjadi Menunggu Verifikasi Bayar.',
              tab: 'invoice' as MenuTab,
            },
            {
              step: 'Langkah 4',
              title: 'Verifikasi Bayar',
              desc: 'Cek transfer masuk lalu pilih Lunas & Parkir, Lunas & Kirim, atau Tandai Batal & Blokir.',
              tab: 'verifikasi' as MenuTab,
            },
            {
              step: 'Langkah 5',
              title: 'Pengiriman & Resi',
              desc: 'Cetak label A6, isi ekspedisi + no. resi (manual atau Smart Upload Resi PDF), lalu kirim ke buyer.',
              tab: 'pengiriman' as MenuTab,
            },
          ].map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
            >
              <div>
                <span className="font-mono text-[11px] font-bold text-blue-700">{item.step}</span>
                <h3 className="mt-1 text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700">
                Buka menu <ArrowRight className="h-3 w-3" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Filter Menu Guide */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-3">
        <button
          type="button"
          onClick={() => setActiveGuide('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
            activeGuide === 'all'
              ? 'bg-slate-900 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          Semua Menu (7)
        </button>
        {MENU_GUIDES.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setActiveGuide(g.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeGuide === g.id
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {g.title}
          </button>
        ))}
      </div>

      {/* Detailed Menu & Features Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {visibleGuides.map((guide) => {
          const Icon = guide.icon;
          return (
            <section
              key={guide.id}
              className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{guide.title}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">{guide.subtitle}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(guide.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                  >
                    Buka
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>

                <ul className="mt-4 space-y-3">
                  {guide.features.map((feat) => (
                    <li key={feat.name} className="text-xs leading-relaxed">
                      <p className="font-bold text-slate-900">• {feat.name}</p>
                      <p className="mt-0.5 pl-3 text-slate-600">{feat.desc}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          );
        })}
      </div>

      {/* Important Operational Tips */}
      <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Lightbulb className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
          <div className="space-y-2 text-xs text-amber-950">
            <h3 className="text-sm font-bold">Catatan Penting Penggunaan Offline-First</h3>
            <ul className="space-y-1.5 leading-relaxed">
              <li>
                • Seluruh data BillCast tersimpan lokal di browser perangkat ini (tanpa login dan
                tanpa server cloud). Jika Anda berganti HP/laptop atau menghapus data/cache browser,
                lakukan <strong>Export Backup Sistem (.json)</strong> terlebih dahulu agar data bisa
                di-restore utuh.
              </li>
              <li>
                • Username IG selalu dinormalisasi di belakang layar (misal{' '}
                <span className="font-mono">@Andi_Cast</span> menjadi{' '}
                <span className="font-mono">andi_cast</span>) sehingga riwayat transaksi, barang
                parkir, saldo ongkir, dan status blokir selalu menyatu pada satu akun buyer yang
                sama.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
