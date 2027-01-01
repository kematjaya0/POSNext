# Uji manual Operasional SPG

Buka `/pos` menggunakan akun SPG yang memiliki penugasan Warehouse Group. Pada ponsel,
tekan **Operasional · Permintaan / Cek barang** di bawah tab barang dan keranjang.
Menu **Operasional** juga tersedia di menu akun.

## Permintaan barang

1. Tambahkan barang ke keranjang penjualan dan catat jumlahnya.
2. Buka Operasional → Permintaan Barang → Buat permintaan.
3. Periksa gudang tujuan dan tanggal kebutuhan. Cari barang berdasarkan nama/kode,
   isi jumlah, dan pilih satuan. Cari barang yang sama lagi: jumlah baris tetap satu.
4. Kembali ke POS. Keranjang tetap utuh. Buka Operasional lagi: isian tetap tersedia.
5. Kirim permintaan. Nomor MR tampil setelah server menyimpan dokumen.
6. Buka `/pembelian/permintaan` dengan akun pembelian dan cari MR tersebut.
   Periksa gudang, perusahaan, tanggal, jumlah, dan satuannya.
7. Buka detail permintaan di POS untuk memantau jumlah diminta, dipesan, diterima,
   dan yang sedang disiapkan pembelian.

## Cek barang datang

1. Buka Cek Barang Datang. Cari PO yang sudah disahkan untuk gudang penugasan SPG.
2. Buka Periksa barang dan cocokkan daftar barang beserta sisa pesanannya.
3. Barang dan sisa pesanan langsung ditampilkan. Isi tanggal dan nomor surat jalan,
   lalu tekan **Buat & cetak barcode**. Kode otomatis terisi dan label dicetak memakai
   pengaturan yang sama dengan `/pembelian` dan `/cetak-barcode`. Tempel label pada SJ.
   Tombol **Cetak ulang barcode** mempertahankan kode yang sama bila perlu mencoba lagi.
   Satu penerimaan berisi satu surat jalan; beberapa foto/lembar untuk nomor SJ yang sama
   dapat diunggah sekaligus (maks. 8 foto/PDF) dan tampil sebagai galeri di penerimaan.
4. Pilih hasil pemeriksaan: **Sesuai pesanan** berwarna hijau atau **Barang lebih** berwarna
   merah. Lampirkan foto/PDF. Foto dapat diperiksa, dipotong, diperbesar, atau diambil ulang.
5. Untuk surat jalan berikutnya, kirim pemeriksaan baru. Setiap surat jalan memiliki barcode,
   bukti, dan hasil sendiri; satu nomor SJ hanya dipakai sekali, dengan beberapa foto/lembar
   SJ tercatat pada satu penerimaan.
6. Kirim hasil pemeriksaan. Periksa riwayat POS (nomor SJ, barcode, jumlah foto tampil di
   kartu riwayat dan galeri foto tampil di detail penerimaan) serta antrean penerimaan di
   `/pembelian`. Hasil pemeriksaan belum mengesahkan stok; admin penerimaan mengisi jumlah
   datang serta memproses Purchase Receipt melalui alur yang sudah ada.
7. Nomor SJ yang sudah digunakan dan barcode SJ yang sudah terpakai ditolak server. Jika PO
   berubah, gunakan **Perbarui sisa PO; pertahankan isian** sebelum mengirim lagi.

## Koneksi dan batas akses

- Putuskan koneksi sebelum mengirim: isian tetap tersedia. Sambungkan kembali lalu kirim.
- Jika konfirmasi pengiriman hilang, tekan **Coba kirim ulang**. Isian dikunci sementara
  dan identitas pengiriman tetap sama agar dokumen tidak dibuat dua kali.
- Gudang dan dokumen cabang lain tidak boleh dapat dibuka melalui API maupun tampilan.
- Kamera langsung memerlukan HTTPS, atau localhost pada perangkat yang menjalankan server.
  Pemilihan berkas tetap tersedia. Cetak memakai QZ Tray jika printer label sudah diatur,
  atau dialog cetak browser sesuai fasilitas halaman pembelian.
- Isian disimpan selama halaman POS tetap terbuka. Memuat ulang halaman menghapus isian lokal.

## Pemeriksaan otomatis

Di `POS/`:

```sh
yarn test:run src/components/operations/__tests__/operations.spec.js src/utils/__tests__/purchasingOperations.spec.js
```

Di root repo `pos_next`:

```sh
node POS/tests/operations-mobile.cjs
```

Tes browser memakai API tiruan dan tidak menulis database. Tes controller native dijalankan
melalui `nextend.purchasing.test_pos_operations.run_native`; fixture memverifikasi rollback
dan kesamaan data sebelum/sesudah tes. Pada instalasi lain, jalankan migrasi standar agar
custom field identitas MR dipasang oleh hook `after_migrate` sebelum memakai fitur ini.
