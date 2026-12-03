"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Clock3, LoaderCircle, RefreshCcw, ShieldAlert } from "lucide-react";
import type { GoldQuote } from "@/lib/gold-feed";
import type { GoldPlan } from "@/lib/gold-plan";

type Bar = { time: string; open: number; high: number; low: number; close: number };
type GoldResponse =
  | { ok: true; quote: GoldQuote; plan: GoldPlan; candles: Bar[]; disclaimer: string }
  | { ok: false; code: string; message: string };

function usd(n: number | null | undefined): string {
  return n === null || n === undefined ? "–" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function GoldChart({ bars }: { bars: Bar[] }) {
  if (bars.length < 2) return <p className="text-sm text-slate-400">Candle M5 belum tersedia.</p>;
  const width = 760, height = 240, left = 14, right = 90, top = 12, bottom = 16;
  const low = Math.min(...bars.map((x) => x.low));
  const high = Math.max(...bars.map((x) => x.high));
  const range = Math.max(high - low, high * 0.001);
  const y = (p: number) => height - bottom - (p - low + range * .07) / (range * 1.14) * (height - top - bottom);
  const step = (width - left - right) / bars.length;
  const candleWidth = Math.max(2, Math.min(7, step * .72));
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Grafik candlestick XAUUSD timeframe lima menit dari EODHD" className="w-full">
        <title>XAUUSD.FOREX · candle 5 menit; sumber indikatif EODHD, bukan broker</title>
        {Array.from({ length: 5 }, (_, i) => {
          const price = low + range * i / 4;
          return <g key={i}>
            <line x1={left} x2={width - right + 4} y1={y(price)} y2={y(price)} stroke="#334155" strokeDasharray="4 6"/>
            <text x={width - right + 10} y={y(price) + 4} fontSize="11" fill="#94a3b8">{usd(price)}</text>
          </g>;
        })}
        {bars.map((bar, i) => {
          const color = bar.close >= bar.open ? "#34d399" : "#fb7185";
          const x = left + (i + .5) * step;
          return <g key={bar.time}>
            <title>{bar.time + " · O " + usd(bar.open) + " H " + usd(bar.high) + " L " + usd(bar.low) + " C " + usd(bar.close)}</title>
            <line x1={x} x2={x} y1={y(bar.high)} y2={y(bar.low)} stroke={color} strokeWidth="1.2"/>
            <rect x={x - candleWidth / 2} y={y(Math.max(bar.open, bar.close))} width={candleWidth} height={Math.max(1.3, Math.abs(y(bar.open) - y(bar.close)))} fill={color}/>
          </g>;
        })}
      </svg>
      <div className="flex justify-between gap-3 text-xs text-slate-500">
        <span>{new Date(bars[0].time).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}</span>
        <span>5m · {new Date(bars[bars.length - 1].time).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}</span>
      </div>
    </div>
  );
}

