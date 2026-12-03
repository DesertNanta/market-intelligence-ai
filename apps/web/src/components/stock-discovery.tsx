"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, LoaderCircle, RefreshCcw, ShieldAlert } from "lucide-react";

type ScanRow = {
  symbol: string;
  name: string;
  close: number;
  lastTradingDate: string;
  score: number;
  decision: "WATCH_BUY" | "NO_BUY" | "INSUFFICIENT_DATA";
  trend: string;
  rsi14: number | null;
  estimatedTurnoverIdr: number | null;
  roePercent: number | null;
  peRatio: number | null;
  passed: number;
  total: number;
  reasons: string[];
};
type ScanResponse = {
  ok: true;
  asOf: string;
  rows: ScanRow[];
  shortlist: ScanRow[];
  unavailable: string[];
  screenedCount: number;
  note: string;
} | { ok: false; message: string };

const money = (n: number) => "Rp" + n.toLocaleString("id-ID", { maximumFractionDigits: 0 });
const turnover = (n: number | null) =>
  n === null ? "–" : "Rp" + (n / 1_000_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " miliar";

export function StockDiscovery() {
  const [response, setResponse] = useState<ScanResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const result = await fetch("/api/market/scan", { cache: "no-store" });
      const body: ScanResponse = await result.json();
      setResponse(body);
    } catch {
      setResponse({ ok: false, message: "Pemindaian otomatis gagal tersambung ke sumber data." });
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    const initial = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(initial);
  }, [load]);
  const rows = response?.ok ? response.rows : [];
  const shortlist = response?.ok ? response.shortlist : [];
  const other = rows.filter((x) => x.decision !== "WATCH_BUY");

  return (
    <section className="work-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 p-6">
        <div>
          <p className="text-xs font-bold tracking-widest text-cyan-300">AUTO IDX QUALITY SCANNER</p>
          <h2 className="mt-2 text-xl font-bold text-white">Kandidat Saham Harga &gt; Rp50</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            Pantau 8 emiten likuid sebagai universe awal; ambang harga, candle, volume, proksi nilai transaksi, ROE, margin, EPS, P/E dan tanggal laporan diuji otomatis.
          </p>
        </div>
        <button type="button" className="work-button-secondary flex items-center gap-2" onClick={() => { void load(); }} disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" size={16}/> : <RefreshCcw size={16}/>}
          Scan ulang
        </button>
      </div>
      <div className="p-6">
        {!response && <p className="text-sm text-slate-400">Mengambil data harga dan fundamental dari EODHD…</p>}
        {response && !response.ok && <p role="alert" className="text-sm text-amber-200">{response.message}</p>}
        {response?.ok && (
          <>
            <div className="flex flex-wrap gap-3 text-xs">
              <span className="work-tag">Lolos seluruh filter: {shortlist.length}</span>
              <span className="work-tag">Berhasil dianalisis: {response.screenedCount}/8</span>
              <span className="work-tag">Sumber EOD · bukan harga live</span>
            </div>
            {shortlist.length === 0 && (
              <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100">
                <ShieldAlert className="mr-2 inline" size={17}/> Belum ada kandidat yang lulus SEMUA filter. Aplikasi tidak akan memaksa rekomendasi BUY.
              </div>
            )}
            {shortlist.length > 0 && (
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {shortlist.map((row) => <article key={row.symbol} className="rounded-xl border border-emerald-400/25 bg-emerald-400/[.035] p-4">
                  <p className="flex items-center gap-2 text-xs font-semibold text-emerald-300"><CheckCircle2 size={15}/> LOLOS FILTER / WATCH BUY</p>
                  <h3 className="mt-2 text-lg font-bold text-white">{row.symbol}.JK <span className="text-sm font-normal text-slate-400">· {row.name}</span></h3>
                  <p className="mt-2 text-xl font-bold text-white">{money(row.close)}</p>
                  <p className="mt-2 text-xs leading-6 text-slate-400">
                    Skor kelulusan {row.passed}/{row.total} · ROE {row.roePercent?.toFixed(1) ?? "–"}% · P/E {row.peRatio?.toFixed(1) ?? "–"} · estimasi transaksi {turnover(row.estimatedTurnoverIdr)} · EOD {row.lastTradingDate}
                  </p>
                  <Link href={"/workspace/stock?q=" + row.symbol} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-cyan-300">Lihat chart & bukti filter <ArrowRight size={14}/></Link>
                </article>)}
              </div>
            )}
            {other.length > 0 && <details className="mt-5 rounded-xl border border-white/10 p-4">
              <summary className="cursor-pointer text-sm font-semibold text-white">Saham lainnya belum lolos ({other.length}) — lihat alasannya</summary>
              <div className="mt-3 space-y-3">
                {other.map((row) => <div key={row.symbol} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 text-xs">
                  <div><strong className="text-white">{row.symbol}.JK</strong><span className="ml-2 text-slate-400">{money(row.close)} · {row.passed}/{row.total} filter</span>
                    <p className="mt-1 leading-5 text-amber-200">{row.reasons.join("; ") || "Perlu kaji ulang"}</p>
                  </div>
                  <Link href={"/workspace/stock?q=" + row.symbol} className="font-semibold text-cyan-300">Detail →</Link>
                </div>)}
              </div>
            </details>}
            {response.unavailable.length > 0 && (
              <p className="mt-4 text-xs leading-6 text-amber-200">
                Belum berhasil mengambil data: {response.unavailable.join(", ")}. Tidak dianggap lolos filter.
              </p>
            )}
            <p className="mt-5 text-xs leading-6 text-slate-500">{response.note} Perhitungan setelah harga penutupan terakhir; tidak termasuk frekuensi transaksi aktual atau orderbook.</p>
          </>
        )}
      </div>
    </section>
  );
}
