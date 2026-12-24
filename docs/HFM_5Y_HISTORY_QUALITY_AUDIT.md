# HFM XAUUSDc — audit histori sebelum backtest

Branch pengembangan: `feat/hfm-5y-history-quality-audit`. Fitur ini **belum di-merge ke main / Production**.

## Tujuan
Mengaudit hasil ekspor `export_5y_history.py` pada PC yang sama tanpa mengirim data pasar atau kredensial ke internet. Audit menolak metadata broker/simbol salah, OHLC rusak, waktu tidak monoton, candle belum tutup, histori awal yang tidak mencakup periode, metadata hitungan tidak cocok, dan window pengambilan MT5 yang gagal.

**Batasan:** PASS tidak menjamin seluruh candle intraday tersedia (misalnya gap downtime broker yang tampak seperti akhir pekan), tidak membuktikan harga cocok dengan referensi independen, dan tidak menjadikan strategi profitable. Statistik gap hanya indikator untuk pemeriksaan berikutnya. Histori M5 lima tahun sering tidak tersedia utuh di terminal; jika kurang, nyatakan periode yang sebenarnya, jangan sebut hasil backtest lima tahun.

## Perintah PowerShell

Jalankan setelah ekspor selesai dari folder `tools\mt5_bridge` pada ZIP branch ini:

```powershell
.\.venv\Scripts\python.exe .\audit_5y_history.py --input "$env:USERPROFILE\HFM_Backtest\HFM_XAUUSDc_history_5years.json.gz" --report "$env:USERPROFILE\HFM_Backtest\HFM_XAUUSDc_audit.json"
```

Jika berstatus `FAIL`, file sumber tidak diubah. Lihat informasi cakupan masing-masing timeframe serta pesan warning. Jalankan test offline:

```powershell
.\.venv\Scripts\python.exe -m unittest -v test_audit_5y_history.py
```

## Gerbang backtest selanjutnya

1. Pastikan audit integrity PASS serta periksa apakah gap panjang jatuh pada akhir pekan, hari libur, atau outage broker.
2. Periksa kemiripan harga dan timestamp terhadap chart MT5 untuk sampel periode acak, terutama beda timezone/DST.
3. Tentukan biaya transaksi dari spesifikasi simbol HFM dan spread yang terekam; ekspor ini tidak memuat tick ask/bid historis lengkap, slippage, maupun swap.
4. Jalankan uji walk-forward out-of-sample dan skenario pesimis untuk spread/slippage. Hindari look-ahead (hanya candle yang sudah tertutup).
5. Paparkan profit factor, drawdown, expected value, jumlah trade, distribusi per sesi, dan sensitivitas parameter; jangan gunakan klaim tingkat akurasi tanpa ukuran sampel.
6. Tahap awal paper trading, bukan order otomatis.

**Privasi:** file hasil ekspor disimpan lokal, jangan unggah berkas jika tidak diperlukan. Laporan audit hanya ringkasan kualitas dan tidak berisi akun atau password.
