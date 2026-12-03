"use client";

import { Activity, ShieldAlert } from "lucide-react";
import type { NextSessionOutcomeStatus, SignalOutcomeAudit } from "@/lib/signal-outcome-audit";

const labels: Record<NextSessionOutcomeStatus,string> = {
  NO_TRIGGER: "Entry tidak terpicu",
  ENTRY_RANGE_ONLY: "Entry masuk rentang; outcome belum jelas",
  TP1_RANGE_TOUCHED: "Rentang menyentuh TP1",
  TP2_RANGE_TOUCHED: "Rentang menyentuh TP2",
  STOP_RANGE_TOUCHED: "Rentang menyentuh SL setelah entry pada OPEN",
  AMBIGUOUS_INTRABAR: "Urutan entry/TP/SL tidak diketahui",
  OPEN_GAP_UNPRICED: "Gap OPEN melewati entry (fill tidak diketahui)",
  EXIT_ALERT_RANGE_TOUCHED: "Level SELL/EXIT saham masuk rentang",
};
const order: NextSessionOutcomeStatus[] = [
  "NO_TRIGGER","ENTRY_RANGE_ONLY","TP1_RANGE_TOUCHED","TP2_RANGE_TOUCHED",
  "STOP_RANGE_TOUCHED","AMBIGUOUS_INTRABAR","OPEN_GAP_UNPRICED",
  "EXIT_ALERT_RANGE_TOUCHED",
];
const price = (value: number, market: SignalOutcomeAudit["market"]) =>
  (market === "IDX" ? "Rp" : "$")+
    value.toLocaleString(market === "IDX" ? "id-ID" : "en-US", {
      maximumFractionDigits: market === "IDX" ? 2 : 3,
    });

export function SignalOutcomeAuditPanel({audit}:{audit:SignalOutcomeAudit}) {
  const touchedTargets = audit.outcomes.TP1_RANGE_TOUCHED + audit.outcomes.TP2_RANGE_TOUCHED;
  const unpriceable = audit.outcomes.OPEN_GAP_UNPRICED + audit.outcomes.AMBIGUOUS_INTRABAR;
  return (
    <section className="work-card p-6" aria-label="Audit historis rekomendasi teknikal EOD">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <Activity size={18} className="text-cyan-300"/>
          Evaluasi historis setup BUY/SELL · {audit.symbol}
        </h2>
        <span className="rounded-lg border border-white/15 px-3 py-1 text-xs font-semibold text-slate-200">
          OBSERVASI OHLC · BUKAN HASIL BROKER
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-300">
        Sistem membangun ulang skenario pada penutupan sesi lama, lalu memeriksa rentang OHLC
        pada <strong className="text-slate-100">satu sesi berikutnya saja</strong>.
        Candle masa depan tidak digunakan saat skenario dibuat. Ini menguji perilaku level,
        bukan menghitung win rate, profit, atau kepastian eksekusi.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Sesi historis ditinjau",audit.evaluatedSignalDates],
          ["Setup bersyarat diterbitkan",audit.qualifyingPlans],
          ["TP1/TP2 masuk rentang",touchedTargets],
          ["Gap/urutan ambigu",unpriceable],
        ].map(([label,value])=>(
          <div key={String(label)} className="rounded-xl border border-white/10 bg-white/[.025] p-4">
            <p className="text-xs text-slate-500">{String(label)}</p>
            <p className="mt-2 text-xl font-semibold text-slate-100">
              {Number(value).toLocaleString("id-ID")}
            </p>
          </div>
        ))}
      </div>
      {audit.qualifyingPlans === 0 ? (
        <p className="mt-4 text-sm leading-6 text-amber-200">
          Tidak ditemukan setup yang memenuhi seluruh syarat pada jendela riwayat yang diuji.
          Hasil nol bukan bukti strategi aman atau gagal.
        </p>
      ) : (
        <>
          <p className="mt-5 text-xs font-semibold text-slate-200">Distribusi status satu sesi berikutnya</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {order.filter(status=>audit.outcomes[status]>0).map(status=>(
              <div key={status} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">
                <span>{labels[status]}</span>
                <span className="font-semibold text-white">{audit.outcomes[status]}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th className="p-3">Sinyal → sesi diamati</th>
                  <th className="p-3">Arah</th>
                  <th className="p-3">Level entry/exit</th>
                  <th className="p-3">Status rentang EOD</th>
                </tr>
              </thead>
              <tbody>
                {audit.observations.map((item,i)=>(
                  <tr key={item.signalDate+"-"+item.decision+"-"+i} className="border-b border-white/5 text-slate-300">
                    <td className="p-3">{item.signalDate} → {item.followingSessionDate}</td>
                    <td className="p-3">{item.positionMeaning === "IDX_SELL_EXIT_ONLY"
                      ? "SELL / keluar saham" : item.decision}</td>
                    <td className="p-3">{price(item.entry,audit.market)}</td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-200">{labels[item.status]}</span>
                      <span className="mt-1 block leading-5 text-slate-500">{item.note}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {audit.observationsTruncated && (
              <p className="mt-2 text-xs text-slate-500">
                Hanya 12 setup terakhir ditampilkan; seluruh status di jendela dihitung pada total.
              </p>
            )}
          </div>
        </>
      )}
      <div className="mt-5 rounded-xl border border-amber-400/15 bg-amber-400/[.035] p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
          <ShieldAlert size={16}/> Batas evaluasi dan keamanan keputusan
        </p>
        {audit.limitations.map((text,i)=>(
          <p key={i} className="mt-2 text-xs leading-6 text-slate-400">{text}</p>
        ))}
        <p className="mt-3 text-xs font-semibold text-amber-200">
          Jangan menafsirkan jumlah TP tersentuh sebagai rasio keberhasilan.
          Validasi OHLC intraday, bid/ask, corporate action, biaya dan pembatasan makro tetap diperlukan.
        </p>
      </div>
    </section>
  );
}
