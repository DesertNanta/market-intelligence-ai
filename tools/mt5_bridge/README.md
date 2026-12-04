# HFM MT5 XAUUSDc — Bridge lokal READ ONLY

> **Pemakaian V4 terbaru (06.00–22.00 WITA):** Tidak perlu mengulang pengaturan Python, npm, atau offset waktu setiap hari.
> Buka MT5 HFM, kemudian klik dua kali **`MULAI_MARKET_V4.cmd`** di folder paling luar hasil ekstrak ZIP.
> Bridge V4 menguji selisih jam broker secara otomatis dari **dua tick HFM yang bergerak**; sampai lolos, sinyal tetap WAIT.
> Baca [panduan singkat V4](../../docs/HFM_V4_WITA_SIMPLE_START_QC.md). Langkah PowerShell manual di bawah masih
> disediakan untuk penelusuran masalah, bukan rutinitas harian.


**Tahap integrasi:** QC pengembangan, bukan Production dan belum menghasilkan sinyal entry dari data broker.  
**Biaya eksternal:** Rp0/bulan (menggunakan terminal MT5 dan komputer Windows milik sendiri).

Aplikasi Market Intelligence AI di Vercel **tidak dapat mengambil data langsung** dari terminal MT5 di laptop tanpa jembatan. Script ini membuat server HTTP kecil **hanya pada loopback Windows `127.0.0.1:8765`**, sehingga browser yang membuka Market Intelligence AI **di komputer MT5 yang sama** dapat membaca data broker tanpa unggah password maupun API key.

Script hanya memakai:
- `initialize()`, `terminal_info()`, `account_info()` untuk memeriksa identitas perusahaan/server broker (tidak mengirim nomor akun, saldo, atau posisi).
- `symbol_info("XAUUSDc")` dan `symbol_info_tick("XAUUSDc")` untuk Bid/Ask, spread, digit, tick size, stop-level, contract size dan lot min/step.
- `copy_rates_from_pos("XAUUSDc", ...)` untuk M5, M15, H1 dan H4; candle berjalan dibuang. Termasuk `tickVolume` yang **bukan** volume transaksi bursa.

**Tidak ada `order_send`, login berpassword, pembacaan posisi, atau pengiriman data ke server Vercel/Supabase.** `initialize()` dapat menghubungkan/menjalankan terminal terpasang yang sudah login, tetapi tidak membuat trade.

## 1. Prasyarat Windows

1. Buka **HFM MetaTrader 5 Desktop Windows**, sudah login ke akun HFM milikmu, tanpa membagikan kredensial kepada siapa pun.
2. Di `Market Watch` cari simbol **persis `XAUUSDc`**; klik kanan, **Show** bila belum terlihat. Jangan mengganti simbol menjadi XAUUSD atau XAUUSD.FOREX.
3. Buka chart Gold dan pastikan histori **minimal 200 candle tertutup** per timeframe M5/M15/H1/H4 tersedia. MT5 dapat perlu memuat histori lebih dulu; Max bars in chart juga harus mencukupi.
4. Instal **Python 3.12 Windows 64-bit**. Versi yang sudah terpasang dapat diperiksa lewat `py -3.12 --version`. Python dan terminal MT5 harus satu komputer.
5. Browser Chrome/Edge desktop yang sama. Koneksi dari HP/PC lain tidak didukung pada tahap ini.

## 2. Instal sekali (Windows PowerShell)

Clone repository melalui GitHub atau unduh ZIP cabang `feat/hfm-mt5-readonly-local-bridge`. Buka PowerShell di folder `tools\mt5_bridge`.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Jalankan bridge setelah MT5 terbuka:

```powershell
.\.venv\Scripts\python.exe bridge.py
```

Jika terminal HFM tidak otomatis terdeteksi karena ada banyak instalasi MT5, atur **path lokal** terminal (bukan kredensial):

```powershell
$env:HFM_MT5_TERMINAL_PATH="C:\Program Files\HFM MetaTrader 5\terminal64.exe"
.\.venv\Scripts\python.exe bridge.py
```

Path adalah contoh; cari lokasi `terminal64.exe` yang benar dari shortcut MT5 komputermu. Jangan masukkan password ke perintah, file, chat, GitHub, atau Vercel.

## 3. Verifikasi dari PC yang sama

Saat script berjalan, buka `http://127.0.0.1:8765/v1/health` pada browser. Harus muncul `health: LISTENING` — ini hanya berarti proses bridge aktif, **bukan** quote broker segar.

Buka `http://127.0.0.1:8765/v1/snapshot`: bila koneksi berhasil, periksa:

