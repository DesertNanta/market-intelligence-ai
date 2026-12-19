"use client";

import { useCallback,useEffect,useRef,useState, type FormEvent } from "react";
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, CalendarDays,
  CheckCircle2, Clock3, CloudOff, Database, LoaderCircle,
  Search, ShieldCheck,
} from "lucide-react";
import type { AutomaticStockAnalysis } from "@/lib/automatic-stock-analysis";
import type { StockCandidate } from "@/lib/eodhd-provider";
import type { CandleQualityReport, ChartBar, WeeklyBar } from "@/lib/eod-chart-quality";
import { auditStockResponse } from "@/lib/stock-response-audit";
import type { EodSessionCoverage } from "@/lib/eod-session-coverage";
import type { SmcResearch } from "@/lib/smc-research";
import type { ConfluenceReport } from "@/lib/research-confluence";
import { ResearchEvidencePanel } from "@/components/research-evidence-panel";
import { QuickIdxComparison } from "@/components/quick-idx-comparison";
import { EodBacktestPanel } from "@/components/idx-eod-backtest-panel";
import { ConditionalTradePlanPanel } from "@/components/conditional-trade-plan-panel";
import type { ConditionalTradePlan } from "@/lib/conditional-trade-plan";
import type { SignalOutcomeAudit } from "@/lib/signal-outcome-audit";
import { SignalOutcomeAuditPanel } from "@/components/signal-outcome-audit-panel";
import type { RecentSignalQuality } from "@/lib/recent-signal-quality";
import { MarketStreamingChart } from "@/components/market-streaming-chart";
import { IdxEntryReadinessPanel } from "@/components/idx-entry-readiness-panel";
import { IdxDecisionBriefPanel } from "@/components/idx-decision-brief-panel";
import type {IdxDecisionBrief} from "@/lib/idx-decision-brief";

type QueryResponse =
  | { ok: true; report: AutomaticStockAnalysis; dailyBars: ChartBar[]; backtestBars: ChartBar[]; weeklyBars: WeeklyBar[]; quality: CandleQualityReport; signalQuality: RecentSignalQuality; sessionCoverage: EodSessionCoverage; structure: SmcResearch; confluence: ConfluenceReport; tradePlan: ConditionalTradePlan; decisionBrief: IdxDecisionBrief; signalAudit: SignalOutcomeAudit }
  | { ok: false; code: string; message: string; candidates?: StockCandidate[] };

function display(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined
    ? "–"
    : value.toLocaleString("id-ID", { maximumFractionDigits: digits });
}

const trendLabel: Record<AutomaticStockAnalysis["trend"], string> = {
  UP: "Susunan EMA naik",
  DOWN: "Susunan EMA turun",
  MIXED: "Tren EMA campuran",
  INSUFFICIENT: "Data tren belum cukup",
};
const momentumLabel: Record<AutomaticStockAnalysis["momentum"], string> = {
  HIGH: "RSI ≥70",
  LOW: "RSI ≤30",
  MID: "RSI netral (30–70)",
  INSUFFICIENT: "RSI tidak tersedia",
};

