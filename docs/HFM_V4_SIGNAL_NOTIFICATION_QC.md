# QC: Notifikasi sinyal paper Gold V4

**Cabang fitur:** `feat/hfm-v4-desktop-signal-alerts` berdasarkan `market-v4-preview`.
**Status:** preview / demo only. Tidak melakukan order atau menjanjikan win rate.

## Apa yang berubah?

- Panel Gold memiliki tombol **Aktifkan notifikasi BUY/SELL**, terpisah dari **Aktifkan pencatatan**.
- Saat diklik, Chrome dapat meminta izin notifikasi. Izin ini hanya diminta oleh tindakan pengguna, bukan secara otomatis.
- Setiap sinyal valid V4 (Bid/Ask HFM LIVE + candle broker lengkap + filter teknikal yang lolos) menghasilkan paling banyak **satu** notifikasi per sisi dan candle M5 versi strategi.
- Notifikasi menampilkan `XAUUSDc`, BUY/SELL, Entry referensi, SL, TP, serta label **PAPER**. Tidak ada tombol transaksi dan tidak ada kredensial broker.
- Preferensi dan ID sinyal terakhir disimpan di localStorage per akun login (menggunakan key jurnal V4), agar reload/refresh tidak memunculkan spam pada candle yang sama.
- Sinyal `WAIT`, harga stale/di luar rentang 15 detik, signal version tidak sesuai, SL/TP tidak masuk akal dan timestamp rusak tidak boleh memunculkan notifikasi.
- Saat diaktifkan, sinyal yang sudah terlihat saat itu dianggap sebagai baseline sehingga pemberitahuan berikutnya hanya untuk sinyal baru.
- Saat V4 WAIT, panel menampilkan **sinyal terakhir yang tercatat** dengan waktu WITA dan tulisan **historis, bukan entry sekarang** agar tidak disalahgunakan sebagai sinyal LIVE.
- Jika notifikasi desktop gagal ditampilkan meski izin diberikan, pesan dalam halaman menjelaskan kendalanya. Tidak ada push ke telepon atau layanan cloud.

## Cara mencoba pada Windows

1. Klik ikon Desktop **Market Intelligence AI V4**. Peluncur mengambil fitur dari channel `market-v4-preview` setelah dipromosikan (bukan dari Draft PR langsung). MT5 HFM dan bridge harus aktif.
2. Login, buka `http://localhost:3000/workspace/gold`, pastikan HFM `LIVE`.
3. Klik tombol **Aktifkan notifikasi BUY/SELL** dan izinkan notifikasi dari **localhost:3000** pada Chrome.
4. Klik **Tes notifikasi** untuk mencoba pemberitahuan dengan tulisan **TES — BUKAN sinyal trading**. Pastikan Chrome/Windows tidak memblokir notifikasi.
5. Biarkan browser terbuka; saat muncul sinyal baru yang benar-benar lolos filter V4, sistem menampilkan notifikasi di Desktop.
6. Klik **Matikan notifikasi** kapan saja jika tidak diperlukan. Jurnal paper tetap terpisah.

**Batasan penting:** Notifikasi browser biasa hanya berjalan selama website, browser, bridge, dan MT5 aktif. Saat laptop mati, browser tertutup atau website tidak terbuka, tidak ada pemantauan 24/7, dan tidak ada antrian notifikasi masa lalu. Tombol mengaktifkan notifikasi tidak memaksa strategi menghasilkan BUY/SELL jika hanya WAIT. Perkiraan 5 detik polling dapat melewatkan setup singkat; bukan layanan tick streaming broker. Tetap periksa risiko dan berita ekonomi sebelum mempertimbangkan perdagangan; gunakan demo/paper.

## QA teknis

- Node test murni untuk `v4SignalAlertCandidate`, `v4ShouldNotify`, `v4LatestJournalSignal`, dan per-account storage.
- GitHub CI: eslint, TypeScript, Node tests, Next build, runtime smoke, Python API/bridge, Windows launcher.
- Manual QC: aktifkan izin Chrome, verifikasi notifikasi hanya muncul untuk sinyal M5 baru di tab hidup; toggle matikan; reload; ubah akun login; browser permission deny.
- Tidak boleh mengubah `main`/Production tanpa QC owner.
