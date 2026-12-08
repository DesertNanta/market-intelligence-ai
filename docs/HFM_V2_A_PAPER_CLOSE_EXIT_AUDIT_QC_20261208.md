# Gold HFM — Audit Hasil Paper Trading (CLOSE) dan QC

**Tanggal:** 8 Desember 2026 (WITA)  
**Branch penelitian:** `feat/hfm-v2-regime-pullback-research` · **PR #39 masih draft**  
**Mode:** `LOCAL_READ_ONLY`, `NOT_READY_FOR_LIVE`. Tidak ada order atau akun finansial di server.

## Tujuan

Menambah bukti setelah suatu paper trade benar-benar selesai, bukan
menduga menang/kalah ketika jurnal masih berstatus `OPEN`.

Data sumber adalah jurnal hash-chain HFM XAUUSDc yang sudah diverifikasi.
Satu catatan OPEN dipasangkan ke CLOSE berdasarkan `tradeId`
**hanya di proses lokal**; ID dan hash tidak pernah dikirim dalam
ringkasan audit yang baru.

Audit hanya melaporkan detail ketika simulator mencatat event CLOSE:
- Arah BUY/SELL, waktu OPEN/CLOSE dan lama posisi.
- Entry, stop, target, risiko awal.
- Quote exit *yang teramati* dan harga exit *yang diasumsikan*.
- Alasan CLOSE: `SAMPLED_STOP_TOUCH`,
  `SAMPLED_TARGET_TOUCH`, atau `MAX_32_M15_ELAPSED`.
- R gross hipotesis (belum komisi, swap, gap, dan eksekusi riil).
- `arithmeticVerified` hanya berarti hasil gross R sesuai
  **angka-angka yang diklaim pada jurnal**, bukan validasi tick historis
  broker ataupun fill order. Bila data harga exit tidak lengkap,
  laporkan `insufficientEvidenceCloses`, bukan menyatakan berhasil.

Persamaan dari simulator frozen:
- BUY: `(exitPriceAssumed - entryReference) / initialRiskPrice`.
- SELL: `(entryReference - exitPriceAssumed) / initialRiskPrice`.
- `initialRiskPrice = abs(entryReference - stop)`.
- Harga exit asumsi tidak boleh lebih menguntungkan dari quote pada sisi
  eksekusi setelah slippage keluaran yang diasumsikan.
- Stop/target harus sesuai quote exit yang teramati pada sisi benar.
- CLOSE `MAX_32_M15_ELAPSED` tidak boleh lebih awal dari deadline OPEN
  jika deadline tersedia.

**Tidak ada bukti profit broker, stop/target tick path intrapoll,
nilai lot, biaya riil, atau profit net.** Statistik strategi baru
layak direview dengan ukuran sampel memadai, dan bahkan >=30 paper
trades bukan konfirmasi performa trading nyata.

## Implementasi

- NEW: `tools/mt5_bridge/research_paper_exit_audit.py` — fungsi pure
  `audit_paper_exit()` tanpa MT5/network dan tanpa write.
- UPDATED: `tools/mt5_bridge/research_dashboard_local.py` —
  menambah `exitAudit` ke `GET /v1/research` sesudah validasi
  manifest, strategi SHA, jurnal dan lifecycle.
- UPDATED: `apps/web/src/lib/hfm-v2-research.ts` —
  parser strict audit harga/CLOSE/gross R dan reconciliation
  `exitAudit.closedPositions = paper.closes`.
- NEW: `apps/web/src/components/hfm-paper-exit-audit-panel.tsx`.
- UPDATED: `apps/web/src/components/hfm-v2-forward-research-panel.tsx`
  — panel baru hanya dalam bagian
  **Riwayat & diagnostik lanjutan (opsional)**, tertutup secara default.
  Dashboard Gold harian tetap ringkas.
- Tes Python dan Node.js untuk posisi OPEN tanpa CLOSE, BUY/SELL,
  hasil gross R yang tidak cocok, salah alasan exit, slippage asumsi
  tidak konsisten, timeout palsu, data legacy tanpa bukti harga,
  serta respons web yang cacat.
- Tidak ada perubahan pada strategi `v2_research_signals.py`,
  `backtest_v2_research.py`, `audit_5y_history.py`, monitor paper
  frozen, signal monitor frozen, manifest, maupun JSONL yang tersimpan.

## Instalasi aman di Windows

Lakukan setelah CI Github Actions hijau. Jangan memutus kolektor atau
Paper Engine. Pembaruan Python hanya di folder `tools\\mt5_bridge`
**asli** yang memuat manifest dan jurnal:

```powershell
if (-not (Test-Path ".\\HFM_XAUUSDc_V2A_paper_manifest.json")) {
    throw "Buka PowerShell di folder tools\\mt5_bridge asli terlebih dahulu"
}

$base = "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge"
Invoke-WebRequest "$base/research_paper_exit_audit.py" -OutFile ".\\research_paper_exit_audit.py"
Invoke-WebRequest "$base/research_dashboard_local.py" -OutFile ".\\research_dashboard_local.py"
```

Hentikan **Bridge HFM saja** dengan Ctrl+C dan jalankan
`JALANKAN_BRIDGE_HFM.bat` kembali. Tetapkan offset tick `+2`
hanya bila timestamp broker sudah diverifikasi masih sesuai.

```powershell
$r = Invoke-RestMethod "http://127.0.0.1:8765/v1/research"
$r.exitAudit | Select-Object version,closedPositions,arithmeticVerifiedCloses,insufficientEvidenceCloses,reasonCounts | Format-List
$r.exitAudit.recent | Format-Table side,openedAtUTC,closedAtUTC,exitQuoteObserved,exitPriceAssumed,reason,grossRBeforeFeesSwaps,arithmeticVerified
```

Jika `closedPositions=0`, jumlah 0 dan daftar kosong **benar**. Tidak
boleh memaksa CLOSE, entry manual, menghapus lock, atau mengulang
paper dari masa lalu.

Update Next.js saja:

```powershell
cd "$env:USERPROFILE\\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
cd .\\apps\\web
npm.cmd run dev
```

Jalankan kembali Next.js setelah menghentikan **hanya** jendela lama
dengan Ctrl+C. Di `http://localhost:3000/workspace/gold`,
buka menu **Riwayat & diagnostik lanjutan (opsional)**, lalu
**Audit Hasil Posisi Simulasi**.

**QC real data di laptop masih perlu diperiksa** walaupun tes sintetis
CI lulus. Jangan merge ke main/production sampai QC end-to-end selesai.