function PriceHistoryChart({
  dailyBars,
  weeklyBars,
}: {
  dailyBars: ChartBar[];
  weeklyBars: WeeklyBar[];
}) {
  const [period, setPeriod] = useState<"daily" | "weekly">("daily");
  const bars = period === "daily" ? dailyBars : weeklyBars;
  if (bars.length < 2) return <p className="text-sm text-slate-400">Data belum cukup untuk grafik.</p>;
  const width = 820, height = 284, padding = 22, right = 78;
  const low = Math.min(...bars.map((bar) => bar.low));
  const high = Math.max(...bars.map((bar) => bar.high));
  const range = Math.max(high - low, Math.abs(high) * 0.002, 0.01);
  const y = (value: number) =>
    height - padding - ((value - low + range * 0.06) / (range * 1.12)) * (height - 2 * padding);
  const step = (width - padding - right) / bars.length;
  const x = (i: number) => padding + (i + 0.5) * step;
  const bodyWidth = Math.max(2, Math.min(12, step * 0.63));
  const currentWeek = period === "weekly" && weeklyBars[weeklyBars.length - 1]?.currentCalendarWeek;

  return (
    <div className="w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-5 text-slate-400">
          Candlestick OHLC · {period === "daily" ? "harian dari EODHD" : "mingguan dari agregasi EOD harian"}
        </p>
        <div className="flex rounded-xl border border-white/10 bg-black/20 p-1" role="group" aria-label="Pilih periode candle">
          <button type="button" aria-pressed={period === "daily"} onClick={() => setPeriod("daily")}
            className={period === "daily" ? "rounded-lg bg-cyan-300/15 px-3 py-1.5 text-xs font-semibold text-cyan-200" : "rounded-lg px-3 py-1.5 text-xs text-slate-400"}>
            1D · Harian
          </button>
          <button type="button" aria-pressed={period === "weekly"} onClick={() => setPeriod("weekly")}
            className={period === "weekly" ? "rounded-lg bg-cyan-300/15 px-3 py-1.5 text-xs font-semibold text-cyan-200" : "rounded-lg px-3 py-1.5 text-xs text-slate-400"}>
            1W · Mingguan
          </button>
        </div>
      </div>
      <svg role="img" aria-label={"Grafik candlestick " + (period === "daily" ? "harian" : "mingguan") + " berdasarkan OHLC EOD"} viewBox={"0 0 " + width + " " + height} className="h-auto w-full">
        <title>Harga asli EOD: hijau penutupan naik, merah penutupan turun dari pembukaan</title>
        {Array.from({ length: 5 }, (_, i) => {
          const price = low + range * i / 4;
          return <g key={i}>
            <line x1={padding} x2={width - right + 8} y1={y(price)} y2={y(price)} stroke="#334155" strokeWidth=".75" strokeDasharray="5 7"/>
            <text x={width - right + 15} y={y(price) + 4} fill="#94a3b8" fontSize="12">{display(price)}</text>
          </g>;
        })}
        {bars.map((bar, i) => {
          const rise = bar.close >= bar.open;
          const color = rise ? "#39d6bb" : "#f9768d";
          const bodyTop = y(Math.max(bar.open, bar.close));
          const bodyHeight = Math.max(1.5, Math.abs(y(bar.open) - y(bar.close)));
          return <g key={bar.date}>
            <title>{bar.date + " · O " + display(bar.open) + " · H " + display(bar.high) + " · L " + display(bar.low) + " · C " + display(bar.close)}</title>
            <line x1={x(i)} x2={x(i)} y1={y(bar.high)} y2={y(bar.low)} stroke={color} strokeWidth="1.3"/>
            <rect x={x(i) - bodyWidth / 2} y={bodyTop} width={bodyWidth} height={bodyHeight} rx=".5" fill={color}/>
          </g>;
        })}
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>{bars[0].date}</span>
        <span>{bars[bars.length - 1].date}</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-400">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400"/>Close ≥ Open</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-rose-400"/>Close &lt; Open</span>
      </div>
      {period === "weekly" && (
        <p className="mt-3 text-xs leading-6 text-amber-100">
          Mingguan (1W) dihitung dari candle harian EOD, bukan data feed mingguan terpisah.
          {currentWeek ? " Minggu berjalan belum tentu lengkap." : " Periksa kelengkapan sesi bursa pada setiap minggu."}
        </p>
      )}
    </div>
  );
}

