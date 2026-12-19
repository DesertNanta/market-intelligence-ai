"use client";

import { useEffect, useState } from "react";
import {
  Activity, ChevronDown, Clock3, Database, ShieldAlert,
  ShieldCheck, WifiOff,
} from "lucide-react";
import { HfmV2OperationsPanel } from "@/components/hfm-v2-operations-panel";
import { HfmSignalPaperLifecyclePanel } from "@/components/hfm-signal-paper-lifecycle-panel";
import { HfmPaperLivePositionPanel } from "@/components/hfm-paper-live-position-panel";
import { HfmPaperReliabilityPanel } from "@/components/hfm-paper-reliability-panel";
import { HfmPaperExitAuditPanel } from "@/components/hfm-paper-exit-audit-panel";
import {
  HFM_RESEARCH_LOCAL_URL, inspectHfmResearch,
  type HfmResearchView,
} from "@/lib/hfm-v2-research";

const CONSENT_KEY = "market-intelligence-hfm-mt5-bridge-readonly-v1";
const wita = (stamp: string | null | undefined) =>
  stamp ? new Date(stamp).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar", day: "2-digit", month: "short",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }) + " WITA" : "Belum tercatat";

function reasonText(reason: string) {
  const known: Record<string, string> = {
    NO_M15_PULLBACK_RECLAIM: "Menunggu konfirmasi reclaim M15",
    H1_REGIME_REJECTED: "Kondisi tren H1 belum memenuhi aturan",
    RSI14_REJECTED: "RSI M15 di luar aturan strategi",
    SPREAD_REJECTED: "Spread terlalu besar untuk penelitian",
    STALE_OR_INSUFFICIENT_H1: "Data H1 belum mencukupi atau tidak segar",
    QUOTE_NOT_LIVE_CLOCK_MISMATCH: "Waktu atau harga HFM belum valid",
    V2A_CANDIDATE_RESEARCH_ONLY: "Kandidat riset, bukan perintah trading",
  };
  return known[reason] ?? "Alasan keputusan: " + reason.replaceAll("_", " ");
}

function OverviewItem({ label, value, caption }: {
  label: string; value: string; caption: string;
}) {
  return <div className="rounded-xl border border-white/10 bg-slate-950/30 p-4">
    <p className="text-xs text-slate-400">{label}</p>
    <p className="mt-2 text-xl font-bold text-white">{value}</p>
    <p className="mt-1 text-xs leading-5 text-slate-400">{caption}</p>
  </div>;
}

/**
 * Presentation only. GETs are fixed loopback, with prior local consent.
 * The original SHA-validated research and safety data stay untouched.
 * Detailed developer QC is optional, never a wall of numbered phases.
 */
