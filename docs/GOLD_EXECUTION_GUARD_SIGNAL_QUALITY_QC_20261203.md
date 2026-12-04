# PR #12 — QC Sinyal 30 Sesi dan Pemeriksaan Manual Eksekusi XAUUSD

**Tanggal:** 3 Desember 2026  
**Base:** PR #11 (`feat/eod-signal-outcome-audit`) yang masih Draft; mengikuti #10→…→#2.  
**Rilis:** PR pengembangan saja; tidak mengubah `main` atau Production.

## Motivasi

Sebelumnya `generateConditionalEodPlan` menerima status anomali dari **seluruh riwayat EODHD** (termasuk kejadian lama yang telah berlalu). Satu flag aksi korporasi/hari libur lampau dapat mengubah bias teknikal sekarang menjadi `WAIT` meskipun 30 candle terbaru normal.

Selain itu, Entry/SL/TP XAUUSD EOD tidak dapat dianggap siap untuk order broker tanpa bid/ask terkini, spread, spesifikasi kontrak, kalender berita AS dan risiko margin. Mengarang hasil kalender atau broker live akan menimbulkan kesan aman yang tidak beralasan.

## A. Quality gate untuk rencana teknikal baru

- Modul baru `inspectRecentSignalQuality(candles, fullReport)` menghitung ulang anomali **30 sesi EOD terakhir**, dengan **satu candle sebelumnya** hanya untuk menghitung perubahan harga/gap candle pertama.
- Anomali yang lebih tua **tetap dihitung dan dilaporkan** secara terpisah dalam `inspectCandleQuality` (seluruh histori). Tidak menghapus atau memodifikasi data penyedia.
- API IDX dan Gold kini mengembalikan `quality` (seluruh riwayat) **dan** `signalQuality` (jendela 30 sesi dan `historicalFlagsOutsideWindow`).
- **Hanya `signalQuality.recent`** yang diberikan ke `generateConditionalEodPlan`; flag terbaru masih memblokir Entry/SL/TP dan mengembalikan `WAIT`. Data bertanggal masa depan, OHLC invalid, dan EOD usang tetap diveto oleh rencana.
- Audit outcome historis PR #11 memakai **aturan scoped yang sama** saat membangun rencana historis per tanggal. Histori harga di setiap prefiks tetap tertutup terhadap candle berikutnya.
- Ini adalah aturan QC khusus sinyal EOD dan **bukan** koreksi harga split/dividen atau pemeriksaan kalender hari libur resmi.

## B. Gold execution-readiness manual worksheet

Lembar `GoldManualReadinessPanel` menggunakan **setup XAUUSD EOD otomatis yang sudah ada**, tidak memerlukan CSV, tanpa permintaan EODHD tambahan, tanpa data privat diunggah/disimpan.

Pengguna secara opsional mengisi informasi dari broker dan kalender resmi:
- bid dan ask XAUUSD dalam USD/oz, waktu observasi (zona waktu lokal), batas spread maksimum USD/oz, cadangan slippage USD/oz;
- ekuitas yang dialokasikan USD, persentase risiko per posisi (0–5% sebagai batas validasi formulir, **bukan saran persentase risiko**), ons/troy per 1 lot **sesuai kontrak broker**, minimum lot, kenaikan lot;
- waktu terakhir memeriksa kalender berita, apakah ada event tinggi, dan waktu event berikutnya (zona waktu lokal).

Aturan **fail-closed**:
- Tanpa rencana BUY/SELL XAUUSD valid, tanpa quote **berusia ≤3 menit**, bid≥ask, spread melebihi batas input, tanggal kalender ditinjau >15 menit, atau belum diperiksa berita → `BLOCKED`.
- Bila pengguna melaporkan satu event tinggi dalam **90 menit sebelum hingga 30 menit setelah event**, `BLOCKED`. Jam blackout merupakan parameter konservatif **aplikasi**, bukan kebijakan atau jadwal resmi Federal Reserve/BLS. Kalender diperiksa pengguna secara manual; jadwal bisa berubah.
- Perhitungan lot hipotetis `riskBudget=equity×risk%/100`; `modelRiskPerOunce=|entry−SL|+spread+slippage`; `maxLots=riskBudget/(modelRiskPerOunce×ouncesPerLot)`. Dibulatkan ke bawah menurut minimum dan langkah lot yang **diberikan pengguna**. Tidak mengasumsikan setiap broker menggunakan kontrak 100 ons/lot.
- Jika modal tidak cukup minimum lot → `BLOCKED`. Bahkan ketika semua pemeriksaan lokal lolos, status maksimum hanya `MANUAL_REVIEW_REQUIRED` dan `NO_AUTOMATED_ORDER`. Tidak ada tombol `EXECUTE`, webhook broker, rekomendasi live ataupun validasi berita otomatis.
- Bila quote pengguna sudah melewati pemicu EOD, tampilkan bahwa crossover dan harga fill **tidak dapat disimpulkan** dari satu snapshot.
- Data dimasukkan **di browser saja** dan hilang ketika report baru dimuat. Tidak ada perubahan Supabase, tidak ada broker credential/secret, dan tidak ada penyimpanan data saldo.

Referensi kalender publik untuk pemeriksaan manual:
- US Bureau of Labor Statistics schedule: https://www.bls.gov/schedule/2026/
- Federal Reserve FOMC calendar: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm

**Penting:** Kalender BLS menggunakan Eastern Time untuk jadwal rilis, sedangkan input browser menggunakan zona waktu lokal perangkat. Jangan memasukkan jam Eastern Time seolah-olah sudah WITA.

## Pengujian otomatis

- [ ] Anomali lama tetap tercatat dalam audit historis tetapi tidak memblokir 30 sesi terakhir yang bersih.
- [ ] Anomali dalam 30 sesi dan boundary tepat pada sesi ke-30 tetap memblokir sinyal.
- [ ] Quote bid/ask salah atau >3 menit ditolak; spread melebihi toleransi ditolak.
- [ ] Kalender tidak dicek, waktu pemeriksaan lama, dan event blackout ±90/30 menit memblokir.
- [ ] Broker contract / min lot / lot step / modal / slippage menentukan lot simulasi secara deterministik dan fail-closed.
- [ ] Dengan isian lengkap status tetap `MANUAL_REVIEW_REQUIRED`, **tidak pernah auto-execution**.
- [ ] GitHub Actions API + web lint/typecheck/indikator, build, private runtime smoke PASS.
- [ ] Vercel Preview SHA akhir READY (bila pembatasan frekuensi build telah berakhir), IDX/Gold tanpa login tetap `401 AUTH_REQUIRED`.
- [ ] QC pengguna melalui Preview: cek BBCA/BBRI/TLKM dan XAUUSD.FOREX jika paket EODHD mengizinkan, bandingkan harga EOD dan snapshot broker secara independen.

## Batas penyelesaian dan rilis

Ini meningkatkan **riset serta pembatas keputusan**, tidak memenuhi seluruh PRD. Masih diperlukan feed broker bid/ask berizin, kalender makro terintegrasi dan terverifikasi, berita/revisi NFP/CPI/FOMC, licensing spot, verifikasi quote real, stop/execution engine, manajemen posisi, corporate action IDX, worker monitoring dan validasi statistik. 

**Jangan merger PR ini atau induknya ke Production** tanpa QC independen dan persetujuan rilis.
