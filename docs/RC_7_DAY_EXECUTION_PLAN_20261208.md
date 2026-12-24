# Market Intelligence AI — Rencana Release Candidate 7 Hari

**Dibuat:** Selasa, 8 Desember 2026 (WITA)  
**Target akhir:** Selasa, 15 Desember 2026 (WITA)  
**Repository:** \`DesertNanta/market-intelligence-ai\`  
**Branch aktif:** \`feat/hfm-v2-regime-pullback-research\` / draft PR #39  
**Target produk:** personal **research-and-decision-support MVP / release candidate**, bukan lisensi sinyal LIVE atau jaminan keuntungan.

## Batasan realitas

Perangkat pengguna (HFM MT5, konfigurasi tick jam, jurnal V2-A asli) berada
di Windows pengguna. GitHub Actions hanya memverifikasi kode dan
fixture sintetik, **bukan** pengalaman broker real. Sampai ada pengujian
manual di laptop, klaim end-to-end **belum PASS**. Perubahan tetap
pada branch review draft; **tidak otomatis merge/deploy**.

Tidak menjanjikan minimal 10 entry atau 10 sinyal valid/hari;
lebih baik WAIT daripada menjalankan trading yang buruk. Analisis baru
belum memiliki out-of-sample edge yang tervalidasi. V2-A frozen,
manifest/jurnal/lock, dan paper event tidak boleh ditimpa atau dihapus.

## Scope MVP dan kriteria penerimaan

| Area | Kondisi sekarang | Kriteria PASS release candidate |
|---|---|---|
| Auth & RLS akun | Pengujian dua akun dan Supabase watchlist/journal pernah PASS | Regresi dua arah, logout, invalid session, tidak ada data bocor |
| IDX automatic discovery | EODHD screener, peringkat teknikal dan fundamental conditional sudah tersedia | Provider real, >Rp50, liquid, EOD baru, fundamental VERIFIED, limit provider, nol ticker tidak dipalsukan |
| Gold HFM read-only | MT5 bridge LIVE dan 5 layanan launcher pernah terbukti RUNNING | Quote LIVE konsisten, M5/M15/H1/H4 valid, out-of-hours WAIT |
| V2-A forward/paper frozen | Monitor dan paper dalam observasi; 0 CLOSE saat pemeriksaan terakhir | Hash journal valid, penutupan hipotetis diaudit, tidak ada broker order |
| Pemindai intraday M5 | Browser-only fitur sudah terpasang | Observer background membaca per M5 close, tepat satu event per bar, WAIT reasons dan integrity journal |
| Dashboard sistem | Ditambahkan dalam branch | Browser pengguna menampilkan status lokal dan roadmap tanpa mengklaim live-readiness |
| Pengoperasian Windows | Setup/start/status/stop pernah QC proses PASS | Add-on M5, STOP/START normal, tidak ada child duplikat atau jurnal hilang |
| Backtest M5 | **Belum selesai** | Data M5 cukup, biaya/spread/slippage, holdout, walk-forward, skeptis data snooping |
| Security & production readiness | Draft branch, review/QC manual pending | CI PASS, origin/loopback, secrets, RLS, rollback, signed-off by user |

## Eksekusi harian

**8 Desember (Day 1 — code stabilization):**
- Audit komponen utama yang sudah tersedia di branch.
- Pemindai intraday M5 **background read-only** dengan
  \`apps/web/scripts/hfm-intraday-background.mjs\`, memakai scanner TS
  yang sama sebagai sumber keputusan, berjalan via Node 22 dan membaca
  \`GET /v1/snapshot\`.
- API loopback pribadi \`GET http://127.0.0.1:8766/v1/intraday\`
  dengan Origin/Host allowlist, tanpa order, login, token, atau akun.
- Jurnal terpisah di \`%LOCALAPPDATA%\MarketIntelligenceAI\intraday\
  m5_intraday_decisions_v1.jsonl\`: append-only, SHA256 linked, 1
  bar selesai M5 per record, keputusan WAIT maupun kandidat, tanpa
  backfill retroaktif. Skrip menolak jurnal korup, **tidak** menghapus.
- Integrasikan dengan Auto Launcher; jika worker lama sedang aktif,
  **jangan mengubah/menutupnya secara paksa**.
- Panel Gold kini menampilkan jumlah kandidat harian dari journal
  background, funnel WAIT reasons dan fallback browser jelas.
- \`QC_MARKET_INTELLIGENCE.bat\` memeriksa health tanpa transaksi.
- \`/workspace/system\` memuat status komponen dan tahapan rilis.
- Sintetik Node/Python/Windows CI tidak menggantikan Windows MT5 QC.

**9 Desember (Day 2 — audit kualitas peluang XAUUSD):**
- Kumpulkan prospektif M5 dan hitung frekuensi per sesi serta alasan WAIT.
- Buat evaluasi hasil hipotetis quote-side yang eksplisit dengan
  tick sampling interval, spread dan peringatan intrapoll path.
- Jangan menganggap harga menyentuh SL/TP sebagai fill broker.
- Bentuk metrik yang membedakan "kandidat" dari "entry nyata";
  tidak memaksa sepuluh kandidat.

**10 Desember (Day 3 — BEI discovery):**
- Audit kualitas EODHD Screener vs fallback sampel; cek harga >Rp50,
  nilai/volume transaksi, EOD staleness dan corporate actions.
- Fundamental optional/verified harus membedakan unavailable;
  "Unknown" tidak otomatis lolos.
- Tampilkan alasan masuk/keluar filter dan catat batas kredit provider.

**11 Desember (Day 4 — signal quality):**
- Audit konfluensi M5/M15/H1/H4, penghindaran spread/volatilitas,
  jarak entry dari Bid/Ask, jam sesi/berita tidak otomatis terverifikasi.
- Konsistensi BUY/SELL/WAIT antara scanner, chart, dan history;
  alasan eksplisit, tidak label BUY saat quote stale.

**12 Desember (Day 5 — UX / storage):**
- Verifikasi alur Gold dan BEI, watchlist, jurnal, pengaturan.
- Tes RLS Supabase dua akun, error storage, sesi logout dan kegagalan fetch.
- Aksesibilitas, waktu setempat WITA dan halaman responsive.

**13 Desember (Day 6 — hardening):**
- Full lint, typecheck, unit/regression, build, integration smoke.
- Windows MT5 looping, restart/STOP/Ctrl+C, log recovery, no
  journal reset, no duplicate process. Port 8765/8766 restricted.

**14–15 Desember (Day 7 — release decision):**
- Kandidat rilis **hanya setelah** semua gate yang relevan PASS.
- Instruksi install dan rollback; cek Vercel production (jika pemilik
  menyetujui), source secrets hanya server-side, Supabase RLS.
- Tetap \`NOT_READY_FOR_LIVE\` untuk eksekusi beruang nyata apabila
  edge/biaya/forward outcome belum terbukti. Kelayakan trading dapat
  membutuhkan lebih lama dari satu minggu walaupun UI selesai.

**Pekerjaan di atas adalah jadwal prioritas, bukan aksi berjadwal
yang dijalankan secara otomatis oleh ChatGPT.** Status dan hasil QC
harus dikonfirmasi melalui commit, CI dan pengujian pengguna.

## Instalasi Day 1 di Windows (tanpa mengubah folder riset asli)

Dari jendela PowerShell **baru**:

\`\`\`powershell
cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
\`\`\`

Browser Next.js dev dapat memperbarui UI secara otomatis, tetapi
**supervisor Python yang sudah hidup tidak otomatis memuat logic
launcher baru**. Periksa apakah saat ini ada posisi paper:

\`\`\`powershell
$r=Invoke-RestMethod http://127.0.0.1:8765/v1/research
$r.paper.openPosition | Format-List
\`\`\`

Jika posisi paper masih OPEN, **utamakan kontinuitas riset**:
jangan stop paksa hanya untuk mengaktifkan observer baru; tunggu
penutupan normal atau buat keputusan sadar tentang jeda data.
Jika sudah aman untuk menghentikan seluruh supervisor:

\`\`\`powershell
.\STOP_MARKET_INTELLIGENCE.bat
.\STATUS_MARKET_INTELLIGENCE.bat
\`\`\`

Pastikan managed children berhenti dan locks dilepas program sendiri;
jangan menghapus lock. MT5 dapat tetap terbuka. Lalu:

\`\`\`powershell
.\START_MARKET_INTELLIGENCE.bat
.\STATUS_MARKET_INTELLIGENCE.bat
.\QC_MARKET_INTELLIGENCE.bat
\`\`\`

Status seharusnya mencakup \`intraday : RUNNING\` (ownedByLauncher
True). Periksa juga:

\`\`\`powershell
Invoke-RestMethod http://127.0.0.1:8766/v1/intraday |
 Select-Object version,observerStatus,dataReady,dayWita,scannedM5Bars,candidatesToday
\`\`\`

Saat pasar sedang tutup, \`dataReady:false\` adalah hasil WAIT
yang benar. Tidak ada janji kandidat BUY/SELL. Buka
\`http://localhost:3000/workspace/gold\` untuk mengamati M5 dan
\`http://localhost:3000/workspace/system\` untuk kesiapan sistem.

Data journal append-only tidak berisi akun/saldo/credential,
disimpan di LOCALAPPDATA pada laptop pengguna. Jaga backup pribadi;
jangan mengunggah jurnal yang menyimpan metadata sensitif tanpa
meninjau isinya.

## Backout / rollback

Jika observer gagal:
- Jangan reset jurnal/V2-A; lihat
  \`%LOCALAPPDATA%\MarketIntelligenceAI\logs\intraday.log\`.
- Posisi paper dan strategi V2-A tetap berada pada engine terpisah.
- Jika port 8766 tidak terverifikasi, observer akan menolak proses
  ganda; STOP/START normal tidak perlu \`taskkill\`.
- Rilis ke branch production belum dilakukan; draft PR #39 tetap
  tempat review, sehingga production tidak berubah.

## Bukti QC yang harus dikumpulkan

- CI per commit: Python synthetic, Windows launcher, Node lint/typecheck
  / tests dan Next.js build.
- Screenshot \`/workspace/system\` dan panel Gold,
  output \`STATUS_MARKET_INTELLIGENCE.bat\`,
  \`QC_MARKET_INTELLIGENCE.bat\`, dan
  \`/v1/intraday\` dengan catatan WITA.
- Hasil STOP/START setelah paper posisi aman, tidak ada journal reset.
- Sampel M5 yang teramati benar-benar setelah freeze, tanpa forward
  leakage atau retrospective signal fabrication.

**Definisi selesai:** personal MVP dapat digunakan untuk monitoring
dan riset secara repeatable serta data asli terverifikasi.
**Bukan** robot trading otomatis atau sinyal harian pasti profit.
