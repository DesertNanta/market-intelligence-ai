"use client";

import { ArrowRight, ClipboardCheck, ShieldAlert } from "lucide-react";
import type { HfmPaperLifecycle } from "@/lib/hfm-v2-research";

const wita = (value: string | null) =>
  value ? new Date(value).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar", day: "2-digit", month: "short",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }) + " WITA" : "—";

const descriptions: Record<HfmPaperLifecycle["recent"][number]["state"], string> = {
  OPEN: "Paper terbuka",
  CLOSED: "Paper selesai",
  SKIPPED: "Dilewati oleh pengaman",
  UNPROCESSED: "Belum ada event paper",
};

function elapsed(seconds: number | null) {
  return seconds === null ? "—" : seconds.toLocaleString("id-ID", {
    minimumFractionDigits: 0, maximumFractionDigits: 2,
  }) + " detik";
}

/** Display-only, no polling, broker order calls or exposure of signal hashes. */
export function HfmSignalPaperLifecyclePanel({
  lifecycle,
}: {
  lifecycle?: HfmPaperLifecycle;
}) {
  return <section className="rounded-xl border border-white/10 p-4 md:p-5">
    <h3 className="flex items-center gap-2 text-sm font-bold text-white">
      <ClipboardCheck size={17} className="text-cyan-200"/>
      Phase 4 · Signal-to-Paper Lifecycle Audit
    </h3>
    <p className="mt-2 text-xs leading-6 text-slate-400">
      Menautkan kandidat BUY/SELL prospektif ke event OPEN, SKIP, dan CLOSE
      berdasarkan hash jurnal yang tervalidasi. Kandidat sebelum paper
      dimulai tidak diubah menjadi transaksi.
    </p>
    {!lifecycle ? <p className="mt-3 text-xs text-amber-200">
      Audit lifecycle belum tersedia pada bridge versi ini.
      Perbarui modul lokal Phase 4.
    </p> : <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ["Kandidat prospektif", lifecycle.prospectiveCandidates],
          ["Paper OPEN", lifecycle.open],
          ["Paper CLOSED", lifecycle.closed],
          ["SKIPPED", lifecycle.skipped],
          ["Belum diproses", lifecycle.unprocessed],
        ].map(([label, value]) =>
          <div key={label} className="rounded-lg border border-white/10 p-3">
            <p className="text-[11px] text-slate-400">{label}</p>
            <p className="mt-2 text-xl font-bold text-white">{value}</p>
          </div>)}
      </div>
      <p className="mt-3 flex items-center gap-1 text-xs text-slate-400">
        <ArrowRight size={13}/> {lifecycle.excludedBeforePaperStart}
        {" "}kandidat sebelum awal cohort paper dikecualikan.
      </p>
      {lifecycle.recent.length ? <div className="mt-4 overflow-x-auto rounded-lg border border-white/10">
        <table className="w-full min-w-[660px] text-left text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr><th className="p-3">Sinyal teramati (WITA)</th>
              <th className="p-3">Arah</th><th className="p-3">Status Paper</th>
              <th className="p-3">Jeda proses</th><th className="p-3">Detail</th></tr>
          </thead>
          <tbody>{[...lifecycle.recent].reverse().map((item,i) =>
            <tr key={i} className="border-b border-white/5 text-slate-300">
              <td className="p-3">{wita(item.observedAtUTC)}</td>
              <td className={"p-3 font-semibold " +
                (item.direction === "BUY" ? "text-emerald-200" : "text-rose-200")}>
                {item.direction}</td>
              <td className="p-3">{descriptions[item.state]}</td>
              <td className="p-3">{elapsed(item.latencySeconds)}</td>
              <td className="p-3">
                {item.state === "CLOSED" ? 
                  (item.simulatedGrossRBeforeFeesSwaps?.toFixed(3) ?? "—") +
                  "R · " + item.paperExitReason :
                item.state === "SKIPPED" ? item.paperExitReason :
                item.state === "OPEN" ? "Menunggu close simulasi" : "Menunggu event"}
              </td>
            </tr>)}</tbody>
        </table>
      </div> : <p className="mt-4 text-xs text-slate-400">
        Belum ada kandidat BUY/SELL setelah monitor paper dimulai.
      </p>}
    </>}
    <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-amber-100">
      <ShieldAlert size={15} className="mt-1 shrink-0"/>
      Ini audit jurnal riset lokal. OPEN bukan order broker, dan CLOSE
      bukan bukti fill atau laba/rugi riil. Belum siap untuk trading live.
    </p>
  </section>;
}
