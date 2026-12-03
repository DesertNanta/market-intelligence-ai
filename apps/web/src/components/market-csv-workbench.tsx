"use client";

import { ChangeEvent, useMemo, useState } from "react";
import { Activity, AlertCircle, BarChart3, CheckCircle2, ClipboardList, FileUp, Info, TrendingUp } from "lucide-react";
import { calculateIndicators, parseMarketCsv, type Candle } from "@/lib/market-csv";

const num = (value: number | null, digits = 3) =>
  value === null ? "–" : value.toLocaleString("id-ID", { maximumFractionDigits: digits });
const fmtDate = (stamp: string) => new Date(stamp).toLocaleString("id-ID", {
  timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit",
});

function CandlePreview({ rows }: { rows: Candle[] }) {
  const sample = rows.slice(-68);
  const width = 900;
  const height = 322;
  const top = 20, bottom = 296;
  const low = Math.min(...sample.map((r) => r.low));
  const high = Math.max(...sample.map((r) => r.high));
  const range = Math.max(high - low, high * 0.001, 0.01);
  const y = (price: number) => bottom - ((price - low + range * 0.06) / (range * 1.12)) * (bottom - top);
  const step = (width - 100) / sample.length;
  const wickX = (idx: number) => 14 + (idx + 0.5) * step;
  const barWidth = Math.max(2, Math.min(9, step * 0.59));
  return (
    <div className="w-full overflow-hidden" aria-label={"Grafik candlestick " + sample.length + " candle terakhir dari CSV pengguna"}>
      <svg viewBox={"0 0 " + width + " " + height} className="h-auto w-full" role="img">
        <title>Grafik OHLCV data CSV pengguna, bukan harga live</title>
        {Array.from({ length: 5 }, (_, i) => {
          const price = low + (range * i / 4);
          const py = y(price);
          return <g key={i}><line x1="0" x2={width - 82} y1={py} y2={py} stroke="#273548" strokeDasharray="5 5" strokeWidth="1"/><text x={width - 75} y={py + 4} fill="#64748b" fontSize="12">{price.toLocaleString("en-US", { maximumFractionDigits: 4 })}</text></g>;
        })}
        {sample.map((c, i) => {
          const x = wickX(i);
          const rising = c.close >= c.open;
          const color = rising ? "#30d6bb" : "#fb6c87";
          const bodyY = y(Math.max(c.open, c.close));
          const bodyHeight = Math.max(1.8, Math.abs(y(c.open) - y(c.close)));
          return <g key={c.time}>
            <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={color} strokeWidth="1.25"/>
            <rect x={x - barWidth/2} y={bodyY} width={barWidth} height={bodyHeight} rx=".6" fill={rising ? color : "#e24d70"} opacity=".95"/>
          </g>;
        })}
        <text x="14" y="315" fill="#77869c" fontSize="12">{sample[0]?.time.slice(0, 10)}</text>
        <text x={width - 220} y="315" fill="#77869c" fontSize="12">UTC · {sample.at(-1)?.time.slice(0, 10)}</text>
      </svg>
    </div>
  );
}

