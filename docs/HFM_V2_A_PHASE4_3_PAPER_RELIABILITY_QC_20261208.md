# Phase 4.3 — Paper Engine Reliability Monitoring (QC)

Tanggal: 8 Desember 2026 (WITA)  
Branch: `feat/hfm-v2-regime-pullback-research`; PR #39 **DRAFT**  
Scope: observasi read-only, **NOT_READY_FOR_LIVE**.

## Observasi yang memotivasi

Pada screenshot QC pengguna, tercatat 8 keputusan forward (2 BUY, 6 WAIT),
dengan 1 paper OPEN dan tanpa CLOSE. Kandidat BUY kedua belum tentu
menjadi paper OPEN karena simulator frozen V2-A hanya memegang satu
posisi paper pada satu waktu. Pada saat pertama masih OPEN,
`cycle()` dari `paper_v2_quote_simulator.py` memang mengutamakan
evaluasi penutupan posisi dan belum memproses kandidat selanjutnya.

**Jangan** menganggap BUY kedua sebagai transaksi, kegagalan mesin,
atau bukti keunggulan strategi. Setiap sinyal yang belum dikonsumsi tetap
tercatat di jurnal; setelah posisi pertama selesai, signal yang sudah
melewati jendela prospektif dapat diberi `SKIP` oleh simulator existing.
TIDAK dibuat `OPEN` retroaktif.

## Implementasi

- NEW `tools/mt5_bridge/research_paper_reliability.py`: fungsi
  read-only `paper_reliability()`, tanpa akses broker, tulis file,
  perubahan proses, atau modifikasi strategi.
- UPDATED `tools/mt5_bridge/research_dashboard_local.py`:
  sesudah memvalidasi SHA jurnal dan lineages, tentukan kandidat
  BUY/SELL prospektif yang belum memiliki OPEN/SKIP berdasarkan
  hash kandidat, termasuk yang tak masuk potongan 15 baris UI. Output
  `reliability` pada `/v1/research` memuat:
  `status`, `paperProcessStatus`, `openPositionPresent`,
  `openDeadlineAtUTC`, `openDeadlineOverdueSeconds`,
  `unprocessedCandidates`, `oldestUnprocessedAtUTC`,
  `oldestUnprocessedAgeSeconds`, `blockedByOpenPosition`,
  dan `flags`.
- UPDATED `apps/web/src/lib/hfm-v2-research.ts`:
  validasi versi, jenis flag, batas angka, status dan konsistensinya
  dengan `health`, `lifecycle`, `paper.openPosition`.
- NEW `apps/web/src/components/hfm-paper-reliability-panel.tsx`
  dan UPDATED panel forward Gold: tampilan antarmuka dengan pesan
  konservatif dan tidak ada tombol action/close.
- Tes `test_research_paper_reliability.py`, integrasi jurnal SHA
  `test_research_dashboard_local.py`, regression web validator
  `apps/web/tests/hfm-v2-research.test.mjs`; GitHub Actions wajib
  menjalankan tes baru.

## Arti status dan flags

- `OBSERVING`: tidak ada flag yang menuntut pemeriksaan langsung;
  **bukan** bukti proses trading sehat atau market data terkoneksi.
- `UNVERIFIED`: nama proses tidak dapat dipastikan; lock bukan
  konfirmasi proses hidup.
- `ATTENTION`: proses tidak terdeteksi, posisi OPEN melewati
  deadline, atau sinyal tidak diproses >60 detik **tanpa** posisi OPEN.
  Periksa kuotasi segar dan jendela paper; jangan hapus lock manual.
- `UNINITIALIZED`: belum ada cohort paper, bukan kondisi operasional.
- `CANDIDATES_WAITING_DURING_OPEN`: antrean saat paper OPEN. Dapat
  menjadi kasus normal seperti dua BUY dengan satu OPEN.
