# QC Phase 4.2 — HFM XAUUSDc Live Paper Position Monitor

**Tanggal:** 8 Desember 2026 (WITA)  
**Branch:** `feat/hfm-v2-regime-pullback-research` · **PR #39 tetap Draft**  
**Scope:** Research only / NOT_READY_FOR_LIVE. **No order execution**.

## Tujuan dan batasan

Tampilan Gold kini memiliki **Phase 4.2 · Paper Position Monitor** di bawah
Forward Signal & Paper Trading. Panel menyatukan dua sumber **read-only
loopback** dari komputer pengguna:

- `GET http://127.0.0.1:8765/v1/research`: posisi paper OPEN/CLOSE
  dan statistik dari jurnal SHA yang terverifikasi. Polling sekitar 10 detik,
  tidak mengirim event broker atau menulis file.
- `GET http://127.0.0.1:8765/v1/snapshot`: harga HFM Bid/Ask dan metadata
  waktu, diperbarui sekitar 5 detik selama tab terlihat, hanya saat
  ada posisi OPEN. Browser tetap meminta izin lokal yang sudah ada.

**BUY** menggunakan Bid dan **SELL** menggunakan Ask, konsisten dengan sisi
kuotasi exit pada `paper_v2_quote_simulator.py` yang dibekukan.

**Floating mark-to-quote R** hanya representasi perubahan harga terhadap
`entryReference`, dibagi jarak risiko awal `abs(entryReference-stop)`:
- BUY: `(Bid - entryReference) / initialRiskPrice`
- SELL: `(entryReference - Ask) / initialRiskPrice`

Ini **bukan** `simulatedGrossRBeforeFeesSwaps` yang baru berlaku saat
`CLOSE`; floating mark-to-quote tidak memasukkan asumsi
exit slippage, biaya komisi, swap, gap maupun eksekusi. Tidak dihitung
profit dalam mata uang akun maupun nominal lot.

Jarak ke level:
- BUY: `Bid - stop`; `target - Bid`.
- SELL: `stop - Ask`; `Ask - target`.
Jika harga observasi melintasi level, panel hanya mengingatkan untuk
memeriksa proses simulator; **tidak** merekam atau mengirim CLOSE.

### Sumber hitung mundur

Backend `research_dashboard_local.py` sekarang meneruskan dua field
dari event `OPEN` **yang telah diverifikasi hash**:
- `paper.openPosition.timeoutAtUTC`: waktu `timeoutAtUTC` asli pada
  OPEN, bukan dibuat dari keputusan sinyal terakhir atau tanggal saat ini.
- `paper.openPosition.initialRiskPrice`: dicek terhadap entry-stop.

Field dibuat opsional pada validasi web untuk kompatibilitas respons
lama. Jika bridge belum diperbarui atau OPEN event lawas tidak punya
`timeoutAtUTC`, deadline ditampilkan **belum tersedia**, bukan direkayasa.
Status lewat batas waktu tidak pernah memaksa posisi menjadi CLOSED.

### Pemeriksaan validitas

Floating R ditahan jika respons bukan HFM/MT5/XAUUSDc/read-only,
`brokerVerified` false, snapshot bukan LIVE, Bid/Ask/spread invalid,
waktu snapshot di masa depan >5 detik / lebih lama dari 12 detik,
tick di masa depan >5 detik atau lebih tua dari 15 detik, atau umur tick
tidak konsisten dengan timestamp server. Panel mereset respons saat
permintaan snapshot gagal; setiap detik melakukan pemeriksaan kembali
supaya tidak mempertahankan angka stale. Saat posisi CLOSED di jurnal,
panel berhenti menampilkan floating dan beralih ke hasil gross R event
CLOSE yang benar-benar dicatat.

File yang **tidak disentuh**: `v2_research_signals.py`,
`backtest_v2_research.py`, `audit_5y_history.py`,
`forward_v2_signal_monitor.py`, `paper_v2_quote_simulator.py`,
manifest strategi yang dibekukan dan semua file jurnal JSONL.
Tidak ada koneksi cloud untuk kuotasi/monitor HFM.

## Perubahan

- UPDATED `tools/mt5_bridge/research_dashboard_local.py` (read-only projection)
- UPDATED `apps/web/src/lib/hfm-v2-research.ts` (optional risk & deadline guards)
- NEW `apps/web/src/lib/hfm-paper-mark-monitor.ts` (pure calculations/freshness)
- NEW `apps/web/src/components/hfm-paper-live-position-panel.tsx` (Gold UI)
- UPDATED `apps/web/src/components/hfm-v2-forward-research-panel.tsx`
- UPDATED `tools/mt5_bridge/test_research_dashboard_local.py`
- UPDATED `apps/web/tests/hfm-v2-research.test.mjs`
- NEW `apps/web/tests/hfm-paper-mark-monitor.test.mjs`.

## Cara uji di Windows — tanpa mengganggu monitor yang berjalan

**Tidak** perlu memperbarui dua modul strategi yang SHA-locked.
Tetap jalankan collector, forward signal monitor, dan paper simulator
seperti semula. Hanya bridge dan proses web yang perlu restart.

1. Buka **PowerShell** pada folder `tools\\mt5_bridge` asli yang
   menyimpan `HFM_XAUUSDc_V2A_paper_events.jsonl`, lalu:

```powershell
$base = "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge"
Invoke-WebRequest "$base/research_dashboard_local.py" -OutFile ".\\research_dashboard_local.py"
```

2. Pada terminal Bridge HFM saja, tekan Ctrl+C dan jalankan lagi
   dari folder tersebut:

```powershell
$env:HFM_MT5_TICK_CLOCK_OFFSET_HOURS="2"  # hanya jika offset +2 jam masih terverifikasi
.\\JALANKAN_BRIDGE_HFM.bat
```

3. Lihat respons baru, jangan menghapus manifest/jurnal:

```powershell
$r = Invoke-RestMethod "http://127.0.0.1:8765/v1/research"
$r.paper.openPosition | Format-List
$r.paper.lastEvent | Format-List
```

Jika saat pemeriksaan posisi sudah CLOSED, nilai
`$r.paper.openPosition` harus kosong; UI akan menampilkan event CLOSE
tanpa floating R lama. Jangan menganggap status OPEN dari laporan
sebelumnya masih berlaku.

4. Hentikan proses **Next.js saja** (Ctrl+C) lalu:

```powershell
cd "$env:USERPROFILE\\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
cd .\\apps\\web
npm.cmd run dev
```

Buka `http://localhost:3000/workspace/gold`, pastikan
Phase 4.2 menampilkan harga quote dan countdown **hanya jika**
`status=LIVE` dan paper masih OPEN. Putuskan koneksi MT5 atau
uji saat jeda pasar: floating harus menjadi **—** / WAIT. Untuk
CLOSE, bukti berasal dari jurnal paper, bukan status kuotasi.

## Gerbang QC

- GitHub Actions: unit Python synthetic, pengujian Node.js untuk
  BUY Bid/SELL Ask, timeout dan stale quote; lint, TypeScript, Next build.
- QC pengguna di Windows: harga live, timer deadline berasal dari OPEN,
  engine paper benar-benar berjalan, wait behavior ketika stale,
  dan transisi OPEN→CLOSE **belum dikonfirmasi hingga data nyata tersedia**.
- Tidak boleh merge draft PR #39 ke production sebelum hasil Windows QC
  dan security review. Sistem tetap **NOT_READY_FOR_LIVE**.
