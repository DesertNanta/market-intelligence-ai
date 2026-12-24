# BEI Automatic Screener — Data Quality & Signed Cache QC
Tanggal: 8 Desember 2026 WITA  
Branch: \`feat/hfm-v2-regime-pullback-research\` · Draft PR #39  
Scope: IDX EODHD screener, verified fundamentals, authenticated Supabase read/write cache and transparency panel. **Tidak ada order dan tidak ada klaim profit.**

## Tujuan

Fitur penemuan saham otomatis (tanpa ticker) telah ada di
\`/workspace/stock\`. Peningkatan ini menutup risiko mempublikasikan
"BUY bersyarat" berdasarkan data fundamental yang tidak dapat
dihubungkan secara benar ke emiten, data tahunan masa depan, atau
snapshot analisis yang diubah pengguna di tabel setting.

## Aturan data

1. Universe EODHD Screener hanya untuk BEI / JK dengan filter volume,
   kapitalisasi dan harga provider; sampel yang diuji **maksimal 8**
   dengan \`avgvol_200d.desc\`; fallback jika paket tidak menyediakan
   Screener adalah delapan emiten dari daftar **terbatas dan berlabel
   jelas**, tidak disebut mencakup seluruh BEI.
2. Ranking teknikal dari **EOD daily**, bukan quote realtime:
   close \`> Rp50\` sampai \`Rp5.000\` (batas atas riset saat ini),
   volume rata-rata 20 sesi \`>=500.000\` lembar, estimasi nilai
   transaksi \`>=Rp1.000.000.000/hari\`, RSI14 45–72, RVOL20
   \`>=0,70×\`, entry 0–7% dari close, stop >0–8%, ATR14
   \`<=8%\`, serta kualitas dan usia data.
   Ini adalah **heuristik QC**, bukan alpha yang telah tervalidasi.
3. Perusahaan baru boleh ditampilkan sebagai **BUY bersyarat**
   setelah \`EODHD Fundamentals\` memberi \`PASS\`.
   Nama ticker fundamental harus sama dengan emiten yang diuji
   (\`General.Code\`), \`General.CurrencyCode\` wajib \`IDR\`,
   dan laporan keuangan tidak boleh mencantumkan tahun fiskal
   yang bahkan belum selesai.
4. Laba bersih wajib positif pada **dua tahun fiskal berturutan**,
   laporan terakhir tidak lebih dari dua tahun dari kalender berjalan,
   ROE TTM \`>=8%\`, margin laba bersih positif, EPS positif,
   P/E trailing positif dan \`<=40\`, tanpa penurunan laba tahunan
   lebih dari 25%. Rasio menggunakan asumsi format EODHD, bukan
   laporan keuangan hasil audit eksternal atau valuasi sektor.
5. Kesalahan paket, kuota, format dan identitas vendor ditandai
   \`FAIL\` atau \`UNAVAILABLE\`, **tidak** diasumsikan fundamental
   bagus. Tak ada daftar saham fiktif saat universe tidak valid.

## Proteksi cache Supabase

Sebelumnya server memakai hasil JSON lama dalam tabel
\`app_settings\` yang **dapat ditulis oleh pemilik akun**. RLS
memisahkan antar-pemilik, namun bukan bukti isi analisis benar-benar
berasal dari server EODHD.

Kini server:
- menggunakan setting key baru
  \`idx_auto_recommendations_v3_signed\` agar cache lama tak
  dianggap terverifikasi;
- menandatangani snapshot dengan HMAC-SHA256, **terikat ke user id**
  dan \`EODHD_API_TOKEN\` privat sebagai kunci (domain-separated);
- memvalidasi tanda tangan dengan pembanding waktu konstan,
  skema daftar, usia maksimum 30 menit dan kelayakan
  fundamental setiap baris top-BUY;
- tidak mengembalikan token ataupun kunci ke browser, tidak
  mengubah kebijakan RLS atau schema DB;
- menolak snapshot hasil manipulasi, pembacaan akun lain,
  tanda tangan salah atau setelah rotasi token; server
  menghitung ulang dari provider sesuai batas kuota.

Catatan: fungsi cache HMAC ini **menambah validasi asal snapshot**;
bukan menggantikan akses Supabase RLS, audit laporan, atau validasi
sumber harga. \`EODHD_API_TOKEN\` harus tetap berada di server.

## Halaman dan diagnosis

Buka \`http://localhost:3000/workspace/stock\` dan lihat
bagian **Audit penyaringan saham · sumber EODHD**:

- Universe diuji
- Riwayat valid
- Teknikal lolos
- Fundamental PASS
- Fundamental tidak ada
- BUY bersyarat

Jumlah saham yang lolos bukan target yang harus dipenuhi.
\`0 BUY\` adalah hasil yang benar bila syarat tidak dipenuhi.
Harga adalah data EODHD **bukan live quote** dan bukan
perintah membeli.

## Cara mengambil pembaruan Windows

Tidak perlu me-restart rangkaian HFM / MT5 / paper trading hanya
untuk pembaruan kode screener:

\`\`\`powershell
cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
\`\`\`

Dalam mode Next.js \`npm run dev\`, perubahan source biasanya diambil
otomatis; reload halaman \`/workspace/stock\`. Jika tidak, periksa
log \`%LOCALAPPDATA%\MarketIntelligenceAI\logs\web.log\`,
**jangan** memutus V2-A untuk memaksa reload.

Pertama kali setelah pembaruan akan terjadi **cache miss** pada
key \`v3_signed\`, sehingga provider dapat ditanya ulang dan
mengonsumsi API credits. Sesudahnya cache bertahan maksimum
30 menit per akun. Jangan membagikan \`EODHD_API_TOKEN\` dalam
screenshot atau pesan.

Untuk verifikasi aman tanpa menyingkap token:

\`\`\`powershell
.\QC_MARKET_INTELLIGENCE.bat
\`\`\`

Kemudian buka dashboard saham sambil sudah login dan periksa
enam angka funnel serta \`errors\` ketika vendor tidak tersedia.
Jangan menganggap test synthetic sebagai bukti ada kandidat BUY
nyata, kualitas profit, atau akurasi harga pada jam bursa.

## Test matrix

Node synthetic-only:
- identitas kode/mata uang IDX dan laporan tahun fiskal berturut;
- penolakan tahun fiskal masa depan;
- pemakaian cache bersertifikat per user;
- penolakan cache disisipkan/mengandung fundamental palsu;
- rotasi kunci, cache expired dan data terlalu besar;
- tren/volume/RSI/RVOL serta gate harga dan sampel terbatas.

CI juga memeriksa Next.js lint, TypeScript, market tests,
build dan Windows launcher offline. **QC browser/akun dengan EODHD
live tetap perlu dilakukan oleh pengguna sebelum rilis Production.**
