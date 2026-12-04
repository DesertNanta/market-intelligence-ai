# Market Intelligence AI — V4 WITA · Tampilan Ringkas · Mulai Sekali Klik

**Status:** cabang QC `feat/hfm-v4-wita-daytime-simple-launch`, **belum Production**.

## Perubahan

- Filter jam **06.00–22.00 WITA**, ditentukan dari UTC dengan offset tetap +8, tidak bergantung pada zona waktu Windows. Di luar jam ini sinyal WAIT.
- Ini **perluasan hipotesis V4** ke sesi Asia, London dan bagian sesi Amerika. Temuan eksploratif V3 pada jam 22.00–04.00 WITA **tidak bisa digeneralisasi** ke jam baru. Tidak ada klaim win rate 75%.
- Aplikasi memakai identitas versi paper strategy baru (`HFM_V4_WITA_DAYTIME_PULLBACK_PAPER_V3`) dan kunci browser jurnal baru agar evaluasi lama tidak bercampur.
- Tampilan Gold sekarang utamakan LIVE Bid/Ask, rekomendasi BUY/SELL/WAIT, Entry/SL/TP, statistik jurnal. Grafik, data diagnostik, panel riset lama bisa dibuka dalam **Detail**.
- Bridge lokal mencoba menyamakan jam tick broker HFM yang maju jam utuh (misalnya +2h) **hanya setelah dua tick berbeda yang benar-benar bergerak** dengan offset yang konsisten. Sampai terverifikasi: WAIT. Komputer **harus** memiliki jam UTC Windows tersinkron. Jika pasar tutup, jaringan putus, dua tick tidak bergerak, candle tidak cukup, atau offset berubah: tetap WAIT sampai tervalidasi kembali. Tidak pernah mengganti harga Bid/Ask atau mengirim order.

## Pemantauan paper otomatis (Draft PR baru)

- Jika **Aktifkan pencatatan** sudah dipilih, aplikasi menyimpan rekomendasi V4 yang memenuhi aturan.
- Saat halaman dan MT5 Bridge tetap hidup, setiap snapshot HFM **LIVE** akan memeriksa level:
  - **BUY:** membandingkan **Bid** dengan TP / SL.
  - **SELL:** membandingkan **Ask** dengan TP / SL.
- Menandai `TP tersentuh` atau `SL tersentuh` pada jurnal, termasuk waktu dan harga saat observasi. Hasil ini **bukan order yang terisi di broker** dan **tidak menaikkan win rate manual**.
- Snapshot browser sekitar lima detik sekali **bukan rekaman tick lengkap**. Harga bisa menyentuh dua level di antara pembacaan; pencatatan hanya menyatakan level yang benar-benar teramati.
- Jika selisih pembacaan melewati 15 detik, peristiwa berikutnya diberi label `Ada jeda pemantauan`. Saat browser, MT5 atau laptop mati, **tidak ada pengamatan**.
- Data pengamatan tersimpan di localStorage per akun dan bisa diekspor bersama jurnal. Tidak ada order_send atau modifikasi histori broker.
- Pengujian terpisah mencakup Bid/Ask BUY/SELL, sumber STALE/salah, duplikasi tick, gap, dan pemisahan statistik manual.

## Ringkasan per jam & pemulihan cadangan (QC lanjutan)

