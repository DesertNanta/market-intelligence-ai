# Keputusan Pemilik Produk — Market Intelligence AI
**Tanggal:** 2026-12-03  
**Status:** Owner requirements / acceptance baseline; **bukan bukti fitur telah diimplementasikan**.  
**Basis:** Jawaban pemilik terhadap 25 pertanyaan. Berlaku untuk pengembangan setelah Draft PR #20.  
**Rilis:** Draft/Preview untuk QC. Tidak ada merge atau promosi Production tanpa persetujuan pemilik.

## 1. Keputusan produk (sumber: pemilik)
- XAUUSD dan saham BEI **sama penting**; hanya untuk penggunaan pribadi.
- Mesin analisis otomatis memantau peluang pasar dan memberikan **notifikasi di aplikasi**; **tidak** mengirim order otomatis.
- Broker utama **HFM**, simbol aktual **`XAUUSDc`** (akun Cent). Belum ada konfirmasi MT4/MT5; desain penghubung broker harus netral terhadap pilihan terminal dan prioritas implementasi MT5 perlu dikonfirmasi saat tahap pemasangan.
- Gold **intraday**; top-down multi-timeframe (H4 tren, H1 struktur, M15 setup, M5 konfirmasi), bukan mengandalkan H1 saja.
- Mesin memilih order yang cocok dengan setup, bukan selalu LIMIT: MARKET hanya saat benar-benar sesuai quote terverifikasi, BUY/SELL LIMIT saat retest, STOP saat breakout valid. Tidak boleh menyarankan harga historis jauh dari harga broker. Jarak entry **dinamis** menurut ATR/struktur/spread, bukan offset USD acak.
- Metode yang ingin dibandingkan: price action dan support/resistance; EMA20/50/200; RSI, MACD, ATR; BOS/CHoCH/Order Block/FVG; liquidity sweep dan supply/demand; pola candlestick; Fibonacci; pembobotan dengan backtest. Indikator bukan bukti profitabilitas dan harus diuji terpisah.
- Jika tidak ada konfirmasi, **WAIT tanpa level transaksi yang seolah layak**. Preferensi target **RR >=3R**, dengan **5R sebagai target lanjutan** *hanya jika didukung struktur pasar*. Tidak boleh memaksakan SL kecil atau TP proyeksi semata supaya RR terlihat tinggi.
- Mode analisis berita khusus **CPI, NFP, PPI, FOMC**, terpisah dari analisis teknikal biasa; jadwal/actual/consensus harus menyebut sumber, zona waktu, status, serta waktu verifikasi. Jika tidak terverifikasi: berita UNKNOWN dan veto kesiapan entry.
- Gold market price berasal dari **quote HFM XAUUSDc**, bukan EODHD XAUUSD.FOREX sebagai otoritas eksekusi. Quote harus mencakup bid, ask, broker/server timestamp, spread, digit, tick size, stop level, contract size, volume min/step, dan status sesi. Harga vendor alternatif boleh ditampilkan sebagai pembanding yang ditandai DELAYED/INDICATIVE.
- Saham BEI dibagi strategi **scalping, BSJP, swing, investasi**; harga **strictly > Rp50 dan <= Rp5.000**. Basis utama chart, volume/frekuensi/nilai transaksi, likuiditas, dan struktur harga. Fundamental adalah **penyaring pendukung** yang terlihat, bukan kewajiban lulus semua ambang fundamental sebelum masuk semua tipe shortlist. Daftar spekulatif harus diberi label risiko dan tidak boleh diklaim 'fundamental bagus' bila datanya tidak mencukupi.
- Target mencakup **seluruh emiten BEI yang valid dari sumber data**, bukan sampel 8 emiten; hasil harus menyebut cakupan scan aktual dan waktu data. Jangan klaim full-universe saat feed/kuota hanya memungkinkan sampel.
- Saham menampilkan sinyal, entry, SL, TP, candlestick, RVOL, turnover, frekuensi, indikasi akumulasi/distribusi broker **hanya jika feed asli tersedia**, ringkasan fundamental, confidence **heuristic score (bukan probabilitas profit)**, alasan, risiko, timestamp, provenance.
- UI sederhana + Advanced; dashboard otomatis tanpa keharusan menggunakan AI chat. Notifikasi **in-app**. Fitur jurnal, performance evaluation, dan backtesting berkembang setelah sumber data/sinyal stabil.
- Biaya eksternal **Rp0/bulan**, tidak berlangganan/pembelian otomatis. Sistem boleh menampilkan COVERAGE_LIMITED dan data unavailable. Jangan menyamarkan delayed atau missing sebagai real time.