- `broker: HFM`, `symbol: XAUUSDc`, `mode: LOCAL_READ_ONLY`, `brokerVerified: true`.
- `status: LIVE` hanya jika tick <=15 detik dan **keempat timeframe** punya minimal 200 candle selesai. Status `PARTIAL`, `STALE`, `OFFLINE`, `BROKER_MISMATCH`, atau `SYMBOL_UNAVAILABLE` adalah alasan **WAIT**.
- `quote.bid` dan `quote.ask` dibandingkan angka **Bid dan Ask XAUUSDc pada MT5**, serta `quote.tickAt` disandingkan dengan waktu aktual.
- `specification.contractSizePerLot`, `stopsLevelPoints`, `point`, `tickSize` berasal dari simbol MT5 dan tidak boleh diganti menggunakan asumsi akun Gold standar.
- `timeframes.M5/M15/H1/H4.bars` tidak memuat candle aktif yang sedang terbentuk.

Lalu buka **Market Intelligence AI → Gold**, login, pilih **Hubungkan MT5 lokal**. Izinkan permintaan akses **Loopback/Local Network** untuk situs Market Intelligence AI **hanya jika kamu memang membuka situs tepercaya tersebut**. Jika memakai Chrome/Edge, browser terbaru dapat meminta izin eksplisit untuk koneksi ke `127.0.0.1`. Sumber web mungkin memerlukan perubahan izin browser; jika tidak diizinkan, panel menampilkan **BRIDGE OFFLINE / WAIT** (tidak memalsukan harga).

Panel akan meminta snapshot tiap **5 detik** selama tab aktif dan kembali OFFLINE jika terminal/bridge mati. Hasilnya belum dipakai oleh algoritma Gold H1 EODHD; panel tersebut tetap diberi label riset tertunda.

## 3A. Khusus HFM: harga tersedia tetapi timestamp tick MT5 maju 2 jam

Snapshot akun HFM XAUUSDc yang diterima dari pengujian pemilik pada 2026-12-03
memiliki `generatedAt=2026-12-03T15:41:37Z` dan
`quote.tickAt=2026-12-03T17:41:37Z`; tick tampak **+2 jam** dari jam UTC
komputer. Bid/Ask dan candle M5/M15/H1/H4 telah terbaca. Kode sebelumnya
menampilkan `STALE` dengan `tickAgeSeconds=-7199.9`.

**Jangan** mengubah timezone Windows, menonaktifkan pemeriksaan freshness,
atau menganggap setiap timestamp masa depan benar. Dokumentasi MetaQuotes
mengatakan data Python MT5 UTC, tetapi pada beberapa server broker
dilaporkan waktu tick mengikuti jam server; perbedaan ini harus ditentukan
per terminal dan tidak boleh dikoreksi secara diam-diam.

**Versi bridge terkini:**
- Tanpa pengaturan, kemungkinan offset bulat (mis. +2 jam) akan diberi
  `CLOCK_MISMATCH` beserta alasan. Ini tetap **WAIT**.
- Setelah memverifikasi bahwa **jam Windows benar dan tersinkron**, terminal
  memang terhubung ke server HFM yang diharapkan, serta waktu server
  broker memang +2 jam dari UTC (bukan masalah sinkronisasi Windows),
  pengguna **boleh** mengaktifkan koreksi offset secara eksplisit.
- Hentikan bridge dengan `Ctrl+C`. Jalankan dari PowerShell folder yang sama:

```powershell
$env:HFM_MT5_TERMINAL_PATH="C:\Program Files\MetaTrader 5\terminal64.exe"
$env:HFM_MT5_TICK_CLOCK_OFFSET_HOURS="2"
.\.venv\Scripts\python.exe bridge.py
```

- Buka `http://127.0.0.1:8765/v1/snapshot`. Bandingkan harga
  `quote.bid/ask` terhadap **MT5 Market Watch XAUUSDc** secara bersamaan.
  Hasil koreksi mencakup `quote.rawTickAt` (waktu mentah broker),
  `quote.tickAt` (UTC yang dinormalisasi), `quote.clockBasis:
  "EXPLICIT_LOCAL_OFFSET"`, dan `quote.clockOffsetHours:2`.
- Koreksi **hanya dianggap fresh** bila selisih waktu setelah koreksi
  sekitar -5 sampai +15 detik dan empat timeframe tetap lengkap; jika
  tidak, `STALE/PARTIAL` dan sistem tetap **WAIT**.
- **Jangan gunakan nilai 2 selamanya**: broker mungkin berganti offset
  pada daylight saving time (DST) atau perpindahan server. Validasi setiap
  kali offset berubah. Jangan gunakan sistem untuk order otomatis.
- Jika memerlukan koreksi untuk kasus lain, periksa sumber waktu broker
  dahulu; jangan mengira offset dari harga atau menetapkan nilai berdasarkan
  tebakan.

