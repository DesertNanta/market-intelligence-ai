# QC — Audit Riwayat Rekomendasi BUY/SELL (satu sesi EOD setelah sinyal)

**Tanggal:** 3 Desember 2026  
**Branch:** `feat/eod-signal-outcome-audit`, dibuat dari PR #10.  
**Status rilis:** Hanya pengembangan; semua PR #2–#10 sebelumnya masih Draft. Production belum diubah.

## Latar belakang

PR #10 sudah menghasilkan rekomendasi teknikal BUY/SELL/WAIT dan entry, SL, TP1, TP2 dari candle asli EODHD tanpa upload CSV. Namun, **munculnya angka entry/TP sama sekali tidak membuktikan bahwa strategi pernah berhasil**. Karena hanya ada OHLC harian, urutan entry/SL/TP, bid/ask, likuiditas dan fill broker belum diketahui.

Fitur `signal-outcome-audit.ts` menilai **apakah level rekomendasi historis masuk dalam rentang candle EOD berikutnya**, tanpa menggunakan candlestick masa depan ketika menentukan rekomendasi hari sebelumnya. Audit ini bukan backtest order/fill, win rate, atau estimasi expected return.

## Metode kausal

1. Batasi hingga **120 sesi historis sebelumnya** dengan candle cukup untuk EMA50, RSI14, ATR14.
2. Untuk setiap akhir sesi historis `t`, ambil **hanya** candle `0..t`.
3. Jalankan `inspectCandleQuality(prefix)` dan `generateConditionalEodPlan(market,symbol,prefix,quality,closeTime(t))`. Rekomendasi dan levelnya dihitung tanpa candle `t+1`.
4. Kecualikan `WAIT` dan level watch-only. Nilai hanya setup utama BUY/SELL atau level keluar IDX dari sinyal historis yang **benar-benar memenuhi aturan**.
5. Bandingkan **OHLC sesi t+1 saja** terhadap entry, SL, TP; plan otomatis kedaluwarsa setelah sesi berikutnya.
6. Untuk saham IDX, SELL adalah pengamatan **exit saham yang sudah dimiliki**, bukan short atau profit dari posisi SELL. Untuk XAUUSD, SELL adalah skenario **short hipotetis** atas referensi OTC EOD.
7. Simpan hanya **12 observasi historis terbaru** dan total per kategori, tanpa database, penyimpanan akun, atau pemanggilan provider tambahan. Tidak ada order, notifikasi, cron, alert, atau angka palsu.

## Kategori dan asumsi hasil

| Status | Arti |
| --- | --- |
| `NO_TRIGGER` | Harga entry tidak masuk rentang OHLC sesi berikutnya |
| `ENTRY_RANGE_ONLY` | Entry masuk rentang, TP/SL tidak terbukti tersentuh dalam sesi itu |
| `TP1_RANGE_TOUCHED` | Rentang mencapai TP1; **bukan profit atau fill** |
| `TP2_RANGE_TOUCHED` | Rentang mencapai TP2; **bukan profit atau fill** |
| `STOP_RANGE_TOUCHED` | Entry terjadi pada OPEN (tepat pada level), lalu rentang menyentuh SL; **bukan P/L nyata** |
| `AMBIGUOUS_INTRABAR` | SL dan TP sama-sama di dalam rentang, atau SL bisa mendahului entry; urutan intraday tidak tersedia |
| `OPEN_GAP_UNPRICED` | OPEN melewati entry: **harga fill tidak boleh dianggap sama dengan entry** |
| `EXIT_ALERT_RANGE_TOUCHED` | Level keluar saham IDX tercakup dalam rentang; bukan bukti order keluar/short |

**Kritis:** Pembukaan tepat pada entry dapat menjadi observasi; pembukaan melampaui entry menuntut penetapan harga broker sebenarnya. Ketika breakout terjadi intraday dan SL juga berada dalam rentang, keduanya bisa terjadi dalam urutan berbeda sehingga **jangan otomatis menyatakan TP atau SL tercapai setelah entry**. Jika hanya TP yang masuk rentang dan SL tidak, kategorinya tetap sekadar *range touched*, bukan win.

## Persyaratan QC

- [ ] CI unit test: klasifikasi BUY dan SELL XAU, kegagalan trigger, TP1, TP2, SL, SL/TP bersamaan, gap OPEN, entry belakangan, IDX exit-only, candle invalid dan urutan waktu.
- [ ] CI regression: semua tes analisis saham/Gold, skor riset, backtest, TypeScript, build, API dan runtime smoke PASS.
- [ ] Preview deployment harus READY pada SHA persis. Sebelumnya Vercel menolak build PR #9/#10 karena `build-rate-limit`; jangan menganggap Preview lama mencakup audit baru.
- [ ] API IDX dan XAUUSD tanpa login tetap `401 AUTH_REQUIRED`; tidak ada token data provider pada respons.
- [ ] QC akun pengguna: periksa BBCA, BBRI, TLKM dan XAUUSD. Data XAUUSD.FOREX hanya bisa diakses jika lisensi/paket EODHD tersedia; jika tidak, jangan ganti dengan PAXG/futures atau menampilkan sinyal palsu.
- [ ] Cocokkan satu outcome terhadap OHLC historis provider pada tanggal yang **sama**, dan telusuri urutan intraday jika ingin memvalidasi fill.
- [ ] Jangan merger ke `main` / Production sebelum PR #2→#10 disetujui dan PR audit ini lulus gerbang yang sama.

## Batas yang tidak boleh disembunyikan

Tidak ada rekomendasi live/broker, spread/bid-ask, margin, posisi nyata, biaya swap/komisi, calendar CPI/NFP/FOMC, tick BEI, corporate-action adjustment, data intraday, model probabilitas, atau generalisasi strategi. **Angka TP tersentuh tidak boleh dinyatakan win rate.** Satu sesi historis hanya memperlihatkan rentang yang mungkin, bukan jalur harga intraday.

Fitur ini dibangun tanpa permintaan data EODHD tambahan: audit memakai histori yang telah diterima endpoint terautentikasi. Jika biaya waktu komputasi historis menjadi masalah di Production, jumlah sesi evaluasi harus dibatasi dan diprofilkan; jangan mengganti dengan cached signal yang tidak jelas asalnya.
