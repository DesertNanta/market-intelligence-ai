/**
 * Five-year local CLI: replays the exact same read-only XAUUSDc signal engine
 * as the application. Requires Node 22+ and owner's previously exported local
 * HFM XAUUSDc *.json.gz (NO remote fetch or trade execution).
 *
 * From repository root:
 * node --experimental-strip-types --max-old-space-size=4096 apps/web/scripts/run-hfm-five-year-backtest.mjs
 * Optional: --file "C:\\Users\\...\\Downloads\\HFM_XAUUSDc_history_5years.json.gz"
 * Optional: --spread 70  (allowed 34,50,70,100)
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import {parseHfmHistory,runHfmHistoricalBacktest} from
  "../src/lib/hfm-mt5-backtest.ts";
import {runHfmV3ResearchBacktest,V3_VARIANT} from
  "../src/lib/hfm-v3-pullback.ts";

const downloads=path.join(os.homedir(),"Downloads");
const defaultFile=path.join(downloads,"HFM_XAUUSDc_history_5years.json.gz");

function argsFrom(argv){
  let file=defaultFile,spread=50,variant="BASELINE";
  for(let i=0;i<argv.length;i++){
    if(argv[i]==="--file"&&argv[i+1])file=argv[++i];
    else if(argv[i]==="--spread"&&argv[i+1]){
      spread=Number(argv[++i]);
    }else if(argv[i]==="--variant"&&argv[i+1]){
      variant=argv[++i];
    }else{
      throw Error("Gunakan --file PATH, --spread 34|50|70|100, atau --variant BASELINE|BODY_CONFIRM_0_3|TARGET_2R|V3_US_PULLBACK_4R.");
    }
  }
  if(![34,50,70,100].includes(spread))
    throw Error("Spread harus salah satu dari 34, 50, 70, 100 points.");
  if(!["BASELINE","BODY_CONFIRM_0_3","TARGET_2R","V3_US_PULLBACK_4R"].includes(variant))
    throw Error("Varian backtest belum terdaftar sebagai penelitian.");
  return {file,spread,variant};
}
function n(v,digits=2){
  return typeof v==="number"&&Number.isFinite(v)?v.toFixed(digits):"N/A";
}
function statLine(name,x){
  return [
    name,String(x.trades),String(x.wins),String(x.losses),
    x.winRate===null?"—":n(x.winRate*100)+"%",
    n(x.netR)+" R",n(x.expectancyR)+" R",
    x.profitFactor===null?"—":n(x.profitFactor),
    n(x.maxDrawdownR)+" R",
  ];
}
function table(rows){
  return [
    "| Periode | Trade | Menang | Rugi | Win rate | Net R | Ekspektasi | PF | Max DD |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...rows.map(r=>"| "+r.join(" | ")+" |"),
  ].join("\n");
}
async function main(){
  if(Number(process.versions.node.split(".")[0])<22){
    throw Error("Node.js minimal versi 22 diperlukan untuk menjalankan kode TypeScript backtest.");
  }
  const {file,spread,variant}=argsFrom(process.argv.slice(2));
  if(!fs.existsSync(file))
    throw Error("File histori tidak ditemukan: "+file+
      "\nEkspor dulu dari MT5 dengan export_5y_history.py --years 5.");
  if(!file.endsWith(".json.gz")&&!file.endsWith(".json")){
    throw Error("Hanya menerima file histori .json.gz atau .json.");
  }
  console.log("Membaca histori broker dari disk lokal:",path.basename(file));
  // No credentials, raw history or requests are sent to any website.
  const raw=fs.readFileSync(file);
  const json=file.endsWith(".gz")?zlib.gunzipSync(raw).toString("utf8"):
    raw.toString("utf8");
  const history=parseHfmHistory(JSON.parse(json));
  const header=[
    "# Laporan Backtest Historis HFM XAUUSDc",
    "",
    "**Mesin:** HFM_MTF_CLOSED_BAR_V1 (identik dengan panel Gold).",
    "**Sumber:** ekspor OHLC historis lokal terminal MT5 HFM, bukan harga live.",
    "**Catatan:** simulasi candle, bukan pengujian tick-by-tick atau eksekusi akun.",
    "",
    "- Rentang diminta: "+history.from+" sampai "+history.to,
    "- Tahun diminta: "+(history.periodYears??"120 hari"),
    "- M5: "+history.timeframes.M5.length.toLocaleString("id-ID")+" candle",
    "- M15: "+history.timeframes.M15.length.toLocaleString("id-ID")+" candle",
    "- H1: "+history.timeframes.H1.length.toLocaleString("id-ID")+" candle",
    "- H4: "+history.timeframes.H4.length.toLocaleString("id-ID")+" candle",
    "- Minimum spread asumsi: "+spread+" points; maksimum spread bar MT5 digunakan jika lebih tinggi",
    "- Varian penelitian: "+variant+" (BUKAN otorisasi trading live)",
    "",
  ];
  console.log("M5 bars:",history.timeframes.M5.length,
    "| M15:",history.timeframes.M15.length,
    "| H1:",history.timeframes.H1.length,
    "| H4:",history.timeframes.H4.length);
  console.log("Menjalankan kembali strategi asli, tanpa optimasi parameter.");
  let lastReported=0;
  const progressCallback=progress=>{
    if(progress.processed-lastReported>=4096||
       progress.processed===progress.total){
      lastReported=progress.processed;
      console.log("Diuji:",progress.processed.toLocaleString("id-ID"),"/",
        progress.total.toLocaleString("id-ID"),"candle M5;",
        "setup:",progress.signals,"; transaksi:",progress.trades);
    }
  };
  const report=variant===V3_VARIANT
    ?await runHfmV3ResearchBacktest(history,progressCallback,
      {spreadFloorPoints:spread})
    :await runHfmHistoricalBacktest(history,progressCallback,
      {spreadFloorPoints:spread,researchVariant:variant});
  if(!report.fullRequestedPeriodAvailable){
    console.warn("\nPERINGATAN: HISTORI TIDAK MENUTUP PERIODE DIMINTA.",
      "Jangan menyebut laporan ini 5 tahun penuh.");
  }
  header.push("- Mesim simulasi yang dieksekusi: "+report.engine);
  const windows=report.annualWindows.map((w,i)=>
    statLine(w.start.slice(0,10)+" → "+w.end.slice(0,10),w.stats));
  const document=[
    ...header,
    "## Validasi cakupan data",
    "",
    "- Semua timeframe mencakup awal dan akhir rentang diminta: **"+
      (report.fullRequestedPeriodAvailable?"YA":"TIDAK")+"**",
    "- Data empat TF mulai tersedia bersamaan: "+report.observedCoverageStart,
    "- Sinyal pertama boleh dievaluasi setelah warm-up: "+
      (report.firstEligibleAt??"Tidak memenuhi warm-up 240 H4"),
    "- Batas split 70/30 periode efektif: "+(report.chronologicalSplitAt??"—"),
    "",
    "## Hasil (R setelah biaya asumsi)",
    "",
    table([
      statLine("Semua transaksi selesai",report.all),
      statLine("70% awal evaluasi",report.first70Pct),
      statLine("30% akhir evaluasi",report.last30Pct),
      statLine("12 bulan terakhir",report.last12Months),
    ]),
    "",
    "## Rincian per ~12 bulan tanpa optimasi",
    "",
    table(windows),
    "",
    "## Kelayakan kesimpulan",
    "",
    report.all.trades<100
      ? "**Sampel kurang dari 100 transaksi: belum cukup untuk klaim edge yang stabil.**"
      : "Jumlah transaksi melewati 100, tetapi tetap butuh simulasi tick, biaya yang diverifikasi dan uji forward.",
    report.last12Months.trades<30
      ? "**12 bulan terakhir memiliki <30 transaksi; out-of-sample tidak kuat.**"
      : "12 bulan terakhir memiliki ≥30 transaksi, namun bukan jaminan masa depan.",
    "Pemilihan 1/3/5 tahun harus mengikuti ketersediaan data dan pergantian kondisi pasar, BUKAN memaksimalkan win rate setelah melihat hasil.",
    "",
    "## Diagnostik WAIT",
    "",
    ...report.topWaitReasons.map(e=>"- "+e.count+" × "+e.reason),
    "",
    "## Batasan metode",
    "",
    ...report.warnings.map(w=>"- "+w),
    "- Tidak ada simulasi profit rupiah, lot, margin/leverage, saldo, swaps, news veto CPI/NFP/PPI/FOMC atau fill-limit tick-by-tick.",
    "- Tidak ada perdagangan maupun pengiriman riwayat ke cloud. Seluruh file berada di perangkat.",
  ].join("\n");
  const name="HFM_XAUUSDc_Backtest_"+
    (history.periodYears??"120d")+"y_spread_"+spread+"_"+variant;
  const reportJson=path.join(downloads,name+".json");
  const reportMd=path.join(downloads,name+".md");
  fs.mkdirSync(downloads,{recursive:true});
  fs.writeFileSync(reportJson,JSON.stringify({
    requestedYears:history.periodYears??null,
    sourceFile:path.basename(file),
    generatedAt:new Date().toISOString(),
    report,
  },null,2),"utf8");
  fs.writeFileSync(reportMd,document,"utf8");
  console.log("\n"+table([
    statLine("SEMUA",report.all),
    statLine("12 BULAN TERAKHIR",report.last12Months),
  ]));
  console.log("\nCAKUPAN PENUH:",report.fullRequestedPeriodAvailable);
  console.log("Laporan Markdown:",reportMd);
  console.log("Laporan JSON:",reportJson);
  console.log("Tidak ada perintah trading; file market hanya diproses lokal.");
}
try{await main();}catch(error){
  console.error("BACKTEST GAGAL:",error instanceof Error?error.message:String(error));
  process.exitCode=1;
}
