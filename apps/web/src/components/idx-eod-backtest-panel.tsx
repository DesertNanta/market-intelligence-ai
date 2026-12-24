"use client";

import { useState, type FormEvent } from "react";
import { FlaskConical, ShieldAlert } from "lucide-react";
import type { ChartBar } from "@/lib/eod-chart-quality";
import { runIdxEmaBacktest, type BacktestResult, type EquityPoint } from "@/lib/idx-eod-backtest";
import { evaluateIdxEmaHoldout, type BacktestHoldoutReview } from "@/lib/idx-backtest-holdout";
import { assessEodBacktestReadiness, type EodBacktestProvenance } from "@/lib/idx-backtest-readiness";
import { createReproducibleBacktestEvidence } from "@/lib/idx-backtest-evidence";

const fmt = (n: number | null, d=2) => n === null ? "–"
  : n.toLocaleString("id-ID",{maximumFractionDigits:d});
const money = (n: number | null) => n === null ? "–" : "Rp"+fmt(n,2);

function BacktestEquityTrace({ points }: { points: EquityPoint[] }) {
  if (points.length < 2) return null;
  const width = 800, height = 174, padding = 16;
  const visible = points.filter((_, i) => i % Math.max(1, Math.ceil(points.length / 160)) === 0);
  const last = points[points.length - 1];
  if (visible[visible.length - 1].date !== last.date) visible.push(last);
  const values = visible.map(p => p.equityIDR);
  const min = Math.min(...values), max = Math.max(...values);
  const range = Math.max(max - min, 1);
  const plotted = visible.map((p, i) =>
    (padding + i / Math.max(visible.length - 1, 1) * (width - 2 * padding)) + "," +
    (height - padding - (p.equityIDR - min) / range * (height - 2 * padding))
  ).join(" ");
  return (
    <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
      <p className="mb-3 text-xs font-semibold text-slate-300">Kurva ekuitas historis (mark-to-close)</p>
      <svg role="img" aria-label="Kurva ekuitas simulasi historis sesudah biaya yang diberikan pengguna"
        className="h-auto w-full" viewBox={"0 0 " + width + " " + height}>
        <title>Kurva ekuitas backtest historis; bukan ramalan harga atau return</title>
        <line x1={padding} x2={width-padding} y1={height-padding} y2={height-padding}
          stroke="#475569" strokeWidth="1"/>
        <polyline points={plotted} fill="none" stroke="#67e8f9" strokeWidth="2"
          strokeLinejoin="round" strokeLinecap="round"/>
      </svg>
      <div className="mt-2 flex justify-between gap-2 text-xs text-slate-500">
        <span>{points[0].date}</span>
        <span>Min {money(min)} · Max {money(max)}</span>
        <span>{last.date}</span>
      </div>
    </div>
  );
}

