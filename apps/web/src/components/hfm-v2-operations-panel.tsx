"use client";

import { Activity, ChartNoAxesCombined, Clock3, ServerCog, ShieldAlert } from "lucide-react";
import type { HfmPaperStats, HfmResearchHealth, HfmProcessHealth } from "@/lib/hfm-v2-research";

const wita = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar", day: "2-digit", month: "short",
    hour: "2-digit", minute: "2-digit",
  }) + " WITA" : "Belum tersedia";
const rNumber = (v: number) => v.toLocaleString("id-ID", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
function statusText(data: HfmProcessHealth): string {
  if (data.status === "PROCESS_MATCH") return "Proses terdeteksi";
  if (data.status === "NOT_OBSERVED") return "Proses tidak terdeteksi";
  if (data.status === "UNVERIFIED") return "Ada indikasi proses";
  return "Status tidak tersedia";
}
function HealthCard({
  title, data, heartbeat,
}: {
  title: string;
  data: HfmProcessHealth;
  heartbeat?: HfmResearchHealth["collector"];
}) {
  return <div className="rounded-xl border border-white/10 bg-slate-950/20 p-4">
    <p className="text-xs font-semibold text-slate-200">{title}</p>
    <p className={"mt-2 text-sm font-semibold " +
      (data.status === "PROCESS_MATCH" ? "text-cyan-200" :
        data.status === "NOT_OBSERVED" ? "text-rose-200" : "text-amber-200")}>
      {statusText(data)}
    </p>
    <p className="mt-2 text-[11px] leading-5 text-slate-400">
      Catatan terakhir: {wita(data.lastRecordedAtUTC)}
    </p>
    {heartbeat && <p className="mt-1 text-[11px] leading-5 text-slate-400">
      Heartbeat: {wita(heartbeat.lastHeartbeatAtUTC)} · {heartbeat.heartbeatStatus ?? "Belum ada"}
      {heartbeat.heartbeatFresh ? " (segar)" : " (belum terkonfirmasi segar)"}
    </p>}
  </div>;
}

function GrossRCurve({ stats }: {stats: HfmPaperStats}) {
  if (!stats.recentClosed.length) {
    return <p className="rounded-lg border border-dashed border-white/10 p-5 text-xs text-slate-400">
      Kurva akan muncul setelah ada posisi simulasi yang ditutup.
    </p>;
  }
  const closes = stats.recentClosed;
  const first = closes[0];
  const values = [first.cumulativeGrossR - first.grossRBeforeFeesSwaps,
    ...closes.map(x => x.cumulativeGrossR)];
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const range = high - low || 1;
  const width = 690, height = 162;
  const x = (i: number) => 18 + i / (values.length - 1) * (width - 36);
  const y = (v: number) => 12 + (high - v) / range * (height - 28);
  const points = values.map((v,i) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ");
  return (
    <div className="rounded-xl border border-white/10 p-3">
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Akumulasi R gross paper · {Math.min(50, stats.closedPositions)} posisi terakhir</span>
        <span>{rNumber(stats.totalGrossR)}R</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="mt-2 h-44 w-full" role="img"
        aria-label="Kurva akumulasi R gross paper, hanya posisi simulasi yang ditutup">
        <line x1="18" x2={width-18} y1={y(0)} y2={y(0)}
          stroke="#64748b" strokeWidth="1" strokeDasharray="4 4"/>
        <polyline points={points} fill="none" stroke="#67e8f9"
          strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
        <text x="18" y="11" fontSize="10" fill="#94a3b8">Maks: {rNumber(high)}R</text>
        <text x="18" y={height-1} fontSize="10" fill="#94a3b8">Min: {rNumber(low)}R</text>
        {values.map((v,i) => i === 0 || i === values.length-1 ?
          <circle key={i} cx={x(i)} cy={y(v)} r="3" fill="#67e8f9" /> : null)}
      </svg>
    </div>
  );
}

/** Extra research-only diagnostics; no cloud fetch or trade execution. */
export function HfmV2OperationsPanel({
  health, stats,
}: {
  health?: HfmResearchHealth;
  stats?: HfmPaperStats;
}) {
  return <div className="space-y-4">
    <section className="rounded-xl border border-white/10 p-4 md:p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold text-white">
        <ServerCog size={17} className="text-cyan-200"/> Phase 3 · Monitor Health
      </h3>
      <p className="mt-2 text-xs leading-6 text-slate-400">
        Bridge: {health ? "merespons permintaan lokal" : "perlu pembaruan bridge untuk pemeriksaan proses"}.
        Pemeriksaan proses Windows tidak menjamin koneksi data MT5 sehat; catatan
        jurnal lama bukan bukti bahwa program masih berjalan.
      </p>
      {health ? <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <HealthCard title="Auto Forward Collector" data={health.collector}
          heartbeat={health.collector}/>
        <HealthCard title="Forward Signal Monitor" data={health.signal}/>
        <HealthCard title="Paper Trading Engine" data={health.paper}/>
      </div> : <p className="mt-3 text-xs text-amber-200">
        Informasi proses belum tersedia. Perbarui bridge Python ke versi Phase 3.
      </p>}
      {health && <p className="mt-3 text-xs text-slate-500">
        Pemeriksaan lokal berbasis nama proses dan keberadaan lock. Status
        &quot;Proses terdeteksi&quot; belum membuktikan proses berasal dari folder cohort ini.
      </p>}
    </section>

    <section className="rounded-xl border border-white/10 p-4 md:p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold text-white">
        <ChartNoAxesCombined size={17} className="text-cyan-200"/>
        Phase 3 · Paper Trading Analytics
      </h3>
      {!stats ? <p className="mt-3 text-xs text-slate-400">
        Statistik belum tersedia pada bridge ini. Perbarui file backend Phase 3.
      </p> : <>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            ["Posisi ditutup", String(stats.closedPositions)],
            ["Win rate paper", stats.winRatePct === null ? "—" : rNumber(stats.winRatePct) + "%"],
            ["Profit factor gross", stats.grossProfitFactor === null ? "—" : rNumber(stats.grossProfitFactor)],
            ["Total gross R", rNumber(stats.totalGrossR) + "R"],
            ["Max drawdown gross", rNumber(stats.maxDrawdownGrossR) + "R"],
          ].map(([label, value]) => <div key={label} className="rounded-lg border border-white/10 p-3">
            <p className="text-[11px] text-slate-400">{label}</p>
            <p className="mt-2 text-lg font-semibold text-white">{value}</p>
          </div>)}
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-400">
          <Activity size={14}/> {stats.wins} win · {stats.losses} loss · {stats.flat} impas
          · R rata-rata {stats.averageGrossR === null ? "—" : rNumber(stats.averageGrossR)}
        </p>
        {!stats.sampleSufficientForReview && <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-100">
          <ShieldAlert size={16} className="shrink-0"/>
          Sampel belum mencapai 30 posisi simulasi selesai. Statistik hanya
          deskriptif, tidak membuktikan bahwa strategi menguntungkan.
        </p>}
        <div className="mt-4"><GrossRCurve stats={stats}/></div>
        {!!stats.recentClosed.length && <div className="mt-4 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full min-w-[580px] text-left text-xs">
            <thead className="border-b border-white/10 text-slate-400">
              <tr><th className="p-3">Ditutup (WITA)</th><th className="p-3">Arah</th>
                <th className="p-3">Penyebab</th><th className="p-3">Hasil R gross</th>
                <th className="p-3">Kumulatif</th></tr>
            </thead>
            <tbody>{[...stats.recentClosed].reverse().slice(0,15).map((t,i) =>
              <tr key={i} className="border-b border-white/5 text-slate-300">
                <td className="p-3">{wita(t.closedAtUTC)}</td>
                <td className="p-3">{t.side}</td>
                <td className="p-3">{t.reason.replaceAll("_"," ")}</td>
                <td className="p-3">{rNumber(t.grossRBeforeFeesSwaps)}</td>
                <td className="p-3">{rNumber(t.cumulativeGrossR)}</td>
              </tr>)}</tbody>
          </table>
        </div>}
      </>}
      <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-amber-100">
        <Clock3 size={16} className="mt-1 shrink-0"/>
        Hasil paper hanya berasal dari kuotasi yang tersampel, sebelum komisi dan swap.
        Bukan bukti fill broker, profit sebenarnya, atau sinyal trading live.
      </p>
    </section>
  </div>;
}
