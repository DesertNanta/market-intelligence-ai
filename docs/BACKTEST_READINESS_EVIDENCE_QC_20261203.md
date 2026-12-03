# Market Intelligence AI — Backtest QC Preflight dan Bukti Riset Lokal

**Tanggal:** 3 Desember 2026  
**Branch:** `feat/backtest-readiness-evidence-qc`  
**Dependensi:** PR #8 (70/30 backtest), yang bergantung pada PR #7 → #2; **tidak ada merge ke main**.

## Masalah yang diperbaiki

Simulasi EMA sebelumnya bisa dijalankan hanya berdasarkan panjang 60 candle, walaupun ada *extreme overnight gap*, pergerakan >20%, sumber data salah, timestamp invalid, atau harga penutupan dari laporan berbeda dari candle sebenarnya. Dalam keadaan tertentu, hasil yang dihitung dari candle lama juga bisa bertahan saat ticker sama dianalisis ulang.

## Fitur baru

### 1. Pemeriksaan kualitas data sebelum backtest

`assessEodBacktestReadiness` mengevaluasi **seluruh candle backtest** yang diterima dari endpoint terautentikasi (bukan sekadar 85 candle chart):
- **BLOCKED**: kurang dari 60 candle, OHLC/volume invalid, tanggal duplikat/tidak kronologis/masa depan, source tidak sesuai `EODHD / IDX / IDR / UNADJUSTED_OHLC`, atau `close/date` tidak cocok dengan laporan server. Tidak ada tombol bypass.
- **REVIEW**: perubahan penutupan >=20%, gap open >=20%, jeda kalender >9 hari, atau tanggal EOD >7 hari kalender. Semua mungkin berasal dari kejadian pasar/aksi korporasi/holiday yang sah, sehingga **bukan bukti pasti vendor salah**. Pengguna harus membaca temuan lalu mencentang *acknowledgment* sebelum melakukan simulasi riset.
- **READY**: lolos pemeriksaan dasar otomatis; **tidak** menyatakan harga sudah disesuaikan corporate action, transaksi dapat dieksekusi, atau hasil trading akan menguntungkan.

Sistem tidak otomatis mengubah, melengkapi, membuang, atau menormalisasi candle historis asli.

### 2. Bukti backtest versi tetap / ekspor lokal

Setelah kalkulator menghasilkan output, tombol **Ekspor bukti QC (JSON)** mengunduh berkas lokal di browser. Dokumen memuat:
- format versi `MARKET_INTELLIGENCE_IDX_BACKTEST_EVIDENCE_V1`, timestamp, simbol, tanggal EOD, close & sumber;
- **input modal simulasi dan asumsi biaya pengguna** (dijelaskan bahwa file dapat mengandung angka modal privat);
- status/kode temuan data, equity trace per sesi, riwayat trade, evaluasi 70/30 dan pembanding pasif;
- catatan keterbatasan bahwa ini **hasil riset**, bukan order broker maupun sinyal perdagangan.

Tidak memuat API token, cookie, user ID Supabase, atau raw history EODHD secara penuh. Tidak mengunggah data ke server, dan tidak menyimpan jurnal secara otomatis. Bila audit **BLOCKED**, ekspor tidak tersedia.

### 3. Reset snapshot

Saat ticker yang sama dimuat ulang dan `retrievedAt` berubah, komponen backtest dipasang ulang sehingga angka modal, hasil lama, dan checkbox persetujuan tidak ikut menempel pada data baru.

## Pengujian otomatis

- READY dengan OHLC yang valid.
- Anomali harian/gap ekstrem dan jeda panjang menghasilkan REVIEW; tidak ada pembetulan candle otomatis.
- Input OHLC salah, tanggal duplikat, volume negatif, tanggal masa depan, dan mismatch provenance menghasilkan BLOCKED.
- Riwayat pendek ditolak, EOD lama ditandai REVIEW.
- Ekspor evidence hanya untuk snapshot konsisten, tidak mengekspos token/id, dan gagal bila input tak sesuai.
- Regresi backtest EMA/70/30 tetap dijalankan oleh GitHub CI.

## Batas yang belum diselesaikan

- Deteksi anomali hanya heuristik, **bukan** pemeriksaan aksi korporasi berlisensi (split/dividen), status suspensi, tick BEI, atau validasi harga against IDX.
- **Tidak ada pemeriksaan risiko live maupun portfolio-wide**. Tidak ada ticker delisting, order limit, pajak, auto-rejection, partial fills, dan penyesuaian corporate action.
- Ekspor lokal bergantung pada browser; data finansial pengguna harus disimpan aman dan tidak dibagikan sembarangan.
- Selain unit test, pengujian authenticated BBCA/BBRI/TLKM pada Preview tetap diperlukan sebelum rilis Production.

## QC / release

- [ ] GitHub Actions `api-tests`, `web-check` (lint, TypeScript, Node tests, build, runtime smoke) PASS.
- [ ] Vercel Preview READY untuk SHA akhir, endpoint analysis IDX dan Gold tanpa login tetap 401.
- [ ] Owner memeriksa READY/REVIEW dan file JSON lokal dalam sesi Preview.
- [ ] PR #2–#8 perlu disetujui/dirilis berurutan sebelum PR ini, tanpa auto-merge.

**Jangan klaim seluruh Market Intelligence AI / 55 butir PRD selesai** sampai seluruh dependensi provider, data riil, keamanan, dan UX terverifikasi.
