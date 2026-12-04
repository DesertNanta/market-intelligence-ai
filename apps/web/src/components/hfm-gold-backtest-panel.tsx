"use client";

import {useRef,useState} from "react";
import {
  parseHfmHistory,runHfmHistoricalBacktest,
  type HfmBacktestReport,type HfmBacktestProgress,type HfmBacktestStats,
} from "@/lib/hfm-mt5-backtest";
import type {HfmResearchVariant} from "@/lib/hfm-mt5-technical";
import {runHfmV3ResearchBacktest,V3_VARIANT} from "@/lib/hfm-v3-pullback";
import {HFM_V3_RESEARCH_AUDIT} from "@/lib/hfm-v3-research-audit";
type StrategyLabVariant=HfmResearchVariant|typeof V3_VARIANT;
import {HFM_5Y_RESEARCH_AUDIT} from "@/lib/hfm-strategy-research";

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
  const [spreadFloor,setSpreadFloor]=useState<34|50|70|100>(50);
  const [historyFile,setHistoryFile]=useState<File|null>(null);
  const [variant,setVariant]=useState<StrategyLabVariant>("BASELINE");
  const [comparison,setComparison]=useState<Record<string,HfmBacktestReport>>({});
  const [progress,setProgress]=useState<HfmBacktestProgress|null>(null);
  const [error,setError]=useState("");
  const [report,setReport]=useState<HfmBacktestReport|null>(null);
  const active=useRef(false);
  const start=async()=>{
    if(active.current||(!enabled&&!historyFile))return;
    active.current=true;setRunning(true);setError("");
    setProgress(null);setReport(null);
    try{
      let raw:unknown;
      if(historyFile){
        // No upload: decompress in browser memory, parse locally only.
        if(historyFile.size>50*1024*1024)
          throw Error("File historis >50MB. Gunakan runner Node lokal untuk histori besar.");
        if(!/\\.json(\\.gz)?$/i.test(historyFile.name))
          throw Error("Hanya menerima file histori JSON/JSON.gz dari MT5 HFM.");
        if(historyFile.name.endsWith(".gz")){
          if(typeof DecompressionStream==="undefined")
            throw Error("Browser belum mendukung dekompresi gzip. Gunakan Node runner lokal.");
          const stream=historyFile.stream().pipeThrough(new DecompressionStream("gzip"));
          const json=await new Response(stream).text();
          if(json.length>130*1024*1024)
            throw Error("Data terlalu besar untuk analisis browser. Gunakan Node runner.");
          raw=JSON.parse(json);
        }else{
          const json=await historyFile.text();
          if(json.length>130*1024*1024)
            throw Error("Data terlalu besar untuk analisis browser. Gunakan Node runner.");
          raw=JSON.parse(json);
        }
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
      const result=variant===V3_VARIANT
        ?await runHfmV3ResearchBacktest(
          history,updated=>setProgress(updated),
          {spreadFloorPoints:spreadFloor},
        )
        :await runHfmHistoricalBacktest(
          history,updated=>setProgress(updated),{
            spreadFloorPoints:spreadFloor,researchVariant:variant,
          },
        );
      setReport(result);
      setComparison(previous=>({...previous,
        [spreadFloor+":"+variant]:result,
      }));
    }catch(cause){
      setError(cause instanceof Error?cause.message:
        "Backtest histori HFM tidak dapat dijalankan.");
    }finally{
      active.current=false;setRunning(false);
    }
  };
  const saveReport=()=>{
    if(!report)return;
    const json=JSON.stringify({
      ...report,
      // Report contains only derived market trades and statistics,
      // never login credentials or raw tick/account data.
    },null,2);
    const url=URL.createObjectURL(new Blob([json],{
      type:"application/json;charset=utf-8",
    }));
    const link=document.createElement("a");
    link.href=url;link.download="HFM_XAUUSDc_backtest_"+report.daysRequested+"d.json";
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
          lokal 1/3/5 tahun. Strategi sama dengan panel Gold · read-only.
        </p>
      </div>
      <button type="button" onClick={()=>{void start();}}
        disabled={running||(!enabled&&!historyFile)}
        className="work-button-secondary disabled:cursor-not-allowed disabled:opacity-50">
        {running?"Mengolah riwayat HFM...":historyFile?"Jalankan backtest file lokal":"Jalankan backtest 120 hari"}
      </button>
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
    <div className="mt-3 rounded-lg border border-white/10 p-3 text-xs text-slate-200">
      <label htmlFor="hfm-strategy-variant" className="block font-semibold text-slate-100">
        Strategy Lab · varian penelitian (belum aktif untuk sinyal live)
      </label>
      <select id="hfm-strategy-variant" value={variant}
        onChange={event=>setVariant(event.target.value as StrategyLabVariant)}
        disabled={running}
        className="mt-2 w-full rounded-md border border-white/20 bg-slate-950 px-3 py-2 text-white">
        <option value="BASELINE">V1 Baseline · RR 3–5</option>
        <option value="BODY_CONFIRM_0_3">V2 Riset · body candle M5 ≥ 0,3 ATR</option>
        <option value="TARGET_2R">V2 Riset · TP 2R (win rate ≠ profit)</option>
        <option value="V3_US_PULLBACK_4R">V3 Riset · US Pullback 14–20 UTC, TP 4R, market next M5</option>
      </select>
      <p className="mt-2 leading-5 text-amber-100">
        Varian di sini hanya untuk backtest. Panel rekomendasi Gold tetap
        menggunakan V1. V3 menguji entry MARKET pada pembukaan M5
        berikutnya (bukan LIMIT V1), sesi UTC 14.00–20.00 dan target 4R.
        Data lima tahun telah dipakai untuk memilih kandidat; angka V3
        tidak boleh dinyatakan out-of-sample independen.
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
    <div className="mt-3 rounded-xl border border-white/10 p-4">
      <p className="text-sm font-semibold text-slate-100">
        Audit hasil HFM 5 tahun · 2021–2026
      </p>
      <p className="mt-2 text-xs leading-6 text-slate-300">
        Dataset checksum SHA-256: {HFM_5Y_RESEARCH_AUDIT.sha256.slice(0,16)}…
        {" "}Angka ini hasil penelitian historis yang sudah selesai, bukan
        sinyal pasar terkini dan bukan kinerja akun live.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-200">
          <thead><tr className="border-b border-white/10 text-slate-400">
            <th className="p-2">Varian (spread floor 50)</th>
            <th className="p-2">Trade</th>
            <th className="p-2">Win</th>
            <th className="p-2">Net R</th>
            <th className="p-2">12 bulan terakhir</th>
          </tr></thead>
          <tbody>{HFM_5Y_RESEARCH_AUDIT.variants.map(item=>(
            <tr key={item.key} className="border-b border-white/5">
              <td className="p-2">{item.label}</td>
              <td className="p-2">{item.trades}</td>
              <td className="p-2">{nf(item.winRate*100,2)}%</td>
              <td className="p-2">{nf(item.netR)} R</td>
              <td className="p-2">{nf(item.last12NetR)} R</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="mt-2 text-xs leading-6 text-amber-100">
        Target 2R menaikkan win rate tetapi merugikan Net R. Varian body M5
        hanya sedikit lebih baik pada 50 points dan belum robust pada
        70 points. Tidak ada varian yang layak promosi otomatis.
      </p>
    </div>
    <div className="mt-3 rounded-xl border border-cyan-400/20 p-4">
      <p className="text-sm font-semibold text-slate-100">
        V3 US Pullback · temuan eksploratif 5 tahun
      </p>
      <p className="mt-2 text-xs leading-6 text-slate-300">
        Filter H4/H1 EMA50/200 + ADX H1, retracement M15
        ke EMA20 dan RSI, reversal M5, sesi UTC 14–20, SL ATR/struktur,
        TP 4R. 179 hari warm-up. Entry MARKET pada M5 berikutnya;
        hasil tidak sepenuhnya sebanding dengan pending LIMIT V1.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-200">
          <thead><tr className="border-b border-white/10 text-slate-400">
            <th className="p-2">Spread minimum</th>
            <th className="p-2">Trade</th>
            <th className="p-2">Win%</th>
            <th className="p-2">Net R</th>
            <th className="p-2">Profit factor</th>
            <th className="p-2">Max DD (R)</th>
          </tr></thead>
          <tbody>{HFM_V3_RESEARCH_AUDIT.scenarios.map(item=>(
            <tr key={item.spreadFloorPoints} className="border-b border-white/5">
              <td className="p-2">{item.spreadFloorPoints} points</td>
              <td className="p-2">{item.trades}</td>
              <td className="p-2">{nf(100*item.winRate,2)}%</td>
              <td className="p-2">{nf(item.netR)}</td>
              <td className="p-2">{nf(item.profitFactor)}</td>
              <td className="p-2">{nf(item.maxDrawdownR)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="mt-2 text-xs leading-6 text-amber-100">
        Hasil berasal dari port riset Python yang menggunakan data HFM
        yang sama; pengujian ulang dari engine TypeScript aplikasi perlu
        dicocokkan sebelum klaim akurasi angka. Banyak kandidat/sesi telah
        disaring, sehingga terdapat risiko overfitting. V3 tetap
        RESEARCH ONLY dan tidak memicu order broker.
      </p>
    </div>
    {Object.keys(comparison).length>1&&(
      <div className="mt-3 rounded-xl border border-white/10 p-4">
        <p className="text-sm font-semibold text-white">
          Perbandingan yang dijalankan pada sesi browser ini
        </p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-200">
            <thead><tr className="border-b border-white/10 text-slate-400">
              <th className="p-2">Varian/Spread</th>
              <th className="p-2">Trade</th>
              <th className="p-2">Win%</th>
              <th className="p-2">Net R</th>
              <th className="p-2">PF</th>
              <th className="p-2">DD R</th>
            </tr></thead>
            <tbody>{Object.entries(comparison).map(([key,res])=>(
              <tr key={key} className="border-b border-white/5">
                <td className="p-2">{key}</td>
                <td className="p-2">{res.all.trades}</td>
                <td className="p-2">{res.all.winRate===null?"—":
                  nf(100*res.all.winRate,1)+"%"}</td>
                <td className="p-2">{nf(res.all.netR)}</td>
                <td className="p-2">{res.all.profitFactor===null?"—":
                  nf(res.all.profitFactor)}</td>
                <td className="p-2">{nf(res.all.maxDrawdownR)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    )}
    <p className="mt-3 text-xs leading-6 text-amber-100">
      Backtest bisa dijalankan saat Gold tutup selama MT5 masih
      terhubung ke HFM dan histori tersedia. Harga saat ini tetap
      WAIT jika tick STALE. Backtest ini hanya menggunakan OHLC dan
      spread per candle M5, bukan tick-accurate Strategy Tester.
      Hasil bukan jaminan kemenangan atau rekomendasi entry.
    </p>
    {!enabled&&!historyFile&&(
      <p className="mt-3 text-xs text-amber-100">
        Klik Hubungkan MT5 lokal di atas terlebih dahulu.
      </p>
    )}
    {progress&&running&&(
      <div className="mt-3" role="status">
        <p className="text-xs text-cyan-100">
          Memeriksa {progress.processed.toLocaleString("id-ID")} /
          {" "}{progress.total.toLocaleString("id-ID")} candle M5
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
        <p className="text-xs font-semibold text-amber-100">
          Varian yang diuji: {report.researchVariant} · {report.releaseStatus}.
          {" "}Hasil tidak otomatis memilih strategi untuk live.
        </p>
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
