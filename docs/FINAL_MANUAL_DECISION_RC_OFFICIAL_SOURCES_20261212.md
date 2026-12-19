# Market Intelligence AI — Official Data / Manual-Execution Release Candidate

Ditetapkan 12 Desember 2026 (WITA). Tujuan pengguna: sumber gratis/resmi sebisa mungkin, keputusan eksekusi manual melalui broker BEI/MT5; kelak otomatisasi hanya diuji demo, **tidak ada pembelian, langganan, atau order nyata tanpa izin**.

## Perubahan yang dieksekusi di GitHub

1. **Berita gratis resmi AS (tanpa EODHD Economic Events):**
   - Server API terautentikasi `GET /api/macro/us-high-impact` kini mengambil kalender **BLS** dari `https://www.bls.gov/schedule/news_release/bls.ics` untuk CPI, Employment Situation/NFP, PPI, dengan fallback halaman bulanan resmi `https://www.bls.gov/schedule/YYYY/MM_sched_list.htm` apabila ICS diblokir.
   - Kalender **Federal Reserve** `https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm` menyediakan *tanggal* rapat FOMC, **bukan jam rilis pernyataan**. Antarmuka dan news guard memperlakukan **seluruh hari rapat di zona New York** sebagai blackout konservatif tanpa mengarang jam pengumuman.
   - Waktu 08:30 New York diterjemahkan secara dinamis ke UTC/WITA dengan zona `America/New_York` (EST/EDT, termasuk DST). Timestamp UTC jelas, zona layar WITA.
   - Data rilis **actual, forecast, previous** sengaja `null`, karena jadwal resmi saja tidak menyediakan angka konsensus atau nilai rilis. Tidak ada arah BUY/SELL yang dikarang.
   - Kalender **wajib** BLS/Fed mencakup CPI, NFP, PPI, FOMC. Kalender **pelengkap gratis** BEA (`https://www.bea.gov/news/schedule/full`) menyertakan Personal Income and Outlays (PCE) serta rilis GDP nasional; US Census (`https://www.census.gov/retail/release_schedule.html`) menyertakan Advance Monthly Retail Trade/Retail Sales. Cakupan tambahan dilabel `AVAILABLE` atau `UNVERIFIED` secara terpisah. Berita tak terjadwal, pidato Fed, revisi, dan jam resmi statement FOMC tidak otomatis diperoleh. Jangan menganggap *no blackout detected* sebagai jaminan tidak ada semua berita besar.
   - Jika sumber wajib gagal, diblokir, terpotong, atau tidak lengkap, maupun cakupan BEA/Census pelengkap belum terverifikasi => `CALENDAR_UNVERIFIED` saat tidak ada blackout terdeteksi; bukan clear. Berita terjadwal yang sudah terverifikasi masih dapat memicu `BLACKOUT`. Cache per proses ~20m sukses / 10m error, bukan layanan berita streaming.
   - Panel M5 menyembunyikan level entry/SL/TP kandidat saat berita terblokir atau kalender belum terverifikasi; jurnal dan kandidat tidak dihapus atau diubah.
2. **Fundamental resmi BEI tanpa langganan:** tautan langsung ke portal `https://www.idx.co.id/id/perusahaan-tercatat/laporan-keuangan-dan-tahunan` pada setiap kartu WATCH BEI, dengan instruksi cek kode emiten dan tahun laporan. Proses pengambilan dan pembuktian rasio otomatis dari laporan BEI **belum tersedia**. Tidak ada `Fundamental PASS` buatan, sehingga hasil tetap WAIT atau memerlukan pemeriksaan manual. Token EODHD yang ada tetap digunakan untuk harga historis EOD, bukan untuk langganan tambahan.
3. **Eksekusi dan demo:** HFM lokal MT5 tetap read-only; paper/forward V2-A tetap frozen dan tidak disentuh. Tidak ada koneksi order, login broker, perubahan margin atau posisi, pembelian langganan, merge ke main, atau deploy otomatis dalam perubahan ini.
4. **Satu tempat penggunaan:** `http://localhost:3000/workspace/desk`, atau `BUKA_MARKET_INTELLIGENCE.bat` ketika launcher sudah berjalan; frontend polling otomatis untuk data yang memang tersedia.

## Validasi dan keterbatasan rilis

- Sintetis: parser BLS iCalendar dan halaman HTML, BEA PCE/GDP, Census Retail Sales; filter CPI/NFP/PPI, konversi EST dan EDT; FOMC tanggal (tidak salah membaca risalah, bukan FOMC announcement jam tertentu), seluruh hari New York sebagai blackout; salah data/source gagal tertutup.
- CI: Python synthetic-only, Windows launcher offline, Next.js lint/typecheck/market tests/build. **Lulus CI bukan berarti URL BLS/Fed pasti bisa dijangkau pada laptop lokal.** Bila situs official memblokir proses Next.js, status yang benar adalah NEWS UNVERIFIED.
- **Status product:** final *decision support untuk pemeriksaan manual* masih membutuhkan satu QC Windows setelah update; tidak dapat disebut `READY_FOR_LIVE` tanpa broker quote/fill dan strategi edge. Tujuan 15 Desember semula adalah *release candidate*, bukan sertifikasi profit.

## Gerbang LIVE / demo masa depan

1. Akses data broker yang sah untuk waktu sesi, bid/ask order book BEI, kondisi suspensi/ARA/ARB, lot/fee, sumber laporan emiten + audit sah.
2. HFM XAUUSDc broker contract+account currency/volume tick, quote age, spread, fills/slippage, risk cap dan kill switch.
3. Bukti backtest out-of-sample dan paper forward dengan trade-level logs, semua biaya, drawdown, stratifikasi news dan validation holdout. Pilihan manual sampai bukti mendukung.
4. Untuk demo order otomatis, gunakan akun demo terpisah, allowlist demo account, idempotency key, position cap, audit sebelum setiap order, reconciliation dan penghentian otomatis atas kegagalan. Jangan menghubungkan akun live sebelum seluruh gate selesai dan izin eksplisit pengguna.

## Satu langkah penerimaan Windows (hanya setelah CI PASS)

```powershell
cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
```

Buka `http://localhost:3000/workspace/desk`. Jika MT5/Auto Launcher aktif, tidak perlu STOP/START. Bila hanya kalender official berstatus NEWS UNVERIFIED, jangan memaksa entry; sumber resmi dapat dibuka langsung dari panel. User tidak diminta mengirim hasil PowerShell berulang; satu verifikasi tampilan end-to-end saja diperlukan untuk rilis antarmuka.

**Current branch: Draft PR #39, Issue #40. No Production deployment.**
