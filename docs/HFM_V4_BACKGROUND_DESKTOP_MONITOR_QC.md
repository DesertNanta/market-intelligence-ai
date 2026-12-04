# QC — V4 Gold Background Monitor (Windows, read-only paper)

**Status**: QC Draft PR, belum dipublikasikan ke `market-v4-preview` atau Production sampai seluruh GitHub Actions lulus.

## Tujuan

Saat browser Chrome atau tab Gold ditutup, pemantau lokal tetap dapat memeriksa harga HFM dan menampilkan notifikasi Windows untuk **sinyal paper V4 yang baru**. Fitur ini terpisah dari notifikasi browser dan tidak melakukan transaksi.

## Alur satu klik

1. Pengguna yang sudah memasang Market Intelligence AI V4 membuka shortcut Desktop lama; updater mengambil commit baru dari `market-v4-preview` setelah QC.
2. `MULAI_MARKET_V4.cmd` menjalankan Python MT5 Bridge seperti biasa; proses Python memulai dan **mengawasi** Node.js background monitor, tanpa jendela tambahan.
3. Buka halaman Gold. Dalam panel **Pantau Gold saat browser ditutup**, klik **Aktifkan pantauan latar belakang** (sekali).
4. Tutup **tab browser** saja. Biarkan laptop, MetaTrader 5, dan jendela Bridge tetap hidup. Saat V4 mengeluarkan sinyal baru sesudah opt-in, Windows mencoba menampilkan balon notifikasi singkat yang menunjukkan BUY/SELL, Entry referensi, SL, dan TP.
5. Untuk mematikan, buka halaman Gold dan klik **Matikan pantauan latar belakang**. Pengaturan tersimpan hanya di PC ini (`data/gold-v4-background-settings.json`), bahkan setelah reboot/update.
6. Saat Bridge ditutup dengan Ctrl+C, proses Node pemantau dihentikan otomatis. Ketika Bridge tidak berjalan, tidak ada notifikasi. Gunakan shortcut Desktop untuk memulai kembali.

## Poin teknis / batasan yang harus tetap dijaga

- **Mesin sinyal identik** dengan `evaluateHfmV4PaperSignal` dan `v4SignalAlertCandidate` milik website. Tidak ada perhitungan baru atau pelonggaran filter; hanya quote + candle HFM valid, fresh, sesuai jam riset 06–22 WITA.
- Hanya menampilkan *paper notification* untuk candle/sisi/strategi baru; menyimpan ID terakhir agar restart tidak membanjiri pengguna. Saat opt-in pertama, sinyal historis sebelumnya tidak dikirim ulang.
- Browser yang masih terlihat dan notifikasi Chrome diizinkan mengirim heartbeat lokal. Pemantau menandai candle sebagai sudah terlihat dan tidak menambah notifikasi Windows kedua.
- `http://127.0.0.1:8766` hanya melayani status dan pengaturan monitor. Semua POST wajib berasal dari halaman `http://localhost:3000` atau `http://127.0.0.1:3000`; Host wajib loopback; JSON dibatasi 1.000 karakter. Tidak ada endpoint untuk order MT5, akun, credentials, transfer data, atau notifikasi remote.
- Semua pemanggilan data menggunakan `http://127.0.0.1:8765/v1/snapshot`. Tidak ada koneksi ke market-data provider baru atau server eksternal.
- Setelan pemantauan **per komputer**, tidak per akun Supabase. Jangan aktifkan pada PC bersama jika pemberitahuan sinyal ingin tetap privat.
- Proses latar belakang **tidak mengubah jurnal browser**, tidak mendokumentasikan hasil eksekusi, tidak memastikan sinyal sudah masuk sebagai order. Posisi bisa berubah harga atau gap sebelum pengguna membuka broker. Verifikasi spread dan harga LIVE sendiri.
- Saat Chrome tertutup, halaman website tidak lagi memproses jurnal maupun catatan TP/SL, tetapi **pemantau lokal** tetap dapat memberi pemberitahuan. Tidak ada push ke telepon. Jika Windows menonaktifkan balon notifikasi atau memakai Focus Assist/Do Not Disturb, balon mungkin tidak muncul.
- Wajib laptop tetap menyala, terminal MT5 login dan aktif, Bridge aktif. Saat internet mati, jam broker salah, tick basi, market tutup, atau waktu di luar jam V4, status WAIT tanpa sinyal. **Bukan 24/7 cloud monitoring.**
- File status disimpan di direktori `data` yang dilindungi updater; file `.env.local`, jurnal browser dan dependensi tetap dilindungi.
- Jika Node.js tidak tersedia, Python Bridge tetap berjalan; hanya fitur pemantauan background menjadi tidak tersedia. Tidak perlu menjalankan script manual.

## QC

1. Unit engine: BUY/SELL valid berdasarkan fixture existing, STALE/identitas broker tidak lolos, outside session WAIT, dedup, anti-replay awal, heartbeat.
2. HTTP smoke: binding loopback, JSON opt-in hanya dari Origin tepercaya, reject situs asing, state persist di data folder sementara, status WAIT tanpa Bridge.
3. Python unit: proses Node hanya di Windows, stop ketika Bridge keluar, tidak pernah memanggil order.
4. Windows GitHub CI: parse PowerShell toast, DryRun dengan label PAPER tanpa tampilan UI. Tidak mengklaim toast terlihat di desktop user sebelum uji manual.
5. UI: tombol di dalam `details`, bukan di dashboard utama; jika background monitor offline, tampilkan pesan yang mudah dimengerti.
6. GitHub Actions lint/typecheck/test/build dan Python/Windows semua PASS sebelum fast-forward `market-v4-preview`; `main` tetap tidak berubah.