export function EodBacktestPanel({ symbol, bars, provenance }: {
  symbol: string; bars: ChartBar[]; provenance: EodBacktestProvenance;
}) {
  const [equity, setEquity] = useState("");
  const [buyFee, setBuyFee] = useState("");
  const [sellFee, setSellFee] = useState("");
  const [slip, setSlip] = useState("");
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [holdout, setHoldout] = useState<BacktestHoldoutReview | null>(null);
  const [error, setError] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [assumptions, setAssumptions] = useState<{
    startingCapitalIDR: number; buyFeePercent: number;
    sellFeePercent: number; slippagePercent: number;
  } | null>(null);
  const readiness = assessEodBacktestReadiness(bars, provenance);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setHoldout(null);
    setAssumptions(null);
    setError("");
    if (readiness.status === "BLOCKED") {
      setError("Kualitas atau provenance candle belum memenuhi pemeriksaan minimum. Backtest ditolak.");
      return;
    }
    if (readiness.status === "REVIEW" && !acknowledged) {
      setError("Tinjau temuan harga historis dan centang persetujuan risiko data sebelum simulasi.");
      return;
    }
    if ([equity,buyFee,sellFee,slip].some(x=>x.trim().length===0)) {
      setError("Isi modal, komisi beli, komisi jual dan asumsi slippage. Biaya nol harus dimasukkan secara eksplisit.");
      return;
    }
    try {
      const costs = {
        startingCapitalIDR: Number(equity), buyFeePercent: Number(buyFee),
        sellFeePercent: Number(sellFee), slippagePercent: Number(slip),
      };
      const output = runIdxEmaBacktest(bars, costs);
      const review = evaluateIdxEmaHoldout(bars, costs);
      setResult(output);
      setHoldout(review);
      setAssumptions(costs);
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
      <div className={readiness.status === "BLOCKED"
        ? "mt-4 rounded-xl border border-rose-400/25 bg-rose-400/[.05] p-4"
        : readiness.status === "REVIEW"
          ? "mt-4 rounded-xl border border-amber-400/20 bg-amber-400/[.04] p-4"
          : "mt-4 rounded-xl border border-cyan-400/20 bg-cyan-400/[.03] p-4"}>
        <p className="text-sm font-semibold text-slate-100">
          Kesiapan data backtest · {readiness.status === "READY" ? "TANPA TEMUAN OTOMATIS"
            : readiness.status === "REVIEW" ? "PERLU TINJAUAN" : "DITAHAN"}
        </p>
        <p className="mt-1 text-xs leading-6 text-slate-400">
          {readiness.checkedCandles} candle diperiksa · {readiness.totalFindings} temuan.
          Ini pemeriksaan integritas data dasar, bukan konfirmasi bahwa seluruh corporate action telah disesuaikan.
        </p>
        {readiness.findings.map((finding,index)=>(
          <p key={finding.code + String(index)} className="mt-2 text-xs leading-6 text-amber-100">
            {finding.severity === "BLOCK" ? "BLOKIR" : "REVIEW"} · {finding.date ?? "Seluruh data"} · {finding.description}
          </p>
        ))}
        {readiness.findingsTruncated && (
          <p className="mt-2 text-xs text-slate-500">
            Hanya 16 temuan terakhir ditampilkan; jumlah total tetap dihitung.
          </p>
        )}
        {readiness.status === "REVIEW" && (
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-xs leading-6 text-slate-200">
            <input type="checkbox" checked={acknowledged}
              onChange={event=>{setAcknowledged(event.target.checked);setResult(null);setHoldout(null);setAssumptions(null);}}
              className="mt-1.5"/>
            Saya memahami anomali dan risiko corporate action pada data OHLC unadjusted,
            dan hanya menjalankan simulasi untuk riset; hasil tidak boleh dipakai sebagai validasi profit nyata.
          </label>
        )}
        {readiness.status === "BLOCKED" && (
          <p className="mt-2 text-xs font-medium text-rose-200">
            Tidak tersedia opsi menimpa blokir integritas atau provenance data.
          </p>
        )}
      </div>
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
              onChange={event=>{update(event.target.value);setResult(null);setHoldout(null);setAssumptions(null);setError("");}}/>
          </label>
        ))}
        <div className="sm:col-span-2 xl:col-span-4">
          <button className="work-button" type="submit"
            disabled={readiness.status === "BLOCKED" || (readiness.status === "REVIEW" && !acknowledged)}>
            <FlaskConical size={16}/> Jalankan backtest offline
          </button>
          {readiness.status === "BLOCKED" && <p className="mt-2 text-xs text-rose-200">Backtest tidak bisa dijalankan sebelum masalah data diperbaiki.</p>}
          {readiness.status === "REVIEW" && !acknowledged &&
            <p className="mt-2 text-xs text-amber-200">Tinjau dan setujui risiko data sebelum menjalankan simulasi.</p>}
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
          {holdout && assumptions && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-4">
              <p className="max-w-xl text-xs leading-6 text-slate-400">
                Arsipkan snapshot hasil, tanggal, asumsi biaya, temuan QC, kurva ekuitas
                dan transaksi sebagai JSON lokal. <strong className="text-slate-200">Modal simulasi
                yang Anda isi juga ikut terekspor.</strong> Tidak mengunggah data ke server.
              </p>
              <button className="work-button" type="button" onClick={() => {
                try {
                  const record = createReproducibleBacktestEvidence(
                    provenance, assumptions, readiness, result, holdout,
                  );
                  const blob = new Blob([JSON.stringify(record, null, 2)], {
                    type: "application/json",
                  });
                  const url = URL.createObjectURL(blob);
                  const anchor = document.createElement("a");
                  anchor.href = url;
                  anchor.download = "market-intelligence-backtest-" + symbol + "-" + result.lastDate + ".json";
                  document.body.appendChild(anchor);
                  anchor.click();
                  anchor.remove();
                  URL.revokeObjectURL(url);
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : "Ekspor bukti gagal.");
                }
              }}>
                Ekspor bukti QC (JSON)
              </button>
            </div>
          )}
          <BacktestEquityTrace points={result.equityCurve}/>
          <p className="text-xs leading-6 text-amber-100">
            Data {result.firstDate} s.d. {result.lastDate}. Posisi belum ditutup: {fmt(result.openShares,0)} saham;
            hasil belum terealisasi {money(result.unrealizedPnlIDR)}.
            {result.unfilledEndOfSeriesSignal ? " Sinyal "+result.unfilledEndOfSeriesSignal+" pada candle terakhir tidak dieksekusi tanpa candle berikutnya." : ""}
            {result.skippedEntriesForCapital ? " "+result.skippedEntriesForCapital+" entry dibatalkan karena modal tidak cukup satu lot." : ""}
          </p>
          {holdout?.status === "INSUFFICIENT" && (
            <p className="text-xs leading-6 text-amber-100">{holdout.message}</p>
          )}
          {holdout?.status === "AVAILABLE" && (
            <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
              <h3 className="text-sm font-semibold text-white">Evaluasi 70/30 kronologis · tanpa optimasi parameter</h3>
              <p className="mt-2 text-xs leading-6 text-slate-400">
                Awal periode holdout: {holdout.splitDate}. EMA20/50 pada holdout hanya
                dipanaskan dari candle sebelumnya; <strong className="text-slate-100">posisi dan hasil perdagangan periode awal
                tidak dibawa ke holdout</strong>. Ini evaluasi retrospektif, bukan uji live.
              </p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr><th className="p-3">Periode</th><th className="p-3">Candle diuji</th>
                    <th className="p-3">Return EMA</th><th className="p-3">Pembanding pasif</th>
                    <th className="p-3">Selisih pp</th><th className="p-3">Max DD</th>
                    <th className="p-3">Trade tutup</th></tr>
                  </thead>
                  <tbody>
                    {[
                      ["70% awal (in-sample)",holdout.inSample],
                      ["30% akhir (holdout)",holdout.holdout],
                    ].map(([label, segment]) => {
                      const item = segment as typeof holdout.inSample;
                      return (
                        <tr key={String(label)} className="border-b border-white/5 text-slate-300">
                          <th className="p-3">{String(label)}<span className="block text-slate-500">
                            {item.firstDate} – {item.lastDate}</span></th>
                          <td className="p-3">{fmt(item.tradingSessions, 0)}</td>
                          <td className="p-3">{fmt(item.strategy.totalReturnPct)}%</td>
                          <td className="p-3">{item.passiveReference.returnPct === null
                            ? "Modal kurang 1 lot" : fmt(item.passiveReference.returnPct) + "%"}</td>
                          <td className="p-3">{item.strategyMinusPassivePctPoints === null
                            ? "–" : fmt(item.strategyMinusPassivePctPoints) + " pp"}</td>
                          <td className="p-3">{fmt(item.strategy.maxDrawdownPct)}%</td>
                          <td className="p-3">{fmt(item.strategy.closedTrades, 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs leading-6 text-amber-100">
                Pembanding pasif mensimulasikan pembelian setelah awal sesi yang layak untuk
                sinyal (OPEN hari berikutnya), memakai modal, biaya beli, dan slippage sama,
                tetapi tidak menjual paksa pada candle terakhir. Tanpa model likuiditas/aksi korporasi,
                hasil tidak bisa dianggap return eksekusi aktual.
              </p>
            </div>
          )}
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