## 2. Gap terhadap Draft PR #20 yang sudah ada
| Kebutuhan terpilih | Kondisi Draft PR #20 | Aksi berikutnya |
| --- | --- | --- |
| HFM XAUUSDc live broker | EODHD Forex delayed; manual broker quote tidak terverifikasi | Broker bridge read-only; validasi identitas simbol, time, quote, kontrak |
| H4/H1/M15/M5 | Pivot H1 + EMA20/50/RSI/ATR | Multi-timeframe candle close, trend/structure/trigger independent |
| Strategi komposit | H1 retest LIMIT saja | Strategi calon kandidat dengan definisi matematis; konfirmasi, veto, pengujian |
| RR min 3R, opsi 5R | TP1 minimum 1.2R | Gate konservatif; jangan 'menyetel' SL/TP semata demi mencapai RR |
| WAIT bila tidak yakin | WAIT untuk beberapa guard, tetapi label bias BUY/SELL ada | Pisahkan bias arah, calon setup, terkonfirmasi, dan layak entry |
| Harga entry dinamis | <=1% serta <=1.5 ATR H1 | Aturan berdasarkan ATR + pivot + broker constraints dan volatilitas |
| BEI >Rp50 hingga <=Rp5000 | >Rp50, tidak ada batas atas | Tambahkan filter upper bound di provider + scoring + tests |
| Semua emiten BEI | Screener 25, analisis maksimal 8 | Batched/paginated cache universe EOD; realistis pada kuota gratis |
| Fundamental pendukung | Strict mandatory PASS | Tampilkan grade dan bukti; gate berbeda per strategi, risiko jelas |
| Multi-strategy stocks | Satu kategori BUY EOD | Pisahkan mode scalping/BSJP/swing/investasi dengan sumber tepat |
| Notifikasi in-app | Belum ada pemantauan background terjadwal untuk broker | Dedup/TTL, market session, alert state, UI local + status keaktifan |
| Rp0 biaya | Vercel/EODHD/Supabase free constraints | Batas kredit, caching, deferred scan; never silently upgrade |

> **Penting:** Perubahan yang membutuhkan broker live, intraday BEI, transaksi per-tick, orderbook/frekuensi broker, atau scan real-time seluruh emiten tidak dapat diklaim tersedia hanya karena user memilih fitur tersebut. Tampilkan label SOURCE_UNAVAILABLE dan jangan memberi rekomendasi eksekusi berbasis data yang belum ada.

## 3. Arsitektur yang diusulkan dan batas keamanan
### 3.1 Read-only HFM bridge
1. Proses lokal yang berjalan di terminal broker yang pengguna pasang (adapter MT5 EA atau Python MetaTrader5; MT4 perlu adapter berbeda bila terminal yang digunakan MT4). **Tidak** menerima password trading, login, atau kredensial broker di situs.
2. `SymbolInfoTick` / data terminal yang setara: baca `XAUUSDc` bid/ask dan timestamp; `CopyRates` untuk candle **yang telah ditutup** di M5, M15, H1, H4. Ambil `SYMBOL_TRADE_STOPS_LEVEL`, point, digits, tick size, contract/lot specification, sesi dan simbol identitas. Jangan mengasumsikan harga `XAUUSD.FOREX` identik dengan Cent.
3. Kirim data ke endpoint user-scoped **authenticated** memakai transport TLS dan identitas bridge berotasi, anti-replay (nonce+timestamp, bounded payload), rate limiting dan validasi schema. Tidak mengizinkan URL vendor bebas. Jangan kirim account number, balance, posisi atau token ke frontend. Endpoints harus fail closed.
4. Tick dianggap fresh hanya berdasarkan **waktu broker yang masuk akal** serta usia penerimaan server; ambang awal target <=10–15 detik ditentukan pada QC. Jika bridge mati/offline, quote kedaluwarsa, bar belum tutup, spread buruk, atau sesi tutup => WAIT/OFFLINE.
5. Penghubung lokal **hanya aktif selama terminal+komputer berjalan**. Memantau 24/5 saat komputer mati memerlukan mesin lain yang selalu hidup (mis. VPS, berpotensi berbayar); ini tidak termasuk target Rp0. Jalur tanpa bridge harus jelas DELAYED/RESEARCH_ONLY.
6. **Tidak ada fitur auto order, tidak ada broker credential collection, tidak ada callback order placement.**

