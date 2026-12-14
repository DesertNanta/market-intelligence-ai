"use client";

import {useEffect,useState} from "react";
import {RefreshCw,ShieldCheck,Wifi,WifiOff} from "lucide-react";
import {
  HFM_MT5_LOCAL_URL,HFM_MT5_TIMEFRAMES,inspectHfmMt5Snapshot,
  type HfmBridgeAssessment,type HfmTimeframe,
} from "@/lib/hfm-mt5-bridge";

import {evaluateHfmTechnicalSetup} from "@/lib/hfm-mt5-technical";
import {HfmGoldChart} from "@/components/hfm-gold-chart";
import {HfmGoldBacktestPanel} from "@/components/hfm-gold-backtest-panel";
import {HfmIntradayOpportunityPanel} from "@/components/hfm-intraday-opportunity-panel";
import {assessHfmGoldTradingHours} from "@/lib/hfm-gold-trading-hours";
import {assessUsNewsGuard} from "@/lib/us-macro-high-impact";
import {useHfmOfficialUsCalendar} from "@/lib/use-hfm-official-us-calendar";
import {assessHfmGoldDisplayGate} from "@/lib/hfm-gold-display-gate";
import {GoldNewsBiasPanel} from "@/components/gold-news-bias-panel";
import {GoldTikTokStrategiesPanel} from "@/components/gold-tiktok-strategies-panel";
import {HfmEntryZoneRadarPanel} from "@/components/hfm-entry-zone-radar-panel";

