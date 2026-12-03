"use client";

import { useCallback,useEffect,useRef,useState } from "react";
import { BarChart3, LoaderCircle, ShieldAlert } from "lucide-react";
import type { GoldEodReport } from "@/lib/gold-eod-analysis";
import type { ChartBar, CandleQualityReport } from "@/lib/eod-chart-quality";
import type { SmcResearch } from "@/lib/smc-research";
import type { EodSessionCoverage } from "@/lib/eod-session-coverage";
import { ConditionalTradePlanPanel } from "@/components/conditional-trade-plan-panel";
import type { ConditionalTradePlan } from "@/lib/conditional-trade-plan";
import type { SignalOutcomeAudit } from "@/lib/signal-outcome-audit";
import { SignalOutcomeAuditPanel } from "@/components/signal-outcome-audit-panel";
import type { RecentSignalQuality } from "@/lib/recent-signal-quality";
import { GoldManualReadinessPanel } from "@/components/gold-manual-readiness-panel";
import { GoldOfficialMacroPanel } from "@/components/gold-official-macro-panel";
import type { OfficialMacroCalendar } from "@/lib/official-macro-calendar";
import { MarketStreamingChart } from "@/components/market-streaming-chart";
import { GoldAutomaticDirectionPanel } from "@/components/gold-automatic-direction-panel";

type Result =
  | { ok: true; report: GoldEodReport; dailyBars: ChartBar[];
      quality: CandleQualityReport; signalQuality: RecentSignalQuality; structure: SmcResearch; sessionCoverage: EodSessionCoverage; tradePlan: ConditionalTradePlan; signalAudit: SignalOutcomeAudit }
  | { ok: false; code: string; message: string };

const fmt = (x: number | null, digits = 2): string => x === null ? "–"
  : x.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });

function GoldCandleChart({ bars }: { bars: ChartBar[] }) {
  const series = bars.slice(-70);
  if (series.length < 2) return <p className="text-sm text-slate-400">Candlestick belum tersedia.</p>;
  const width = 840, height = 270, pad = 26, right = 72;
  const min = Math.min(...series.map(bar => bar.low));
  const max = Math.max(...series.map(bar => bar.high));
  const span = Math.max(max - min, 0.01);
  const y = (v: number) => height - pad - ((v - min) / span) * (height - 2 * pad);
  const step = (width - pad - right) / series.length;
  return (
    <div>
      <svg className="h-auto w-full" viewBox={"0 0 " + width + " " + height} role="img"
        aria-label="Grafik candlestick harian XAUUSD berdasarkan EODHD, bukan streaming real-time">
        <title>Candlestick EOD XAUUSD.FOREX, USD per troy ounce</title>
        {Array.from({ length: 5 }, (_, i) => {
          const price = min + i * span / 4;
          return <g key={i}>
            <line x1={pad} x2={width-right} y1={y(price)} y2={y(price)}
              stroke="#334155" strokeDasharray="5 7" strokeWidth=".75"/>
            <text x={width-right+8} y={y(price)+4} fill="#94a3b8" fontSize="12">{fmt(price)}</text>
          </g>;
        })}
        {series.map((bar, i) => {
          const up = bar.close >= bar.open;
          const color = up ? "#39d6bb" : "#f9768d";
          const x = pad + (i+0.5)*step;
          const top = y(Math.max(bar.open,bar.close));
          const body = Math.max(1.5, Math.abs(y(bar.open)-y(bar.close)));
          return <g key={bar.date}>
            <title>{bar.date + ": O "+fmt(bar.open)+", H "+fmt(bar.high)+", L "+fmt(bar.low)+", C "+fmt(bar.close)}</title>
            <line x1={x} x2={x} y1={y(bar.high)} y2={y(bar.low)} stroke={color} strokeWidth="1.3"/>
            <rect x={x-Math.max(2,step*.55)/2} y={top} width={Math.max(2,step*.55)}
              height={body} fill={color} rx=".4"/>
          </g>;
        })}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-slate-500">
        <span>{series[0].date}</span><span>{series[series.length-1].date}</span>
      </div>
    </div>
  );
}

