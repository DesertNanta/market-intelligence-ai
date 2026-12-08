"use client";

import {useEffect, useMemo, useState} from "react";
import {Activity, Clock3, ShieldAlert} from "lucide-react";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";
import {
  scanHfmIntradayOpportunity,
  type IntradayCandidate,
} from "@/lib/hfm-intraday-opportunity";

const DAY_PREFIX = "market-intelligence-hfm-m5-observed-v1:";
const wita = (stamp: string) => new Date(stamp).toLocaleString("id-ID", {
  timeZone: "Asia/Makassar", day: "2-digit", month: "short",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
}) + " WITA";
const price = (v: number) => v.toLocaleString("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 3,
});
const dayWita = (stamp: Date) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Makassar",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(stamp);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
};
function storedCandidates(raw: string | null, day: string): IntradayCandidate[] {
  if (!raw) return [];
  try {
    const obj: unknown = JSON.parse(raw);
    if (!Array.isArray(obj)) return [];
    const seen = new Set<string>();
    return obj.filter((item): item is IntradayCandidate => {
      if (typeof item !== "object" || item === null) return false;
      const v = item as Partial<IntradayCandidate>;
      if (typeof v.id !== "string" || v.id.length > 140 || seen.has(v.id) ||
          (v.side !== "BUY" && v.side !== "SELL") ||
          !["M5_PULLBACK","M5_BREAKOUT","M5_CONTINUATION"].includes(String(v.pattern)) ||
          typeof v.observedAtUTC !== "string" ||
          !Number.isFinite(Date.parse(v.observedAtUTC)) ||
          dayWita(new Date(v.observedAtUTC)) !== day ||
          ![v.indicativeEntry,v.stopLoss,v.takeProfit,v.riskPrice,v.riskRewardGross,
            v.spreadAtObservation,v.rsiM5,v.atrM5].every(n =>
            typeof n === "number" && Number.isFinite(n)) ||
          (v.riskPrice ?? 0) <= 0 ||
          (v.riskRewardGross ?? 0) < 1.5) return false;
      seen.add(v.id);
      return true;
    }).slice(-60);
  } catch {
    return [];
  }
}
const patterns: Record<IntradayCandidate["pattern"],string> = {
  M5_PULLBACK: "Pullback EMA20 M5",
  M5_BREAKOUT: "Breakout M5",
  M5_CONTINUATION: "Kelanjutan tren M5",
};