const CONSENT_KEY="market-intelligence-hfm-mt5-bridge-readonly-v1";
const fmt=(n:number,digits=2)=>n.toLocaleString("en-US",{
  minimumFractionDigits:Math.min(digits,2),
  maximumFractionDigits:Math.min(digits,8),
});
export function HfmMt5ReadOnlyPanel(){
  const [enabled,setEnabled]=useState(false);
  const [assessment,setAssessment]=useState<HfmBridgeAssessment|null>(null);
  const [error,setError]=useState("");
  const [lastPoll,setLastPoll]=useState<string|null>(null);
  const [nowMs,setNowMs]=useState(0);
  // Keep the macro calendar available without requiring MT5/local consent:
  // the fundamental bias uses independent, authenticated official sources.
  const newsCalendar=useHfmOfficialUsCalendar(true);
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      try{if(localStorage.getItem(CONSENT_KEY)==="yes")setEnabled(true);}
      catch{/* Storage can be disabled; manual connection remains available. */}
    },0);
    return ()=>window.clearTimeout(timer);
  },[]);
  useEffect(()=>{
    if(!enabled)return;
    const clock=window.setInterval(()=>setNowMs(Date.now()),1000);
    const sync=()=>setNowMs(Date.now());
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("focus",sync);
    return ()=>{
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange",sync);
      window.removeEventListener("focus",sync);
    };
  },[enabled]);
  useEffect(()=>{
    if(!enabled)return;
    let alive=true,active=false;
    const refresh=async()=>{
      if(!alive||active||document.visibilityState!=="visible")return;
      active=true;
      try{
        const response=await fetch(HFM_MT5_LOCAL_URL,{
          method:"GET",credentials:"omit",mode:"cors",cache:"no-store",
          headers:{Accept:"application/json"},
          signal:AbortSignal.timeout(4000),
        });
        if(!response.ok)throw Error("Bridge MT5 mengembalikan HTTP "+response.status);
        const payload:unknown=await response.json();
        const result=inspectHfmMt5Snapshot(payload,new Date());
        if(!result.snapshot)throw Error(result.blockers.join(" "));
        if(alive){
          setAssessment(result);
          setError("");
          setLastPoll(new Date().toISOString());
        }
      }catch(cause){
        if(alive){
          setAssessment(null);
          setError(cause instanceof Error?cause.message:"Bridge MT5 tidak dapat diakses.");
        }
      }finally{active=false;}
    };
    void refresh();
    const timer=window.setInterval(()=>{void refresh();},5000);
    const whenVisible=()=>{if(document.visibilityState==="visible")void refresh();};
    document.addEventListener("visibilitychange",whenVisible);
    window.addEventListener("focus",whenVisible);
    return ()=>{
      alive=false;window.clearInterval(timer);
      document.removeEventListener("visibilitychange",whenVisible);
      window.removeEventListener("focus",whenVisible);
    };
  },[enabled]);
  const start=()=>{
    try{localStorage.setItem(CONSENT_KEY,"yes");}catch{/* Optional. */}
    setEnabled(true);
  };
  const stop=()=>{
    try{localStorage.removeItem(CONSENT_KEY);}catch{/* Optional. */}
    setEnabled(false);
    setAssessment(null);
    setError("");
    setLastPoll(null);
  };
  const revalidated=enabled&&nowMs>0
    ?inspectHfmMt5Snapshot(assessment?.snapshot,new Date(nowMs))
    :null;
  const data=revalidated?.snapshot??assessment?.snapshot;
  const ready=revalidated?.dataReady===true;
  // Preserve specific failures (STALE, missing H4, invalid clock) rather than
  // replacing all rejected snapshots with a misleading "not connected" error.
  const technical=evaluateHfmTechnicalSetup(
    data,new Date(nowMs>0?nowMs:0),
  );
  const newsGuard=assessUsNewsGuard(newsCalendar,new Date(nowMs>0?nowMs:0));
  const displayGate=assessHfmGoldDisplayGate(
    ready,technical.status==="TECHNICAL_SETUP",newsGuard,
  );
  const schedule=nowMs>0?assessHfmGoldTradingHours(new Date(nowMs)):null;
  const likelyBreak=!ready&&data?.status==="STALE"&&
    schedule?.isEstimatedDailyBreak===true;
  const sourceLabel=error?"OFFLINE":ready?"LIVE":likelyBreak
    ?"WAIT · KEMUNGKINAN JEDA PASAR":data?"WAIT · DATA TIDAK VALID":"MENGHUBUNGKAN";
  const sourceReason=error
    ?"Koneksi browser ke bridge lokal gagal: "+error
    :likelyBreak
      ?"Tick XAUUSDc STALE saat jam jeda reguler Gold HFM ("+
        schedule!.witaBreakWindow+"). Ini estimasi dari XAUUSD reguler, bukan konfirmasi sesi XAUUSDc."
    :revalidated?.blockers[0]??(
      !ready?"Memeriksa kuotasi dan candle HFM secara lokal.":null
    );
  const strategyReason=technical.reasons[0]??"Belum ada konfirmasi teknikal.";
  const waitingForSource=!ready;
  return (
    <section className="work-card p-6" aria-label="HFM MT5 XAUUSDc live read-only bridge">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-white">
            <ShieldCheck size={20} className="text-cyan-200"/>
            Gold XAUUSDc
          </h2>
          <p className="mt-1 text-xs text-slate-400">HFM MT5 · sumber harga lokal</p>
        </div>
        {enabled?(
          <button type="button" className="work-button-secondary" onClick={stop}>
            Nonaktifkan koneksi lokal
          </button>
        ):(
          <button type="button" className="work-button" onClick={start}>
            <Wifi size={16}/> Hubungkan MT5 lokal
          </button>
        )}
      </div>
      <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/25 p-4"
        aria-label="Keputusan Gold utama" role="status">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-400">Arah Gold</p>
            <p className={"mt-1 text-3xl font-bold "+(displayGate.showLevels
              ?"text-cyan-200":"text-amber-200")}>
              {displayGate.showLevels ?technical.side??"WAIT":"WAIT"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {displayGate.showLevels
                ?"Setup LIMIT · hanya rencana riset, konfirmasi manual"
                :!enabled?"Hubungkan MT5 untuk membaca harga"
                :displayGate.status==="WAIT_DATA"?"Harga broker belum valid: "+(sourceReason??"belum tersedia")
                :displayGate.status==="WAIT_NEWS"?"Berita berisiko atau kalender belum terverifikasi"
                :strategyReason}
            </p>
          </div>
          <div className="text-left text-xs text-slate-300 sm:text-right">
            <p className={ready?"text-cyan-200":"text-amber-200"}>
              Harga HFM: {enabled?(ready?"LIVE":"WAIT DATA"):"OFFLINE"}
            </p>
            {ready&&data?.quote&&(
              <p className="mt-1 font-semibold text-white">
                Bid {fmt(data.quote.bid)} · Ask {fmt(data.quote.ask)}
              </p>
            )}
            <p className="mt-1 text-slate-400">
              News: {newsGuard.status==="NO_BLACKOUT_DETECTED"?"tidak ada blackout terdeteksi":"WAIT"}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {([
            ["ENTRY",technical.entry],
            ["STOP LOSS",technical.stopLoss],
            ["TAKE PROFIT",technical.takeProfit],
          ] as [string,number|null][]).map(([label,value])=>(
            <div key={label} className="rounded-lg border border-white/10 p-3">
              <p className="text-[11px] text-slate-400">{label}</p>
              <p className="mt-1 text-base font-semibold text-slate-100">
                {displayGate.showLevels&&value!==null?fmt(value):"—"}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">
          Riset read-only · bukan instruksi transaksi nyata.
        </p>
      </div>
      <HfmEntryZoneRadarPanel snapshot={data} nowMs={nowMs}
        newsClear={newsGuard.status==="NO_BLACKOUT_DETECTED"}/>
      <GoldTikTokStrategiesPanel snapshot={data} ready={ready}
        newsClear={newsGuard.status==="NO_BLACKOUT_DETECTED"} nowMs={nowMs}/>
      <HfmGoldBacktestPanel enabled={enabled}/>
      <GoldNewsBiasPanel calendar={newsCalendar} nowMs={nowMs}
        quoteLive={ready}
        h4Trend={technical.indicators.h4Trend}
        h1Trend={technical.indicators.h1Trend}
        m5Bars={ready?data?.timeframes.M5?.bars??null:null}
        spread={ready?data?.quote?.spread??null:null}/>
      {!enabled&&(
        <div className="mt-4 rounded-xl border border-white/10 p-4">
          <p className="text-sm text-slate-200">
            Jalankan terminal HFM MT5 dan script bridge di Windows yang sama
            dengan browser, lalu klik <strong>Hubungkan MT5 lokal</strong>.
            Browser mungkin meminta izin akses jaringan lokal/loopback.
          </p>
          <a href="https://github.com/DesertNanta/market-intelligence-ai/blob/feat/hfm-mt5-readonly-local-bridge/tools/mt5_bridge/README.md"
            target="_blank" rel="noopener noreferrer"
            className="mt-2 inline-block text-xs font-semibold text-cyan-200 underline">
            Panduan instalasi Windows MT5
          </a>
        </div>
      )}
      {enabled&&(
        <details className="mt-4 rounded-xl border border-white/10 p-4"
          aria-label="Detail analisis Gold opsional">
          <summary className="cursor-pointer text-sm font-semibold text-cyan-200">
            Detail analisis, chart, dan pemindai M5 (opsional)
          </summary>
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={"work-tag "+(ready?"text-cyan-200":"text-amber-200")}>
              {ready?<Wifi size={14}/>:<WifiOff size={14}/>}
              {" "}{!ready?(error?"BRIDGE OFFLINE":"WAIT"):data?.status??"MENGHUBUNGKAN"}
            </span>
            <span className="work-tag">Sumber: HFM MT5 XAUUSDc</span>
            <span className="work-tag">Mode: READ ONLY</span>
            {lastPoll&&<span className="work-tag">
              Dicek: {new Date(lastPoll).toLocaleTimeString("id-ID")}
            </span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2" aria-label="Status terpisah data HFM dan analisis teknikal">
            <div className={"rounded-xl border p-4 "+
              (ready?"border-cyan-400/25":"border-amber-400/25")}>
              <p className="text-xs uppercase tracking-wide text-slate-400">
                1. Koneksi harga broker
              </p>
              <p className={"mt-1 text-xl font-bold "+
                (ready?"text-cyan-100":"text-amber-100")}>
                {sourceLabel}
              </p>
              <p className="mt-2 text-xs leading-5 text-slate-300">
                {ready
                  ?"HFM XAUUSDc terverifikasi, quote dan empat timeframe valid."
                  :sourceReason}
              </p>
            </div>
            <div className={"rounded-xl border p-4 "+
              (displayGate.showLevels?
                "border-cyan-400/25":"border-amber-400/25")}>
              <p className="text-xs uppercase tracking-wide text-slate-400">
                2. Penyaringan setup trading
              </p>
              <p className={"mt-1 text-xl font-bold "+
                (displayGate.showLevels?"text-cyan-100":"text-amber-100")}>
                {displayGate.status==="WAIT_DATA"?"WAIT · DATA":
                  displayGate.status==="WAIT_NEWS"?"WAIT · NEWS":
                  displayGate.status==="WAIT_TECHNICAL"?"WAIT · TEKNIKAL":
                  technical.orderType+" · RISET"}
              </p>
              <p className="mt-2 text-xs leading-5 text-slate-300">
                {waitingForSource
                  ?"Belum boleh menghitung rencana entry dari data yang tidak lolos QC."
                  :displayGate.status==="WAIT_NEWS"
                    ?newsGuard.reason:strategyReason}
              </p>
            </div>
          </div>
          <div role="status" className="rounded-lg border border-amber-400/20 p-3 text-xs leading-6 text-amber-100">
            Pengaman berita resmi: {newsGuard.status==="BLACKOUT"
              ?"BLACKOUT · tidak menampilkan level entry":
              newsGuard.status==="CALENDAR_UNVERIFIED"
                ?"CALENDAR UNVERIFIED · tidak menampilkan level entry":
                "Tidak ada blackout terdeteksi dalam cakupan resmi terbatas"}.
            {" "}{newsGuard.reason}
            {" "}Sinyal tetap riset dan tidak mengirim order MT5.
          </div>
          {likelyBreak&&(
            <div role="status" className="rounded-lg border border-amber-400/25 bg-amber-400/5 p-4">
              <p className="text-sm font-semibold text-amber-100">
                Perkiraan jeda perdagangan harian Gold HFM
              </p>
              <p className="mt-2 text-xs leading-6 text-slate-200">
                Jadwal XAUUSD reguler HFM: 23.57.59–01.05 waktu server
                (GMT+{schedule!.serverOffsetHours}), kira-kira{" "}
                {schedule!.witaBreakWindow}. Harga XAUUSDc akun Cent bisa
                mengikuti sesi berbeda. Status saat ini tetap STALE
                sampai ada tick broker baru yang diverifikasi.
              </p>
              {data?.quote&&(
                <p className="mt-2 text-xs leading-6 text-slate-300">
                  Tick terakhir tercatat{" "}
                  {new Date(data.quote.tickAt).toLocaleString("id-ID",{
                    timeZone:"Asia/Makassar",
                    day:"2-digit",month:"2-digit",year:"numeric",
                    hour:"2-digit",minute:"2-digit",second:"2-digit",
                  })} WITA.
                  {" "}Umur tick saat ini:{" "}
                  {Math.max(0,Math.floor((nowMs-
                    Date.parse(data.quote.tickAt))/1000))} detik.
                </p>
              )}
              <a href="https://www.hfm.com/int/id/trading-instruments/metals"
                target="_blank" rel="noopener noreferrer"
                className="mt-2 inline-block text-xs font-semibold text-cyan-200 underline">
                Lihat jadwal reguler Gold HFM
              </a>
              <p className="mt-2 text-xs text-amber-100">
                WAIT · Jangan menampilkan BUY/SELL atau memakai harga lama
                untuk entry selama broker belum memberikan tick segar.
              </p>
            </div>
          )}
          {ready&&technical.status==="WAIT"&&(
            <div role="status" className="rounded-lg border border-amber-400/25 p-4">
              <p className="text-sm font-semibold text-amber-100">
                Penyebab utama WAIT meskipun harga HFM LIVE
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-200">
                {strategyReason}
              </p>
              <p className="mt-2 text-xs leading-5 text-slate-400">
                Ini bukan rekomendasi SELL atau BUY. Sistem menunggu
                konfirmasi valid pada candle tertutup, bukan membuat
                harga entry yang jauh dari Bid/Ask aktual.
              </p>
            </div>
          )}
          {error&&(
            <div role="alert" className="rounded-lg border border-amber-400/25 p-4">
              <p className="text-sm font-semibold text-amber-100">Bridge offline · WAIT</p>
              <p className="mt-2 text-xs leading-6 text-slate-300">{error}</p>
              <p className="mt-2 text-xs leading-6 text-slate-400">
                Pastikan Python bridge dan MT5 berjalan di PC yang sama; periksa izin
                loopback di Chrome/Edge serta apakah XAUUSDc aktif di Market Watch.
              </p>
            </div>
          )}
          {data&&(
            <>
              {!ready&&<p role="alert" className="rounded-lg border border-amber-400/25 p-3 text-xs text-amber-100">
                WAIT — kuotasi Gold ini tidak boleh dianggap live untuk entry.
                Sistem memvalidasi kembali timestamp setiap detik,
                termasuk ketika tab kembali aktif.
              </p>}
              {ready&&data.quote&&data.specification&&(
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Bid HFM",fmt(data.quote.bid,data.specification.digits)],
                    ["Ask HFM",fmt(data.quote.ask,data.specification.digits)],
                    ["Spread",fmt(data.quote.spread,data.specification.digits)+" USD"],
                    ["Usia tick",fmt(data.quote.tickAgeSeconds,1)+" detik"],
                  ].map(([title,value])=>(
                    <div key={title} className="rounded-lg border border-white/10 p-4">
                      <p className="text-xs text-slate-400">{title}</p>
                      <p className="mt-2 text-xl font-semibold text-white">{value}</p>
                    </div>
                  ))}
                </div>
              )}
              {data.quote&&data.quote.rawTickAt&&(
                <p className="text-xs leading-6 text-slate-300">
                  Timestamp mentah MT5: {new Date(data.quote.rawTickAt).toLocaleString("id-ID")}
                  {" · "}Timestamp quote yang dipakai untuk pemeriksaan UTC:
                  {" "}{new Date(data.quote.tickAt).toLocaleString("id-ID")}.
                  {data.quote.clockBasis==="EXPLICIT_LOCAL_OFFSET"
                    ?" Offset tick dikoreksi manual "+String(data.quote.clockOffsetHours)+" jam; periksa ulang saat jam server broker berubah."
                    :" Tidak ada koreksi waktu otomatis; jika status CLOCK_MISMATCH, data tetap WAIT."}
                </p>
              )}
              {data.specification&&(
                <p className="text-xs leading-6 text-slate-300">
                  Digits: {data.specification.digits} · Point: {data.specification.point} ·
                  Tick size: {data.specification.tickSize} ·
                  Minimum stop distance: {data.specification.minimumStopDistancePrice} USD
                  ({data.specification.stopsLevelPoints} points) ·
                  Contract: {data.specification.contractSizePerLot} unit/lot ·
                  Volume min/step: {data.specification.volumeMin}/{data.specification.volumeStep}.
                  Nilai diambil langsung dari simbol terminal, bukan asumsi akun standar.
                </p>
              )}
              <HfmIntradayOpportunityPanel snapshot={ready ? data : null}
                nowMs={nowMs} enabled={enabled} newsCalendar={newsCalendar}/>
              <HfmGoldChart snapshot={data??null} fresh={ready}
                plan={displayGate.showLevels?{
                  entry:technical.entry,
                  stopLoss:technical.stopLoss,
                  takeProfit:technical.takeProfit,
                }:undefined}/>
              <div className="rounded-xl border border-white/10 p-4">
                <p className="text-sm font-semibold text-slate-100">
                  Ketersediaan candle yang sudah selesai
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {(Object.keys(HFM_MT5_TIMEFRAMES) as HfmTimeframe[]).map(tf=>{
                    const bar=data.timeframes[tf];
                    return (
                      <div key={tf} className="rounded-lg border border-white/10 p-3">
                        <p className="text-sm font-semibold text-cyan-100">{tf}</p>
                        <p className="mt-1 text-xs text-slate-300">
                          {bar?.bars.length??0} candle valid
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {bar?new Date(bar.lastCompletedAt).toLocaleString("id-ID"):"Belum tersedia"}
                        </p>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs text-slate-400">
                  Volume MT5 pada Gold adalah tick volume, bukan transaksi aktual
                  di bursa. Candle aktif tidak diikutsertakan.
                </p>
              </div>
              {revalidated&&(!ready||data.warnings.length>0)&&(
                <div className="rounded-lg border border-amber-400/20 p-4">
                  <p className="text-sm font-semibold text-amber-100">
                    Validasi sumber: {ready?"SIAP UNTUK RISET DATA":"WAIT"}
                  </p>
                  {[...revalidated.blockers,...data.warnings].slice(0,10).map((t,i)=>(
                    <p className="mt-1 text-xs leading-6 text-slate-300" key={i}>{t}</p>
                  ))}
                </div>
              )}
              <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/[.04] p-4" aria-label="Riset sinyal teknikal HFM MT5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-white">
                    Riset otomatis Gold · H4/H1/M15/M5
                  </h3>
                  <span className={"work-tag "+(displayGate.showLevels
                    ?"text-cyan-200":"text-amber-200")}>
                    {displayGate.status==="WAIT_NEWS"?"WAIT · NEWS":
                      displayGate.status==="WAIT_DATA"?"WAIT · DATA":
                      displayGate.status==="WAIT_TECHNICAL"?"WAIT · TEKNIKAL":
                      technical.orderType+" · RISET"}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-6 text-slate-300">
                  Analisis ini menggunakan hanya data HFM MT5 XAUUSDc yang
                  dibaca dari browser lokal, bukan CSV, EODHD atau kuotasi TradingView.
                  Kalkulasi menggunakan candle yang telah tutup: EMA20/50/200,
                  RSI14, MACD12/26/9, ATR14, pivot H1 dan konfirmasi M5.
                  Tidak ada order yang dikirim ke broker.
                </p>
                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Tren H4",technical.indicators.h4Trend],
                    ["Tren H1",technical.indicators.h1Trend],
                    ["RSI14 M15",technical.indicators.m15Rsi?.toFixed(2)??"—"],
                    ["ATR14 M15",technical.indicators.m15Atr?.toFixed(2)??"—"],
                  ].map(([label,value])=>(
                    <div key={label} className="rounded-lg border border-white/10 p-3">
                      <p className="text-slate-400">{label}</p>
                      <p className="mt-1 font-semibold text-slate-100">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
                  {[
                    ["Struktur M15",technical.structure.m15?.lastEvent
                      ?technical.structure.m15.lastEvent.kind+" "+technical.structure.m15.lastEvent.side+
                        " ("+technical.structure.m15.lastEvent.barsAgo+" bar lalu)"
                      :"Belum terkonfirmasi"],
                    ["Sweep M5",technical.structure.m5?.lastSweep
                      ?technical.structure.m5.lastSweep.side+
                        " ("+technical.structure.m5.lastSweep.barsAgo+" bar lalu)"
                      :"Tidak terdeteksi"],
                    ["FVG M15",technical.structure.m15?.nearestUntouchedFvg
                      ?technical.structure.m15.nearestUntouchedFvg.side+" "+
                        fmt(technical.structure.m15.nearestUntouchedFvg.low)+
                        "—"+fmt(technical.structure.m15.nearestUntouchedFvg.high)
                      :"Tidak terdeteksi"],
                  ].map(([label,value])=>(
                    <div key={label} className="rounded-lg border border-white/10 p-3">
                      <p className="text-slate-400">{label}</p>
                      <p className="mt-1 font-semibold text-slate-100">{value}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs leading-6 text-slate-400">
                  BOS/CHoCH dihitung dari swing dua candle kiri/kanan
                  yang sudah terkonfirmasi; FVG hanya zona tiga candle
                  yang belum disentuh. Definisi konservatif ini tidak
                  otomatis berarti ada order block yang valid.
                </p>
                {technical.status==="TECHNICAL_SETUP"&&!displayGate.showLevels&&(
                  <div role="status" className="mt-3 rounded-lg border border-amber-400/25 p-3 text-xs text-amber-100">
                    WAIT · {displayGate.status==="WAIT_NEWS"?"NEWS": "DATA"}.
                    {" "}Entry, Stop Loss dan Take Profit disembunyikan.
                    {" "}{displayGate.status==="WAIT_NEWS"?newsGuard.reason:
                      "Kuotasi broker belum valid untuk pemeriksaan."}
                  </div>
                )}
                {displayGate.showLevels&&(
                  <div className="mt-3 rounded-lg border border-cyan-400/20 p-3">
                    <p className="text-sm font-semibold text-cyan-100">
                      {technical.orderType} · setup teknikal read-only
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                      {[
                        ["Entry LIMIT",technical.entry],
                        ["Stop Loss",technical.stopLoss],
                        ["Take Profit",technical.takeProfit],
                        ["RR indikatif",technical.riskReward===null?null:
                          "1:"+technical.riskReward],
                      ].map(([label,value])=>(
                        <div key={label} className="rounded-lg border border-white/10 p-3">
                          <p className="text-xs text-slate-400">{label}</p>
                          <p className="mt-1 font-semibold text-white">
                            {typeof value==="number"?fmt(value,2):value??"—"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-3 space-y-1">
                  {technical.reasons.slice(0,5).map((reason,i)=>(
                    <p key={i} className="text-xs leading-6 text-slate-300">
                      {reason}
                    </p>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-6 text-amber-100">
                  Status NEWS GATE tertera di atas dan diperiksa kembali dengan
                  jam berjalan. Kalender resmi BLS/Fed/BEA/Census tetap tidak
                  mencakup seluruh berita mendadak atau kondisi broker.
                  Indikator BOS/CHoCH dan FVG berasal dari candle tertutup,
                  bukan bukti edge setelah biaya. Jika WAIT, jangan entry.
                  Level yang ditampilkan hanya rencana riset, tanpa order otomatis.
                </p>
              </div>
              {ready&&<p className="text-xs text-cyan-100">
                Kuotasi dan empat timeframe sudah valid untuk riset data.
                Status sumber LIVE tidak otomatis berarti sinyal entry siap.
                Panel riset EODHD di bawah menggunakan sumber tertunda yang terpisah.
              </p>}
            </>
          )}
          <div className="flex items-start gap-2 text-xs leading-6 text-amber-100">
            <RefreshCw size={16} className="mt-1 shrink-0"/>
            Polling setiap 5 detik hanya saat halaman dan terminal aktif. Bila
            komputer/MT5 mati atau browser menutup halaman, pembaruan berhenti.
            Tidak ada pemantauan cloud 24 jam atau eksekusi otomatis.
          </div>
        </div>
        </details>
      )}
    </section>
  );
}