- `OPEN_PAST_DEADLINE`: deadline sudah dilewati tapi ledger belum
  mencatat `CLOSE`; **bukan** bukti gangguan bila quote stale.
- `UNPROCESSED_WITHOUT_OPEN`: kandidat >60 detik tanpa posisi aktif;
  ini memerlukan pemeriksaan, bukan perintah auto-order.
- `PAPER_PROCESS_NOT_OBSERVED`: bukti Windows proses tidak ada.
- `PAPER_PROCESS_UNVERIFIED`: pemeriksaan proses tidak konklusif.

Nama proses yang cocok dengan lock bukan jaminan bahwa loop MT5 sehat,
koneksi broker baik, atau memakai folder jurnal yang benar. Waktu
`lastRecordedAtUTC` hanya menunjukkan terakhir kali EVENT ditulis;
jurnal bisa tidak berubah berjam-jam sementara mesin sedang
mengamati posisi OPEN. Tidak ada heartbeat baru pada paper engine frozen
dan jangan menyatakan ada heartbeat untuk engine ini.

## Perbarui Windows tanpa mengganggu paper engine

**Pertahankan berjalan**: MT5, `JALANKAN_AUTO_FORWARD_V2_HFM.bat`,
`JALANKAN_MONITOR_SINYAL_V2_HFM.bat` dan
`JALANKAN_PAPER_V2_HFM.bat`.

1. Buka PowerShell baru di folder *asli* `tools\\mt5_bridge`
   yang memiliki `HFM_XAUUSDc_V2A_paper_events.jsonl`.
2. Tarik **hanya dua file** pembacaan:

```powershell
$base = "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge"
Invoke-WebRequest "$base/research_paper_reliability.py" -OutFile ".\\research_paper_reliability.py"
Invoke-WebRequest "$base/research_dashboard_local.py" -OutFile ".\\research_dashboard_local.py"
```

3. Hentikan **hanya** jendela bridge (`Ctrl+C`), dan jalankan kembali
   `JALANKAN_BRIDGE_HFM.bat` dari folder yang sama. Pertahankan setting
   `HFM_MT5_TICK_CLOCK_OFFSET_HOURS` hanya bila masih terverifikasi.

4. Periksa hasil terkini:

```powershell
$r = Invoke-RestMethod "http://127.0.0.1:8765/v1/research"
$r.reliability | Format-List
$r.lifecycle | Select-Object prospectiveCandidates,open,closed,skipped,unprocessed | Format-List
$r.paper.openPosition | Format-List
```

5. Di folder web clone yang sebelumnya digunakan:

```powershell
cd "$env:USERPROFILE\\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
cd .\\apps\\web
npm.cmd run dev
```

Jika Next.js sudah berjalan, hentikan **hanya jendela Next.js** dengan
Ctrl+C sebelum `npm.cmd run dev` ulang. Buka
`http://localhost:3000/workspace/gold` dan periksa bagian
**Phase 4.3 · Paper Engine Reliability**.

## QC yang masih diperlukan pada laptop nyata

- Jika tetap 2 BUY dan 1 OPEN, jumlah `unprocessed=1`, 
  `blockedByOpenPosition=True` serta flag
  `CANDIDATES_WAITING_DURING_OPEN` semestinya tampil.
- Bila paper pertama sudah CLOSED, kondisi dapat berubah setelah
  siklus simulator berikutnya. Gunakan keluaran terbaru, jangan
  memaksakan ekspektasi status lama.
- Uji reaksi terhadap proses yang sengaja ditutup **hanya bila aman
  dan sedang tidak menggangu pengumpulan aktif**; pengujian
  offline sudah mencakup `NOT_OBSERVED`.
- Keandalan loop simulator dan transisi OPEN → CLOSE tetap
  memerlukan bukti jurnal aktual. Hindari menyimpulkan keberhasilan
  strategi dari jumlah kandidat atau status proses.
- PR #39 tetap draft. Tidak ada merge/deploy/auto-trading live.
