"use client";

import { useEffect, useState } from "react";
import {
  Activity, Clock3, Database, FlaskConical, RefreshCw,
  ShieldAlert, ShieldCheck, WifiOff,
} from "lucide-react";
import { HfmV2OperationsPanel } from "@/components/hfm-v2-operations-panel";
import { HfmSignalPaperLifecyclePanel } from "@/components/hfm-signal-paper-lifecycle-panel";
import { HfmPaperLivePositionPanel } from "@/components/hfm-paper-live-position-panel";
import { HfmPaperReliabilityPanel } from "@/components/hfm-paper-reliability-panel";
import {
  HFM_RESEARCH_LOCAL_URL, inspectHfmResearch,
  type HfmResearchView,
} from "@/lib/hfm-v2-research";

const CONSENT_KEY = "market-intelligence-hfm-mt5-bridge-readonly-v1";
const wita = (stamp: string | null | undefined) =>
  stamp ? new Date(stamp).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar", day: "2-digit", month: "short",
    year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }) + " WITA" : "Belum tercatat";
const price = (n: number) => n.toLocaleString("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 4,
});
function reasonText(reason: string) {
  const known: Record<string,string> = {
    NO_M15_PULLBACK_RECLAIM: "Belum ada reclaim EMA20 sesuai pola M15 V2-A",
    H1_REGIME_REJECTED: "Tren H1 belum memenuhi aturan V2-A",
    RSI14_REJECTED: "RSI14 di luar rentang aturan V2-A",
    SPREAD_REJECTED: "Spread melebihi batas ATR penelitian",
    STALE_OR_INSUFFICIENT_H1: "Histori H1 belum cukup atau terlalu lama",
    QUOTE_NOT_LIVE_CLOCK_MISMATCH: "Timestamp kuotasi HFM tidak cocok",
    V2A_CANDIDATE_RESEARCH_ONLY: "Kandidat teknik V2-A — riset, bukan order",
  };
  return known[reason] || reason.replaceAll("_", " ");
}

function Stat({ label, value, note }: {label: string; value: string; note: string}) {
  return <div className="rounded-xl border border-white/10 bg-slate-950/30 p-4">
    <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">{label}</p>
    <p className="mt-2 text-2xl font-bold tracking-tight text-white">{value}</p>
    <p className="mt-1 text-xs text-slate-400">{note}</p>
  </div>;
}

/**
 * Purely client-to-loopback endpoint; never sent to Next.js/Vercel or Supabase.
 * No claim that signal/paper monitor is running from old journal records.
 */
