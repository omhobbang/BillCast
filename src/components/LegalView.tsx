import React from 'react';
import { FileCheck2, Shield } from 'lucide-react';

interface LegalViewProps {
  mode: 'privacy' | 'terms';
  onSwitchMode: (mode: 'privacy' | 'terms') => void;
}

export const LegalView: React.FC<LegalViewProps> = ({ mode, onSwitchMode }) => {
  return (
    <div className="space-y-4 max-w-4xl">
      {/* Sub-navigation between Privacy Policy & Terms */}
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => onSwitchMode('privacy')}
          className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
            mode === 'privacy'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Shield className="h-3.5 w-3.5" />
          Privacy Policy (Kebijakan Privasi)
        </button>
        <button
          type="button"
          onClick={() => onSwitchMode('terms')}
          className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
            mode === 'terms'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileCheck2 className="h-3.5 w-3.5" />
          Terms &amp; Conditions (Syarat &amp; Ketentuan)
        </button>
      </div>

      {mode === 'privacy' ? (
        <article className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-xl font-extrabold text-slate-900">
              Kebijakan Privasi (Privacy Policy)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Terakhir diperbarui: 25 November 2026 · Berlaku untuk seluruh pengguna BillCast
            </p>
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              1. Prinsip 100% Penyimpanan Lokal (Offline-First)
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              BillCast dirancang dengan arsitektur penyimpanan lokal penuh menggunakan{' '}
              <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                localStorage
              </span>{' '}
              pada browser Anda. Seluruh data yang Anda masukkan — termasuk Agenda Sale, daftar
              transaksi, Database Buyer (username Instagram, nama penerima, nomor WhatsApp, dan
              alamat pengiriman), serta profil toko dan logo — hanya tersimpan di perangkat Anda
              sendiri dan <strong>tidak pernah dikirim, diunggah, atau disimpan ke server mana pun</strong>.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              2. Tanpa Pelacakan &amp; Tanpa Pembagian Data ke Pihak Ketiga
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Aplikasi ini tidak mengumpulkan data analitik pengguna, tidak meminta login akun, dan
              tidak menjual atau membagikan informasi bisnis maupun data pembeli Anda kepada pihak
              ketiga mana pun.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              3. Pemrosesan Fitur Smart Paste &amp; Ekspor Dokumen
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Fitur Smart Paste Chat DM IG, pembuatan gambar invoice PNG/JPG, pencadangan JSON, dan
              unduhan Excel (.xlsx) diproses sepenuhnya di sisi browser Anda tanpa transmisi data
              keluar.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              4. Kendali Penuh &amp; Tanggung Jawab Pengguna atas Data
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Anda memegang kendali penuh untuk mengekspor, mencadangkan, mengubah, maupun
              menghapus seluruh data melalui menu <strong>Pengaturan &amp; Backup</strong>. Sebagai
              seller, Anda juga bertanggung jawab menjaga kerahasiaan data pribadi pembeli (nama,
              nomor HP, dan alamat) yang Anda simpan dan ekspor di perangkat Anda.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">5. Pertanyaan Terkait Privasi</h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Jika Anda memiliki pertanyaan mengenai kebijakan privasi ini, silakan hubungi{' '}
              <strong>Om Hobbang</strong> melalui email{' '}
              <a
                href="mailto:omhobbang@gmail.com"
                className="font-mono font-semibold text-blue-700 hover:underline"
              >
                omhobbang@gmail.com
              </a>
              , Instagram{' '}
              <a
                href="https://www.instagram.com/om_hobbang/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-semibold text-pink-700 hover:underline"
              >
                @om_hobbang
              </a>
              , atau TikTok{' '}
              <a
                href="https://www.tiktok.com/@bang_hobbang"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-semibold text-slate-900 hover:underline"
              >
                @bang_hobbang
              </a>
              .
            </p>
          </section>
        </article>
      ) : (
        <article className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-xl font-extrabold text-slate-900">
              Syarat &amp; Ketentuan Penggunaan (Terms &amp; Conditions)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Terakhir diperbarui: 25 November 2026 · Berlaku untuk seluruh pengguna BillCast
            </p>
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">1. Penerimaan Ketentuan</h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Dengan mengakses dan menggunakan aplikasi web BillCast, Anda dianggap memahami dan
              menyetujui syarat dan ketentuan penggunaan di bawah ini.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">2. Hak Penggunaan</h3>
            <p className="text-sm leading-relaxed text-slate-600">
              BillCast disediakan secara gratis untuk membantu seller UMKM dalam mencatat
              transaksi penjualan, mengelola titipan barang (parkir), memverifikasi pembayaran, dan
              menerbitkan invoice kepada pembeli.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              3. Kewajiban Verifikasi &amp; Cadangan Data (Backup)
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Karena data tersimpan lokal di browser tanpa server cloud, pengguna wajib melakukan
              pencadangan berkala melalui fitur <strong>Export Backup Sistem (.json)</strong> agar
              data tidak hilang akibat pembersihan cache browser, kerusakan perangkat, atau
              pergantian perangkat. Pengguna juga wajib memeriksa kembali keakuratan nominal
              tagihan, ongkos kirim, dan alamat tujuan hasil Smart Paste sebelum dikirim ke pembeli.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">4. Batasan Tanggung Jawab</h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Aplikasi ini disediakan sebagaimana adanya (<em>as-is</em>) sebagai alat bantu
              administrasi. Pengembang maupun kreator tidak bertanggung jawab atas sengketa
              transaksi jual-beli antara penjual dan pembeli, kesalahan transfer, maupun kehilangan
              data lokal akibat kelalaian melakukan backup.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">5. Kontak</h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Untuk masukan, laporan kendala, atau pertanyaan terkait penggunaan BillCast, silakan
              hubungi <strong>Om Hobbang</strong> melalui email{' '}
              <a
                href="mailto:omhobbang@gmail.com"
                className="font-mono font-semibold text-blue-700 hover:underline"
              >
                omhobbang@gmail.com
              </a>
              , Instagram{' '}
              <a
                href="https://www.instagram.com/om_hobbang/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-semibold text-pink-700 hover:underline"
              >
                @om_hobbang
              </a>
              , atau TikTok{' '}
              <a
                href="https://www.tiktok.com/@bang_hobbang"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-semibold text-slate-900 hover:underline"
              >
                @bang_hobbang
              </a>
              .
            </p>
          </section>
        </article>
      )}
    </div>
  );
};
