# IDX screener: evaluasi 8 saham dan koreksi gate harga/diagnosis (12 Des 2026)

## Bukti QC Windows (screenshot dari pengguna)

- Source: EODHD EOD untuk 8 saham pada sampel curated karena paket provider tidak menyediakan Screener API.
- 8 riwayat saham valid; 0 lolos setup teknikal; 0 permintaan fundamental; 0 kandidat BUY.
- Per saham dengan alasan masing-masing (alasan beririsan):
  - 7/8 RVOL20 di bawah 0,70x atau tidak tersedia.
  - 5/8 entry breakout >7% atau tidak valid.
  - 5/8 stop >8% atau tidak valid.
  - 5/8 tanpa setup BUY.
  - 4/8 di atas batas harga Rp5.000.
  - 1/8 RSI di luar 45–72.
- Angka 0 Fundamental PASS bukan bukti fundamental buruk atau API Fundamental tidak berizin, karena belum ada kandidat yang mencapai tahap fundamental.

## Perubahan produk berdasarkan bukti

1. **Harga > Rp50** tanpa batas atas; menghindari penghapusan empat saham yang valid di atas Rp5.000. Harga tinggi bukan bukti kualitas; seluruh aturan likuiditas, RVOL20, momentum, ATR, risiko, dan fundamental tetap diperlukan untuk BUY bersyarat.
2. Untuk saham `WAIT/SELL` yang memang **belum memiliki setup BUY**, jangan gandakan kegagalan entry/SL hanya karena `null`. Jarak entry dan stop hanya dievaluasi untuk setup BUY yang menyediakan entry/stop/target lengkap.
3. EODHD Screener `adjusted_close > 50` tanpa filter batas atas; fallback curated dan batas maksimal 8 riwayat per request tetap berlaku. Hasilnya bukan screening menyeluruh BEI.
4. Cache per akun pindah ke `idx_auto_recommendations_v4_price_floor` (HMAC server-side tetap digunakan) agar screen yang memakai batas harga lama tidak ditampilkan ulang.
5. UI menjelaskan aturan harga di atas Rp50 tanpa maksimum; BUY yang tidak terverifikasi tidak dipaksakan.
6. RVOL20 >= 0.70x, RSI 45–72, nilai transaksi minimal Rp1 miliar per hari, kualitas EOD, dan Fundamental PASS **tidak dilonggarkan**.

## Pengujian

- `idx-market-discovery.test.mjs`: penyaringan provider tanpa harga maksimum, saham dengan harga >Rp5.000 tidak ditolak hanya karena harga, dan saham WAIT tanpa BUY tidak mengeluarkan kesalahan jarak entry/SL semu.
- `idx-discovery-cache.test.mjs`: HMAC cache tetap memvalidasi fundamental dan stop/entry untuk saham berharga di atas Rp5.000.
- CI: synthetic-only, windows-launcher-offline, web-hfm-dashboard (lint, typecheck, market tests, Next.js build). Harus lulus sebelum user menarik perubahan.

## Batasan dan QC pengguna

Ini adalah **perbaikan seleksi dan diagnosis**, bukan optimasi alpha dari delapan observasi dan bukan validasi profitabilitas. Sangat mungkin masih 0 BUY karena RVOL rendah atau setup BUY belum terbentuk. Data EOD bukan harga eksekusi langsung; Fundamental API belum terbukti tersedia karena belum dipanggil dalam contoh ini.

Cara QC Windows tanpa menghentikan MT5/observer:

```powershell
cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
```

Buka `http://localhost:3000/workspace/stock`, refresh layar dan klik **Perbarui daftar** satu kali. Cache v4 akan mengambil data ulang sesuai batas kuota EODHD. Periksa jumlah lolos, alasan spesifik emiten, dan jika ada teknikal lolos, status fundamental. Tidak ada perubahan journal M5/V2-A atau tindakan trading real.
