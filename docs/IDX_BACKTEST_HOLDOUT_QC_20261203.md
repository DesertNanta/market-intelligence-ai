# IDX Backtest — Kronologis 70/30, Benchmark Pasif, dan QC

**Tanggal:** 3 Desember 2026
**Branch:** `feat/idx-walkforward-benchmark-qc` (di atas PR #7, bergantung pada PR #2–#7).

## Tujuan dan cakupan

Pengembangan ini menambahkan **evaluasi temporal retrospektif** pada simulasi strategi EOD EMA20/EMA50, serta pembanding *passive buy-and-hold* menggunakan asumsi biaya yang sama. **Bukan** optimasi strategi, real-time trading, pengujian live, ataupun klaim profitabilitas.

- Pembagian berdasarkan **urut waktu**, bukan random: 70% candle pertama = periode awal; 30% terakhir = holdout. Minimal **130 candle**, supaya periode awal memuat >=90 candle dan warmup EMA50 dapat berlangsung.
- Parameter EMA20/50 tetap **dibekukan**; tidak ada pencarian parameter berdasarkan holdout. Tidak ada kalibrasi atau pemilihan strategi berdasarkan hasil periode akhir.
- Periode awal menjalankan strategi secara terpisah pada **candle awal saja**.
- Periode holdout menggunakan seluruh data *sebelumnya hanya untuk menghitung indikator kausal EMA*; **tidak** membawa posisi, sinyal pending, modal hasil trade, atau riwayat P/L periode awal. Sinyal baru dapat terbentuk mulai penutupan sesi pertama holdout, dan transaksi baru dapat terjadi pada **open sesi berikutnya**.
- Strategi mengunci harga transaksi setelah penutupan candle sinyal (t) ke open berikutnya (t+1); tidak membeli pada close candle yang sama.
- Pembanding pasif memilih harga open setelah **sesi sinyal pertama yang layak** pada tiap segmen; tersedia mulai sesi warmup ke-51 untuk periode awal dan setelah sesi pertama holdout untuk segmen akhir. Pembanding menggunakan **ekuitas, fee beli, dan slippage** yang sama, membeli hanya **lot penuh 100 saham**, kemudian menandai nilai posisi ke penutupan terakhir tanpa memaksakan penjualan/komisi jual.
- Apabila modal tak cukup membeli satu lot, return pembanding **null** dan selisih performa juga null, bukannya mengarang angka 0%/terlihat netral.
- Evaluasi menyajikan % return strategi, % return referensi pasif, selisih poin persentase (pp), drawdown maksimum, transaksi tertutup dan tanggal pengujian masing-masing.
- Simulasi full-series sekarang menghasilkan `equityCurve` (setelah biaya simulasi pengguna) per sesi, ditampilkan sebagai line trace dan dilabeli *mark-to-close*.
- Tidak ada pemanggilan EODHD, database, cron, broker, AI berbayar, atau penyimpanan sesi tambahan; perhitungan murni dilakukan di browser setelah pemakai menekan tombol.

## Kualitas dan keterbatasan

- **Bukan walk-forward optimization**: hanya satu pemisahan 70/30 kronologis. Tak ada retraining, validasi banyak window, walk-forward dengan parameter selection, ataupun data pasar masa depan.
- **Bukan perbandingan portofolio sempurna**: strategi aktif menerima sinyal setelah EMA siap; pembanding pasif membeli sekali pada sesi pertama yang layak dan tetap memegang. Keduanya memiliki modal, biaya dan batas lot serupa, tetapi profil waktu di pasar berbeda.
- **Tidak memperhitungkan corporate action split/dividen**, suspensi, batas auto rejection, spread, pajak, kedalaman order book, partial fill, delisting/survivorship, atau biaya pendanaan. Harga EOD tanpa penyesuaian dapat mendistorsi hasil secara serius.
- Drawdown menggunakan ekuitas yang ditandai **di penutupan saja**, tidak mengukur risiko intraday.
- Hasil ini bukan forecast, probabilitas keuntungan, anjuran BUY/SELL, atau alasan menggantikan penilaian risiko nyata.
- Untuk perbandingan deterministik, angka input pengguna wajib eksplisit, termasuk nol biaya.
- Perhitungan masih berjalan secara lokal di browser dan tidak mengarsipkan hasil ke Supabase.

## Pengujian yang ditambahkan

- Check split 70/30 fixed dan tanggal pemisah yang benar.
- Periode holdout tidak boleh menerima trade atau ekuitas aktif sebelum tanggal awal holdout.
- Tidak boleh ada eksekusi pada candle yang sama dengan sinyal.
- Pembanding pasif harus memakai open t+1, ukuran lot penuh, dan asumsi fee/slippage yang sama.
- Ketiadaan satu lot: return referensi tidak tersedia, tidak ada angka palsu.
- Data <130 candle: status `INSUFFICIENT`, tidak menyatakan holdout telah tervalidasi.
- Riwayat datar: tidak menghasilkan trade fiktif atau win rate palsu.
- Input tanggal rusak, parameter warmup negatif/tidak bulat, atau keluar rentang ditolak.
- Kode tidak boleh memodifikasi candle EODHD asli dan hasil backtest lama harus tetap sama pada mode default.

## Gerbang QC

- [ ] GitHub Actions API tests, lint, typecheck, market tests, build, private runtime smoke PASS.
- [ ] Preview Vercel READY dan API market tanpa login tetap 401 `AUTH_REQUIRED`.
- [ ] QC manual pengguna: BBCA/BBRI/TLKM, masukkan modal dan biaya secara eksplisit, periksa output kurva ekuitas, pembagian 70/30, perbandingan biaya.
- [ ] PR berurutan #2→#3→#4→#5→#6→#7→#8 sesuai persetujuan pemilik; tidak otomatis gabung ke Production.

**Definisi selesai:** modul ini selesai jika CI, Preview dan QC manual lulus. Itu **bukan** berarti seluruh PRD Market Intelligence AI selesai; provider fundamental, makro, XAUUSD live, scanner universe, lifecycle sinyal, keamanan dan benchmark produksi masih membutuhkan pekerjaan.
