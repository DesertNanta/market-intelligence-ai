# Phase 4 QC — HFM XAUUSDc V2-A Signal-to-Paper Lifecycle Audit

**Tanggal:** 8 Desember 2026 (WITA)  
**Branch:** `feat/hfm-v2-regime-pullback-research`  
**Status:** Draft, penelitian saja — NOT READY FOR LIVE. No order execution.

## Mengapa ini dibuat

QC lokal menghasilkan observasi berikut:
- Sinyal BUY pertama tercatat `2026-12-08T03:15:13.966123+00:00`.
- Paper Engine mencatat OPEN `2026-12-08T03:15:16.182510+00:00`,
  sekitar **2,216 detik** kemudian.
- Entry hipotesis `3782.28`, stop `3766.89`, target `3813.06`.
- Status: `opens=1, closes=0, skipped=0`, jadi **belum ada**
  trade paper selesai dan win rate/PF belum terukur.
- Tidak ada order sungguhan dikirimkan ke broker HFM.

## Implementasi

- NEW `tools/mt5_bridge/research_signal_paper_lifecycle.py`:
  memetakan tiap BUY/SELL prospektif setelah cohort paper dimulai ke
  `UNPROCESSED`, `OPEN`, `CLOSED`, atau `SKIPPED` berdasarkan
  *signal hash* di jurnal signal, `signalHash` pada OPEN/SKIP,
  dan `tradeId` pada CLOSE.
- UPDATED `tools/mt5_bridge/research_dashboard_local.py`:
  endpoint `GET /v1/research` kini mengembalikan `lifecycle`
  (counts dan maksimal 15 record terakhir) setelah verifikasi source SHA,
  manifest, hash-chain ketiga jurnal, dan konsistensi OPEN/CLOSE.
  Status `UNPROCESSED` adalah status jurnal, **bukan** bukti Paper Engine
  mati; OPEN belum membuktikan fill broker. Jika peristiwa paper
  tidak cocok dengan sinyal asal atau urutannya, endpoint **fail closed**.
- UPDATED `apps/web/src/lib/hfm-v2-research.ts`:
  validasi identitas/status/timestamp/hitungan lifecycle.
- NEW `apps/web/src/components/hfm-signal-paper-lifecycle-panel.tsx`
  dan UPDATED `apps/web/src/components/hfm-v2-forward-research-panel.tsx`:
  tabel transisi dan latensi di halaman Gold, tanpa full signal hash.
- Unit test: `test_signal_paper_lifecycle.py`,
  `test_research_dashboard_local.py`, dan
  `apps/web/tests/hfm-v2-research.test.mjs`.
- GitHub Actions memverifikasi Python, Node test, lint/typecheck dan build.

**Tidak menyentuh atau mengganti** frozen `v2_research_signals.py`,
`backtest_v2_research.py`, `audit_5y_history.py`,
`forward_v2_signal_monitor.py`, atau
`paper_v2_quote_simulator.py`.
Tidak mereset cohort, tidak menciptakan posisi paper retroaktif,
tidak mengubah jurnal/manifest lama, tidak mengaktifkan trading live.

## Instalasi di Windows setelah CI PASS

Seluruh proses signal, paper dan auto-collector dapat tetap berjalan.
Hanya bridge yang perlu direstart; jangan menghapus lock.

1. Buka **PowerShell baru** di folder **asli**
   `tools\\mt5_bridge` tempat manifest dan jurnal HFM V2-A tersimpan.
   Jangan memakai clone web terpisah untuk menjalankan monitor asli.
2. Jalankan:

```powershell
$base = "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge"
Invoke-WebRequest "$base/research_signal_paper_lifecycle.py" -OutFile ".\\research_signal_paper_lifecycle.py"
Invoke-WebRequest "$base/research_dashboard_local.py" -OutFile ".\\research_dashboard_local.py"
```

3. Hentikan **hanya jendela bridge** (`Ctrl+C`). Setelah berhenti,
   jalankan kembali bridge dari folder yang sama:

```powershell
$env:HFM_MT5_TICK_CLOCK_OFFSET_HOURS="2" # hanya jika offset +2 jam masih terverifikasi
.\\JALANKAN_BRIDGE_HFM.bat
```

4. Pada PowerShell lain, QC endpoint:

```powershell
$r = Invoke-RestMethod http://127.0.0.1:8765/v1/research
$r.lifecycle | Format-List
$r.lifecycle.recent | Format-Table
```

Jika event OPEN pertama masih aktif, pola yang diharapkan:
`prospectiveCandidates >= 1`, `open=1`, `closed=0`,
`recent[-1].state=OPEN` dengan `latencySeconds~2.216`.
Jika simulator sudah menutup posisi, state dapat menjadi `CLOSED`;
jangan anggap nilai di atas tetap setelah waktu berlalu.

5. Untuk UI, di jendela Next.js tekan Ctrl+C saja, bukan monitor lain:

```powershell
cd "$env:USERPROFILE\\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
cd .\\apps\\web
npm.cmd run dev
```

Buka `http://localhost:3000/workspace/gold`. Lihat
**Phase 4 · Signal-to-Paper Lifecycle Audit**.

## Risiko & QC sebelum merge

- Pengamatan paper menggunakan sampled Bid/Ask dan asumsi slippage, bukan
  bukti fill maupun hasil broker yang bisa direkonsiliasi.
- Ketika laptop mati atau tidak ada event paper, `UNPROCESSED` tidak
  otomatis dikategorikan SKIPPED (jangan mengarang keputusan).
- Jumlah beberapa candle forward dapat meningkat melalui catch-up dari
  periode pasca-freeze, tetapi keputusan live prospektif tidak dibuat ulang.
- Windows QC dengan data jurnal asli dan proses berjalan wajib selesai,
  dan PR #39 tetap draft hingga review keamanan dan hasil uji aktual.
