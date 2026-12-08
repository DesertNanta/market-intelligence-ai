"use client";

import { useEffect, useState } from "react";
import { Activity, Clock3, ShieldAlert, WifiOff } from "lucide-react";
import {
  HFM_MT5_LOCAL_URL, inspectHfmMt5Snapshot,
  type HfmMt5Snapshot,
} from "@/lib/hfm-mt5-bridge";
import {
  assessPaperPosition,
} from "@/lib/hfm-paper-mark-monitor";
import type { HfmResearchView } from "@/lib/hfm-v2-research";

const quoteFmt = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 3,
  });
const signed = (value: number, digits = 3) =>
  (value > 0 ? "+" : "") + value.toFixed(digits);

const wita = (stamp: string | null | undefined) =>
  stamp ? new Date(stamp).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar", day: "2-digit", month: "short",
    year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }) + " WITA" : "Belum tercatat";

function timeRemaining(seconds: number | null) {
  if (seconds === null) return "Belum tersedia";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds % 3600 / 60);
  const s = seconds % 60;
  return [h, m, s].map(n => String(n).padStart(2, "0")).join(":");
}

function Figure({ label, value, note }: {
  label: string; value: string; note?: string;
}) {
  return <div className="rounded-xl border border-white/10 bg-slate-950/30 p-3">
    <p className="text-[11px] text-slate-400">{label}</p>
    <p className="mt-2 text-lg font-semibold text-white">{value}</p>
    {note && <p className="mt-1 text-[11px] text-slate-500">{note}</p>}
  </div>;
}

/** Polled exclusively from existing loopback /v1/snapshot (GET).
 * Journal /v1/research is provided by the parent; no broker actions or writes.
 * Parent consent is required before this component ever mounts.
 */
