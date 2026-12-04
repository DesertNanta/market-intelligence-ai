# Market Intelligence AI V4 — Instal sekali, buka dari Desktop, pembaruan otomatis

Status: **PREVIEW / pengujian lokal**, bukan Production. Sinyal XAUUSDc tetap hanya demo/paper, tanpa eksekusi order MT5.

## Cara pemasangan satu kali (tanpa unduh ZIP lagi secara manual)

Syarat: pengguna sudah punya folder V4 lama di Windows dan `apps\web\.env.local` yang berhasil login. Pastikan MT5 HFM terpasang; Python 3.12 dan Node.js 22 juga dibutuhkan.

1. **Hentikan** PowerShell `npm.cmd run dev` dan `bridge.py` lama dengan Ctrl+C. Biarkan MT5 tetap tersedia.
2. Buka folder V4 lama yang memiliki `apps\web\.env.local` di File Explorer, ketik `powershell` pada kolom alamat, tekan Enter.
3. Jalankan perintah aman yang men-download file pemasang `.ps1` dari repository milik sendiri, bukan mengeksekusi script dari teks web tanpa file:

```powershell
$installer = Join-Path $env:TEMP "install-market-v4.ps1"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/market-v4-preview/tools/desktop/install-v4.ps1" -OutFile $installer
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer -Source "$((Get-Location).Path)"
```

4. Pemasang mengambil **commit yang ditetapkan di `market-v4-preview`**, menaruh kode di `%LOCALAPPDATA%\MarketIntelligenceAI`, memindahkan SALINAN `.env.local` pengguna dari folder lama (jika belum terpasang), dan membuat shortcut **Market Intelligence AI V4** pada Desktop.
5. Setelah itu cukup **klik dua kali ikon Desktop**. Program cek versi pada GitHub, memperbarui berkas sumber jika ada versi baru, dan membuka browser `http://localhost:3000/workspace/gold`.
6. Login ke aplikasi seperti biasa; klik **Aktifkan pencatatan** untuk menguji sinyal paper. Data localStorage tetap di origin `localhost:3000` dengan browser dan akun yang sama.

**Tidak perlu menyalin `.env.local` lagi, menjalankan npm manual, atau mengunduh ZIP tiap pembaruan.**

## Mekanisme dan batasan

- Cabang distribusi adalah **`market-v4-preview`**. Perubahan riset pada Draft PR **tidak otomatis masuk**; pengembang perlu mempromosikan commit yang lulus pengujian ke cabang ini. Production `main` dan Vercel tidak terpengaruh.
- Update hanya diperiksa **ketika aplikasi baru dibuka** (bukan secara diam-diam saat sedang trading). Jika website sudah berjalan di port 3000, klik shortcut hanya membuka halaman yang sedang hidup; cek pembaruan berikutnya setelah server ditutup dan dibuka lagi.
- Sumber GitHub diambil lewat HTTPS dari **commit SHA**, bukan kode acak dari luar. Pembaruan menyalin file baru ke staging, menyimpan cadangan file sumber sebelumnya, lalu menggantikan file; pada kegagalan, berusaha rollback. Pemeriksaan versi dan staging dilakukan sebelum menjalankan sumber baru.
- File `apps\web\.env.local`, `node_modules`, `.next`, Python `.venv`, file hash instalasi, `data`, dan file versi lokal tidak ditimpa. `npm ci` hanya saat `package-lock.json` berubah, `pip install` hanya saat Python requirements berubah atau modul rusak.
- Journal V4 tersimpan di **localStorage browser** pada `localhost:3000`, bukan di repo. Jangan membersihkan data situs tanpa **Ekspor cadangan JSON**. Aplikasi belum sinkron jurnal antar perangkat.
- Windows perlu sudah menyinkronkan jam; bridge HFM masih memvalidasi dua tick yang bergerak untuk penyesuaian jam broker. Laptop, MT5, Bridge dan browser **harus tetap menyala** untuk data LIVE dan pemantauan; ini belum sistem cloud 24 jam.
- Kalau internet sedang mati, updater akan menampilkan pesan dan membuka versi lokal yang sudah terpasang. Jika aplikasi pertama belum pernah memasang dependensi, pemasangan pertama masih memerlukan internet.
- Jika gagal instal, jangan hapus folder V4 lama. Jalankan pemasang dari folder dengan `.env.local` yang benar. Jangan unggah konfigurasi Supabase ke GitHub.
- Kalau port 3000 atau 8765 sudah dipakai proses lain, launcher tidak membuka dua proses pada port yang sama. Tutup proses lama dengan Ctrl+C.
- Script ini dipercaya menjalankan kode dari cabang `market-v4-preview` yang dikontrol pemilik repo. Jangan gunakan installer dari repository atau tautan tidak dikenal.

## QC pengembang

- Periksa bahwa **`MULAI_MARKET_V4.cmd`** memiliki tepat satu label `:ready` dan `goto :busy` untuk port yang sudah dipakai, tidak mengandung goto di dalam loop yang rusak.
- Parse kedua PowerShell script menggunakan PowerShell parser di CI dan verifikasi CMD launcher dengan static checks.
- Instal pada Windows 10/11 dengan folder ber-spasi; startup pertama mengunduh npm/MetaTrader5. Selanjutnya restart: dependencies tidak diinstal ulang.
- Update cabang channel commit baru: catat SHA lokal sebelum/sesudah, verifikasi file `.env.local` dan npm/Python `.venv` tidak berubah, journal browser tetap ada, Bid/Ask tetap broker HFM.
- Simulasikan internet tidak tersedia: gunakan kode lokal lama, tanpa merusak aplikasi.
- Tes rollback/restore jika instal terganggu; jangan pernah memindahkan secrets ke repo atau menambah order_send.
