# Gold Dashboard — Penyederhanaan Tampilan Harian (8 Desember 2026)

## Keputusan UX

Penamaan "Phase 3 / Phase 4 / Phase 4.2 / Phase 4.3" adalah tahapan QC developer, **bukan** navigasi pengguna. Semuanya tidak diperlukan tampil sebagai blok terpisah pada pemantauan Gold harian.

Halaman `/workspace/gold` sekarang fokus pada dua sumber data aktif:
1. **Sinyal & Posisi Simulasi** — ringkasan sinyal riset terakhir, status paper OPEN/CLOSED, jumlah kandidat yang belum diproses, peringatan bila perlu pemeriksaan, dan satu panel harga Bid/Ask/mark R/jarak SL-TP/countdown yang sama seperti sebelumnya.
2. **HFM MT5 read-only** — chart dan analisis teknikal berbasis candle broker yang sudah tersedia.

Bagian QA rinci (`HfmV2OperationsPanel`, `HfmPaperReliabilityPanel`, `HfmSignalPaperLifecyclePanel`) tetap dapat diakses melalui **Riwayat & diagnostik lanjutan (opsional)** di dalam komponen `<details>`, tertutup secara default. Angka dan hash-chain sumber tetap divalidasi pada bridge lokal. Semua heading internal "Phase" yang tampil pada komponennya telah diganti menjadi istilah ramah pengguna.

Panel GOLD lama yang menggunakan data alternatif atau proses manual tidak lagi dirender di halaman harian: `GoldIntradayRetestPanel`, `GoldTradingViewSignalPanel`, `AutomaticGoldLookup`, dan `MarketCsvWorkbench`. **Kodenya tidak dihapus**, sehingga dataset, uji offline, dan eksperimen terdahulu tidak terganggu. Pengguna tidak perlu membandingkan sinyal XAUUSDc MT5 dengan sumber XAUUSD.FOREX yang berlainan saat memantau broker.

## Keamanan dan kompatibilitas

- **Tidak** mengubah `/v1/research`, `/v1/snapshot`, file `tools/mt5_bridge`, strategi V2-A frozen, manifest, log, jurnal, ataupun proses collector/paper/signal.
- Consent dan fixed loopback `127.0.0.1:8765` tetap berlaku; polling hanya browser lokal, tidak ada broker order.
- UI tetap membedakan sinyal BUY/SELL *penelitian* vs posisi paper, tidak menyebut kandidat tertunda sebagai order aktif, dan mempertahankan data stale lockout.
- Semua aktivitas tetap `NOT_READY_FOR_LIVE`. Perubahan hanya presentasi UI.

## QC otomatis dan manual

Github Actions perlu PASS pada lint, typecheck, Node regression tests, Next build dan Python synthetic tests. Regression `gold-dashboard-focus.test.mjs` memastikan panel lama tidak dimount dan rinci diagnostik tetap tertutup.

### Pembaruan Windows (cukup web, tanpa restart MT5)

Di terminal Next.js yang berjalan, tekan **Ctrl+C**; lalu:

```powershell
cd "$env:USERPROFILE\\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
cd .\\apps\\web
npm.cmd run dev
```

Buka `http://localhost:3000/workspace/gold` dan refresh. Periksa ringkasan 3 kartu, status proses, floating R, dan chart HFM. Klik **Riwayat & diagnostik lanjutan (opsional)** hanya saat membutuhkan detail QC.

**Jangan menghentikan** MT5, collector, signal monitor, paper engine, atau bridge. Tidak perlu mengunduh ulang file Python untuk penyederhanaan UI ini.

PR #39 tetap draft; QC visual akhir di laptop pengguna masih harus dikonfirmasi.