export function HfmPaperLivePositionPanel({
  paper, paperProcess,
}: {
  paper: HfmResearchView["paper"];
  paperProcess?: HfmResearchView["health"];
}) {
  const [snapshot, setSnapshot] = useState<HfmMt5Snapshot | null>(null);
  const [fetchError, setFetchError] = useState("");
  const [clock, setClock] = useState(0);
  const position = paper.openPosition;
  const tradeId = position?.tradeId ?? null;

  useEffect(() => {
    const tick = () => setClock(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!tradeId) return;
    let active = true;
    let fetching = false;
    const poll = async () => {
      if (!active || fetching || document.visibilityState !== "visible") return;
      fetching = true;
      try {
        const response = await fetch(HFM_MT5_LOCAL_URL, {
          method: "GET", credentials: "omit", mode: "cors",
          cache: "no-store", headers: {Accept: "application/json"},
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw Error("HTTP " + response.status);
        const assessment = inspectHfmMt5Snapshot(await response.json(), new Date());
        if (!assessment.snapshot) throw Error("Identitas snapshot lokal tidak valid.");
        if (active) {
          setSnapshot(assessment.snapshot);
          setFetchError("");
        }
      } catch (cause) {
        if (active) {
          setSnapshot(null);
          setFetchError(cause instanceof Error ? cause.message : "Snapshot tidak tersedia");
        }
      } finally { fetching = false; }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 5000);
    const visible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    return () => {
      active = false; window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", visible);
    };
  }, [tradeId]);

  const monitor = assessPaperPosition(position, snapshot, new Date(clock));
  const observed = monitor.status === "OBSERVED";
  const sideText = position?.side ?? "NONE";
  return <section className="rounded-xl border border-white/10 p-4 md:p-5"
    aria-label="Phase 4.2 live HFM hypothetical paper position monitor">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-cyan-200">
          <Activity size={15}/> Phase 4.2 · Paper Position Monitor
        </p>
        <h3 className="mt-2 text-lg font-bold text-white">
          XAUUSDc · {position ? sideText + " PAPER OPEN" : "Tidak ada posisi paper terbuka"}
        </h3>
      </div>
      <span className={"work-tag " + (observed ? "text-cyan-200" : "text-amber-200")}>
        {observed ? "HFM QUOTE LIVE · READ ONLY" :
          position ? "WAIT · KUOTASI BELUM VALID" : "NO OPEN PAPER"}
      </span>
    </div>

    {!position ? (
      <div className="mt-4 rounded-lg border border-white/10 p-4 text-sm text-slate-300">
        {paper.lastEvent?.event === "CLOSE" ? <>
          Posisi paper terakhir sudah CLOSED pada {wita(paper.lastEvent.atUTC)}.
          Hasil paper gross tercatat: {" "}
          <strong>{paper.lastEvent.grossRBeforeFeesSwaps?.toFixed(3) ?? "—"}R</strong>.
          Lihat tabel Paper Trading Analytics untuk riwayatnya.
        </> : "Belum ada posisi paper aktif. Menunggu kandidat prospektif baru yang memenuhi aturan V2-A."}
      </div>
    ) : <>
      <p className="mt-3 text-xs leading-6 text-slate-400">
        Paper dibuka: {wita(position.openedAtUTC)}.
        Status OPEN berasal dari jurnal terverifikasi. Harga hanya estimasi
        observasi dari bridge lokal, bukan broker fill atau order sungguhan.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Entry paper (asumsi)" value={quoteFmt(position.entryReference)}/>
        <Figure label="Stop simulasi" value={quoteFmt(position.stop)}/>
        <Figure label="Target simulasi" value={quoteFmt(position.target)}/>
        <Figure label="Floating mark-to-quote" value={observed && monitor.floatingMarkR !== null
          ? signed(monitor.floatingMarkR) + "R" : "—"} note="R perkiraan, belum slippage exit/biaya"/>
      </div>
      {observed ? <>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure label="Bid HFM" value={quoteFmt(monitor.bid!)}/>
          <Figure label="Ask HFM" value={quoteFmt(monitor.ask!)}/>
          <Figure label={"Harga observasi (" + monitor.quoteSide + ")"}
            value={quoteFmt(monitor.quotePrice!)}/>
          <Figure label="Spread / usia tick" value={quoteFmt(monitor.spread!) + " / " +
            monitor.tickAgeSeconds!.toFixed(1) + " dtk"}/>
        </div>
        <div className="mt-4 rounded-xl border border-white/10 p-3">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-300">
            <span>Jarak ke stop: {signed(monitor.distanceToStopPrice!, 2)} USD harga</span>
            <span>Jarak ke target: {signed(monitor.distanceToTargetPrice!, 2)} USD harga</span>
          </div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-700/70"
            role="progressbar" aria-label="Posisi harga teramati di antara SL dan TP"
            aria-valuenow={Math.round(monitor.progressPct!)}
            aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-cyan-500/80"
              style={{width: monitor.progressPct!.toFixed(2) + "%"}}/>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Posisi observasi harga terhadap SL–TP, bukan peluang TP tercapai.
            Tick terakhir: {wita(monitor.tickAtUTC)}.
          </p>
        </div>
        {monitor.priceLevelCrossed && <p role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/30 p-3 text-xs text-amber-100">
          <ShieldAlert size={16} className="shrink-0"/>
          Harga observasi sudah melintasi SL atau TP, tetapi jurnal masih OPEN.
          Periksa Paper Engine; panel ini tidak melakukan penutupan.
        </p>}
      </> : <p role="status"
        className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/30 p-3 text-xs text-amber-100">
        <WifiOff size={16} className="shrink-0"/>
        {fetchError ? "Gagal membaca bridge HFM: " + fetchError : monitor.reason}
        {" "}Floating R tidak dihitung dari tick yang tidak valid.
      </p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-4">
        <div>
          <p className="flex items-center gap-2 text-xs text-slate-400">
            <Clock3 size={15}/> Batas waktu paper berdasarkan OPEN yang tercatat
          </p>
          <p className="mt-2 text-xl font-bold text-white">
            {monitor.timeoutAtUTC ? timeRemaining(monitor.secondsUntilTimeout) : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {monitor.timeoutAtUTC ? wita(monitor.timeoutAtUTC) :
              "Perlu bridge Phase 4.2 untuk membaca deadline asli dari jurnal."}
          </p>
        </div>
        <p className="max-w-sm text-xs leading-5 text-slate-400">
          {monitor.deadlineExceeded
            ? "Batas waktu telah terlewati, tetapi jurnal masih OPEN. Periksa Paper Engine dan kuotasi segar."
            : "Hitung mundur bukan perintah close; keputusan CLOSE tetap hanya dibuat oleh simulator lokal."}
        </p>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Paper Engine: {paperProcess?.paper.status ?? "belum diperiksa"}.
        Mark-to-quote R tidak memasukkan slippage keluaran yang diasumsikan,
        komisi, swap, gap atau perubahan quote di antara pengamatan.
        Refresh jurnal sekitar 10 detik; refresh quote sekitar 5 detik.
        Saat tab tidak aktif, tampilan floating hanya diperbarui kembali
        setelah validasi kuotasi baru.
      </p>
    </>}
    <p className="mt-4 text-xs font-semibold text-amber-100">
      NOT READY FOR LIVE · simulasi lokal saja · tidak ada order broker.
    </p>
  </section>;
}
