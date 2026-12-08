# XAUUSDc — Prospective M5 Sampled-Quote Outcome Audit

**Status:** Experimental research, NOT_READY_FOR_LIVE  
**Tanggal:** 8 Desember 2026 · **Branch:** \`feat/hfm-v2-regime-pullback-research\` (PR #39 draft).

## Motivasi dan bukti riil sebelum fitur

Pada 8 Desember pengguna mengonfirmasi monitor M5:

- \`observerStatus=SOURCE_VALID\`, \`dataReady=True\`
- 20 candle M5 diamati; 2 kandidat BUY, 18 WAIT
- WAIT: 15 kali tidak ada konfirmasi M5, 3 kali Bid/Ask sudah menjauh
- BUY 1: 16:10:13 WITA, \`M5_PULLBACK\`, entry indikatif 3779.35,
  SL 3772.86, TP 3789.74, RR gross 1.60; **kedaluwarsa 16:12 WITA**.
- BUY 2: 16:15:13 WITA, \`M5_PULLBACK\`, entry indikatif 3781.61,
  SL 3772.90, TP 3795.55, RR gross 1.60; **kedaluwarsa 16:17 WITA**.
- Kedua sinyal berdekatan dan searah. Keduanya **belum memiliki
  bukti kuotasi sesudah sinyal yang memadai untuk menyimpulkan hasil**.
- Paper V2-A yang berbeda masih \`BUY OPEN\`: entry asumsi 3782.28,
  SL 3766.89, TP 3813.06; deadline 19:15 WITA;
  \`exitAudit.closedPositions=0\` pada laporan tersebut.

Kedua kandidat lama akan mendapat label **NOT_MONITORED**, bukan menang
atau kalah. Data historis M5 tidak digunakan untuk memalsukan
hasil prospektif.

## Implementasi

- \`apps/web/scripts/hfm-intraday-quote-outcomes.mjs\`:
  quote-side research outcome tracker, dipanggil oleh observer yang
  sudah ada setiap kira-kira 15 detik.
- Fitur hanya dimulai untuk kandidat valid **yang diamati di masa
  berlakunya**, tidak setelah \`expiresAtUTC\`; setiap kandidat
  direkam maksimal sekali. Tidak ada order broker.
- Referensi hipotetis: entry = Ask saat sinyal untuk BUY, Bid saat
  sinyal untuk SELL, bukan harga eksekusi yang terjamin.
- Pengamatan setelah sinyal: **BUY dinilai dengan Bid; SELL dengan Ask**,
  menggunakan snapshot HFM segar yang telah lulus validasi lokal
  lengkap untuk identitas broker, candle dan timestamps.
- Saat kuotasi yang tersampel menyentuh target, status
  \`TP_OBSERVED\`; saat menyentuh stop, \`SL_OBSERVED\`.
  Kedua label **tidak berarti filled, profitable, win atau loss**:
  harga bisa menyentuh level lain di antara dua polling dan kita
  tidak mengetahui lintasan intrapoll.
- Batas pengamatan maksimum **60 menit** per kandidat; tanpa
  menyentuh level pada sampel yang terlihat, status
  \`TIME_LIMIT\` beserta mark-to-quote gross R asumsi.
- Jika tidak ada data segar kontinu **lebih dari 45 detik**,
  status \`DATA_GAP\`, grossR null, **bukan hasil yang diisi dari
  candle historis**. Gap dapat timbul jika MT5, server atau
  internet bermasalah.
- Tracking banyak kandidat pada waktu yang berdekatan diperbolehkan
  tetapi tidak dianggap sebagai return trading independen.

### Jurnal hash terpisah

\`\`\`
%LOCALAPPDATA%\MarketIntelligenceAI\intraday\m5_intraday_outcomes_v1.jsonl
\`\`\`

Format append-only SHA-256 chain. Verifikasi dilakukan pada startup,
gagal total saat file korup atau baris tidak lengkap; **tidak ada
reset atau perbaikan otomatis yang menghapus bukti lama**. Seluruh
data frozen V2-A tetap tidak diubah. File
\`m5_intraday_decisions_v1.jsonl\` juga tidak diubah oleh tracker
hasil baru.

API yang sudah ada di \`127.0.0.1:8766/v1/intraday\` menambahkan
\`outcomes\` yang berisi \`counts\`, \`results\`,
\`realizedPnlAvailable:false\`; browser menolak data rusak
atau klaim PnL. Panel baru ada di
\`http://localhost:3000/workspace/gold\`, bagian **Pemindai Peluang
Intraday M5 → Audit prospektif pergerakan Bid/Ask**.

## Cara pembaruan pada Windows pengguna

Penting: **jangan** melakukan STOP/START saat masih ada paper OPEN
yang harus terus diobservasi. Periksa:

\`\`\`powershell
$r=Invoke-RestMethod "http://127.0.0.1:8765/v1/research"
$r.paper.openPosition | Format-List
$r.exitAudit | Format-List
\`\`\`

Pembaruan **kode Next.js** aman tanpa mengubah jurnal/manifest:

\`\`\`powershell
cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
\`\`\`

Untuk mengaktifkan **proses backend observer yang baru**, harus
restart Auto Launcher, tetapi **hanya setelah paper OPEN selesai**
dan waktunya aman untuk maintenance:

\`\`\`powershell
.\STOP_MARKET_INTELLIGENCE.bat
.\STATUS_MARKET_INTELLIGENCE.bat
# Pastikan semua child managed berhenti dengan normal, lock tidak dihapus manual.
.\START_MARKET_INTELLIGENCE.bat
.\STATUS_MARKET_INTELLIGENCE.bat
.\QC_MARKET_INTELLIGENCE.bat
\`\`\`

Kemudian:

\`\`\`powershell
$o=Invoke-RestMethod "http://127.0.0.1:8766/v1/intraday"
$o.outcomes | Select-Object version,horizonMinutes,maxGapSeconds,realizedPnlAvailable
$o.outcomes.counts | Format-List
$o.outcomes.results | Format-Table -AutoSize
\`\`\`

Bila program lama belum direstart \`outcomes\` mungkin tidak
tersedia; itu bukan bukti kegagalan harga HFM. Setelah restart,
dua kandidat 16:10/16:15 akan muncul
\`NOT_MONITORED\` jika masih dalam daftar hari itu. Mereka
**tidak** dianggap TP/SL hanya berdasarkan candle berikutnya.
Kandidat baru setelah aktivasi dapat mulai dipantau.

## Pengujian dan batas interpretasi

Node offline regression menguji BUY Bid, SELL Ask, target/stop yang
tersampel, limit 60 menit, gap >45 detik, tamper chain, restart,
penolakan browser pada hasil palsu, serta larangan backfill.
Python/Windows launcher tests memastikan fungsi V2-A tetap.

**Jangan laporkan win rate, profit factor, expectancy, total profit
atau persentase keberhasilan dari status TP_OBSERVED/SL_OBSERVED.**
Monitoring tiap 15 detik dapat melewatkan pergerakan dan
intrabar stop/target sequencing, sedangkan biaya, slippage, spread
dinamis, requote, lot size, kalender CPI/NFP/FOMC, dan fill nyata
tidak diverifikasi. Hasil analisis adalah *observational research
metrics* saja. Bukti akurasi dan keamanan trading nyata masih
membutuhkan penelitian terpisah setelah data cukup.

## Kriteria QC laptop setelah pemasangan

- Bridge HFM LIVE, observer SOURCE_VALID, local API outcomes muncul.
- 2 sinyal lama tetap NOT_MONITORED, bukan hasil historis rekaan.
- Ketika ada sinyal baru yang memenuhi syarat, status OBSERVING
  dan catatan quote-side bertambah; TP/SL/TIME_LIMIT/DATA_GAP
  hanya jika benar-benar ada bukti baru.
- Jika koneksi terputus, tidak ada rekonstruksi hasil palsu.
- HFM V2-A paper event count dan hashes tidak berubah karena
  perubahan ini, selain progres alami dari engine lama.
- Tidak ada \`order_send\`, posisi broker, atau transaksi sungguhan.