export function MarketCsvWorkbench({ market }: { market: "STOCK" | "GOLD" }) {
  const [rows, setRows] = useState<Candle[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [symbol, setSymbol] = useState(market === "GOLD" ? "XAUUSD" : "");
  const gold = market === "GOLD";
  const indicators = useMemo(() => calculateIndicators(rows), [rows]);
  const last = rows.at(-1);
  const first = rows[0];

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    setError("");
    setRows([]);
    setFileName("");
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 3_000_000) throw new Error("Ukuran CSV maksimum 3 MB.");
      const candles = parseMarketCsv(await file.text());
      setRows(candles);
      setFileName(file.name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "CSV gagal dibaca.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-5 lg:grid-cols-[.9fr_1.1fr]">
        <section className="work-card p-6">
          <div className="flex items-center gap-3"><span className="rounded-xl bg-cyan-400/10 p-2.5 text-cyan-300"><FileUp size={20}/></span><div><h2 className="font-bold">Import data OHLCV</h2><p className="mt-1 text-xs text-slate-400">Data diproses hanya di browser</p></div></div>
          <div className="mt-6 space-y-5">
            <label className="block"><span className="work-label">Simbol sesuai file sumber</span><input className="work-input uppercase" value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} readOnly={gold} maxLength={20} placeholder={gold ? "XAUUSD" : "Contoh: BBCA.JK"} /></label>
            <label className="block"><span className="work-label">File CSV historis</span><input type="file" accept=".csv,text/csv" className="work-input file:mr-3 file:border-0 file:bg-transparent file:text-cyan-300" onChange={onFile} aria-label="Unggah file data OHLCV CSV" /></label>
            {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm leading-6 text-red-200"><AlertCircle size={16} className="mt-1 shrink-0" />{error}</p>}
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="text-xs font-semibold text-white">Header CSV yang didukung</p>
              <code className="mt-2 block overflow-x-auto text-xs text-cyan-300">Date,Open,High,Low,Close,Volume</code>
              <p className="mt-2 text-xs leading-5 text-slate-400">Date: YYYY-MM-DD. Untuk candle intraday gunakan waktu ISO 8601 dengan zona waktu, misalnya 2026-11-30T09:00:00+07:00.</p>
              <p className="mt-1 text-xs leading-5 text-slate-400">Minimal 2 baris, maks. 10.000. Timestamp unik. Volume opsional; semua harga harus positif dengan aturan OHLC yang konsisten.</p>
            </div>
          </div>
        </section>
        <section className="work-card p-6">
          <h2 className="flex items-center gap-2 font-bold"><ClipboardList size={18} className="text-cyan-300"/> Kualitas & asal data</h2>
          <div className="mt-5 space-y-4 text-sm">
            {[
              ["Tipe sumber", "File pengguna (manual)"],
              ["Status validasi", last ? "OHLCV lolos pemeriksaan" : "Belum ada file"],
              ["Simbol", gold ? "XAUUSD (label pengguna)" : symbol || "Belum diisi"],
              ["Jumlah candle", last ? rows.length.toLocaleString("id-ID") : "–"],
              ["Periode awal", first ? fmtDate(first.time) : "–"],
              ["Candle terakhir", last ? fmtDate(last.time) : "–"],
            ].map(([k, v]) => <div key={k} className="flex items-start justify-between gap-4 border-b border-white/[.06] pb-3"><span className="text-slate-500">{k}</span><span className="text-right text-slate-200">{v}</span></div>)}
          </div>
          <div className="mt-5 flex gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3 text-xs leading-5 text-amber-100"><Info size={16} className="mt-0.5 shrink-0"/> Format dan OHLC diverifikasi, tetapi keaslian provider, simbol, timeframe, dan kelengkapan sesi market belum dapat diverifikasi otomatis.</div>
        </section>
      </div>

      <section className="work-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-5"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-cyan-400">USER-SUPPLIED DATA</p><h2 className="mt-1 text-lg font-bold">{gold ? "XAUUSD" : symbol || "Stock"} · Candlestick preview</h2></div><span className="work-tag">{last ? "CSV HISTORIS · BUKAN LIVE" : "AWAITING DATA"}</span></div>
        <div className="p-5 md:p-7">
          {last ? <>
            <div className="mb-2 flex flex-wrap items-end gap-4"><p className="text-3xl font-bold text-white">{num(last.close, 6)}</p>{indicators.lastChangePct !== null && <span className={"mb-1 text-sm font-bold " + (indicators.lastChangePct >= 0 ? "text-emerald-300" : "text-rose-300")}>{indicators.lastChangePct > 0 ? "+" : ""}{num(indicators.lastChangePct, 2)}% vs candle sebelumnya</span>}</div>
            <p className="mb-4 text-xs text-slate-500">Close candle terakhir · {fmtDate(last.time)} UTC · {fileName}</p>
            <CandlePreview rows={rows} />
            <div className="mt-4 flex items-center gap-4 text-xs text-slate-500"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-400"/>Close ≥ Open</span><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-rose-400"/>Close &lt; Open</span></div>
          </> : <div className="flex min-h-[285px] flex-col items-center justify-center text-center"><BarChart3 size={40} className="text-slate-600" /><p className="mt-4 text-lg font-semibold">Grafik belum tersedia</p><p className="mt-2 max-w-lg text-sm leading-6 text-slate-400">Unggah CSV harga asli untuk melihat candlestick. Tidak ada grafik atau harga contoh yang ditampilkan.</p></div>}
        </div>
      </section>

      <section className="work-card p-6">
        <div className="flex items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-lg font-bold"><Activity size={18} className="text-cyan-300"/> Indikator teknikal</h2><p className="mt-1 text-xs text-slate-400">Dihitung deterministik dari Close dan OHLC file CSV yang diimpor.</p></div>{last && <span className="flex items-center gap-1 text-xs text-emerald-300"><CheckCircle2 size={15}/> Dihitung lokal</span>}</div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            { name: "SMA (20)", val: indicators.sma20, hint: "Rata-rata 20 close" },
            { name: "EMA (20)", val: indicators.ema20, hint: "Trend cepat" },
            { name: "EMA (50)", val: indicators.ema50, hint: "Trend menengah" },
            { name: "RSI (14)", val: indicators.rsi14, hint: "Momentum 0–100" },
            { name: "ATR (14)", val: indicators.atr14, hint: "Rentang volatilitas" },
          ].map((v) => <article key={v.name} className="rounded-xl border border-white/10 bg-white/[.025] p-4"><p className="text-xs font-semibold text-slate-400">{v.name}</p><p className="mt-3 text-xl font-bold text-white">{num(v.val, v.name.includes("RSI") ? 2 : 6)}</p><p className="mt-2 text-[11px] leading-5 text-slate-500">{v.val === null && last ? "Candle belum cukup" : v.hint}</p></article>)}
        </div>
        <p className="mt-5 flex items-start gap-2 text-xs leading-6 text-slate-500"><TrendingUp size={16} className="mt-0.5 shrink-0"/> Indikator bukan sinyal BUY/SELL. Tidak ada penentuan stop-loss, target, skor AI, atau keputusan trading otomatis. Semua hasil bergantung pada kualitas data input.</p>
      </section>
    </div>
  );
}
