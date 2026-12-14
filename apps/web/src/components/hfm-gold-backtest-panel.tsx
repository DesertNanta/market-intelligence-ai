"use client";

import {useRef,useState} from "react";
import {
  parseHfmHistory,runHfmHistoricalBacktest,
  type HfmBacktestReport,type HfmBacktestProgress,type HfmBacktestStats,
} from "@/lib/hfm-mt5-backtest";
import {classifyHfmHistoryFile} from "@/lib/hfm-history-file-validation";
import {runGoldTikTokPilotBacktest,
  type GoldTikTokPilotReport} from "@/lib/gold-tiktok-pilot-backtest";

const HISTORY_URL="http://127.0.0.1:8765/v1/history";
const nf=(value:number,digits=2)=>value.toLocaleString("id-ID",{
  maximumFractionDigits:digits,minimumFractionDigits:digits,
});

function StatGroup({name,stats}:{name:string;stats:HfmBacktestStats}){
  return <div className="rounded-xl border border-white/10 p-4">
    <p className="text-sm font-semibold text-white">{name}</p>
    <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
      {[
        ["Transaksi selesai",stats.trades.toString()],
        ["Win rate",stats.winRate===null?"—":nf(stats.winRate*100,1)+"%"],
        ["Net hasil",nf(stats.netR)+" R"],
        ["Expectancy",stats.expectancyR===null?"—":nf(stats.expectancyR)+" R/trade"],
        ["Profit factor",stats.profitFactor===null?"—":nf(stats.profitFactor)],
        ["Max drawdown",nf(stats.maxDrawdownR)+" R"],
      ].map(([label,value])=><div key={label}>
        <p className="text-slate-400">{label}</p>
        <p className="mt-1 font-semibold text-white">{value}</p>
      </div>)}
    </div>
    {stats.trades<20&&(
      <p className="mt-3 text-xs leading-5 text-amber-100">
        Jumlah transaksi kurang dari 20. Statistik di bagian ini belum
        cukup kuat untuk menilai keberhasilan strategi.
      </p>
    )}
  </div>;
}