- Halaman utama tetap ringkas. Performa menurut jam WITA disembunyikan dalam panel **Performa menurut jam WITA**.
- Rentang: **06–10, 10–14, 14–18, 18–22 WITA**. Statistik hanya berasal dari sinyal yang benar-benar tercatat selama halaman MT5 LIVE dan jurnal diaktifkan. Zona WITA dihitung dari UTC+8, tanpa terpengaruh zona Windows.
- Setiap rentang menampilkan jumlah sinyal, jumlah hasil yang dilaporkan manual, serta jumlah TP/SL **tersentuh**. Sentuhan harga sampel **bukan** fill broker, dan tidak digabung ke win rate.
- Persentase win rate manual per rentang baru terlihat setelah sedikitnya **30 hasil manual**, masih hanya deskriptif dan tidak menunjukkan strategi terbukti menguntungkan atau bisa digeneralisasi.
- **Cadangkan / pulihkan jurnal** menyediakan unduhan JSON lokal dan impor kembali tanpa mengirimkan file ke server. File harus cocok versi strategi V4 WITA dan valid secara struktur, data/level/identitas akunnya diperiksa; pencatatan lokal yang sudah tersimpan **tidak ditimpa** pada ID sama.
- Cadangan yang baru diekspor memuat identitas user untuk menolak impor lintas akun. Arsip lama tanpa identitas dapat diimpor secara eksplisit, dengan peringatan.
- Kapasitas impor maksimum 5.000 catatan dan 4 MB. Jika cadangan ditolak atau penyimpanan browser penuh, catatan asli tetap tidak berubah.
- Hasil impor tetap *self-reported*, tidak dapat menjadi bukti kualitas broker fill, tidak terhubung Supabase dan tidak ada eksekusi order.
- Tes unit: batas 4 rentang WITA, status pending/reviewed terpisah, TP/SL teramati, impor duplikat, versi lain, akun lain, level rusak, berkas kosong/besar, dan proteksi record lama.

## Menjalankan di Windows (setiap hari)

1. Unduh ZIP cabang fitur dan ekstrak.
2. **Sekali saja**, pindahkan `apps\web\.env.local` dari aplikasi yang lama ke `apps\web` pada folder baru. **Jangan unggah atau sebarkan file konfigurasi ini.**
3. Buka MetaTrader 5 HFM di komputer yang sama, login, aktifkan `XAUUSDc` di Market Watch.
4. **Klik dua kali `MULAI_MARKET_V4.cmd` di folder paling luar**. Dua jendela akan terbuka: Bridge HFM dan Web V4, dan browser terbuka ketika web siap. Aplikasi otomatis membuat `.venv`/memasang dependensi pada pemasangan pertama, sedangkan pemakaian berikutnya tinggal klik.
5. Setelah login website, periksa badge **LIVE** dan bandingkan Bid/Ask dengan MT5. Klik **Aktifkan pencatatan** untuk menyimpan paper signal.
6. Untuk keluar, tekan **Ctrl+C** pada kedua jendela. Jangan menutupnya saat memantau.

**Prasyarat:** Windows desktop, Python 3.12 dengan launcher `py`, Node.js minimal versi yang dibutuhkan Next.js, internet untuk instalasi awal, dan MT5 HFM Windows. `curl.exe` dipakai oleh launcher untuk menunggu web siap (tersedia pada Windows 10/11 modern). File konfigurasi `.env.local` tidak pernah dibuat atau diunggah oleh peluncur.

## QC utama

- Website `localhost:3000/workspace/gold` menampilkan LIVE hanya jika snapshot broker HFM terverifikasi dan tick segar.
- Jika broker raw tick +2h, pertama CLOCK_MISMATCH; setelah dua tick segar bergerak dan konsisten, status LIVE dengan `clockBasis=AUTO_TWO_ADVANCING_TICKS`. Perubahan DST harus turun ke WAIT sampai dua tick baru cocok.
- Uji batas jam: 05.59 WITA WAIT, 06.00 WITA evaluasi; 21.59 WITA evaluasi, 22.00 WITA WAIT; WEEKEND/tidak ada tick tetap WAIT.
- Sampai ada bukti OOS, hanya paper/demo. CPI/NFP/PPI/FOMC **tidak otomatis diperiksa**. Win rate, PF, R masih berdasar pelaporan manual tanpa seluruh biaya.
- Jurnal disimpan di localStorage browser per akun; ekspor JSON sebagai cadangan.
- Ini bukan VPS/cloud. Website dan MT5 Bridge berhenti memperbarui bila komputer/browser/terminal tidak berjalan.

## Perintah QC pengembang

- Dalam `apps/web`: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test:market`, `npm.cmd run build`.
- Dalam root repo: `py -3.12 -m unittest discover -s tools/mt5_bridge -p "test_*.py"`.
- QC akhir di browser Windows nyata sebelum menyetujui perubahan Production.
