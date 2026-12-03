"use client";

import { useState, type FormEvent } from "react";
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, CalendarDays,
  CheckCircle2, Clock3, CloudOff, Database, LoaderCircle,
  Search, ShieldCheck,
} from "lucide-react";
import type { AutomaticStockAnalysis } from "@/lib/automatic-stock-analysis";
import type { StockCandidate } from "@/lib/eodhd-provider";

type QuotePoint = { date: string; close: number };
type QueryResponse =
  | { ok: true; report: AutomaticStockAnalysis; chart: QuotePoint[] }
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

function PriceHistoryChart({ points }: { points: QuotePoint[] }) {
  if (points.length < 2) return null;
  const width = 820, height = 260, inset = 22;
  const low = Math.min(...points.map((point) => point.close));
  const high = Math.max(...points.map((point) => point.close));
  const range = Math.max(high - low, Math.abs(high) * 0.002, 0.01);
  const x = (i: number) => inset + i * (width - 2 * inset) / (points.length - 1);
  const y = (value: number) =>
    height - inset - ((value - low + range * 0.06) / (range * 1.12)) * (height - 2 * inset);
  const path = points.map((point, i) =>
    (i === 0 ? "M" : "L") + x(i).toFixed(2) + " " + y(point.close).toFixed(2)
  ).join(" ");
  return (
    <div className="w-full">
      <svg role="img" aria-label="Grafik penutupan EOD berdasarkan data provider" viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
        <title>Riwayat penutupan harian EOD dari EODHD</title>
        {Array.from({ length: 4 }, (_, i) => {
          const value = low + i * range / 3;
          return (
            <g key={i}>
              <line x1={inset} x2={width - inset} y1={y(value)} y2={y(value)} stroke="#334155" strokeWidth=".75" strokeDasharray="5 7"/>
              <text x={width - inset - 5} y={y(value) - 5} fill="#94a3b8" fontSize="11" textAnchor="end">{display(value)}</text>
            </g>
          );
        })}
        <path fill="none" stroke="#57d5e5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" d={path}/>
        <circle r="4.5" cx={x(points.length - 1)} cy={y(points[points.length - 1].close)} fill="#7ff0d6"/>
      </svg>
      <div className="flex justify-between text-[11px] text-slate-500">
        <span>{points[0].date}</span>
        <span>{points[points.length - 1].date}</span>
      </div>
    </div>
  );
}

export function AutomaticStockLookup({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const [lastQuery, setLastQuery] = useState("");
  const report = response?.ok ? response.report : null;

  async function run(search: string) {
    const value = search.trim().slice(0, 70);
    if (!value || loading) return;
    setQuery(value);
    setLoading(true);
    setResponse(null);
    setLastQuery(value);
    try {
      const res = await fetch("/api/market/analyze?q=" + encodeURIComponent(value), {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const data: QueryResponse = await res.json();
      if (!data || typeof data !== "object" || !("ok" in data)) {
        throw new Error("Format jawaban tidak sesuai.");
      }
      setResponse(data);
    } catch {
      setResponse({
        ok: false,
        code: "NETWORK_ERROR",
        message: "Tidak dapat menghubungi server analisis. Periksa koneksi atau coba lagi.",
      });
    } finally {
      setLoading(false);
    }
  }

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
            {response.chart?.length > 1 && <div className="border-t border-white/10 px-6 py-5"><PriceHistoryChart points={response.chart}/></div>}
          </section>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              ["SMA20", report.sma20, "Rata-rata 20 penutupan"],
              ["EMA20", report.ema20, "Tren jangka pendek"],
              ["EMA50", report.ema50, "Tren jangka menengah"],
              ["EMA200", report.ema200, "Tren panjang, bila tersedia"],
              ["RSI14", report.rsi14, "Momentum historis"],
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
                </p>
              ))}
            </div>
          </section>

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
