"use client";

import { useState, type FormEvent } from "react";
import { FlaskConical, ShieldAlert } from "lucide-react";
import type { ChartBar } from "@/lib/eod-chart-quality";
import { runIdxEmaBacktest, type BacktestResult } from "@/lib/idx-eod-backtest";

const fmt = (n: number | null, d=2) => n === null ? "–"
  : n.toLocaleString("id-ID",{maximumFractionDigits:d});
const money = (n: number | null) => n === null ? "–" : "Rp"+fmt(n,2);

export function EodBacktestPanel({ symbol, bars }: { symbol: string; bars: ChartBar[] }) {
  const [equity, setEquity] = useState("");
  const [buyFee, setBuyFee] = useState("");
  const [sellFee, setSellFee] = useState("");
  const [slip, setSlip] = useState("");
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setError("");
    if ([equity,buyFee,sellFee,slip].some(x=>x.trim().length===0)) {
      setError("Isi modal, komisi beli, komisi jual dan asumsi slippage. Biaya nol harus dimasukkan secara eksplisit.");
      return;
    }
    try {
      const output = runIdxEmaBacktest(bars, {
        startingCapitalIDR: Number(equity), buyFeePercent: Number(buyFee),
        sellFeePercent: Number(sellFee), slippagePercent: Number(slip),
      });
      setResult(output);
    } catch(e) {
      setError(e instanceof Error ? e.message : "Backtest tidak tersedia.");
    }
  }
  return (
    <section className="work-card p-6" aria-label="Backtest historis EMA20 dan EMA50 tanpa data masa depan">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
        <FlaskConical size={18} className="text-cyan-300"/> Backtest historis · EMA20/50 · {symbol}.JK
      </h2>
      <p className="mt-2 text-sm leading-6 text-slate-400">
        Simulasi riset LONG-only atas {bars.length} candle EODHD. Sinyal crossover EMA20/EMA50 baru
        diketahui setelah candle tutup; transaksi simulasi dilakukan pada <strong className="text-slate-200">
        pembukaan candle berikutnya</strong>, bukan pada harga masa depan yang belum diketahui.
      </p>
      <form onSubmit={submit} className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {label:"Modal simulasi (IDR)",value:equity,update:setEquity,placeholder:"Misal: 4500000"},
          {label:"Komisi beli (%)",value:buyFee,update:setBuyFee,placeholder:"Diisi pengguna, 0–2"},
          {label:"Komisi jual (%)",value:sellFee,update:setSellFee,placeholder:"Diisi pengguna, 0–2"},
          {label:"Slippage per eksekusi (%)",value:slip,update:setSlip,placeholder:"Diisi pengguna, 0–2"},
        ].map(({label,value,update,placeholder})=>(
          <label key={label} className="block">
            <span className="work-label">{label}</span>
            <input className="work-input mt-2" type="number" min="0" step="any" required
              value={value} placeholder={placeholder}
              onChange={event=>{update(event.target.value);setResult(null);setError("");}}/>
          </label>
        ))}
        <div className="sm:col-span-2 xl:col-span-4">
          <button className="work-button" type="submit" disabled={bars.length < 60}>
            <FlaskConical size={16}/> Jalankan backtest offline
          </button>
          {bars.length < 60 && <p className="mt-2 text-xs text-amber-200">Data belum mencapai 60 candle.</p>}
        </div>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
      {result && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Equity bertanda terakhir",money(result.endingMarkedEquityIDR)],
              ["Return historis (setelah asumsi biaya)",fmt(result.totalReturnPct)+"%"],
              ["Drawdown maksimum historis",fmt(result.maxDrawdownPct)+"%"],
              ["Transaksi tertutup / win rate",String(result.closedTrades)+" / "+(result.winRatePct===null?"–":fmt(result.winRatePct)+"%")],
            ].map(([title,value])=>(
              <div key={title} className="rounded-xl border border-white/10 bg-white/[.025] p-4">
                <p className="text-xs text-slate-500">{title}</p>
                <p className="mt-2 font-semibold text-slate-100">{value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs leading-6 text-amber-100">
            Data {result.firstDate} s.d. {result.lastDate}. Posisi belum ditutup: {fmt(result.openShares,0)} saham;
            hasil belum terealisasi {money(result.unrealizedPnlIDR)}.
            {result.unfilledEndOfSeriesSignal ? " Sinyal "+result.unfilledEndOfSeriesSignal+" pada candle terakhir tidak dieksekusi tanpa candle berikutnya." : ""}
            {result.skippedEntriesForCapital ? " "+result.skippedEntriesForCapital+" entry dibatalkan karena modal tidak cukup satu lot." : ""}
          </p>
          {result.trades.length>0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[730px] text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400"><tr>
                  <th className="p-3">Sinyal masuk → eksekusi</th><th className="p-3">Sinyal keluar → eksekusi</th>
                  <th className="p-3">Saham</th><th className="p-3">Net P/L</th><th className="p-3">Return</th>
                </tr></thead>
                <tbody>{result.trades.slice(-10).map((trade,i)=>(
                  <tr key={trade.executionEntryDate+trade.executionExitDate+i} className="border-b border-white/5 text-slate-300">
                    <td className="p-3">{trade.signalEntryDate} → {trade.executionEntryDate}</td>
                    <td className="p-3">{trade.signalExitDate} → {trade.executionExitDate}</td>
                    <td className="p-3">{fmt(trade.shares,0)}</td>
                    <td className="p-3">{money(trade.netPnlIDR)}</td>
                    <td className="p-3">{fmt(trade.netReturnPct)}%</td>
                  </tr>
                ))}</tbody>
              </table>
              {result.trades.length>10 && <p className="mt-2 text-xs text-slate-500">Hanya 10 transaksi tertutup terakhir ditampilkan.</p>}
            </div>
          )}
        </div>
      )}
      <div className="mt-5 rounded-xl border border-amber-400/15 bg-amber-400/[.035] p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-100">
          <ShieldAlert size={16}/> Batas pengujian
        </h3>
        <p className="mt-2 text-xs leading-6 text-slate-400">
          Harga EOD tidak disesuaikan aksi korporasi. Tidak memodelkan pajak, perubahan tick, likuiditas,
          dividen/split, kegagalan eksekusi, validasi out-of-sample atau kondisi pasar live.
          Return dan win rate historis bukan peluang keuntungan masa depan. Ini bukan sinyal BUY/SELL dan
          tidak mengirim atau menyimpan order.
        </p>
      </div>
    </section>
  );
}
