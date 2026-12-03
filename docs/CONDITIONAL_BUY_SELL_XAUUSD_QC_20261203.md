# QC — Rekomendasi Teknikal BUY / SELL, Entry, SL, TP untuk IDX dan XAUUSD

**Tanggal:** 3 Desember 2026
**Branch:** `feat/conditional-buy-sell-tp-xauusd` dari PR #9; rangkaian PR #2→#9 masih Draft. **Tidak ada perubahan Production.**

## Permintaan dan implementasi

Pengguna meminta rekomendasi **BUY atau SELL**, **entry SELL** dan **TP**, termasuk **XAUUSD tanpa upload CSV**. Implementasi menambahkan modul *deterministik* `conditional-trade-plan.ts` yang dipanggil di server sesudah autentikasi Supabase dan setelah EODHD mengembalikan candle asli:

- Saham IDX: data otomatis `/api/market/analyze?q=BBCA` dan nama perusahaan; hasil `BUY`, `SELL / EXIT`, atau `WAIT`. **Tidak ada pembukaan short IDX**. SELL adalah pertimbangan keluar dari kepemilikan saham, sehingga **tidak ada TP SELL short saham**.
- Emas XAUUSD: data otomatis `/api/market/gold` via simbol **`XAUUSD.FOREX`**, tanpa CSV, jika paket EODHD mengizinkan. Hasil `BUY`, `SELL`, atau `WAIT` dengan level penembusan bersyarat; **SELL untuk XAUUSD merupakan skenario short hipotetis** dan memerlukan akses broker yang sesuai.
- Sama sekali tidak memakai data palsu, simulasi broker, saldo/posisi pengguna, atau API berbayar tambahan. Tidak ada penempatan order, alert atau refresh otomatis.

### Aturan teknikal / provenance

- Minimal **55 candle harian EOD** berurutan, EMA20/EMA50, RSI14, ATR14 positif.
- Bias BUY jika **close > EMA20 > EMA50**, RSI14 dalam **50–75**; bias SELL jika **close < EMA20 < EMA50**, RSI14 dalam **25–50**. Kondisi lain **WAIT**.
- Ambang volatilitas tinggi **ATR14 >10%** dari penutupan atau anomali OHLC memberi **WAIT**. Gagal validasi data/tanggal, candle lebih tua dari 7 hari kalender, riwayat kurang, tanggal masa depan => **WAIT TANPA ENTRY/TP**.
- Zona *level pemicu* berdasarkan **10 sesi SEBELUM** candle terakhir (tidak melihat masa depan):
  - BUY trigger = max(close terakhir, high 10 sesi sebelumnya) **+ 0,1 ATR14**.
  - SELL trigger = min(close terakhir, low 10 sesi sebelumnya) **− 0,1 ATR14**.
  - Stop loss = **1,5 ATR14** dari entry, arah berlawanan.
  - TP1 = **1,5R**; TP2 = **2,5R** dari entry (R = jarak entry–stop).
- Angka dihitung berdasarkan presisi OHLC penyedia, **belum disesuaikan tick BEI, bid/ask broker, slippage, spread, margin, aksi korporasi, atau likuiditas**. Level kedaluwarsa setelah candle EOD berikutnya.
- Bila bias tidak memenuhi aturan, calon level hanya tampil sebagai **skenario pemantauan alternatif**, bukan rekomendasi utama.
- **XAUUSD tidak memiliki volume OTC global terkonsolidasi**; tidak digunakan indikator RVOL palsu. **Kalender ekonomi CPI/NFP/FOMC, DXY, US10Y, dan news real-time tidak terkoneksi**: verifikasi manual wajib, khususnya sebelum trading emas.
- Hasil *inventaris tujuh pilar* sebelumnya tetap `WAIT` karena fundamental dan berita belum tervalidasi. Modul ini adalah **bias teknikal EOD bersyarat terpisah**, bukan rekomendasi lengkap tujuh pilar, probabilitas profit atau perintah transaksi.

## QC teknis

- [ ] CI GitHub: API tests, lint, TypeScript, Node regression, build dan runtime smoke.
- [ ] Vercel Preview untuk **HEAD persis** harus READY. Sebelumnya limit frekuensi build Vercel sempat memblokir PR #9; tidak boleh mengklaim Preview siap tanpa memeriksa HEAD.
- [ ] Endpoint tanpa sesi login tetap **401 AUTH_REQUIRED**, `Cache-Control: private,no-store`.
- [ ] Verifikasi data asli BBCA/BBRI/TLKM, dan akses paket **XAUUSD.FOREX** (riwayat Gold ini belum pernah diverifikasi via sesi pengguna). Tanpa entitlement XAUUSD, tampilkan kegagalan penyedia; **jangan mengganti dengan PAXG/futures**.
- [ ] Uji SELL gold pada dataset bearish: `TP2 < TP1 < entry < SL`; BUY: `SL < entry < TP1 < TP2`, RR nominal 1,5R/2,5R.
- [ ] Uji RSI campuran, dataset usang, quality REVIEW, history kurang, tanggal rusak/masa depan, harga invalid => WAIT / tanpa level transaksi bila veto.
- [ ] Uji saham dalam tren negatif: **SELL/EXIT ONLY**, tanpa short/TP.
- [ ] UI harus mempertahankan label **EOD/non-real-time**, tanggal terakhir dan disclaimer spread/berita/kalender wajib.
- [ ] Owner menguji Preview XAUUSD memakai akun Supabase, lalu membandingkan quote USD/troy ounce tanggal yang sama dengan broker atau sumber terpercaya; baru putuskan kelayakan release.

## Batasan rilis dan kesesuaian PRD

Modul ini memberikan **skenario teknikal yang diminta pengguna**, tidak menjamin arah pasar dan belum memiliki validasi makro/news/intraday. **Jangan aktifkan eksekusi trading otomatis**, mengklaim presisi entry live, atau melewati QC vendor.

Merge bertahap membutuhkan pemeriksaan PR #2→#9 sebelum PR ini, dan persetujuan rilis pemilik. Production tetap dijaga; jangan mempromosikan Preview ke domain utama hanya karena CI PASS.