export function HfmV2ForwardResearchPanel() {
  const [enabled, setEnabled] = useState(false);
  const [data, setData] = useState<HfmResearchView | null>(null);
  const [error, setError] = useState("");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { if (localStorage.getItem(CONSENT_KEY) === "yes") setEnabled(true); }
      catch { /* Optional consent storage. */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let fetching = false;
    const poll = async () => {
      if (!alive || fetching || document.visibilityState !== "visible") return;
      fetching = true;
      try {
        const response = await fetch(HFM_RESEARCH_LOCAL_URL, {
          method: "GET", credentials: "omit", mode: "cors", cache: "no-store",
          signal: AbortSignal.timeout(4500),
        });
        if (!response.ok) throw Error(response.status === 422
          ? "Jurnal HFM belum siap atau gagal validasi."
          : "Bridge jurnal HFM tidak terhubung (HTTP " + response.status + ").");
        const next = inspectHfmResearch(await response.json());
        if (!next) throw Error("Identitas atau format jurnal HFM tidak valid.");
        if (alive) { setData(next); setError(""); setCheckedAt(new Date().toISOString()); }
      } catch (cause) {
        if (alive) {
          setData(null);
          setError(cause instanceof Error ? cause.message : "Jurnal HFM belum tersedia.");
        }
      } finally { fetching = false; }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 10000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
    };
  }, [enabled]);

  const connect = () => {
    try { localStorage.setItem(CONSENT_KEY, "yes"); } catch { /* optional */ }
    setEnabled(true);
  };

  const signal = data?.signal.lastDecision;
  const paper = data?.paper;
  const reliability = data?.reliability;
  const pending = reliability?.unprocessedCandidates ?? data?.lifecycle?.unprocessed;
  const needsCheck = reliability?.status === "ATTENTION" ||
    data?.health?.collector.heartbeatStatus === "ERROR" ||
    (data?.health && !data.health.collector.heartbeatFresh) ||
    data?.health?.signal.status === "NOT_OBSERVED";
  const unverified = reliability?.status === "UNVERIFIED" ||
    reliability === undefined || data?.health === undefined;
  const statusDescription = needsCheck
    ? "Ada kondisi yang perlu diperiksa pada proses/jurnal HFM. Buka rincian diagnostik."
    : unverified
      ? "Sebagian bukti proses belum terverifikasi. Koneksi harga dan status jurnal perlu diperiksa."
      : pending && paper?.openPosition
        ? pending + " kandidat menunggu selama posisi simulasi masih terbuka; bukan order baru."
        : "Belum ada tanda masalah dari bukti proses dan jurnal yang tersedia.";

  return <section className="work-card p-5 md:p-6"
    aria-label="Pemantauan Gold HFM dan simulasi riset">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-cyan-200">
          <Activity size={16}/> HFM · XAUUSDc · Riset lokal
        </p>
        <h2 className="mt-2 text-xl font-semibold text-white">
          Sinyal & Posisi Simulasi
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Sinyal terakhir, posisi paper, dan harga HFM dari laptop ini.
          Hanya pemantauan: tidak ada transaksi broker.
        </p>
      </div>
      <span className="work-tag text-amber-200">
        <ShieldAlert size={13}/> RISET · BUKAN SINYAL TRADING LIVE
      </span>
    </div>

    {!enabled ? <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 p-4">
      <p className="flex-1 text-sm text-slate-300">
        Jalankan HFM MT5 dan bridge lokal, lalu izinkan pembacaan riset pada komputer ini.
      </p>
      <button type="button" className="work-button" onClick={connect}>
        <Database size={16}/> Hubungkan data HFM
      </button>
    </div> : error ? <div role="alert"
      className="mt-5 rounded-xl border border-amber-400/25 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
        <WifiOff size={16}/> Data riset belum tersedia
      </p>
      <p className="mt-2 text-xs text-slate-300">{error}</p>
      <p className="mt-2 text-xs text-slate-400">
        Periksa bridge lokal port 8765. Jangan reset manifest, jurnal, atau freeze strategi.
      </p>
    </div> : !data ? <p className="mt-5 text-sm text-slate-400" role="status">
      Menghubungkan jurnal HFM...
    </p> : <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span className="work-tag"><ShieldCheck size={13}/> Jurnal terverifikasi</span>
        <span className="work-tag"><Clock3 size={13}/> Diperiksa: {wita(checkedAt)}</span>
        <span className="work-tag">Read-only · Lokal</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <OverviewItem label="Sinyal penelitian terbaru"
          value={signal?.direction ?? "BELUM ADA"}
          caption={signal ? reasonText(signal.reason) + " · " + wita(signal.observedAtUTC)
            : "Belum ada keputusan jurnal"}/>
        <OverviewItem label="Posisi simulasi"
          value={paper?.openPosition ? paper.openPosition.side + " · OPEN" : "TIDAK ADA"}
          caption={paper?.openPosition
            ? "Dibuka " + wita(paper.openPosition.openedAtUTC)
            : paper?.lastEvent?.event === "CLOSE"
              ? "Terakhir selesai " + wita(paper.lastEvent.atUTC)
              : "Belum ada paper OPEN aktif"}/>
        <OverviewItem label="Kandidat belum diproses"
          value={pending === undefined ? "—" : String(pending)}
          caption={reliability?.blockedByOpenPosition
            ? "Menunggu karena posisi sebelumnya masih OPEN"
            : pending ? "Belum ada event OPEN/SKIP untuk kandidat"
              : "Tidak ada kandidat tertunda"}/>
      </div>

      <div className={"flex items-start gap-2 rounded-xl border p-3 text-xs leading-6 " +
        (needsCheck ? "border-rose-400/30 text-rose-100" :
          unverified ? "border-amber-400/20 text-amber-100" :
            "border-cyan-400/15 text-slate-300")}>
        <ShieldAlert size={15} className="mt-1 shrink-0"/>
        <div>
          <strong>{needsCheck ? "Perlu pemeriksaan" :
            unverified ? "Bukti proses terbatas" : "Status penelitian"}</strong>
          <p>{statusDescription}</p>
        </div>
      </div>

      <HfmPaperLivePositionPanel paper={data.paper} paperProcess={data.health}/>

      <details className="group rounded-xl border border-white/10 p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-slate-200">
          <span>Riwayat & diagnostik lanjutan (opsional)</span>
          <ChevronDown size={17} className="transition-transform group-open:rotate-180"/>
        </summary>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Untuk pemeriksaan teknis, bukan informasi yang diperlukan saat memantau harga.
          Kecocokan nama proses saja belum membuktikan loop MT5 sehat.
        </p>
        <div className="mt-4 space-y-4">
          <HfmPaperReliabilityPanel reliability={data.reliability}/>
          <HfmV2OperationsPanel health={data.health} stats={data.paper.analytics}/>
          <HfmSignalPaperLifecyclePanel lifecycle={data.lifecycle}/>
          <HfmPaperExitAuditPanel exitAudit={data.exitAudit}/>
          <p className="text-xs leading-5 text-slate-500">
            Freeze: {wita(data.forward.freezeAtUTC)} · Forward M15: {data.forward.m15Bars}
            {" · "}Forward H1: {data.forward.h1Bars}
            {" · "}Total keputusan: {data.signal.total}
            {" ("}{data.signal.BUY} BUY, {data.signal.SELL} SELL, {data.signal.WAIT} WAIT{")"}
          </p>
        </div>
      </details>

      <p className="text-xs leading-5 text-amber-100">
        Posisi dan R hanyalah simulasi dari kuotasi tersampel, bukan keuntungan
        atau eksekusi order. Strategi masih NOT READY FOR LIVE.
      </p>
    </div>}
  </section>;
}