export function HfmIntradayOpportunityPanel({
  snapshot, nowMs, enabled,
}: {
  snapshot: HfmMt5Snapshot | null;
  nowMs: number;
  enabled: boolean;
}) {
  const day = nowMs > 0 ? dayWita(new Date(nowMs)) : "";
  const [history, setHistory] = useState<IntradayCandidate[]>([]);
  const [hydratedDay, setHydratedDay] = useState("");
  const scan = useMemo(() => scanHfmIntradayOpportunity(
    enabled ? snapshot : null, new Date(nowMs > 0 ? nowMs : 0),
  ), [snapshot, enabled, nowMs]);
  const candidate = scan.candidate;
  const key = candidate?.id;
  useEffect(() => {
    if (!enabled || !day) return;
    let initial: IntradayCandidate[] = [];
    try { initial = storedCandidates(localStorage.getItem(DAY_PREFIX + day), day); }
    catch {/* Private browser mode: history remains in memory. */}
    // Subscribe-style scheduled update avoids an extra synchronous render
    // inside a React effect. The same candidates are never invented.
    const timer = window.setTimeout(() => {
      setHistory(initial);
      setHydratedDay(day);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [day, enabled]);
  useEffect(() => {
    if (!enabled || !day || day !== hydratedDay || !candidate ||
        dayWita(new Date(candidate.observedAtUTC)) !== day) return;
    const timer = window.setTimeout(() => {
      setHistory(previous => previous.some(row => row.id === candidate.id)
        ? previous : [...previous, candidate].slice(-60));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key, candidate, day, enabled, hydratedDay]);
  useEffect(() => {
    if (!enabled || !day || day !== hydratedDay) return;
    try { localStorage.setItem(DAY_PREFIX + day, JSON.stringify(history)); }
    catch {/* private browsing: session display remains usable */}
  }, [history, day, enabled, hydratedDay]);
  const visibleHistory = hydratedDay === day ? history : [];
  const freshness = candidate && nowMs <= Date.parse(candidate.expiresAtUTC);
  return <section className="rounded-xl border border-white/10 p-4 md:p-5"
    aria-label="Pemindai peluang intraday M5 independen">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-cyan-200">
          <Activity size={16}/> Pemindai Peluang Intraday M5
        </p>
        <h3 className="mt-2 text-base font-semibold text-white">
          Kandidat manual eksperimental · terpisah dari V2-A
        </h3>
      </div>
      <span className="work-tag text-amber-200">BELUM DIBACKTEST · BUKAN SINYAL LIVE TERVERIFIKASI</span>
    </div>
    <p className="mt-2 text-xs leading-6 text-slate-400">
      Setiap candle M5 yang selesai disaring menggunakan tren M15/H1,
      momentum, ATR, spread HFM, dan jarak entry terhadap kuotasi terkini.
      Mengamati sampai 10 kandidat per hari adalah sasaran pemantauan,
      <strong> bukan kuota transaksi dan bukan jaminan peluang valid.</strong>
    </p>
    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-[11px] text-slate-400">Kandidat teramati hari ini (WITA)</p>
        <p className="mt-2 text-xl font-semibold text-white">
          {visibleHistory.length}<span className="text-xs text-slate-400"> / sasaran 10</span>
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-[11px] text-slate-400">Status scanner sekarang</p>
        <p className={"mt-2 text-lg font-semibold " +
          (candidate && freshness ? "text-cyan-100" : "text-amber-100")}>
          {candidate && freshness ? candidate.side + " · KANDIDAT" : "WAIT"}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3 col-span-2 md:col-span-1">
        <p className="text-[11px] text-slate-400">Sumber dan pencatatan</p>
        <p className="mt-2 text-xs font-medium text-slate-200">
          HFM lokal · hanya saat dashboard aktif
        </p>
      </div>
    </div>
    {!enabled ? <p className="mt-4 text-xs text-slate-400">
      Hubungkan bridge MT5 read-only untuk mulai memantau kandidat.
    </p> : candidate && freshness ? (
      <div className="mt-4 rounded-xl border border-cyan-400/20 p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <strong className="text-sm text-cyan-100">
            {candidate.side} · {patterns[candidate.pattern]} · riset
          </strong>
          <span className="text-xs text-amber-100">
            Berlaku hanya hingga {wita(candidate.expiresAtUTC)}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Entry indikatif", price(candidate.indicativeEntry)],
            ["Stop asumsi", price(candidate.stopLoss)],
            ["Target asumsi", price(candidate.takeProfit)],
            ["Gross RR asumsi", candidate.riskRewardGross.toFixed(2) + " : 1"],
          ].map(([label, value]) =>
            <div key={label} className="rounded-lg border border-white/10 p-3">
              <p className="text-[11px] text-slate-400">{label}</p>
              <p className="mt-2 text-sm font-semibold text-white">{value}</p>
            </div>)}
        </div>
        <p className="mt-3 text-xs leading-6 text-slate-300">
          {candidate.notes.slice(0, 3).join(" ")}
          {" "}Spread teramati: {price(candidate.spreadAtObservation)};
          ATR M5: {price(candidate.atrM5)}; RSI M5: {candidate.rsiM5.toFixed(1)}.
        </p>
      </div>
    ) : <div className="mt-4 rounded-lg border border-amber-400/20 p-3 text-xs text-amber-100">
      WAIT · {scan.reason} Jangan memaksa entry hanya untuk memenuhi target harian.
    </div>}
    {visibleHistory.length > 0 && <details className="mt-4 rounded-lg border border-white/10 p-3">
      <summary className="cursor-pointer text-xs font-semibold text-slate-200">
        Riwayat kandidat yang benar-benar teramati hari ini ({visibleHistory.length})
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="min-w-[710px] w-full text-left text-xs">
          <thead className="text-slate-400">
            <tr><th className="p-2">Diamati</th><th className="p-2">Pola</th>
              <th className="p-2">Arah</th><th className="p-2">Entry</th>
              <th className="p-2">SL</th><th className="p-2">TP</th>
              <th className="p-2">Berlaku sampai</th></tr>
          </thead>
          <tbody>{[...visibleHistory].reverse().map(c =>
            <tr key={c.id} className="border-t border-white/10 text-slate-300">
              <td className="p-2">{wita(c.observedAtUTC)}</td>
              <td className="p-2">{patterns[c.pattern]}</td>
              <td className="p-2">{c.side}</td>
              <td className="p-2">{price(c.indicativeEntry)}</td>
              <td className="p-2">{price(c.stopLoss)}</td>
              <td className="p-2">{price(c.takeProfit)}</td>
              <td className="p-2">{nowMs > Date.parse(c.expiresAtUTC)
                ? "KEDALUWARSA" : wita(c.expiresAtUTC)}</td>
            </tr>)}</tbody>
        </table>
      </div>
    </details>}
    <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-amber-100">
      <ShieldAlert className="mt-1 shrink-0" size={15}/>
      Kuotasi bukan harga fill. Belum ada validasi expectancy, win rate,
      biaya, berita CPI/NFP/FOMC, atau performa forward mode baru ini.
      Tidak ada order broker dan tidak ada izin entry real otomatis.
      Riwayat disimpan hanya pada browser saat tab aktif.
    </p>
    <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
      <Clock3 size={12}/> Kandidat hanya diproses maksimal 120 detik setelah M5 close.
      Tab yang ditutup tidak mencatat sinyal yang terlewat.
    </p>
  </section>;
}