export function HfmV2ForwardResearchPanel() {
  const [enabled, setEnabled] = useState(false);
  const [data, setData] = useState<HfmResearchView | null>(null);
  const [error, setError] = useState("");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { if (localStorage.getItem(CONSENT_KEY) === "yes") setEnabled(true); }
      catch { /* Private browsing may block localStorage. */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let fetching = false;
    const poll = async () => {
      if (!live || fetching || document.visibilityState !== "visible") return;
      fetching = true;
      try {
        const response = await fetch(HFM_RESEARCH_LOCAL_URL, {
          method: "GET", mode: "cors", credentials: "omit", cache: "no-store",
          signal: AbortSignal.timeout(4500),
        });
        if (!response.ok) throw Error(response.status === 422
          ? "Jurnal lokal gagal validasi atau belum siap. Periksa log bridge."
          : "Bridge jurnal HFM tidak terhubung (HTTP " + response.status + ").");
        const result = inspectHfmResearch(await response.json());
        if (!result) throw Error("Format atau identitas jurnal XAUUSDc tidak valid.");
        if (live) {
          setData(result); setError(""); setCheckedAt(new Date().toISOString());
        }
      } catch (cause) {
        if (live) {
          setData(null);
          setError(cause instanceof Error ? cause.message : "Jurnal lokal belum tersedia.");
        }
      } finally { fetching = false; }
    };
    void poll();
    const interval = window.setInterval(() => { void poll(); }, 10000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    return () => {
      live = false; window.clearInterval(interval);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
    };
  }, [enabled]);

  const consent = () => {
    try { localStorage.setItem(CONSENT_KEY, "yes"); } catch { /* optional */ }
    setEnabled(true);
  };

  const lastDecision = data?.signal.lastDecision;
  const position = data?.paper.openPosition;
  const paperEvent = data?.paper.lastEvent;

  return (
    <section className="work-card p-5 md:p-6" aria-label="HFM V2-A forward and paper research">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-[.18em] text-cyan-200">
            <FlaskConical size={16}/> XAUUSDc · FROZEN V2-A RESEARCH
          </div>
          <h2 className="mt-2 text-xl font-bold text-white">Forward Signal & Paper Trading</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Membaca ringkasan jurnal M15/H1, keputusan sinyal dan posisi paper dari
            file di laptop Anda melalui bridge lokal. Tidak mengubah jurnal atau
            mengirim data ini ke Vercel/Supabase.
          </p>
        </div>
        <span className="work-tag text-amber-200"><ShieldAlert size={13}/> NOT READY FOR LIVE</span>
      </div>

      {!enabled ? (
        <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-white/10 p-4">
          <p className="flex-1 text-sm text-slate-300">
            Buka HFM MT5 dan <code>JALANKAN_BRIDGE_HFM.bat</code> di PC ini,
            lalu izinkan pembacaan jurnal riset secara lokal.
          </p>
          <button className="work-button" type="button" onClick={consent}>
            <Database size={16}/> Hubungkan jurnal HFM
          </button>
        </div>
      ) : error ? (
        <div className="mt-5 rounded-xl border border-amber-400/30 p-4" role="alert">
          <p className="flex items-center gap-2 font-semibold text-amber-200">
            <WifiOff size={16}/> Jurnal belum dapat dibaca
          </p>
          <p className="mt-2 text-sm text-slate-300">{error}</p>
          <p className="mt-2 text-xs leading-6 text-slate-400">
            Periksa bridge versi terbaru di port 8765, file manifest lokal,
            dan izin akses jaringan lokal browser. Jangan hapus atau reset freeze.
          </p>
        </div>
      ) : !data ? (
        <div className="mt-5 flex items-center gap-2 text-sm text-slate-400" role="status">
          <RefreshCw size={16} className="animate-spin"/> Memeriksa jurnal lokal...
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="work-tag"><ShieldCheck size={13}/> SHA journal valid</span>
            <span className="work-tag"><Database size={13}/> LOCAL JSONL · READ ONLY</span>
            <span className="work-tag"><Clock3 size={13}/> Dicek: {wita(checkedAt)}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Forward M15" value={String(data.forward.m15Bars)} note="Candle tertutup tercatat"/>
            <Stat label="Forward H1" value={String(data.forward.h1Bars)} note="Candle tertutup tercatat"/>
            <Stat label="Keputusan riset" value={String(data.signal.total)}
              note={data.signal.BUY + " BUY · " + data.signal.SELL + " SELL · " + data.signal.WAIT + " WAIT"}/>
            <Stat label="Posisi paper" value={position ? "OPEN" : "NONE"}
              note={data.paper.opens + " open · " + data.paper.closes + " close · " + data.paper.skipped + " skipped"}/>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <article className="rounded-xl border border-white/10 p-4">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-cyan-200">
                <Activity size={15}/> Keputusan forward terakhir
              </p>
              <p className={"mt-3 text-3xl font-bold " +
                (lastDecision?.direction === "BUY" ? "text-emerald-300" :
                  lastDecision?.direction === "SELL" ? "text-rose-300" : "text-amber-200")}>
                {lastDecision?.direction ?? "BELUM ADA"}
              </p>
              <p className="mt-2 text-sm text-slate-300">
                {lastDecision ? reasonText(lastDecision.reason) :
                  "Keputusan pertama belum tercatat pada jurnal sinyal."}
              </p>
              <p className="mt-3 text-xs leading-5 text-slate-400">
                Candle: {wita(lastDecision?.candleClosedAtUTC)}
              </p>
              <p className="text-xs leading-5 text-slate-400">
                Diamati: {wita(lastDecision?.observedAtUTC)}
              </p>
            </article>
            <article className="rounded-xl border border-white/10 p-4">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-cyan-200">
                <FlaskConical size={15}/> Posisi simulasi terbaru
              </p>
              <p className="mt-3 text-2xl font-bold text-white">
                {position ? position.side + " · SIMULATED" : "Tidak ada posisi"}
              </p>
              {position ? (
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-slate-300">
                  <div>Entry asumsi <strong className="block text-white">{price(position.entryReference)}</strong></div>
                  <div>SL simulasi <strong className="block text-rose-200">{price(position.stop)}</strong></div>
                  <div>TP simulasi <strong className="block text-cyan-200">{price(position.target)}</strong></div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-400">Menunggu kandidat baru setelah paper monitor dimulai.</p>
              )}
              <p className="mt-3 text-xs text-slate-400">
                Event: {paperEvent?.event ?? "BELUM ADA"} · {wita(paperEvent?.atUTC)}
              </p>
              {paperEvent?.event === "CLOSE" && typeof paperEvent.grossRBeforeFeesSwaps === "number" &&
                <p className="mt-2 text-xs text-slate-300">
                  Hasil paper terakhir: {paperEvent.grossRBeforeFeesSwaps.toFixed(3)}R
                  {" "}gross (belum termasuk komisi/swap)
                </p>}
            </article>
          </div>
          <HfmPaperLivePositionPanel paper={data.paper} paperProcess={data.health}/>
          <HfmPaperReliabilityPanel reliability={data.reliability}/>
          <HfmV2OperationsPanel health={data.health} stats={data.paper.analytics}/>
          <HfmSignalPaperLifecyclePanel lifecycle={data.lifecycle}/>
          <div className="rounded-xl border border-white/10 bg-white/[.025] p-4 text-xs leading-6 text-slate-400">
            <p>Freeze V2-A: {wita(data.forward.freezeAtUTC)} · Monitor sinyal mulai: {wita(data.signal.startedAtUTC)}</p>
            <p>Paper mulai: {wita(data.paper.startedAtUTC)} · Data forward terakhir dikumpulkan: {wita(data.forward.lastCapturedAtUTC)}</p>
            <p className="mt-2 text-amber-100">
              <strong>Status penting:</strong> file jurnal tidak membuktikan bahwa monitor
              sedang berjalan sekarang. BUY/SELL adalah label penelitian, bukan
              sinyal entry tervalidasi. Paper trading menggunakan kuotasi tersampel,
              tidak mewakili eksekusi order atau laba rugi broker sebenarnya.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