### 3.2 Gold decision engine
- H4: struktur trend, EMA50/200, support/resistance penting dan ATR regime. H1: confirmed swing, BOS/CHoCH dengan syarat level close untuk menghindari lookahead. M15: zona retest/supply-demand, liquidity sweep dengan definisi wick-close terukur. M5: trigger candle closed + konfirmasi arah/momentum. MA/RSI/MACD/Fibonacci/FVG adalah **konfluensi eksperimental**, bukan klaim sumber order institusional.
- `NO_DATA -> WAIT`; `MACRO_UNKNOWN/HIGH_RISK -> WAIT`; `PRICE_STALE -> WAIT`; `SPREAD_TOO_WIDE -> WAIT`; `RR_TO_CONFIRMED_STRUCTURE <3 -> WAIT`; `BROKER_RULES_INVALID -> WAIT`.
- TP1 dari struktur terverifikasi yang menghasilkan >=3R setelah perkiraan spread/slippage; TP2 opsional hanya jika struktur terverifikasi memberi >=5R. Skenario 5R yang hanya berupa proyeksi ATR harus diberi label sebagai skenario, **bukan** target terkonfirmasi.
- Output: `BIAS` (BULLISH/BEARISH/NEUTRAL) terpisah dari `DECISION` (WAIT/BUY/SELL), `ORDER_TYPE`, `entry`, `SL`, `TP`, `RR`, data age, broker source, confidence heuristic, support/resistance, reasons/vetoes dan expiry. Semua sinyal kadaluwarsa saat tick/bar/regime berubah.
- RR tinggi tidak meningkatkan tingkat kemenangan otomatis; evaluasi nilai harapan, drawdown, profit factor, biaya aktual dan out-of-sample.

### 3.3 Equity discovery
- Universe harian: semua saham BEI dengan ticker/delisting/renaming/corporate-action metadata terverifikasi. **Cakupan aktual dihitung**: jumlah simbol tersedia, berhasil diproses, tertunda kuota, gagal vendor, dan waktu refresh. No survivorship bias dalam backtest.
- Tahap 1: `50 < close <= 5000`, cek recency dan corporate actions; avg volume20, traded value, RVOL20 (mis. >=1.2 awal sebagai parameter riset), spread/price gap jika tersedia; pertimbangkan ambang likuiditas berbeda bagi BSJP vs investasi. **Jangan menyamakan turnover perkiraan close×volume dengan data transaksi resmi.**
- Tahap 2: skoring tren (EMA20/50/200), volatilitas (ATR), breakout/retest, momentum RSI/MACD, candlestick dan risk. Frekuensi, orderbook, broker summary wajib `UNAVAILABLE` jika penyedia tidak memberi feed; tidak boleh disimpulkan dari EOD volume.
- Tahap 3: fundamental quality/support dengan laba, ROE, arus kas, utang, EPS, P/E, tahun laporan, dan sumber. Untuk spekulatif, status fundamental FAIL/UNKNOWN tetap ditampilkan dengan peringatan; 'quality fundamental' hanya jika didukung laporan aktual.
- Hasil dipisah tab: `SCALP` (butuh feed intraday nyata), `BSJP`, `SWING`, `INVEST`. Jika data intraday gratis tidak tersedia, tab SCALP = DATA_UNAVAILABLE, bukan substitusi EOD intraday.
- BEI punya layanan data real-time/delayed/EOD yang berbeda ketentuan dan lisensi; jangan mengambil data premium tanpa hak.

### 3.4 Notifikasi pribadi
- Notifikasi dalam aplikasi: perubahan WAIT→SETUP_READY (hanya ketika quote broker terverifikasi), menjelang entry, sinyal kadaluwarsa, stale feed, dan risiko berita.
- Simpan `signal_id`, `created_at`, `expires_at`, `source_version`, `market_session`, dan fingerprint `symbol+strategy+direction+zone`. Deduplicate agar tidak spam. Pastikan data per akun tetap diisolasi lewat Supabase RLS.
- Polling halaman aktif saja **bukan** monitoring ketika browser ditutup. Jika scheduler/background diaktifkan, harus memenuhi free quotas dan tidak menjanjikan 24/5 ketika broker bridge lokal mati.