export function AutomaticStockLookup({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const [lastQuery, setLastQuery] = useState("");
  const requestId=useRef(0);
  const currentRequest=useRef<AbortController|null>(null);
  const report = response?.ok ? response.report : null;
  // Browser-only recalculation of returned data; no additional provider request.
  const audit = response?.ok ? auditStockResponse(response.report, response.dailyBars) : null;

  const run=useCallback(async (search: string) => {
    const value = search.trim().slice(0, 70);
    if (!value) return;
    // Latest requested symbol ALWAYS wins; never leave the previous BBCA card
    // behind when BBRI, TLKM or another ticker is selected in quick succession.
    const sequence=++requestId.current;
    currentRequest.current?.abort();
    const controller=new AbortController();
    currentRequest.current=controller;
    setQuery(value);
    setLoading(true);
    setResponse(null);
    setLastQuery(value);
    try {
      const res = await fetch("/api/market/analyze?q=" + encodeURIComponent(value), {
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20_000)]),
      });
      const data: QueryResponse = await res.json();
      if (requestId.current!==sequence) return;
      if (!data || typeof data !== "object" || !("ok" in data)) {
        throw new Error("Format jawaban tidak sesuai.");
      }
      setResponse(data);
    } catch {
      if(requestId.current!==sequence)return;
      setResponse({
        ok: false,
        code: "NETWORK_ERROR",
        message: "Tidak dapat mengambil data "+value+". Periksa koneksi atau coba kembali.",
      });
    } finally {
      if(requestId.current===sequence){
        currentRequest.current=null;
        setLoading(false);
      }
    }
  },[]);

  // Avoid state updates from an obsolete request after unmount.
  useEffect(()=>()=>{currentRequest.current?.abort();requestId.current++;},[]);

  // Clicking a ranked market candidate opens the complete analysis directly.
  // Defer from the effect body to avoid synchronous React state cascades.
  useEffect(()=>{
    if(!/^[A-Z0-9]{2,7}$/i.test(initialQuery))return;
    const timer=window.setTimeout(()=>{void run(initialQuery);},0);
    return ()=>window.clearTimeout(timer);
  },[initialQuery,run]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(query);
  }

  return (
    <div className="space-y-6">
      <section className="work-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Search size={19} className="text-cyan-300"/> Tanya saham apa yang ingin dianalisis
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              Ketik kode saham atau nama perusahaan. Sistem akan mencari riwayat harga sendiri dan
              menghitung indikator, tanpa unggah CSV.
            </p>
          </div>
          <span className="work-tag">EOD · BUKAN HARGA LIVE</span>
        </div>
        <form onSubmit={submit} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <label className="flex-1">
            <span className="work-label">Kode BEI atau nama perusahaan</span>
            <input
              className="work-input"
              placeholder="BBCA atau Bank Central Asia"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={70}
              autoComplete="off"
              required
              aria-label="Kode saham atau nama perusahaan BEI"
            />
          </label>
          <button type="submit" disabled={loading} className="work-button mt-auto min-h-[44px]">
            {loading ? <LoaderCircle className="animate-spin" size={16}/> : <Search size={16}/>}
            {loading ? "Menganalisis…" : "Analisis otomatis"}
            {!loading && <ArrowRight size={16}/>}
          </button>
        </form>
        <p className="mt-3 text-xs text-slate-500">
          Contoh:{" "}
          {["BBCA", "BBRI", "TLKM", "Bank Central Asia"].map((value, index) => (
            <span key={value}>
              {index > 0 && " · "}
              <button
                type="button"
                className="text-cyan-300 underline-offset-2 hover:underline"
                onClick={() => { void run(value); }}
                disabled={loading}
              >{value}</button>
            </span>
          ))}
        </p>
      </section>

      {response && !response.ok && (
        <section className="work-card border-amber-400/20 p-6" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-1 shrink-0 text-amber-300" size={20}/>
            <div>
              <h3 className="text-lg font-semibold text-white">
                {response.code === "PROVIDER_NOT_CONFIGURED"
                  ? "Aktivasi penyedia data diperlukan"
                  : "Belum dapat menampilkan analisis"}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-300">{response.message}</p>
              <p className="mt-2 text-xs text-slate-400">Permintaan: <strong>{lastQuery}</strong> · Diagnostik: {response.code}</p>
              {response.code==="PROVIDER_QUOTA"&&<p className="mt-2 text-xs leading-5 text-amber-100">Batas panggilan EODHD tercapai; ini tidak berarti saham tersebut tidak terdaftar. Hindari screener massal dan coba lagi setelah reset kuota penyedia.</p>}
              {response.code==="SYMBOL_NOT_FOUND"&&<p className="mt-2 text-xs leading-5 text-amber-100">Cek ejaan kode dan sufiks .JK. Tidak ditemukan di provider bukan bukti saham tidak tercatat di BEI.</p>}
              {response.code==="DATA_UNUSABLE"&&<p className="mt-2 text-xs leading-5 text-amber-100">Respons provider tidak memenuhi validasi OHLC atau belum memiliki riwayat yang cukup. Tidak membuat harga buatan untuk mengisi kekosongan.</p>}
              {response.code === "PROVIDER_NOT_CONFIGURED" && (
                <p className="mt-3 text-xs leading-6 text-slate-400">
                  Admin aplikasi perlu menambahkan <code>EODHD_API_TOKEN</code> sebagai
                  environment variable rahasia di Vercel, lalu melakukan redeploy.
                  Jangan memasukkan token di sini atau mengirimnya melalui chat.
                </p>
              )}
            </div>
          </div>
          {response.candidates && response.candidates.length > 0 && (
            <div className="mt-5">
              <p className="mb-3 text-xs font-semibold text-slate-400">Pilih emiten yang benar:</p>
              <div className="grid gap-2 md:grid-cols-2">
                {response.candidates.map((stock) => (
                  <button
                    key={stock.symbol}
                    onClick={() => { void run(stock.symbol); }}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.035] px-4 py-3 text-left text-sm text-slate-200 hover:border-cyan-400/40"
                    disabled={loading}
                  >
                    <span>
                      <strong className="text-cyan-200">{stock.symbol}.JK</strong>
                      <span className="mt-1 block text-xs text-slate-400">{stock.name}</span>
                    </span>
                    <ArrowRight className="shrink-0 text-cyan-300" size={15}/>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {response?.ok&&<IdxDecisionBriefPanel brief={response.decisionBrief}/>}

      <QuickIdxComparison/>

      {report && response?.ok && (
        <div className="space-y-5">
          <section className="work-card overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 px-6 py-5">
              <div>
                <p className="text-xs font-bold tracking-widest text-cyan-400">ANALISIS HARGA HISTORIS</p>
                <h2 className="mt-2 text-2xl font-bold text-white">{report.symbol}.JK</h2>
                <p className="mt-1 text-sm text-slate-400">{report.displayName}</p>
              </div>
              <span className={`rounded-full border px-3 py-2 text-xs font-semibold ${report.staleByCalendarDays
                ? "border-amber-400/25 bg-amber-400/10 text-amber-200"
                : "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"}`}>
                {report.staleByCalendarDays ? "DATA PERLU DIVERIFIKASI" : "HISTORICAL EOD"}
              </span>
            </div>
            <div className="grid gap-5 p-6 md:grid-cols-[1fr_auto]">
              <div>
                <p className="text-xs text-slate-400">Penutupan perdagangan terakhir (IDR)</p>
                <p className="mt-2 text-4xl font-bold text-white">Rp{display(report.close)}</p>
                <p className={`mt-2 text-sm font-semibold ${report.changePercent >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                  {report.changePercent > 0 ? "+" : ""}{display(report.changePercent)}% dibanding candle sebelumnya
                </p>
              </div>
              <div className="flex flex-col justify-center gap-2 text-xs text-slate-400">
                <span className="flex items-center gap-2"><CalendarDays size={15}/> Tanggal bursa: {report.lastTradingDate}</span>
                <span className="flex items-center gap-2"><Database size={15}/> Sumber: EODHD · JK · EOD</span>
                <span className="flex items-center gap-2"><Clock3 size={15}/> {report.candlesUsed} candle historis</span>
              </div>
            </div>
            {response.dailyBars?.length > 1 && <div className="border-t border-white/10 px-6 py-5">
              <PriceHistoryChart dailyBars={response.dailyBars} weeklyBars={response.weeklyBars}/>
            </div>}
          </section>

          <MarketStreamingChart market="IDX" symbol={report.symbol}/>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              ["SMA20", report.sma20, "Rata-rata 20 penutupan"],
              ["EMA20", report.ema20, "Tren jangka pendek"],
              ["EMA50", report.ema50, "Tren jangka menengah"],
              ["EMA200", report.ema200, "Tren panjang, bila tersedia"],
              ["RSI14", report.rsi14, "Momentum historis"],
              ["RVOL20", report.relativeVolume20, "Volume sesi terakhir / rerata 20 sesi sebelumnya (×)"],
              ["Volume terakhir", report.latestVolume, "Volume mentah sesi terbaru; cek satuan ke sumber pembanding"],
              ["Rerata volume 20 sesi lalu", report.referenceVolume20, "Penyebut RVOL20: 20 sesi sebelum candle terbaru"],
              ["High 20 sesi lalu", report.previousHigh20, "High tertinggi 20 sesi sebelum candle terbaru"],
              ["Low 20 sesi lalu", report.previousLow20, "Low terendah 20 sesi sebelum candle terbaru"],
              ["ATR14", report.atr14, "Rentang volatilitas (IDR)"],
              ["Support 20", report.support20, "Low terendah 20 sesi"],
              ["Resistance 20", report.resistance20, "High tertinggi 20 sesi"],
            ].map(([title, value, hint]) => (
              <div className="work-card p-5" key={String(title)}>
                <p className="text-xs font-semibold text-slate-400">{title}</p>
                <p className="mt-3 break-words text-xl font-bold text-white">
                  {display(value as number | null)}
                </p>
                <p className="mt-2 text-xs leading-5 text-slate-500">{hint}</p>
              </div>
            ))}
          </div>

          <section className="work-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
              <Activity size={18} className="text-cyan-300"/> Ringkasan kondisi teknikal
            </h2>
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
                <p className="text-xs text-slate-400">Susunan EMA20 / EMA50</p>
                <p className="mt-2 font-semibold text-white">{trendLabel[report.trend]}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
                <p className="text-xs text-slate-400">Momentum RSI</p>
                <p className="mt-2 font-semibold text-white">{momentumLabel[report.momentum]}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
                <p className="text-xs text-slate-400">ATR relatif terhadap harga</p>
                <p className="mt-2 font-semibold text-white">
                  {report.atrPercent === null ? "Belum cukup data" : display(report.atrPercent) + "%"}
                </p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-6 text-slate-400">
              Posisi penutupan terhadap rentang 20 sesi sebelumnya: {" "}
              <strong className="text-slate-200">
                {report.priceRangePosition === "ABOVE" ? "Di atas high sebelumnya"
                  : report.priceRangePosition === "BELOW" ? "Di bawah low sebelumnya"
                    : report.priceRangePosition === "WITHIN" ? "Di dalam rentang sebelumnya"
                      : "Riwayat belum cukup"}
              </strong>. Perbandingan historis ini tidak memprediksi pergerakan berikutnya.
            </p>
            <div className="mt-5 space-y-3 rounded-xl border border-cyan-400/10 bg-cyan-400/[.035] p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Interpretasi berbasis indikator</p>
              {report.summary.map((sentence, index) => (
                <p key={index} className="text-sm leading-6 text-slate-300">{sentence}</p>
              ))}
            </div>
            <p className="mt-5 text-xs font-semibold text-slate-400">Pemeriksaan kualitas data</p>
            <div className="mt-3 space-y-2">
              {report.observations.map((observation, index) => (
                <p key={index} className="text-xs leading-6 text-slate-400">
                  <CheckCircle2 size={13} className="mr-2 inline text-cyan-300"/>{observation}
                  {observation.includes("jeda waktu >3× interval median") && (
                    <span className="ml-1 text-amber-200">Ini hitungan jeda hari kalender, bukan jumlah sesi perdagangan yang hilang. Periksa cakupan hari kerja di bawah.</span>
                  )}
                </p>
              ))}
            </div>
          </section>

          <section className="work-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <AlertTriangle size={18} className={response.quality.status === "REVIEW" ? "text-amber-300" : "text-emerald-300"}/>
              Pemeriksaan anomali harga historis
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              {response.quality.status === "REVIEW"
                ? String(response.quality.totalFlags) + " kondisi perlu ditinjau dalam data OHLC tidak disesuaikan."
                : "Tidak ditemukan kondisi sesuai ambang pemeriksaan otomatis. Keaslian data tetap perlu diverifikasi."}
            </p>
            {response.quality.flags.length > 0 && <div className="mt-4 space-y-3">
              {response.quality.flags.map((flag, i) => <div key={flag.date + flag.code + i} className="rounded-xl border border-amber-400/10 bg-amber-400/[.035] p-3 text-xs leading-6">
                <p className="font-semibold text-amber-200">{flag.date} · {flag.code.replaceAll("_", " ")}</p>
                <p className="text-slate-400">{flag.detail}</p>
                {flag.magnitudePct !== null && <p className="text-slate-300">Perubahan absolut: {display(flag.magnitudePct)}%</p>}
              </div>)}
              {response.quality.truncated && <p className="text-xs text-slate-500">Hanya 20 penanda terakhir ditampilkan.</p>}
            </div>}
            <p className="mt-4 text-xs leading-6 text-slate-500">
              Pergerakan ≥20% bukan bukti harga salah. Suspensi, aksi korporasi, volatilitas, dan keterbatasan data harus diperiksa terhadap sumber independen. Candle tidak diubah atau dihapus.
            </p>
          </section>

          <section className="work-card p-6" aria-label="Pemeriksaan cakupan hari kerja bursa">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                <CalendarDays size={18} className="text-cyan-300"/> Pemeriksaan cakupan hari kerja
              </h2>
              <span className="rounded-lg border border-white/15 px-3 py-1 text-xs font-semibold text-slate-200">
                {response.sessionCoverage.status === "INSUFFICIENT" ? "DATA TERBATAS"
                  : response.sessionCoverage.status === "NO_WEEKDAY_CANDIDATES" ? "TANPA KANDIDAT" : "PERLU CEK KALENDER"}
              </span>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              {response.sessionCoverage.status === "INSUFFICIENT"
                ? "Minimal dua candle diperlukan untuk menilai jeda antar-sesi."
                : response.sessionCoverage.status === "NO_WEEKDAY_CANDIDATES"
                  ? "Tidak ada tanggal Senin–Jumat tanpa candle di antara sesi yang ditampilkan."
                  : String(response.sessionCoverage.gapIntervalCount) + " rentang antarcandle mencakup " +
                    String(response.sessionCoverage.weekdayDatesWithoutBar) +
                    " tanggal Senin–Jumat tanpa candle; ini kandidat peninjauan kalender, bukan bukti sesi perdagangan hilang."}
            </p>
            <p className="mt-2 text-xs leading-6 text-amber-100">
              Sabtu dan Minggu dikecualikan. Hari libur resmi BEI, penghentian perdagangan,
              dan jadwal emiten belum diverifikasi otomatis. Tidak ada candle yang ditambahkan, diganti, atau dihapus.
            </p>
            {response.sessionCoverage.gaps.length > 0 && (
              <div className="mt-4 space-y-2">
                {response.sessionCoverage.gaps.map((gap) => (
                  <p key={gap.previousCandleDate + "-" + gap.nextCandleDate}
                    className="rounded-lg border border-white/10 bg-white/[.025] px-3 py-2 text-xs leading-6 text-slate-300">
                    {gap.previousCandleDate} → {gap.nextCandleDate} · {gap.weekdaysWithoutBar} kandidat tanggal hari kerja
                    <span className="block text-slate-500">Rentang kandidat: {gap.firstWeekdayDate}
                      {gap.firstWeekdayDate === gap.lastWeekdayDate ? "" : " s.d. " + gap.lastWeekdayDate}</span>
                  </p>
                ))}
                {response.sessionCoverage.truncated && (
                  <p className="text-xs text-slate-500">Hanya 12 rentang terakhir ditampilkan. Jumlah total tetap dihitung.</p>
                )}
              </div>
            )}
            <p className="mt-3 text-xs leading-6 text-slate-500">
              Ini berbeda dari heuristik jeda kalender pada analisis teknikal. Tidak ada verifikasi otomatis
              terhadap kalender libur resmi BEI dan tidak ada permintaan API tambahan.
            </p>
          </section>

          <p className="rounded-xl border border-white/10 bg-white/[.025] px-4 py-3 text-xs leading-6 text-slate-400">
            QC sinyal menggunakan {response.signalQuality.reviewedSessions} sesi EOD terakhir
            ({response.signalQuality.startDate} – {response.signalQuality.endDate}).
            {response.signalQuality.historicalFlagsOutsideWindow > 0
              ? " " + response.signalQuality.historicalFlagsOutsideWindow
                + " anomali riwayat lama tetap tercatat, tetapi tidak otomatis memblokir rencana saat ini."
              : " Tidak ada anomali lama di luar jendela sinyal."}
            Pemeriksaan ini bukan verifikasi aksi korporasi atau harga bursa secara independen.
          </p>
          <ConditionalTradePlanPanel plan={response.tradePlan}/>
          {response.tradePlan.decision==="BUY"&&response.tradePlan.mainSetup&&
            response.tradePlan.referenceDate&&response.tradePlan.referenceClose&&(
            <IdxEntryReadinessPanel
              key={report.symbol+"-"+response.tradePlan.referenceDate}
              setup={{
                market:"IDX",symbol:report.symbol,
                referenceDate:response.tradePlan.referenceDate,
                referenceClose:response.tradePlan.referenceClose,
                decision:"BUY",
                entry:response.tradePlan.mainSetup.entry,
                stopLoss:response.tradePlan.mainSetup.stopLoss,
                takeProfit1:response.tradePlan.mainSetup.takeProfit1,
                vetoes:response.tradePlan.vetoes,
              }}/>
          )}
          <SignalOutcomeAuditPanel audit={response.signalAudit}/>
          <ResearchEvidencePanel report={report} structure={response.structure} confluence={response.confluence}/>
          <EodBacktestPanel key={report.symbol + "-" + report.retrievedAt} symbol={report.symbol} bars={response.backtestBars}
            provenance={{ symbol: report.symbol, source: report.source, currency: report.currency,
              pricing: report.pricing, isRealtime: report.isRealtime,
              lastTradingDate: report.lastTradingDate, close: report.close }}/>

          {audit && (
            <section className="work-card p-6" aria-label="Audit konsistensi data historis">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                  <ShieldCheck size={18} className="text-cyan-300"/> Audit internal data yang ditampilkan
                </h2>
                <span className={audit.status === "REVIEW"
                  ? "rounded-lg border border-amber-400/25 px-3 py-1 text-xs font-bold text-amber-200"
                  : "rounded-lg border border-cyan-400/25 px-3 py-1 text-xs font-bold text-cyan-200"}>
                  {audit.status === "PASS" ? "KONSISTEN" : audit.status === "PARTIAL" ? "DATA TERBATAS" : "PERLU DITINJAU"}
                </span>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-400">
                Pemeriksaan ulang matematis di browser untuk harga penutupan, RVOL20, dan high/low 20 sesi sebelumnya.
                Tidak menggunakan kuota API tambahan atau mengubah data. Status konsisten
                <strong className="text-slate-200"> bukan verifikasi independen harga bursa</strong>.
              </p>
              <div className="mt-4 space-y-2">
                {audit.checks.map((check) => (
                  <p key={check.id} className="text-xs leading-6 text-slate-400">
                    <span className={check.status === "REVIEW" ? "mr-2 font-semibold text-amber-200"
                      : check.status === "SKIP" ? "mr-2 font-semibold text-slate-300"
                        : "mr-2 font-semibold text-cyan-200"}>
                      {check.status === "PASS" ? "PASS" : check.status === "SKIP" ? "N/A" : "REVIEW"}
                    </span>
                    {check.description}
                  </p>
                ))}
              </div>
              <p className="mt-4 text-xs leading-6 text-slate-500">
                Bandingkan tanggal, OHLC, dan volume dengan sumber independen sebelum menggunakan
                informasi ini untuk keputusan trading. Ini bukan pemeriksaan akurasi EODHD eksternal.
              </p>
            </section>
          )}

          <section className="work-card p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck size={18} className="text-amber-300"/> Status dan batas kualitas data
            </h2>
            <div className="mt-4 space-y-2">
              {report.dataNotes.map((note, index) => (
                <p key={index} className="text-xs leading-6 text-slate-400">{note}</p>
              ))}
            </div>
            <p className="mt-5 border-t border-white/10 pt-4 text-xs text-slate-500">
              Diambil: {new Date(report.retrievedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })} ·
              Harga EOD tidak real-time. Tidak ada perintah BUY/SELL otomatis atau eksekusi order.
            </p>
          </section>
        </div>
      )}

      {!loading && response === null && (
        <section className="work-card flex min-h-[220px] flex-col items-center justify-center p-7 text-center">
          <BarChart3 className="text-slate-600" size={36}/>
          <h3 className="mt-4 font-semibold text-white">Masukkan saham untuk memulai</h3>
          <p className="mt-2 max-w-lg text-sm leading-6 text-slate-400">
            {lastQuery
              ? "Permintaan belum menghasilkan data yang dapat ditampilkan."
              : "Kamu tidak perlu mengunggah CSV. Sistem hanya menampilkan harga asli jika API penyedia telah aktif dan merespons valid."}
          </p>
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
            <CloudOff size={14}/> Bukan streaming bursa secara langsung
          </p>
        </section>
      )}
    </div>
  );
}
