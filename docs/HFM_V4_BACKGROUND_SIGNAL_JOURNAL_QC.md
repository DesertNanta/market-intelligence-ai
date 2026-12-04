# QC — V4 Gold: Riwayat sinyal otomatis saat Chrome ditutup

**Cabang:** `feat/hfm-v4-local-background-signal-journal` (Draft, belum Production).
**Sumber:** HFM MT5 XAUUSDc local bridge + strategi V4 yang sama, **paper only**.

## Perilaku yang ditambahkan

- Bila **Pantau Gold saat browser ditutup** aktif, agent Windows mencatat sinyal `PAPER_SIGNAL` baru yang benar-benar didapat dari HFM **LIVE** setelah opt-in. Pencatatan tetap berlangsung ketika tab Chrome ditutup, selama laptop/MT5/Bridge masih aktif.
- Sinyal lama pada saat pertama kali diaktifkan hanya menjadi baseline; **tidak dimasukkan sebagai sinyal baru**. Notifikasi desktop dan catatan hanya menggunakan validasi strategi asli; status `WAIT`, tick tidak segar, identitas broker salah, candle tidak lengkap, dan di luar 06–22 WITA tidak boleh membuat catatan.
- **Satu sinyal per candle M5/arah/versi strategi**; deduplikasi tetap tersimpan setelah proses restart.
- Arsip dipisahkan di file lokal `data/gold-v4-background-paper-signals.json` dengan schema `HFM_V4_BACKGROUND_PAPER_LOG_V1`. File di direktori `data` tidak ditimpa updater GitHub. Hanya menyimpan ID sinyal, arah, harga referensi Entry, SL, TP, waktu quote, waktu candle, waktu sinyal diamati, dan sumber HFM paper.
- Maksimum **500 sinyal terbaru**. Setelah mencapai batas, catatan paling lama dikeluarkan dari file. Ekspor JSON tersedia di halaman Gold untuk backup.
- Halaman Gold -> menu **Pantau Gold saat browser ditutup** menampilkan maksimum **lima sinyal terbaru** serta tombol **Unduh riwayat JSON** untuk semua data yang tersimpan. Waktu dibaca dalam **WITA**.
- **Tidak menambah win rate / hasil manual.** Ini BUKAN order, bukan posisi MT5, bukan fill broker, bukan transaksi tertutup, bukan profit/loss, dan tidak disinkronkan ke Supabase. Observasi dapat dicatat ketika browser tertutup tanpa mengetahui order benar-benar dipasang.
- Pengaturan dan riwayat pemantauan **per komputer, bukan per akun**. Pada komputer bersama, jangan gunakan fitur ini jika riwayat sinyal seharusnya privat.
- Hanya halaman `localhost:3000` atau `127.0.0.1:3000` yang boleh mengambil `GET http://127.0.0.1:8766/v1/history` (CORS Origin dan Host harus valid). Endpoint ini hanya membaca riwayat; tidak mengubah transaksi.
- File rusak atau berisi data tidak valid tidak diam-diam ditimpa oleh catatan baru. Status menampilkan peringatan dan berhenti menambah data baru sampai masalah dibereskan.
- Menutup browser **tidak** menghentikan pemantau selama Bridge masih berjalan. Mematikan laptop/MT5/Bridge **menghentikan** data real-time; tidak ada backfill untuk periode offline dan tidak ada push cloud.
- Info di halaman utama Gold tetap ringkas; semua rincian dalam panel ekspansi.

## QC teknis sebelum rilis

1. Pure Node tests: hanya kandidat sinyal valid dan tepat waktu yang boleh masuk, satu ID satu catatan, tidak ada hasil WIN/LOSS, durasi quote, invalid SL/TP, schema, batas 500 dan pemulihan data.
2. Local process HTTP: `/v1/history` reject Origin luar/tidak ada, return riwayat valid, dan tidak menghapus file yang corrupt.
3. Node lint/typecheck/unit+build/runtime, Python Bridge test dan CI Windows seluruhnya PASS.
4. Manual QC di laptop Windows: aktifkan monitor, tutup tab Chrome tetapi jangan MT5/Bridge, tunggu sinyal yang lolos semua filter, buka lagi Gold; pastikan catatan muncul, export JSON, restart aplikasi untuk menguji persistensi. Bukan jaminan akan ada sinyal pada waktu uji.
5. Periksa file `.env.local`/journal akun tidak berubah selama update, dan bahwa `main`/Production tidak diubah. Hanya promosikan commit teruji ke `market-v4-preview`.
