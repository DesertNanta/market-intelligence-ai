# Gold XAUUSDc — panduan diagnosis WAIT

**Sumber real-time:** HFM MT5 di laptop Windows, bukan CSV, bukan harga EODHD tertunda. Status LIVE tidak menjanjikan sinyal BUY/SELL. **Tidak ada eksekusi otomatis.**

## Cara membedakan dua jenis WAIT di Gold Preview

1. Buka MT5, login HFM, tampilkan `XAUUSDc` di Market Watch. Jalankan bridge Python dengan path terminal dan offset yang sudah diperiksa sebelumnya.
2. Buka `http://127.0.0.1:8765/v1/snapshot` pada PC yang sama. Pastikan `brokerVerified:true`, `status:"LIVE"`, `quote.bid/ask` sesuai Market Watch pada saat yang hampir bersamaan, serta M5/M15/H1/H4 tersedia.
3. Buka link **Preview untuk commit terakhir**, login → Gold, klik **Hubungkan MT5 lokal**. Chrome bisa meminta izin akses jaringan lokal. Buka panel **HFM · METATRADER 5 · LOCAL MARKET BRIDGE**, jangan menyimpulkan dari panel riset EODHD/TradingView terpisah di bawah.
4. Dua status berdampingan harus terlihat **Koneksi harga broker** dan **Penyaringan setup trading**.
   - `Koneksi = OFFLINE / WAIT DATA TIDAK VALID`: baca blocker tepat di kolom kiri dan pada Validasi Sumber. Tidak boleh ada harga stale yang tampak LIVE.
   - `Koneksi = LIVE`, `setup = WAIT TEKNIKAL`: **bukan error**. Baca penyebab teknikal di atas chart; tunggu konfirmasi pasar sesungguhnya, jangan ganti WAIT menjadi BUY/SELL paksa.
   - `Koneksi = LIVE`, `setup = BUY_LIMIT/SELL_LIMIT · RISET`: hanya rencana teknikal **read-only**, belum izin entry. Periksa berita CPI/NFP/PPI/FOMC, biaya, slip, dan ketentuan broker secara manual.
5. Jika tetap sulit, kirim screenshot **dua kotak status** dan teks **Penyebab utama WAIT** (tanpa detail akun, balance, atau kredensial). Jangan mengunggah seluruh ratusan candle.
6. Uji error: tekan **Ctrl+C** pada PowerShell yang menjalankan bridge. Dalam waktu singkat status sumber harus menjadi WAIT/OFFLINE; jika masih tampak LIVE setelah 15 detik berarti QC gagal.

## Daftar alasan WAIT teknikal (urutan guard)

- H4 dan H1 belum sama-sama bullish atau bearish berdasarkan EMA20/50/200.
- Tidak ada BOS/CHoCH M15 yang **terkonfirmasi dengan candle tertutup** searah tren dalam 16 bar terbaru; atau struktur terakhir bertentangan.
- Ada sweep likuiditas M5 berlawanan dalam 3 bar tertutup terbaru.
- RSI14 dan MACD M15 belum mendukung, atau posisi terhadap EMA50 M15 tidak sesuai.
- Momentum M5 belum mengonfirmasi arah dengan candle tertutup.
- ATR M15 di luar rentang riset, spread terlalu lebar, atau harga telah menjauh dari M15.
- EMA20 M5 tidak dapat memberi **BUY LIMIT di bawah Ask** / **SELL LIMIT di atas Bid** dalam rentang yang dekat dan wajar.
- SL tidak sesuai batas broker atau volatilitas; pivot H1 tidak memberi ruang teoritis minimal 3R. Entry/SL/TP harus kosong jika WAIT.

Setiap blocker harus tetap **fail closed**. Tidak boleh mengubah syarat tanpa pengujian historis hanya demi memunculkan sinyal. Sistem ini tidak memberikan probabilitas kemenangan yang telah diuji, dan kalender makro real-time belum terpasang.

## Cakupan QC

Pembaruan UX memperlihatkan alasan sumber dan strategi **di atas chart** serta meneruskan blocker spesifik ketika snapshot tidak segar, bukan selalu "Bridge belum terhubung". Validasi tetap memeriksa timestamp browser setiap detik; halaman Production belum berubah karena PR masih Draft.
