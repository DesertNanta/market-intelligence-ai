"use client";

import {useEffect, useMemo, useState} from "react";
import {Activity, Clock3, ShieldAlert, Wifi, WifiOff} from "lucide-react";
import {
  INTRADAY_OBSERVER_URL, inspectIntradayBackground,
  type IntradayBackgroundSummary, type M5OutcomeStatus,
} from "@/lib/hfm-intraday-observer";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";
import {assessUsNewsGuard,type UsMacroCalendar} from "@/lib/us-macro-high-impact";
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
const outcomes: Record<M5OutcomeStatus,string> = {
  NOT_MONITORED:"Belum dipantau (data lama)",
  OBSERVING:"Sedang diamati",
  TP_OBSERVED:"Kuotasi TP teramati",
  SL_OBSERVED:"Kuotasi SL teramati",
  TIME_LIMIT:"Batas observasi 60 menit",
  DATA_GAP:"Data terputus · hasil tidak pasti",
};
const patterns: Record<IntradayCandidate["pattern"],string> = {
  M5_PULLBACK: "Pullback EMA20 M5",
  M5_BREAKOUT: "Breakout M5",
  M5_CONTINUATION: "Kelanjutan tren M5",
};

export function HfmIntradayOpportunityPanel({
  snapshot, nowMs, enabled, newsCalendar,
}: {
  snapshot: HfmMt5Snapshot | null;
  nowMs: number;
  enabled: boolean;
  newsCalendar: UsMacroCalendar | null;
}) {
  const day = nowMs > 0 ? dayWita(new Date(nowMs)) : "";
  const [history, setHistory] = useState<IntradayCandidate[]>([]);
  const [hydratedDay, setHydratedDay] = useState("");
  const [background, setBackground] = useState<IntradayBackgroundSummary|null>(null);
  const [backgroundFetchedAt, setBackgroundFetchedAt] = useState(0);
  const [backgroundIssue, setBackgroundIssue] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let working = false;
    const poll = async () => {
      if (!alive || working || document.visibilityState !== "visible") return;
      working = true;
      try {
        const response = await fetch(INTRADAY_OBSERVER_URL, {
          method:"GET",credentials:"omit",mode:"cors",cache:"no-store",
          headers:{Accept:"application/json"},signal:AbortSignal.timeout(4000),
        });
        if (!response.ok) throw Error("HTTP " + response.status);
        const result = inspectIntradayBackground(await response.json(),new Date());
        if (!result.data) throw Error(result.reason ?? "Observer lokal belum valid");
        if (alive) {
          setBackground(result.data);
          setBackgroundIssue(result.reason ?? "");
          setBackgroundFetchedAt(Date.now());
        }
      } catch {
        if (alive) {
          setBackground(null);
          setBackgroundIssue("Observer intraday background tidak terhubung; mode browser sementara.");
          setBackgroundFetchedAt(0);
        }
      } finally {working = false;}
    };
    void poll();
    const timer = window.setInterval(()=>{void poll();},10000);
    const resume = ()=>{if (document.visibilityState==="visible") void poll();};
    document.addEventListener("visibilitychange",resume);
    return ()=>{
      alive=false;window.clearInterval(timer);
      document.removeEventListener("visibilitychange",resume);
    };
  }, [enabled]);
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
  const localHistory = hydratedDay === day ? history : [];
  // The append-only observer wins while responding; browser mode is explicitly
  // labeled fallback and never mixed into the persistent journal counts.
  const fromBackground = enabled && !!background && background.dayWita === day &&
    backgroundFetchedAt > 0 && nowMs-backgroundFetchedAt < 35000;
  const visibleHistory = fromBackground ? background.history : localHistory;
  const observedToday = fromBackground ? background.candidatesToday : localHistory.length;
  const shownCandidate = fromBackground ? background.activeCandidate : candidate;
  const newsGuard=assessUsNewsGuard(newsCalendar,new Date(nowMs>0?nowMs:0));
  // Never present indicative broker entry/stop/target as a current plan
  // while a news blackout is active or official coverage is unverified.
  const planVisible=!!shownCandidate&&newsGuard.status==="NO_BLACKOUT_DETECTED";
  const freshness = !!shownCandidate && nowMs <= Date.parse(shownCandidate.expiresAtUTC) &&
    (!fromBackground || background.dataReady);
  const waitReason = fromBackground
    ? (!background.dataReady ? background.sourceReason :
       background.latestDecision?.reason ?? "Belum ada M5 close valid pada sesi ini.")
    : scan.reason;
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
          {observedToday}<span className="text-xs text-slate-400"> / sasaran 10</span>
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-[11px] text-slate-400">Status scanner sekarang</p>
        <p className={"mt-2 text-lg font-semibold " +
          (planVisible && freshness ? "text-cyan-100" : "text-amber-100")}>
          {planVisible && freshness ? shownCandidate.side + " · KANDIDAT" : "WAIT"}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3 col-span-2 md:col-span-1">
        <p className="text-[11px] text-slate-400">Sumber dan pencatatan</p>
        <p className="mt-2 text-xs font-medium text-slate-200">
          {fromBackground ? "HFM lokal · monitor 24 jam saat PC aktif" :
            "HFM lokal · hanya saat dashboard aktif"}
        </p>
      </div>
    </div>
    {enabled && <div className={"mt-3 rounded-lg border p-3 text-xs leading-6 " +
      (fromBackground ? "border-cyan-400/20 text-cyan-100" :
        "border-amber-400/20 text-amber-100")}>
      {fromBackground ? <><Wifi size={13} className="mr-2 inline"/>
        Observer background terhubung. M5 dievaluasi setiap sekitar 15 detik,
        termasuk saat tab ditutup, selama launcher, MT5 dan bridge masih berjalan.
        {background.checkedAtUTC && " Heartbeat: " + wita(background.checkedAtUTC)}.
      </> : <><WifiOff size={13} className="mr-2 inline"/>
        {backgroundIssue || "Belum terhubung ke observer background (port 8766)."}
        {" "}Riwayat fallback hanya yang diamati tab ini. Untuk merekam tanpa
        browser, perbarui dan jalankan ulang Auto Launcher dengan aman.
      </>}
    </div>}
    {fromBackground && <div className="mt-3 rounded-lg border border-white/10 p-3">
      <p className="text-xs font-semibold text-slate-200">Funnel pengamatan M5 hari ini</p>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-300">
        <span>Candle M5 teramati: {background.scannedM5Bars}</span>
        <span>Kandidat: {background.candidatesToday}</span>
        <span>WAIT: {background.waitsToday}</span>
        <span>Jurnal: SHA-256 tervalidasi</span>
      </div>
      {background.rejectionReasons.length>0 && <details className="mt-3">
        <summary className="cursor-pointer text-xs text-cyan-200">
          Mengapa kandidat banyak ditolak?
        </summary>
        <div className="mt-2 space-y-1">
          {background.rejectionReasons.slice(0,6).map(item =>
            <p key={item.reason} className="text-xs text-slate-400">
              {item.count}× {item.reason}
            </p>)}
        </div>
      </details>}
    </div>}
    {fromBackground && background.evidence && <div
      className="mt-3 rounded-lg border border-white/10 p-3"
      aria-label="Ringkasan bukti forward M5 kumulatif">
      <p className="text-xs font-semibold text-slate-100">
        Bukti forward M5 · seluruh hari sejak jurnal lokal mulai merekam
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        {[
          ["Candle M5 tercatat",background.evidence.scannedM5Bars],
          ["Kandidat tercatat",background.evidence.candidates],
          ["TP teramati (quote)",background.evidence.counts.TP_OBSERVED],
          ["SL teramati (quote)",background.evidence.counts.SL_OBSERVED],
          ["Tidak pasti / data gap",background.evidence.counts.DATA_GAP],
          ["Belum terpantau historis",background.evidence.counts.NOT_MONITORED],
        ].map(([label,value])=>
          <div key={label} className="rounded-md border border-white/10 p-2">
            <p className="text-slate-400">{label}</p>
            <p className="mt-1 text-base font-semibold text-white">{value}</p>
          </div>)}
      </div>
      <p className="mt-2 text-xs leading-5 text-amber-100">
        Status: BELUM SIAP UNTUK LIVE. Masih observasi:{" "}
        {background.evidence.counts.OBSERVING}; batas 60 menit:{" "}
        {background.evidence.counts.TIME_LIMIT}; keputusan WAIT:{" "}
        {background.evidence.waits}. Data hanya dari periode PC/observer aktif.
        TP/SL teramati berarti kuotasi tersampel menyentuh level,
        bukan order terisi, win rate, PnL, atau backtest independen.
      </p>
    </div>}
    {fromBackground && background.outcomes && <details
      className="mt-3 rounded-xl border border-white/10 p-3">
      <summary className="cursor-pointer text-xs font-semibold text-slate-100">
        Audit prospektif pergerakan Bid/Ask setelah kandidat M5
      </summary>
      <p className="mt-2 text-xs leading-6 text-slate-400">
        Bukti berasal dari sampel harga HFM kira-kira setiap 15 detik,
        dengan batas pengamatan 60 menit dan toleransi jeda 45 detik.
        Label TP/SL hanya berarti kuotasi tersampel menyentuh level;
        tidak membuktikan order terjadi, urutan semua pergerakan harga,
        atau PnL. Kandidat sebelum fitur dipasang bertanda belum dipantau.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3">
        {([
          "NOT_MONITORED","OBSERVING","TP_OBSERVED",
          "SL_OBSERVED","TIME_LIMIT","DATA_GAP",
        ] as M5OutcomeStatus[]).map(key=>
          <div key={key} className="rounded-lg border border-white/10 p-2">
            <p className="text-[11px] text-slate-400">{outcomes[key]}</p>
            <p className="mt-1 text-lg font-semibold text-white">
              {background.outcomes!.counts[key]}
            </p>
          </div>)}
      </div>
      {background.outcomes.results.length>0&&<div className="mt-3 overflow-x-auto">
        <table className="min-w-[660px] w-full text-left text-xs">
          <thead className="text-slate-400">
            <tr><th className="p-2">Kandidat WITA</th>
              <th className="p-2">Arah</th>
              <th className="p-2">Hasil observasi</th>
              <th className="p-2">Mark gross R*</th>
              <th className="p-2">Terakhir diamati</th></tr>
          </thead>
          <tbody>{[...background.outcomes.results].reverse().map(x=>
            <tr key={x.id} className="border-t border-white/10 text-slate-300">
              <td className="p-2">{wita(x.observedAtUTC)}</td>
              <td className="p-2">{x.side}</td>
              <td className="p-2">{outcomes[x.status]}</td>
              <td className="p-2">
                {x.grossQuoteR===null?"—":x.grossQuoteR.toFixed(3)+"R"}
              </td>
              <td className="p-2">{x.atUTC?wita(x.atUTC):"Tidak ada rekaman"}</td>
            </tr>)}</tbody>
        </table>
      </div>}
      <p className="mt-2 text-[11px] leading-5 text-amber-100">
        *Gross R dihitung dari referensi entry indikatif dan Bid/Ask
        yang tersampel. Tidak memasukkan biaya, slippage, keterlambatan,
        requote, fill broker, atau lintasan harga antara sampel.
        Jangan gunakan sebagai win rate atau bukti profitable.
      </p>
    </details>}
    {fromBackground && !background.outcomes &&
      <p className="mt-3 text-xs text-slate-400">
        Audit quote-side 60 menit belum aktif pada proses observer ini.
        Memerlukan pembaruan kode dan restart launcher yang aman.
      </p>}
    <div className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[.025] p-3 text-xs leading-6 text-amber-100">
      NEWS GATE: {newsGuard.status==="BLACKOUT"
        ?"BLACKOUT · JANGAN ENTRY":newsGuard.status==="CALENDAR_UNVERIFIED"
        ?"BELUM TERVERIFIKASI · JANGAN ENTRY BERDASARKAN NEWS"
        :"Tidak ada blackout terdeteksi dalam cakupan resmi terbatas; BUKAN izin entry live"}.
      {" "}{newsGuard.reason}
    </div>
    {!enabled ? <p className="mt-4 text-xs text-slate-400">
      Hubungkan bridge MT5 read-only untuk mulai memantau kandidat.
    </p> : planVisible && freshness ? (
      <div className="mt-4 rounded-xl border border-cyan-400/20 p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <strong className="text-sm text-cyan-100">
            {shownCandidate.side} · {patterns[shownCandidate.pattern]} · riset
          </strong>
          <span className="text-xs text-amber-100">
            Berlaku hanya hingga {wita(shownCandidate.expiresAtUTC)}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Entry indikatif", price(shownCandidate.indicativeEntry)],
            ["Stop asumsi", price(shownCandidate.stopLoss)],
            ["Target asumsi", price(shownCandidate.takeProfit)],
            ["Gross RR asumsi", shownCandidate.riskRewardGross.toFixed(2) + " : 1"],
          ].map(([label, value]) =>
            <div key={label} className="rounded-lg border border-white/10 p-3">
              <p className="text-[11px] text-slate-400">{label}</p>
              <p className="mt-2 text-sm font-semibold text-white">{value}</p>
            </div>)}
        </div>
        <p className="mt-3 text-xs leading-6 text-slate-300">
          {shownCandidate.notes.slice(0, 3).join(" ")}
          {" "}Spread teramati: {price(shownCandidate.spreadAtObservation)};
          ATR M5: {price(shownCandidate.atrM5)}; RSI M5: {shownCandidate.rsiM5.toFixed(1)}.
        </p>
      </div>
    ) : <div className="mt-4 rounded-lg border border-amber-400/20 p-3 text-xs text-amber-100">
      WAIT · {newsGuard.status==="NO_BLACKOUT_DETECTED" ?waitReason:
        "News gate menahan tampilan level entry; status kalender "+newsGuard.status+
        ". "+newsGuard.reason} Jangan memaksa entry hanya untuk memenuhi target harian.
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
      {fromBackground
        ? " Riwayat dicatat append-only di komputer ini; tetap memerlukan MT5 dan launcher."
        : " Riwayat hanya tersimpan di browser yang sedang aktif."}
    </p>
    <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
      <Clock3 size={12}/> Kandidat hanya diproses maksimal 120 detik setelah M5 close.
      {fromBackground
        ? "Observer tetap mencatat candle selama proses lokal menyala; periode offline tidak di-backfill sebagai sinyal."
        : "Tanpa observer background, tab yang ditutup tidak mencatat sinyal yang terlewat."}
    </p>
  </section>;
}