export function AutomaticGoldLookup() {
  const runningRef=useRef(false);
  const [loading, setLoading] = useState(false);
  const [state, setState] = useState<Result | null>(null);
  const [calendar, setCalendar] = useState<OfficialMacroCalendar|null>(null);
  const [macroError, setMacroError] = useState(false);
  const [macroLoading, setMacroLoading] = useState(false);
  const run=useCallback(async () => {
    if(runningRef.current)return;
    runningRef.current=true;
    setLoading(true);
    setState(null);
    setCalendar(null);
    setMacroError(false);
    setMacroLoading(true);
    const macroRequest=fetch("/api/market/macro", {
      method:"GET",credentials:"same-origin",cache:"no-store",
      headers:{Accept:"application/json"},
    }).then(async response=>{
      if(!response.ok)throw Error("Kalender resmi tidak tersedia.");
      const data=await response.json() as {ok:boolean;calendar?:OfficialMacroCalendar};
      if(!data.ok||!data.calendar)throw Error("Format kalender tidak sesuai.");
      return data.calendar;
    }).then(setCalendar).catch(()=>setMacroError(true))
      .finally(()=>setMacroLoading(false));
    try {
      const res = await fetch("/api/market/gold", {
        method: "GET", credentials: "same-origin", cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const data = await res.json() as Result;
      if (!data || typeof data !== "object" || !("ok" in data)) {
        throw new Error("Respons tidak sesuai.");
      }
      setState(data);
    } catch {
      setState({ ok: false, code: "NETWORK_ERROR",
        message: "Tidak dapat membaca data spot emas EOD dari server. Periksa jaringan." });
    } finally {
      runningRef.current=false;
      setLoading(false);
      await macroRequest;
    }
  },[]);
  // Run the EODHD + official-calendar research once when the Gold page opens.
  // Deferring the call avoids synchronous state updates inside React effects.
  useEffect(()=>{
    const timer=window.setTimeout(()=>{void run();},0);
    return ()=>window.clearTimeout(timer);
  },[run]);
  const result = state?.ok ? state : null;
  return (
    <section className="work-card p-6" aria-label="Analisis otomatis XAUUSD tanpa CSV">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <BarChart3 size={18} className="text-cyan-300"/> XAUUSD · Analisis otomatis tanpa CSV
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Candle EODHD <strong>XAUUSD.FOREX</strong> diambil otomatis ketika halaman dibuka.
            Ini referensi harga spot emas OTC dalam USD/troy ounce, bukan PAXG, gold futures,
            kuotasi broker MT5, ataupun harga streaming.
          </p>
        </div>
        <button type="button" onClick={() => void run()} disabled={loading} className="work-button">
          {loading ? <LoaderCircle size={16} className="animate-spin"/> : <BarChart3 size={16}/>}
          {loading ? "Mengambil data…" : "Periksa ulang sinyal XAUUSD"}
        </button>
      </div>
      <div className="mt-5">
        <MarketStreamingChart market="XAUUSD" symbol="XAUUSD"/>
      </div>
      {state && !state.ok && (
        <div role="alert" className="mt-5 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4">
          <p className="text-sm font-semibold text-amber-200">{state.code}</p>
          <p className="mt-2 text-xs leading-6 text-slate-300">{state.message}</p>
          <p className="mt-2 text-xs text-slate-500">
            Ketersediaan riwayat XAUUSD.FOREX bergantung pada izin paket EODHD.
            Jika sumber ini menolak akses, mesin Market Intelligence AI tidak dapat
            menghitung Entry/SL/TP yang tervalidasi. Penilaian BUY/SELL TradingView
            pada panel di atas tetap tersedia sebagai sumber teknikal <strong>terpisah</strong>.
            Periksa izin paket Forex EODHD, bukan menganggap chart TradingView sebagai data EODHD.
          </p>
        </div>
      )}
      {result && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-white/10 p-4">
              <p className="text-xs text-slate-500">Penutupan EOD · USD/troy ounce</p>
              <p className="mt-2 text-2xl font-bold text-white">${fmt(result.report.close)}</p>
              <p className="mt-1 text-xs text-slate-300">{result.report.changePercent > 0 ? "+" : ""}
                {fmt(result.report.changePercent)}% dari EOD sebelumnya</p>
            </div>
            <div className="rounded-xl border border-white/10 p-4">
              <p className="text-xs text-slate-500">Sesi harga terakhir</p>
              <p className="mt-2 font-semibold text-slate-100">{result.report.lastTradingDate}</p>
              <p className="mt-1 text-xs text-slate-500">{result.report.candlesUsed} candle EOD historis</p>
            </div>
            <div className="rounded-xl border border-white/10 p-4">
              <p className="text-xs text-slate-500">Sumber dan status</p>
              <p className="mt-2 font-semibold text-slate-100">EODHD · XAUUSD.FOREX</p>
              <p className={result.report.staleByCalendarDays ? "mt-1 text-xs text-amber-200" : "mt-1 text-xs text-cyan-200"}>
                {result.report.staleByCalendarDays ? "DATA LAMA · HARUS DIVERIFIKASI" : "HISTORICAL EOD · NON-REALTIME"}
              </p>
            </div>
          </div>
          <p className="rounded-xl border border-white/10 bg-white/[.025] px-4 py-3 text-xs leading-6 text-slate-400">
            QC rekomendasi memakai {result.signalQuality.reviewedSessions} sesi EOD terakhir.
            {result.signalQuality.historicalFlagsOutsideWindow > 0
              ? " " + result.signalQuality.historicalFlagsOutsideWindow
                + " temuan historis lebih lama tetap dicatat tanpa otomatis menghapus setup saat ini."
              : " Tidak ada temuan kualitas di luar jendela sinyal."}
            Data berita dan broker belum diverifikasi oleh aplikasi.
          </p>
          <GoldOfficialMacroPanel calendar={calendar} loading={macroLoading} error={macroError}/>
          <div className={"rounded-xl border p-4 text-sm leading-6 "+
            (calendar?.risk==="MONITOR"&&calendar.status==="AVAILABLE"
              ?"border-amber-300/20 text-amber-100"
              :"border-rose-300/25 bg-rose-300/[.04] text-rose-100")}>
            <strong>
              {calendar?.risk==="BLACKOUT"
                ?"ENTRY XAUUSD DITAHAN · BLACKOUT KALENDER RESMI"
                :calendar?.risk!=="MONITOR"||calendar.status!=="AVAILABLE"
                  ?"ENTRY XAUUSD DITAHAN · STATUS BERITA BELUM LENGKAP"
                  :"BERITA TERJADWAL TERBACA · TETAP PERLU REVIEW MANUAL"}
            </strong>
            <p className="mt-2 text-xs">
              Setup BUY/SELL di bawah ini bersifat teknikal EOD bersyarat,
              bukan izin menempatkan order. Kalender resmi tidak mengukur surprise
              CPI/NFP/FOMC, volatilitas atau bid/ask broker.
              {macroLoading?" Pemeriksaan jadwal masih berlangsung.":""}
            </p>
          </div>
          <details className="rounded-xl border border-amber-400/25 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-amber-100">
              Arsip setup EOD harian — BUKAN ENTRY LIVE (buka untuk riset)
            </summary>
            <p className="mt-3 text-xs leading-6 text-amber-100">
              Entry BUY/SELL yang dihitung dari candle harian bisa sangat jauh dari harga
              yang sekarang terlihat pada chart atau kuotasi broker.
              Gunakan perencana retest H1 di bagian PALING ATAS halaman untuk
              memeriksa Sell Limit di atas atau Buy Limit di bawah harga terbaru.
              Jangan langsung menempatkan order dari setup EOD ini.
            </p>
            <div className="mt-4 space-y-4">
              <GoldAutomaticDirectionPanel plan={result.tradePlan}
                calendar={calendar} macroLoading={macroLoading}/>
              <ConditionalTradePlanPanel plan={result.tradePlan}/>
              <GoldManualReadinessPanel key={result.report.retrievedAt}
                plan={result.tradePlan} calendar={calendar}/>
            </div>
          </details>
          <SignalOutcomeAuditPanel audit={result.signalAudit}/>
          <GoldCandleChart bars={result.dailyBars}/>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ["EMA20", result.report.ema20], ["EMA50", result.report.ema50],
              ["EMA200", result.report.ema200], ["RSI14", result.report.rsi14],
              ["ATR14 (USD)", result.report.atr14],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-white/10 p-4">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-2 font-semibold text-white">{fmt(value as number|null)}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
            <h3 className="text-sm font-semibold text-slate-100">Riset historis · bukan sinyal transaksi</h3>
            {result.report.summary.map((line, i) => (
              <p key={i} className="mt-2 text-xs leading-6 text-slate-300">{line}</p>
            ))}
            <p className="mt-3 text-xs text-slate-400">
              SMC fractal terkonfirmasi: {result.structure.direction} · {result.structure.events.length}
              {" "}peristiwa BOS/CHoCH historis · {result.structure.fairValueGaps.length} FVG historis (belum diuji mitigasi).
            </p>
            <p className="mt-2 text-xs text-amber-200">
              {result.quality.status === "REVIEW"
                ? result.quality.totalFlags + " anomali EOD perlu ditinjau."
                : "Tidak ada anomali yang melampaui ambang otomatis."}
              {" "}Tanggal Senin–Jumat tanpa candle: {result.sessionCoverage.weekdayDatesWithoutBar}
              {" "}(belum dikurangi kalender holiday spot OTC).
            </p>
          </div>
          <div className="rounded-xl border border-amber-400/15 bg-amber-400/[.035] p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-100">
              <ShieldAlert size={16}/> Batas data dan keputusan
            </h3>
            {result.report.caveats.map((line, i) => (
              <p key={i} className="mt-2 text-xs leading-6 text-slate-300">{line}</p>
            ))}
            <p className="mt-3 text-xs font-semibold text-amber-200">
              Kalender resmi otomatis di atas adalah pemeriksaan jadwal, bukan pengukuran dampak berita atau persetujuan order. Skenario EOD tidak menjadi sinyal live meskipun tanpa blackout.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