Panduan pembaruan dari ZIP lama: versi kode lama tidak mengenal environment
variable `HFM_MT5_TICK_CLOCK_OFFSET_HOURS`. Ambil versi terbaru file
`tools/mt5_bridge/bridge.py` dari cabang GitHub yang sama sebelum mencoba
pengaturan tersebut.

## 4. Batas keamanan

- Bind interface fixed `127.0.0.1:8765`; tidak dapat dipanggil langsung dari internet atau LAN.
- Browser cross-origin hanya diizinkan untuk alamat Production Market Intelligence AI, preview Vercel yang mengikuti pola project-owner terdaftar, dan `localhost:3000` untuk development. Jangan mengubah wildcard CORS menjadi `*`.
- Hanya `GET /v1/health` dan `GET /v1/snapshot`; tidak ada endpoint tulis/order/posisi.
- Tidak ada `account.login`, balance, equity atau server name pada response. `account_info` hanya diperiksa **secara lokal dalam memori** untuk memastikan server/perusahaan broker HFM.
- Tombol **Nonaktifkan koneksi lokal** menghentikan pembacaan oleh browser ini, **tidak menghentikan proses bridge**. Tutup PowerShell dengan `Ctrl+C` untuk berhenti secara penuh.
- Aplikasi lokal lain di komputer yang sama mungkin dapat membaca data market publik dari port loopback; fitur ini bukan endpoint yang menyimpan rahasia finansial. Karena itu jangan tambahkan password, nomor akun, saldo atau posisi ke payload.
- Jika perlu monitoring saat laptop mati, diperlukan mesin/host lain yang tetap hidup serta endpoint autentikasi terpisah. Itu **belum** diimplementasikan, dan tidak sesuai asumsi Rp0 tanpa infrastruktur tambahan.
- Market data `LIVE` berarti kuotasi dan histori **layak dibaca**, **bukan** sinyal trading `BUY/SELL` atau kondisi `ENTRY READY`.

## 5. Pengujian yang tidak memerlukan akun HFM

```powershell
py -3.12 -m unittest discover -s tools/mt5_bridge -p "test_*.py"
```

Jalankan dari **root repository**. Semua pengujian memakai fake MT5 dan tidak login ke broker.

Untuk web, dari `apps/web`:

```powershell
npm run lint
npm run typecheck
npm run test:market
```

## 6. Kendala umum

| Gejala | Penjelasan dan tindakan |
| --- | --- |
| `ModuleNotFoundError: MetaTrader5` | Jalankan installer pip ke Python yang sama dengan script, gunakan `.venv\Scripts\python.exe`. Paket ini ditujukan untuk Windows/terminal MT5 terpasang |
| `OFFLINE` | Buka terminal MT5, login HFM secara normal di terminal, periksa internet broker, dan jalankan ulang script |
| `BROKER_MISMATCH` | Bridge membaca terminal/server bukan HFM yang dikenali. Bila nama server resmi HFM berbeda, perlu memperbarui verifier setelah diperiksa; jangan matikan pemeriksaan broker |
| `SYMBOL_UNAVAILABLE` | Tampilkan XAUUSDc di Market Watch. Jangan membuat simbol baru dengan harga perkiraan |
| `PARTIAL` | MT5 belum memiliki 200 candle selesai di satu/lebih timeframe. Buka chart dan muat histori |
| `STALE` | Tick belum ada (weekend/libur/sesi tutup), sinkronisasi waktu Windows bermasalah, atau koneksi server HFM berhenti |
| `BRIDGE OFFLINE` di website padahal /health terbuka | Izinkan situs Market Intelligence AI mengakses loopback di pengaturan Chrome/Edge, pastikan URL resmi, jalankan browser di PC MT5 yang sama |
| `Address already in use` | Ada proses bridge lain pada port 8765. Hentikan yang lama; jangan membuka port publik |

## Referensi resmi

- [MetaQuotes Python integration](https://www.mql5.com/en/docs/python_metatrader5)
- [MetaQuotes: symbol_info_tick](https://www.mql5.com/en/docs/python_metatrader5/mt5symbolinfotick_py)
- [MetaQuotes: symbol_info](https://www.mql5.com/en/docs/python_metatrader5/mt5symbolinfo_py)
- [MetaQuotes: copy_rates_from_pos](https://www.mql5.com/en/docs/python_metatrader5/mt5copyratesfrompos_py)
- [Chrome: Local Network Access](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)
- [HFM Cent Account: XAUUSDc](https://www.hfm.com/int/en/trading-accounts/cent-account)

**QC sebelum release Production:** tests unit/lint/typecheck, run build, browser Preview dengan koneksi loopback, verifikasi HFM XAUUSDc pada terminal nyata, cek tidak ada data pribadi atau order, baru QC pemilik.
