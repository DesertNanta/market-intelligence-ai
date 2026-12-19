"use client";

import { ClipboardCheck, ShieldAlert } from "lucide-react";
import type { HfmPaperExitAudit } from "@/lib/hfm-v2-research";

const wita = (value: string) => new Date(value).toLocaleString("id-ID", {
  timeZone: "Asia/Makassar", day: "2-digit", month: "short",
  year: "numeric", hour: "2-digit", minute: "2-digit",
}) + " WITA";

const number = (x: number) => x.toLocaleString("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 3,
});
const signedR = (x: number) => (x > 0 ? "+" : "") + x.toFixed(3) + "R";

const reasons: Record<HfmPaperExitAudit["recent"][number]["reason"], string> = {
  SAMPLED_STOP_TOUCH: "Stop tersentuh (quote tersampel)",
  SAMPLED_TARGET_TOUCH: "Target tersentuh (quote tersampel)",
  MAX_32_M15_ELAPSED: "Batas 32 candle M15",
};

/** Optional advanced diagnostics only; no polling, orders, or journal writes. */
export function HfmPaperExitAuditPanel({
  exitAudit,
}: {exitAudit?: HfmPaperExitAudit}) {
  return <section className="rounded-xl border border-white/10 p-4 md:p-5"
    aria-label="Audit hasil posisi simulasi yang selesai">
    <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
      <ClipboardCheck size={17} className="text-cyan-200"/>
      Audit Hasil Posisi Simulasi
    </h3>
    <p className="mt-2 text-xs leading-6 text-slate-400">
      Setiap posisi CLOSED dibandingkan dengan entry, harga keluar asumsi,
      risiko awal, dan alasan penutupan dari jurnal yang tervalidasi.
      Hasil R bukan laba/rugi akun atau fill broker yang terverifikasi.
    </p>
    {!exitAudit ? <p className="mt-3 text-xs text-amber-100">
      Audit harga keluar belum tersedia pada bridge lokal. Modul pembaca
      jurnal perlu diperbarui; status transaksi tidak dibuat-buat.
    </p> : <>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ["Selesai (paper)", String(exitAudit.closedPositions)],
          ["Perhitungan R konsisten", String(exitAudit.arithmeticVerifiedCloses)],
          ["Bukti harga tidak lengkap", String(exitAudit.insufficientEvidenceCloses)],
        ].map(([label, value]) =>
          <div key={label} className="rounded-lg border border-white/10 p-3">
            <p className="text-xs text-slate-400">{label}</p>
            <p className="mt-2 text-lg font-semibold text-white">{value}</p>
          </div>)}
      </div>
      {exitAudit.recent.length ? (
        <div className="mt-4 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="border-b border-white/10 text-slate-400">
              <tr>
                <th className="p-3">Ditutup (WITA)</th>
                <th className="p-3">Arah</th>
                <th className="p-3">Entry asumsi</th>
                <th className="p-3">Quote exit</th>
                <th className="p-3">Exit asumsi</th>
                <th className="p-3">Gross R</th>
                <th className="p-3">Alasan</th>
                <th className="p-3">QC aritmetika</th>
              </tr>
            </thead>
            <tbody>{[...exitAudit.recent].reverse().map((item, i) =>
              <tr key={item.closedAtUTC + "-" + i}
                className="border-b border-white/5 text-slate-300">
                <td className="p-3">{wita(item.closedAtUTC)}</td>
                <td className={"p-3 font-semibold " +
                  (item.side === "BUY" ? "text-emerald-200" : "text-rose-200")}>
                  {item.side}
                </td>
                <td className="p-3">{number(item.entryReference)}</td>
                <td className="p-3">{item.exitQuoteObserved !== null
                  ? number(item.exitQuoteObserved) : "—"}</td>
                <td className="p-3">{item.exitPriceAssumed !== null
                  ? number(item.exitPriceAssumed) : "—"}</td>
                <td className="p-3">{signedR(item.grossRBeforeFeesSwaps)}</td>
                <td className="p-3">{reasons[item.reason]}</td>
                <td className="p-3">{item.arithmeticVerified
                  ? "Sesuai perhitungan"
                  : "Bukti belum cukup"}</td>
              </tr>)}</tbody>
          </table>
        </div>
      ) : <p className="mt-4 rounded-lg border border-dashed border-white/10 p-4 text-xs text-slate-400">
        Belum ada posisi paper yang selesai. Status win rate dan profit factor
        tidak boleh disimpulkan sebelum ada CLOSE.
      </p>}
      {exitAudit.insufficientEvidenceCloses > 0 &&
        <p className="mt-3 text-xs text-amber-200">
          Beberapa catatan lama tidak menyediakan harga keluar lengkap.
          Perhitungan hasilnya belum bisa diverifikasi dari data yang ada.
        </p>}
    </>}
    <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-amber-100">
      <ShieldAlert size={15} className="mt-1 shrink-0"/>
      Sampel Bid/Ask dapat melewatkan sentuhan harga antar-polling.
      Komisi, swap, slippage nyata, dan eksekusi broker tidak diketahui.
      Tidak siap untuk trading live.
    </p>
  </section>;
}