## 4. Metodologi pengujian sebelum sinyal diaktifkan
- Candles closed only, broker/server time offsets, sinkronisasi timeframe, no future leak/lookahead.
- Unit/fixture bull, bear, sideways, fake BOS/CHoCH, wick liquidity sweep, bad spread, stale tick, missing broker symbol, intraday missing, price gap 3418 vs 3772, weekend/holiday, news blackout, 3R/5R gate, tick rounding, stop levels and fractional contract.
- Per strategi backtest train/validation/test **kronologis**, walk-forward/holdout, biaya spread/slippage/fee serta latency; tidak mengubah parameter hanya karena backtest in-sample bagus. Report jumlah sampel, win rate, expectancy, drawdown, profit factor dan performance across regimes, tanpa klaim sukses.
- Gabungan indikator rawan multiple testing / data snooping; bukti journal mendukung **perlunya validasi**, bukan parameter terbaik atau rasio keberhasilan 100%.

## 5. Roadmap dan QC gate
**Fase A — Persyaratan:** dokumen ini; test acceptance dan audit code/data capability. Owner sudah menjawab semua 25 poin.
**Fase B — Market data broker:** adapter HFM `XAUUSDc` read-only + quote, closed candles, specs; UI status CONNECTED/STALE/OFFLINE. Pemilik perlu mengaktifkan terminal lokal secara sadar.
**Fase C — Gold strategy:** modularize multi-timeframe, konfluensi, dinamis entry, 3R hard gate dan optional 5R, macro mode terpisah; offline fixtures + QC broker demo.
**Fase D — BEI universe:** full-universe discovery via pagination/batching *sesuai hak provider*, <=Rp5000, independent strategy score, fundamental as support, truthful transaction provenance.
**Fase E — In-app alerts:** polling/status active, event dedup/expiry, free quota observability dan user QC.
**Fase F — Evaluasi:** out-of-sample backtest, journal comparison, forward paper trading; tidak memasang auto orders.

**Release gates:** lint, typecheck, existing tests, new fixtures, CI, Preview at correct commit, real broker demo/volume checks, source freshness audit, auth/RLS isolation, consent/QC owner, *baru* pertimbangkan Production.

## 6. Sumber penelitian dan panduan yang diperiksa
Berikut bahan **untuk desain metode dan pengujian**, bukan bukti semua indikator profitable:
1. Lo, Mamaysky & Wang (2000), *Foundations of Technical Analysis: Computational Algorithms, Statistical Inference, and Empirical Implementation*, Journal of Finance. https://doi.org/10.1111/0022-1082.00265 — contoh pendekatan formal dan kuantitatif pengenalan pola.
2. Brock, Lakonishok & LeBaron (1992), *Simple Technical Trading Rules and the Stochastic Properties of Stock Returns*, Journal of Finance. https://doi.org/10.1111/j.1540-6261.1992.tb04681.x — baseline MA/trading-rule studies.
3. Sullivan, Timmermann & White (1999), *Data-Snooping, Technical Trading Rule Performance, and the Bootstrap*, Journal of Finance. https://doi.org/10.1111/0022-1082.00163 — multiple-test / data-snooping correction.
4. *Does intraday technical trading have predictive power in precious metal markets?* (2018), Journal of International Financial Markets, Institutions and Money 52, 102–113. https://doi.org/10.1016/j.intfin.2017.06.005 — analisis aturan MA intraday emas dan perak, bukan validasi kombinasi SMC spesifik ini.
5. *Trading Volume and Stock Return Relationship in Indonesia Stock Exchange (IDX) 2013–2017*, Jurnal Manajemen Bisnis. https://journal.sbm.itb.ac.id/index.php/jbm/article/view/3982 — alasan volume perlu diuji, tidak diperlakukan sebagai prediktor profit otomatis.
6. HFM account Cent / simbol XAUUSDc: https://www.hfm.com/int/id/trading-accounts/cent-account
7. MetaTrader 5 SymbolInfoTick: https://www.mql5.com/en/docs/marketinformation/symbolinfotick
8. MetaTrader 5 CopyRates: https://www.mql5.com/en/docs/series/copyrates
9. MetaTrader 5 WebRequest / allowlist dan risiko blocking: https://www.mql5.com/en/docs/network/webrequest
10. BEI layanan data, variasi real-time/delayed/EOD: https://www.idx.co.id/id/produk/layanan-data-bei/
11. BEI jam dan mekanisme perdagangan yang berlaku: https://www.idx.co.id/id/produk-layanan/jam-dan-mekanisme-perdagangan/

**Catatan:** Penelitian umum tersebut tidak membuktikan keandalan BOS/CHoCH/FVG/liquidity sweep, tidak menentukan bobot terbaik, dan tidak memberi jaminan RR3 atau RR5 menguntungkan. Keduanya harus didefinisikan secara operasional dan diuji pada feed broker sebenarnya.
