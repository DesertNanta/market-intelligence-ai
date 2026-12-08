# Market Intelligence AI — One-Click Local Launcher (Windows)

**Tanggal:** 8 Desember 2026  
**Branch:** \`feat/hfm-v2-regime-pullback-research\` · PR #39 tetap **Draft**  
**Mode:** \`NOT_READY_FOR_LIVE\` dan \`LOCAL_READ_ONLY\`.

## Sasaran

Mengurangi kebutuhan membuka MT5 + 4 jendela PowerShell HFM + jendela
Next.js secara manual. Sesudah setup, cukup klik
\`START_MARKET_INTELLIGENCE.bat\` dari folder clone web untuk menjalankan
satu supervisor dalam **satu konsol yang diminimalkan**. Supervisor
menjalankan collector, signal monitor, Paper Engine, read-only bridge,
dan website. Pengguna dapat membuka \`STATUS_MARKET_INTELLIGENCE.bat\`
untuk mengecek status/berkas log dan
\`STOP_MARKET_INTELLIGENCE.bat\` untuk mengirim permintaan stop yang
menargetkan **hanya child launcher**, tidak proses manual yang sedang
berjalan.

MT5 tetap diperlukan untuk harga broker aktual. Jika MT5 terminal64.exe
terdeteksi, launcher tidak menjalankan MT5 kedua. Jika belum berjalan,
launcher hanya mencoba membukanya jika path terminal64.exe **secara
eksplisit diberikan** ketika setup; MT5 mungkin tetap memerlukan
login manual dan koneksi broker. Tidak ada sandi, account ID,
atau order MT5 disimpan/dikirim oleh launcher.

## File yang ditambahkan (di repository web clone)

- \`SETUP_MARKET_INTELLIGENCE.bat\`
- \`START_MARKET_INTELLIGENCE.bat\`
- \`STATUS_MARKET_INTELLIGENCE.bat\`
- \`STOP_MARKET_INTELLIGENCE.bat\`
- \`tools/local_launcher/launcher.py\`
- \`tools/local_launcher/test_local_launcher.py\`

Lokasi pengaturan dan log: \`%LOCALAPPDATA%\MarketIntelligenceAI\`:

- \`launcher.config.json\`: path penelitian asli, path web,
  pilihan path MT5 dan **opsional** koreksi jam tick terverifikasi,
  tanpa password/token.
- \`launcher.status.json\`: PID proses hanya yang dibuat launcher,
  status worker, heartbeat supervisor, dan peringatan.
- \`launcher.stop.json\`: permintaan stop sementara.
- \`launcher.singleton.lock\`: mencegah supervisor ganda.
- \`logs\collector.log\`, \`signal.log\`, \`paper.log\`,
  \`bridge.log\`, \`web.log\`.

Tidak ada modifikasi apa pun terhadap frozen source files,
manifest Dec-4, jurnal JSONL asli atau HFM lock; launcher **tidak**
melakukan migrasi jurnal, memperbarui strategi, mengirim order,
membuat posisi paper, atau membuka koneksi ke cloud.

## Instalasi pertama

1. Pastikan clone web yang telah dipakai selama pengembangan
   \`$env:USERPROFILE\market-intelligence-ai-v2-web\` berisi
   folder \`apps\web\`. **Jangan** memakai folder Downloads penelitian
   HFM sebagai direktori web; kolektor dan jurnalnya tetap di sana.

2. Di PowerShell pada clone web:

   \`\`\`powershell
   cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
   git pull --ff-only origin feat/hfm-v2-regime-pullback-research
   \`\`\`

3. Jalankan \`SETUP_MARKET_INTELLIGENCE.bat\`. Saat ditanya:

   - Tempel path lengkap folder \`tools\mt5_bridge\` **ASLI** yang
     memiliki \`HFM_XAUUSDc_V2A_forward_manifest.json\`,
     \`HFM_XAUUSDc_V2A_signal_manifest.json\`,
     \`HFM_XAUUSDc_V2A_paper_manifest.json\` dan ketiga jurnal.
     Tidak akan dibuat freeze atau folder penelitian baru.
   - Isi \`2\` untuk offset hanya selama verifikasi tick HFM
     membuktikan broker clock +2 jam; Enter untuk tanpa offset.
     Launcher tidak menebak koreksi waktu.
   - Opsional: path lengkap \`terminal64.exe\` HFM jika
     ingin launcher **mencoba** membuka MT5 saat belum berjalan.
     Enter berarti pengguna harus membuka MT5 sendiri.

   Pilihan ini disimpan sekali saja dan dapat diubah dengan SETUP lagi
   **setelah supervisor benar-benar dihentikan**.

4. **Pindah dari proses manual sebelumnya** (sekali saja):

   - Jangan langsung menekan START jika collector, signal, paper,
     bridge, dan Next.js lama masih berjalan dan Anda ingin launcher
     mengambil alih semuanya. Hentikan masing-masing proses manual
     **melalui Ctrl+C pada jendela asli**, bukan Task Manager \`End task\`
     atau mematikan laptop secara paksa.
   - Tunggu masing-masing keluar dengan normal; pastikan berkas HFM
     \`.lock\` yang terkait dilepas oleh programnya sendiri.
     **Jangan pernah menghapus HFM lock secara manual**.
   - Anda tidak perlu menutup MT5. Biarkan terminal tetap tersambung
     ke akun HFM.

5. Klik \`START_MARKET_INTELLIGENCE.bat\`. Supervisor membuka satu
   jendela konsol yang diminimalkan dan **mencoba** memulai 4 worker
   riset dan website, lalu browser diarahkan ke
   \`http://localhost:3000/workspace/gold\`.
   Pemeriksaan LIVE tetap dilakukan di dashboard; status START
   **tidak berarti** sinyal layak trading live.

   Pengguna dapat membuat shortcut dengan klik kanan pada
   \`START_MARKET_INTELLIGENCE.bat\` dan pilih **Send to >
   Desktop (create shortcut)** (label bisa berbeda sesuai Windows).

## Sehari-hari

- **Start**: klik \`START_MARKET_INTELLIGENCE.bat\`.
- **Status**: klik \`STATUS_MARKET_INTELLIGENCE.bat\`. Status
  \`EXTERNAL_OR_LOCKED\` berarti proses/lock yang sudah ada **bukan
  child launcher**; launcher tidak akan mencoba mengambil alih atau
  menghentikannya. \`EXITED\` berarti child sudah berhenti;
  periksa log lokal dan jangan menyalakan duplikat secara manual.
- **Stop**: klik \`STOP_MARKET_INTELLIGENCE.bat\`.
  Supervisor menerima permintaan melalui file lokal dan mengirim
  Ctrl+C ke **konsol Windows privat miliknya sendiri** (diwarisi
  child yang diluncurkan launcher). Python runner yang sudah ada
  memiliki penanganan KeyboardInterrupt sehingga lock HFM
  dilepas dalam \`finally\` pada shutdown normal.
  Tutup/stop **tidak** mematikan MT5 dan **tidak** menghentikan
  worker yang awalnya dijalankan manual di konsol lain.
  Periksa STATUS setelah stop. Bila ada status
  \`STOP_INCOMPLETE\`, pulihkan jendela supervisor dan lakukan
  Ctrl+C/manual diagnosis; **launcher tidak menggunakan taskkill
  atau menghapus lock**.
- Menutup laptop, logout, sleep atau kehilangan listrik akan
  menghentikan/menunda aliran data. Tidak ada backfill
  **sinyal prospektif** pada periode offline; forward candle
  collector yang memang didesain post-freeze dapat catch-up.

## Pengamanan

- Sebelum start: hanya satu supervisor diperbolehkan
  menggunakan \`msvcrt.locking\`. Bila worker lama terdeteksi
  dari CIM Windows atau HFM lock yang sesuai, worker **tidak**
  dijalankan ulang. Jika port \`127.0.0.1:8765\` digunakan
  layanan selain HFM read-only bridge yang diharapkan, launcher
  **menolak** start. Jika 3000 sudah digunakan, web kedua
  tidak dijalankan. Tidak ada forced kill atau cleanup lock otomatis.
- Stop file menargetkan \`runId\` supervisor saat itu untuk
  mencegah stop request lama menghentikan sesi baru.
- Semua child yang dikelola launcher adalah proses background
  foreground-code yang berbagi satu console privat; hasil stdout
  disimpan hanya ke log Windows pengguna.
- Proses HFM yang sudah dibuka manual tetap dianggap external,
  bahkan bila PID-nya terdeteksi. **STOP tidak menghentikannya**.
- Crash tidak otomatis memicu restart atau membuat posisi
  simulasi baru; status child menjadi \`EXITED\`.

## QC yang masih diperlukan pada laptop pengguna

1. Setup tersimpan; jalankan \`STATUS_MARKET_INTELLIGENCE.bat\`
   sebelum START (jangan ada supervisor aktif).
2. Dengan MT5 aktif dan worker lama dihentikan dengan bersih,
   START harus membuka hanya satu supervisor.
3. STATUS harus menampilkan \`collector\`, \`signal\`, \`paper\`,
   \`bridge\`, \`web\` sebagai \`RUNNING\` dan
   \`ownedByLauncher=True\` jika semuanya dimulai oleh launcher.
4. Periksa \`http://127.0.0.1:8765/v1/snapshot\` dan
   \`/v1/research\`; broker/kuotasi live tetap harus diperiksa
   terpisah. Selama quote stale, sinyal tidak boleh dipaksa BUY/SELL.
5. STOP → cek semua child launcher berhenti dan file lock HFM
   bersih **secara alami**; MT5 tetap terbuka.
6. START ulang → jurnal prospektif serta manifest tetap
   berkelanjutan, tidak dibuat ulang.

Pengujian CI Linux dan Windows memverifikasi jalur sintetik
tanpa MetaTrader5. **Shutdown console asli di PC** dan integritas
jurnal aktual tetap butuh QC pengguna sebelum status Windows launcher
bisa diklasifikasikan PASS menyeluruh. PR #39 masih Draft.