export function GoldLiveDesk() {
  const [data, setData] = useState<GoldResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [clock, setClock] = useState(0);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/market/gold", { cache: "no-store", headers: { Accept: "application/json" } });
      const payload: GoldResponse = await response.json();
      setData(payload && typeof payload === "object" && "ok" in payload ? payload
        : { ok: false, code: "INVALID_RESPONSE", message: "Format feed tidak valid." });
    } catch {
      setData({ ok: false, code: "NETWORK_ERROR", message: "Tidak dapat menghubungi feed Gold. Tidak ada sinyal selama koneksi putus." });
    } finally {
      setLoading(false);
      setClock(Date.now());
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    const poll = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 60_000);
    const tick = window.setInterval(() => setClock(Date.now()), 10_000);
    return () => { window.clearTimeout(initial); window.clearInterval(poll); window.clearInterval(tick); };
  }, [refresh]);

  const loaded = data?.ok ? data : null;
  const plan = loaded?.plan ?? null;
  const quote = loaded?.quote ?? null;
  const liveAge = quote ? Math.floor((clock - Date.parse(quote.sourceTime)) / 1000) : null;
  const responseAge = quote ? Math.floor((clock - Date.parse(quote.retrievedAt)) / 1000) : null;
  const isFresh = liveAge !== null && liveAge >= -90 && liveAge <= 150
    && responseAge !== null && responseAge <= 90;
  const decision = isFresh ? (plan?.decision ?? "WAIT") : "WAIT";
  const active = decision !== "WAIT" && plan !== null;
  const reasons = !isFresh && loaded
    ? ["Quote atau hasil analisis sudah kedaluwarsa. Perbarui sebelum menilai ulang entry."]
    : (plan?.reason ?? []);

  return (
    <div className="space-y-5">
      <section className="work-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-cyan-300">XAUUSD.FOREX · 5M</p>
            <h2 className="mt-2 text-xl font-bold text-white">Gold Technical Entry Desk</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">Memuat otomatis saat halaman dibuka, lalu memperbarui setiap 60 detik selama halaman aktif.</p>
          </div>
          <button type="button" onClick={() => { void refresh(); }} disabled={loading} className="work-button-secondary flex items-center gap-2">
            {loading ? <LoaderCircle className="animate-spin" size={16}/> : <RefreshCcw size={16}/>}
            Perbarui
          </button>
        </div>
        {data && !data.ok && (
          <div role="alert" className="mt-5 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100">
            <AlertTriangle size={17} className="mr-2 inline"/>{data.message} ({data.code}). Mode WAIT.
          </div>
        )}
        {quote && plan && (
          <>
            <div className="mt-6 grid gap-4 md:grid-cols-[1.2fr_1fr]">
              <div className="rounded-xl border border-white/10 bg-white/[.025] p-5">
                <p className="text-xs text-slate-400">Quote EODHD (indikatif, USD/troy oz)</p>
                <p className="mt-3 text-4xl font-bold text-white">${usd(quote.price)}</p>
                <p className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                  <Clock3 size={14}/> Waktu sumber: {new Date(quote.sourceTime).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium" })}
                </p>
                <p className={"mt-2 text-xs font-semibold " + (isFresh ? "text-emerald-300" : "text-amber-300")}>
                  Usia quote: {liveAge ?? "–"} detik · {isFresh ? "DALAM BATAS WAKTU" : "STALE / PERLU REFRESH"}
                </p>
              </div>
              <div className={"rounded-xl border p-5 " + (active
                ? decision === "BUY_LIMIT" ? "border-emerald-400/30 bg-emerald-400/5" : "border-rose-400/30 bg-rose-400/5"
                : "border-amber-400/20 bg-amber-400/5")}>
                <p className="text-xs font-bold tracking-wider text-slate-400">KESIMPULAN TEKNIKAL</p>
                <p className={"mt-4 text-3xl font-bold " + (active
                  ? decision === "BUY_LIMIT" ? "text-emerald-300" : "text-rose-300"
                  : "text-amber-300")}>
                  {active ? decision.replace("_", " ") : "WAIT / NO TRADE"}
                </p>
                <p className="mt-3 text-xs leading-6 text-slate-400">
                  {active ? "Hanya skenario pending limit. Belum diverifikasi terhadap bid/ask broker, bukan order market otomatis."
                    : "Tidak ada rekomendasi order saat validasi data atau konfirmasi teknikal gagal."}
                </p>
              </div>
            </div>
            {active && (
              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {[
                  ["Entry limit 1", plan.entries[0]], ["Entry limit 2", plan.entries[1]],
                  ["Stop loss", plan.stopLoss], ["Take profit 1", plan.takeProfit1], ["Take profit 2", plan.takeProfit2],
                ].map(([name, value]) => <div key={String(name)} className="rounded-xl border border-white/10 bg-white/[.025] p-4">
                  <p className="text-xs text-slate-400">{name}</p>
                  <p className="mt-2 text-lg font-bold text-white">${usd(value as number)}</p>
                </div>)}
              </div>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              {[
                ["EMA20", plan.ema20], ["EMA50", plan.ema50],
                ["RSI14", plan.rsi14], ["ATR14", plan.atr14],
              ].map(([name, value]) => <div key={String(name)} className="rounded-xl border border-white/10 p-4">
                <p className="text-xs text-slate-400">{name}</p>
                <p className="mt-2 text-lg font-semibold text-white">{usd(value as number | null)}</p>
              </div>)}
            </div>
            <div className="mt-5 space-y-2">
              {reasons.map((reason, index) => <p className="text-sm leading-6 text-slate-300" key={index}>• {reason}</p>)}
              {active && <p className="text-xs leading-6 font-semibold text-amber-100">Skenario berlaku maksimal {plan.validityMinutes} menit sejak perhitungan; setelah itu wajib refresh. Jika spread/news tinggi atau broker price berbeda, jangan pasang limit.</p>}
            </div>
          </>
        )}
        {!data && <p className="mt-5 text-sm text-slate-400">Mengambil data XAUUSD dari server…</p>}
      </section>
      <section className="work-card p-6">
        <h3 className="flex items-center gap-2 font-semibold text-white"><Activity size={17} className="text-cyan-300"/> Grafik XAUUSD · candlestick M5</h3>
        <p className="mt-2 mb-5 text-xs text-slate-400">Candle sumber yang diterima saja; tidak membuat harga palsu atau menarik garis ke quote jika berbeda waktu.</p>
        <GoldChart bars={loaded?.candles ?? []}/>
      </section>
      <div className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-6 text-amber-100">
        <ShieldAlert size={18} className="mt-0.5 shrink-0"/>
        <p><strong>Wajib cocokkan dengan broker:</strong> EODHD menyajikan harga OTC indikatif dengan jeda, bukan bid/ask MT5. Jangan mengeksekusi order dari angka di sini bila selisih harga, spread, news berdampak tinggi, atau waktu feed belum terkonfirmasi. Tidak ada jaminan entry dapat terisi.</p>
      </div>
    </div>
  );
}