export function HfmGoldBacktestPanel({enabled}:{enabled:boolean}){
  const [running,setRunning]=useState(false);
  const [mode,setMode]=useState<"BASELINE"|"TIKTOK_PILOT">("BASELINE");
  const [pilot,setPilot]=useState<GoldTikTokPilotReport|null>(null);
  const [spreadFloor,setSpreadFloor]=useState<34|50|70|100>(50);
  const [historyFile,setHistoryFile]=useState<File|null>(null);
  const [progress,setProgress]=useState<HfmBacktestProgress|null>(null);
  const [error,setError]=useState("");
  const [report,setReport]=useState<HfmBacktestReport|null>(null);
  const active=useRef(false);
  const start=async()=>{
    if(active.current||(!enabled&&!historyFile))return;
    active.current=true;setRunning(true);setError("");
    setProgress(null);setReport(null);setPilot(null);
    try{
      let raw:unknown;
      if(historyFile){
        // Browser-only file import. Verify bytes, not only extension.
        const bytes=new Uint8Array(await historyFile.slice(0,64).arrayBuffer());
        const kind=classifyHfmHistoryFile(historyFile.name,historyFile.size,bytes);
        let json:string;
        if(kind==="GZIP"){
          if(typeof DecompressionStream==="undefined")
            throw Error("Browser ini belum mendukung gzip. Gunakan Chrome/Edge terbaru.");
          try{
            const stream=historyFile.stream().pipeThrough(new DecompressionStream("gzip"));
            json=await new Response(stream).text();
          }catch{
            throw Error("Arsip gzip tidak lengkap atau rusak. Pilih ekspor HFM yang utuh.");
          }
        }else{
          json=await historyFile.text();
        }
        if(json.length>130*1024*1024)
          throw Error("Data JSON terlalu besar setelah dibuka (batas 130 MB).");
        try{raw=JSON.parse(json);}
        catch{throw Error("JSON histori rusak atau belum lengkap. Pilih ekspor HFM utuh.");}
      }else{
        const response=await fetch(HISTORY_URL,{
          method:"GET",mode:"cors",credentials:"omit",cache:"no-store",
          headers:{Accept:"application/json"},
          signal:AbortSignal.timeout(90000),
        });
        if(!response.ok){
          const err=await response.json().catch(()=>null) as
            {error?:string}|null;
          throw Error(err?.error??("Endpoint histori HFM HTTP "+response.status));
        }
        raw=await response.json();
      }
      const history=parseHfmHistory(raw);
      if(mode==="TIKTOK_PILOT"){
        const result=await runGoldTikTokPilotBacktest(
          history,updated=>setProgress(updated),{spreadFloorPoints:spreadFloor},
        );
        setPilot(result);
      }else{
        const result=await runHfmHistoricalBacktest(
          history,updated=>setProgress(updated),{spreadFloorPoints:spreadFloor},
        );
        setReport(result);
      }
    }catch(cause){
      setError(cause instanceof Error?cause.message:
        "Backtest histori HFM tidak dapat dijalankan.");
    }finally{
      active.current=false;setRunning(false);
    }
  };
  const saveReport=()=>{
    const current=mode==="TIKTOK_PILOT"?pilot:report;
    if(!current)return;
    const json=JSON.stringify(current,null,2);
    const url=URL.createObjectURL(new Blob([json],{
      type:"application/json;charset=utf-8",
    }));
    const link=document.createElement("a");
    link.href=url;link.download=mode==="TIKTOK_PILOT"
      ?"HFM_XAUUSDc_tiktok_pilot_backtest.json"
      :"HFM_XAUUSDc_backtest_"+report!.daysRequested+"d.json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <section className="rounded-xl border border-violet-400/20 bg-violet-400/[.035] p-4"
    aria-label="Backtest historis HFM MT5 sampai 5 tahun">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-base font-semibold text-white">
          Backtest historis HFM · XAUUSDc
        </h3>
        <p className="mt-1 text-xs leading-6 text-slate-300">
          Baca 120 hari langsung dari MT5, atau pilih file ekspor
          lokal 1/3/5 tahun. Pilih baseline lama atau pilot tiga strategi
          TikTok (M15 ORB, M5 FVG, M30 Buy-only). Semua read-only.
        </p>
      </div>
      <button type="button" onClick={()=>{void start();}}
        disabled={running||(!enabled&&!historyFile)}
        className="work-button-secondary disabled:cursor-not-allowed disabled:opacity-50">
        {running?"Mengolah riwayat HFM...":mode==="TIKTOK_PILOT"
          ?"Jalankan pilot TikTok OHLC":historyFile?
            "Jalankan backtest file lokal":"Jalankan backtest 120 hari"}
      </button>
    </div>
    <div className="mt-3 rounded-lg border border-cyan-300/20 p-3 text-xs">
      <label htmlFor="hfm-research-mode" className="font-semibold text-slate-100">
        Mode penelitian / backtest
      </label>
      <select id="hfm-research-mode" value={mode} disabled={running}
        onChange={event=>{
          setMode(event.target.value as "BASELINE"|"TIKTOK_PILOT");
          setReport(null);setPilot(null);setProgress(null);
        }}
        className="mt-2 block w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-white">
        <option value="BASELINE">HFM V2 · baseline teknikal yang sudah ada</option>
        <option value="TIKTOK_PILOT">TikTok · NY M15 ORB + M5 FVG + M30 BUY (pilot)</option>
      </select>
      {mode==="TIKTOK_PILOT"&&
        <p className="mt-2 text-amber-100">
          Pilot 3 dari 6 strategi: dua memakai TP tetap, M30 Buy-only
          memakai exit waktu tanpa TP. Histori news belum terverifikasi,
          sehingga hasil ini TIDAK membuktikan
          strategi aman saat rilis CPI/PPI/NFP/FOMC.
        </p>}
    </div>
    <div className="mt-3 rounded-lg border border-white/10 p-3 text-xs">
      <label htmlFor="hfm-history-file" className="font-semibold text-slate-100">
        Opsional: pilih ekspor HFM 1/3/5 tahun (.json.gz / .json)
      </label>
      <input id="hfm-history-file" type="file" disabled={running}
        accept=".json,.gz,application/json,application/gzip"
        className="mt-2 block w-full text-slate-200"
        onChange={event=>setHistoryFile(event.target.files?.[0]??null)}/>
      <p className="mt-2 text-slate-400">
        File historis diproses hanya di browser; tidak diunggah ke
        aplikasi, Supabase maupun server. Jika besar, jalankan
        Node runner lokal dari cabang 5 tahun.
      </p>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-200">
      <label htmlFor="hfm-spread-floor" className="font-semibold">
        Minimum spread asumsi (points)
      </label>
      <select id="hfm-spread-floor" value={spreadFloor}
        onChange={event=>setSpreadFloor(Number(event.target.value) as 34|50|70|100)}
        disabled={running}
        className="rounded-md border border-white/20 bg-slate-950 px-3 py-2 text-white">
        <option value={34}>34 · nominal historis</option>
        <option value={50}>50 · baseline konservatif</option>
        <option value={70}>70 · stress spread</option>
        <option value={100}>100 · stress ekstrem</option>
      </select>
      <p className="text-slate-400">
        Menggunakan max(spread historis pada candle, minimum pilihan).
        Jalankan ulang untuk membandingkan hasil. Jangan memilih biaya hanya
        karena menghasilkan win rate tertinggi.
      </p>
    </div>
    <p className="mt-3 text-xs leading-6 text-amber-100">
      Backtest bisa dijalankan saat Gold tutup selama MT5 masih
      terhubung ke HFM dan histori tersedia. Harga saat ini tetap
      WAIT jika tick STALE. Backtest ini hanya menggunakan OHLC dan
      spread per candle M5, bukan tick-accurate Strategy Tester.
      Hasil bukan jaminan kemenangan atau rekomendasi entry.
    </p>
    {!enabled&&!historyFile&&(
      <p className="mt-3 text-xs text-amber-100">
        Backtest tetap dapat dijalankan tanpa koneksi MT5 live:
        pilih file histori HFM .json.gz atau .json di atas.
        Alternatifnya, hubungkan MT5 lokal untuk membaca histori dari bridge.
      </p>
    )}
    {progress&&running&&(
      <div className="mt-3" role="status">
        <p className="text-xs text-cyan-100">
          Memeriksa {progress.processed.toLocaleString("id-ID")} /
          {" "}{progress.total.toLocaleString("id-ID")}
          {" "}{mode==="TIKTOK_PILOT"?"sesi New York":"candle M5"}
          {" · "}{progress.signals} kandidat
          {" · "}{progress.trades} transaksi selesai
        </p>
        <progress className="mt-2 w-full" value={progress.processed}
          max={progress.total}/>
      </div>
    )}
    {error&&(
      <div className="mt-3 rounded-lg border border-amber-400/30 p-3"
        role="alert">
        <p className="text-sm font-semibold text-amber-100">
          Backtest belum dapat diselesaikan
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-200">{error}</p>
        <p className="mt-2 text-xs leading-5 text-slate-300">
          Gunakan bridge.py versi terbaru pada cabang backtest.
          Periksa status MT5, histori XAUUSDc dan pengaturan
          Tools → Options → Charts → Max. bars in chart.
          Tidak perlu mengunggah CSV.
        </p>
      </div>
    )}
    {pilot&&(
      <div className="mt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-cyan-100">
            Pilot 3 strategi · HFM OHLC M5 · BELUM TERVERIFIKASI LIVE
          </p>
          <button type="button" onClick={saveReport}
            className="work-button-secondary">Unduh laporan pilot JSON</button>
        </div>
        <p className="text-xs leading-6 text-slate-300">
          {pilot.sessionCount.toLocaleString("id-ID")} sesi New York ·
          {pilot.barsM5.toLocaleString("id-ID")} bar M5 ·
          {pilot.trades.length.toLocaleString("id-ID")} transaksi simulasi selesai.
          Pemisah periode 70/30 (NY): {pilot.splitAt??"—"}.
          Spread minimum {pilot.spreadFloorPoints} points.
        </p>
        {pilot.summaries.map(item=><div key={item.strategy}
          className="rounded-xl border border-white/10 p-3">
          <p className="mb-3 text-sm font-semibold text-slate-100">
            {item.strategy==="NY_M15_ORB"?"New York M15 Opening Range":
              item.strategy==="NY_M5_FVG"?"New York M5 FVG 2R":
                "New York M30 Buy-only / exit sesi"}
          </p>
          <p className="mb-2 text-xs text-slate-400">
            {item.signals} sinyal · {item.ambiguous} candle ambigu
            · {item.censored} trade tidak dapat disimpulkan
            · {item.missingAnchor} sesi tanpa candle anchor lengkap.
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            <StatGroup name="Semua histori" stats={item.all}/>
            <StatGroup name="30% akhir (holdout waktu)" stats={item.last30Pct}/>
          </div>
          {(item.all.trades<30||item.last30Pct.trades<15)&&
            <p className="mt-2 text-xs text-amber-100">
              Jumlah sampel belum memadai untuk mengukur edge strategi.
            </p>}
        </div>)}
        <div className="rounded-lg border border-amber-400/25 p-3">
          <p className="text-xs font-semibold text-amber-100">
            Batas penting simulasi · bukan rekomendasi trading
          </p>
          {pilot.warnings.map(w=><p key={w}
            className="mt-1 text-xs leading-5 text-slate-300">• {w}</p>)}
        </div>
      </div>
    )}
    {report&&(
      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-cyan-100">
            Hasil simulasi · bukan performa live
          </p>
          <button type="button" className="work-button-secondary"
            onClick={saveReport}>Unduh laporan JSON lokal</button>
        </div>
        <p className="text-xs leading-6 text-slate-300">
          Rentang: {new Date(report.start).toLocaleDateString("id-ID")}
          {" — "}{new Date(report.end).toLocaleDateString("id-ID")}
          {" · "}{report.barsM5.toLocaleString("id-ID")} candle M5
          {" · "}{report.checkedClosedBars.toLocaleString("id-ID")} keputusan dievaluasi
          {" · "}{report.signals} setup
          {" · "}{report.filled} terisi
          {" · "}{report.expired} pending kedaluwarsa.
        </p>
        <p className="text-xs leading-6 text-slate-300">
          Awal evaluasi efektif (setelah warm-up H4):{" "}
          {report.firstEligibleAt?new Date(report.firstEligibleAt).toLocaleString("id-ID",{
            timeZone:"Asia/Makassar",day:"2-digit",month:"2-digit",year:"numeric",
            hour:"2-digit",minute:"2-digit",
          })+" WITA":"Tidak ada candle eligible"}.
          {" "}Batas 70/30 periode evaluasi:{" "}
          {report.chronologicalSplitAt?new Date(report.chronologicalSplitAt).toLocaleDateString("id-ID",{
            timeZone:"Asia/Makassar",day:"2-digit",month:"long",year:"numeric",
          }):"—"}. Bukan 70/30 dari tanggal awal file.
        </p>
        <div className="rounded-lg border border-white/10 p-3 text-xs text-slate-200">
          <p>Cakupan rentang diminta ({report.daysRequested} hari):{" "}
            <span className={report.fullRequestedPeriodAvailable
              ?"font-semibold text-cyan-100":"font-semibold text-amber-100"}>
              {report.fullRequestedPeriodAvailable?"TERSEDIA":"TIDAK LENGKAP"}
            </span>
          </p>
          <p className="mt-1">Awal histori yang tersedia pada semua timeframe:{" "}
            {new Date(report.observedCoverageStart).toLocaleDateString("id-ID",{
              timeZone:"Asia/Makassar",day:"2-digit",month:"long",year:"numeric",
            })}
          </p>
          {!report.fullRequestedPeriodAvailable&&
            <p className="mt-2 text-amber-100">
              Ini bukan backtest penuh untuk rentang diminta.
              Gunakan data HFM yang benar-benar tersedia; jangan
              mengambil rentang terbaik berdasarkan profit setelah melihat hasil.
            </p>}
        </div>
        <StatGroup name="Seluruh histori" stats={report.all}/>
        <StatGroup name="12 bulan terakhir (bukan OOS independen jika strategi dituning)" stats={report.last12Months}/>
        {report.annualWindows.length>1&&(
          <div className="rounded-xl border border-white/10 p-4">
            <p className="text-sm font-semibold text-slate-100">
              Hasil per periode tahunan · tanpa optimasi parameter
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead><tr className="border-b border-white/10">
                  <th className="p-2">Periode UTC</th>
                  <th className="p-2">Trade</th>
                  <th className="p-2">Win %</th>
                  <th className="p-2">Net R</th>
                </tr></thead>
                <tbody>{report.annualWindows.map(window=>(
                  <tr key={window.start} className="border-b border-white/5">
                    <td className="p-2">{window.start.slice(0,10)} – {window.end.slice(0,10)}</td>
                    <td className="p-2">{window.stats.trades}</td>
                    <td className="p-2">{window.stats.winRate===null
                      ?"—":nf(window.stats.winRate*100,1)+"%"}</td>
                    <td className="p-2">{nf(window.stats.netR)} R</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        )}
        <div className="grid gap-3 lg:grid-cols-2">
          <StatGroup name="70% periode evaluasi awal" stats={report.first70Pct}/>
          <StatGroup name="30% periode evaluasi akhir (holdout waktu)" stats={report.last30Pct}/>
        </div>
        {report.topWaitReasons.length>0&&(
          <div className="rounded-xl border border-white/10 p-4">
            <p className="text-sm font-semibold text-white">
              Penyebab setup paling sering ditolak (hasil backtest)
            </p>
            <p className="mt-1 text-xs leading-6 text-slate-400">
              Dihitung dari pemeriksaan berulang pada candle M5 yang
              telah ditutup, bukan jumlah transaksi atau probabilitas.
            </p>
            <div className="mt-2 space-y-2">
              {report.topWaitReasons.slice(0,6).map(entry=>(
                <div key={entry.reason}
                  className="flex items-start justify-between gap-3 text-xs">
                  <p className="leading-5 text-slate-300">{entry.reason}</p>
                  <p className="shrink-0 font-semibold text-amber-100">
                    {entry.count.toLocaleString("id-ID")} kali
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
        {(report.all.trades<30||report.last30Pct.trades<15)&&(
          <div className="rounded-lg border border-amber-400/25 p-3 text-xs leading-6 text-amber-100">
            Sampel terlalu kecil untuk menilai edge secara andal.
            Jangan menyimpulkan strategi terbukti profit dari angka ini.
          </div>
        )}
        <p className="text-xs leading-6 text-slate-300">
          Asumsi: spread = max(spread M5 MT5, {report.spreadFloorPoints} points);
          slippage keluar {nf(report.slippagePrice)} USD per unit;
          biaya putaran {nf(report.commissionPrice)} USD per unit;
          pending berlaku {report.limitExpiryBars} candle M5;
          posisi maksimal {report.maxHoldBars} candle M5.
          Jika SL dan TP sama-sama tersentuh satu bar, hasil dihitung SL.
        </p>
        {report.trades.length>0&&(
          <div className="overflow-x-auto rounded-lg border border-white/10 p-3">
            <p className="mb-2 text-xs font-semibold text-slate-100">
              10 transaksi simulasi terakhir
            </p>
            <table className="w-full text-left text-xs text-slate-200">
              <thead><tr className="border-b border-white/10 text-slate-400">
                <th className="p-2">Tanggal entry (UTC)</th>
                <th className="p-2">Arah</th>
                <th className="p-2">Entry</th>
                <th className="p-2">Exit</th>
                <th className="p-2">Hasil</th>
                <th className="p-2">Alasan</th>
              </tr></thead>
              <tbody>{report.trades.slice(-10).map((trade,i)=>(
                <tr key={trade.entryAt+i} className="border-b border-white/5">
                  <td className="p-2">{trade.entryAt.replace("T"," ").slice(0,16)}</td>
                  <td className="p-2">{trade.side}</td>
                  <td className="p-2">{nf(trade.entry)}</td>
                  <td className="p-2">{nf(trade.exit)}</td>
                  <td className="p-2">{nf(trade.pnlR)} R</td>
                  <td className="p-2">{trade.exitReason}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="rounded-lg border border-amber-400/20 p-3 text-xs leading-6 text-amber-100">
          {report.warnings.map((warning,i)=><p key={i}>{warning}</p>)}
          <p>Belum ada uji tick-by-tick, walk-forward dengan optimasi train-only,
            maupun kalender rilis ekonomi. Statistik tidak membuktikan
            keunggulan trading.
          </p>
        </div>
      </div>
    )}
  </section>;
}
