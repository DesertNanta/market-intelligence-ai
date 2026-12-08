# HFM XAUUSDc — Intraday Opportunity Scanner (eksperimental)

**Tanggal:** 8 Desember 2026 · **Branch:** `feat/hfm-v2-regime-pullback-research` · **PR #39: Draft**.

## Keputusan produk

Permintaan: lebih banyak kandidat entry manual sepanjang hari (sasaran 10).
**Tidak** menjamin minimum 10 BUY/SELL per hari, tidak mendesain generator
sinyal palsu atau memaksa eksekusi saat tidak ada setup. Sepuluh adalah
**sasaran observasi**, bukan kuota transaksi atau keunggulan statistik.
Strategi M5 baru **belum dibacktest dan belum divalidasi forward**;
jangan menyamakan label BUY/SELL kandidat dengan instruksi broker.

## Implementasi yang terpisah

- `apps/web/src/lib/hfm-intraday-opportunity.ts`: fungsi murni
  `scanHfmIntradayOpportunity()`.
- `apps/web/src/components/hfm-intraday-opportunity-panel.tsx`:
  status WAIT/kandidat, entry indikatif dekat harga Bid/Ask, SL/TP,
  gross reward/risk, alasan pola, masa berlaku, jumlah kandidat
  benar-benar diamati hari WITA dan riwayat lokal browser.
- `apps/web/src/components/hfm-mt5-readonly-panel.tsx`:
  menempatkan scanner di panel yang sudah memiliki consent,
  validasi snapshot serta polling `/v1/snapshot` setiap sekitar
  5 detik. **Tidak menambahkan permintaan koneksi atau PowerShell**
  lain, tidak mengubah bridge/backend.
- `apps/web/tests/hfm-intraday-opportunity.test.mjs`:
  synthetic data validation (BUY/SELL, expiry, stale quote, spread
  terlalu besar, data kurang dan deterministic output).
- Frozen V2-A signal engine, paper simulator, cohort journals,
  source file SHA, HFM Auto Launcher, dan PR production **tidak diubah**.
  Ini bukan modifikasi klaim keberhasilan V2-A.

## Aturan scanner

1. HFM XAUUSDc harus benar-benar `LIVE`, `brokerVerified=true`;
   waktu candle dan tick, Bid/Ask, spesifikasi minimum stop, serta
   M5/M15/H1/H4 harus lolos parser sumber lokal yang sudah ada.
2. Hanya candle M5 yang sudah **ditutup**, maksimal **120 detik**
   setelah close; candle lama **tidak** disulap menjadi sinyal live.
   Satu ID kandidat setiap arah/pola/candle yang dikonfirmasi,
   terhindar dari penggandaan polling.
3. Arah tren M15 dan H1 harus selaras menggunakan EMA20/EMA50;
   momentum candle M5 dan RSI14 dianalisis untuk pola:
   M5_PULLBACK, M5_BREAKOUT, M5_CONTINUATION. Kriteria dibuat
   lebih fleksibel daripada setup V2-A tetapi tetap memiliki filter.
4. Spread diperiksa terhadap ATR14 M5; tidak mengeluarkan
   kandidat jika spread terlalu lebar, harga menjauh dari harga
   candle konfirmasi, level stop tidak sesuai spesifikasi broker,
   risiko struktural kelewat besar, atau RR gross tidak masuk akal.
5. Entry indikatif = **Ask saat dilihat untuk BUY**, **Bid untuk SELL**,
   dibulatkan mengikuti tick symbol HFM. SL berdasar swing/ATR dan
   jarak minimal broker, TP indikatif **1,6R gross**, sebelum biaya,
   slippage, gap, dan pergerakan harga setelah observasi.
6. Status kandidat yang sudah lebih dari 120 detik adalah
   **kedaluwarsa**, bukan petunjuk market entry.
   Tidak ada pembacaan kalender ekonomi, verifikasi fill, edge
   out-of-sample, atau nilai lot/risiko modal otomatis.

## Penting tentang hitungan harian

Scanner ini melakukan perhitungan dan dedup **di browser**, dengan
`localStorage` per tanggal **Asia/Makassar**. Hitungan adalah
**kandidat teramati ketika tab Gold aktif**, bukan catatan sinyal
continuous jika browser ditutup atau ditinggalkan di background.
Kandidat yang terlewat karena aplikasi tidak terhubung **tidak
direkonstruksi secara retrospektif**. Riwayat tidak disinkronkan
ke Supabase dan tidak memengaruhi paper V2-A. Pembersihan cache atau
pergantian browser dapat mengosongkan angka.

## Memasang pada laptop

Update hanya repo Next.js di folder lama:

```powershell
cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
```

Restart **hanya** Next.js lewat STOP/START launcher **jika
launcher mengelola semua servis**; namun saat forward/paper V2-A
sedang hidup, lebih aman tidak mematikan seluruh sesi hanya untuk
mengubah UI: jalankan `STATUS_MARKET_INTELLIGENCE.bat` untuk
mengecek servis dan gunakan Next.js dev hot reload/terminal web
yang sesuai. Jika app memang butuh restart, hindari menghapus lock
HFM dan perhatikan dapat terlewatnya kesempatan saat offline.
Buka `http://localhost:3000/workspace/gold`, aktifkan consent
HFM read-only seperti biasa; scroll ke bagian harga HFM, lalu cari
`Pemindai Peluang Intraday M5` sebelum chart.

Tidak perlu memperbarui folder riset HFM lokal atau mengedit
manifest/jurnal; produk ini menggunakan snapshot bridge lama.

## QC sesudah pemasangan

- Uji saat harga HFM LIVE dan browser Gold terlihat: hitungan
  kandidat hanya bertambah bila ada setup M5 valid terbaru.
- Uji saat status stale, pasar libur, spread lebar atau browser
  offline: seharusnya WAIT; level lama tidak dipakai.
- Buka tab ulang: history yang sudah diamati hari itu tampil
  tanpa menduplikasi ID kandidat.
- Bandingkan Bid/Ask terbaru dengan harga indikatif entry,
  pastikan masa berlaku belum berakhir.
- Periksa dashboard V2-A dan posisi paper tidak berubah.

**Kebijakan QC:** Riset baru ini hanya front-end screen.
Tidak ada order_send, live order, sinyal eksekusi otomatis, atau
garansi 10 entry per hari. Perlu evaluasi expectancy, drawdown,
biaya/spread/slippage dan validasi prospektif sebelum dipakai
untuk keputusan finansial bermodal nyata.
