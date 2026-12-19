"use client";

import { useState, type FormEvent } from "react";
import { ArrowRightLeft, LoaderCircle } from "lucide-react";
import type { AutomaticStockAnalysis } from "@/lib/automatic-stock-analysis";
import type { ConfluenceReport } from "@/lib/research-confluence";
import { parseIdxComparisonSymbols } from "@/lib/idx-comparison";
import type { IdxDecisionBrief } from "@/lib/idx-decision-brief";

type ApiResult =
  | { ok: true; report: AutomaticStockAnalysis; confluence: ConfluenceReport; decisionBrief: IdxDecisionBrief }
  | { ok: false; message: string; code: string };
type ScanRow =
  | { ticker: string; status: "SUCCESS"; report: AutomaticStockAnalysis; confluence: ConfluenceReport; decisionBrief: IdxDecisionBrief }
  | { ticker: string; status: "ERROR"; message: string };

const format = (n: number | null, digits=2) => n === null ? "–"
  : n.toLocaleString("id-ID", { maximumFractionDigits: digits });

export function QuickIdxComparison() {
  const [symbols, setSymbols] = useState("BBCA, BBRI, TLKM");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<ScanRow[]>([]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    setResults([]);
    let codes: string[];
    try {
      codes = parseIdxComparisonSymbols(symbols);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Masukkan kode saham yang sesuai.");
      return;
    }
    setLoading(true);
    const list: ScanRow[] = [];
    try {
      // Sequential, user-initiated only. Never scans all IDX stocks or creates
      // background tasks. One existing authenticated API call per unique ticker.
      for (let index = 0; index < codes.length; index++) {
        const ticker = codes[index];
        setProgress("Memeriksa " + ticker + " (" + (index + 1) + "/" + codes.length + ")…");
        try {
          const response = await fetch("/api/market/analyze?q=" + encodeURIComponent(ticker), {
            method: "GET", credentials: "same-origin", cache: "no-store",
            headers: { Accept: "application/json" },
          });
          const data = await response.json() as ApiResult;
          if (!data || typeof data !== "object" || !("ok" in data)) {
            throw new Error("Format data tidak sesuai.");
          }
          if (!response.ok || !data.ok) {
            list.push({ ticker, status: "ERROR",
              message: data.ok ? "Harga tidak tersedia." : data.message });
            if (response.status === 429 || (!data.ok && data.code === "PROVIDER_QUOTA")) {
              setProgress("Kuota data habis; pencarian dihentikan.");
              break;
            }
            if (response.status === 401) {
              setProgress("Sesi login diperlukan; pencarian dihentikan.");
              break;
            }
          } else {
            list.push({ ticker, status: "SUCCESS", report: data.report, confluence: data.confluence, decisionBrief: data.decisionBrief });
          }
        } catch {
          list.push({ ticker, status: "ERROR", message: "Koneksi gagal atau data tidak terbaca." });
          // Do not automatically retry calls that may count against vendor quota.
        }
      }
    } finally {
      setResults(list);
      setLoading(false);
      setProgress("");
    }
  }

  return (
    <section className="work-card p-6" aria-label="Pemindai perbandingan terbatas IDX">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
        <ArrowRightLeft size={19} className="text-cyan-300"/> Bandingkan saham otomatis tanpa CSV
      </h2>
      <p className="mt-2 text-sm leading-6 text-slate-400">
        Pilih 2–5 ticker untuk membandingkan harga EOD, EMA, RSI14 dan RVOL20 dari sumber terautentikasi.
        Ini pemindaian terbatas yang dimulai pengguna, bukan scanner seluruh saham BEI,
        bukan harga streaming atau sinyal transaksi.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <label className="flex-1">
          <span className="work-label">Kode saham (2–5)</span>
          <input className="work-input mt-2" maxLength={200} required
            placeholder="BBCA, BBRI, TLKM" value={symbols}
            onChange={event => setSymbols(event.target.value)} />
        </label>
        <button type="submit" disabled={loading} className="work-button mt-auto min-h-[44px]">
          {loading ? <LoaderCircle size={16} className="animate-spin"/> : <ArrowRightLeft size={16}/>}
          {loading ? "Memeriksa…" : "Bandingkan"}
        </button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
      {progress && <p role="status" className="mt-3 text-sm text-cyan-200">{progress}</p>}
      {results.length > 0 && (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-xs">
            <thead className="border-b border-white/10 text-slate-400">
              <tr>
                <th className="p-3">Emiten</th><th className="p-3">EOD terakhir</th>
                <th className="p-3">Close</th><th className="p-3">Perubahan</th>
                <th className="p-3">Tren EMA</th><th className="p-3">RSI14</th>
                <th className="p-3">RVOL20</th><th className="p-3">Kesimpulan</th><th className="p-3">Entry support / TP1</th>
              </tr>
            </thead>
            <tbody>
              {results.map(row => (
                <tr key={row.ticker} className="border-b border-white/5 text-slate-200">
                  <th className="p-3 font-semibold">{row.ticker}.JK</th>
                  {row.status === "ERROR" ? (
                    <td className="p-3 text-amber-200" colSpan={8}>{row.message}</td>
                  ) : (
                    <>
                      <td className="p-3">{row.report.lastTradingDate}</td>
                      <td className="p-3">Rp{format(row.report.close)}</td>
                      <td className="p-3">{row.report.changePercent > 0 ? "+" : ""}{format(row.report.changePercent)}%</td>
                      <td className="p-3">{row.report.trend}</td>
                      <td className="p-3">{format(row.report.rsi14)}</td>
                      <td className="p-3">{row.report.relativeVolume20 === null ? "–" : format(row.report.relativeVolume20) + "×"}</td>
                      <td className="p-3 text-amber-200">
                        {row.decisionBrief.actionLabel}
                        <span className="block text-slate-500">Konfirmasi broker wajib; bukan order</span>
                      </td>
                      <td className="p-3 text-slate-300">
                        {row.decisionBrief.action==="WATCH_PULLBACK"&&
                          row.decisionBrief.pullbackPlan?.entry!==null&&
                          row.decisionBrief.pullbackPlan?.entry!==undefined?
                            "Rp"+format(row.decisionBrief.pullbackPlan.entry)+
                            " / Rp"+format(row.decisionBrief.pullbackPlan.takeProfit1):
                          "WAIT — support belum valid"}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs leading-6 text-slate-500">
            Setiap ticker melakukan satu permintaan ke endpoint analisis EODHD yang sama. Kuota penyedia dapat terpakai.
            Hanya BUY saat pullback ke support yang terkonfirmasi, bukan breakout di atas close; status tujuh pilar masih WAIT ketika fundamental/makro belum lengkap. Tidak ada pemeringkatan saham, pembelian otomatis, penyimpanan daftar atau pemindaian berkala.
          </p>
        </div>
      )}
    </section>
  );
}
