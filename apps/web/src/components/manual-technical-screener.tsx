"use client";

import { useState, type ChangeEvent } from "react";
import {
  AlertTriangle, BarChart3, CheckCircle2, FileUp, FileWarning, Filter,
  Info, Layers3, RotateCcw, ShieldAlert,
} from "lucide-react";
import { calculateIndicators, parseMarketCsv } from "@/lib/market-csv";
import {
  evaluateTechnicalSnapshot, type TechnicalSnapshot, type TrendRegime,
} from "@/lib/manual-screener";

type ScannedFile = {
  id: string;
  name: string;
  label: string;
  scan: TechnicalSnapshot;
};
type FileError = { name: string; message: string };

const MAX_FILES = 8;
const MAX_BYTES = 3_000_000;
const labels: Record<TrendRegime, string> = {
  UP: "Tren naik (EMA)",
  DOWN: "Tren turun (EMA)",
  MIXED: "Campuran",
  INSUFFICIENT: "Data belum cukup",
};
const descriptions: Record<TrendRegime, string> = {
  UP: "Close > EMA20 > EMA50",
  DOWN: "Close < EMA20 < EMA50",
  MIXED: "Susunan EMA atau close tidak memenuhi syarat dua tren di atas",
  INSUFFICIENT: "Butuh setidaknya 50 candle valid",
};
const css: Record<TrendRegime, string> = {
  UP: "border-emerald-400/20 bg-emerald-400/10 text-emerald-200",
  DOWN: "border-rose-400/20 bg-rose-400/10 text-rose-200",
  MIXED: "border-amber-400/20 bg-amber-400/10 text-amber-100",
  INSUFFICIENT: "border-white/10 bg-white/[.04] text-slate-400",
};
const formatNumber = (value: number | null, decimals = 2) =>
  value === null ? "–" : value.toLocaleString("id-ID", { maximumFractionDigits: decimals });
const formatTime = (value: string) =>
  new Date(value).toLocaleString("id-ID", {
    timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  }) + " UTC";

function localLabel(name: string, order: number) {
  const candidate = name.replace(/\.csv$/i, "").toUpperCase().replace(/[^A-Z0-9._-]/g, "_");
  return candidate.slice(0, 32) || `FILE_${order}`;
}

export function ManualTechnicalScreener() {
  const [scanned, setScanned] = useState<ScannedFile[]>([]);
  const [failures, setFailures] = useState<FileError[]>([]);
  const [filter, setFilter] = useState<TrendRegime | "ALL">("ALL");
  const [busy, setBusy] = useState(false);

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!list.length) return;
    setScanned([]);
    setFailures([]);
    setFilter("ALL");

    if (list.length > MAX_FILES) {
      setFailures([{
        name: "Batas batch",
        message: `Pilih maksimum ${MAX_FILES} file per batch. Tidak ada file yang diproses.`,
      }]);
      return;
    }

    setBusy(true);
    const next: ScannedFile[] = [];
    const rejected: FileError[] = [];
    const seen = new Set<string>();
    try {
      for (const [index, file] of list.entries()) {
        if (file.size > MAX_BYTES) {
          rejected.push({ name: file.name, message: "File melebihi batas 3 MB." });
          continue;
        }
        if (!/\.csv$/i.test(file.name)) {
          rejected.push({ name: file.name, message: "Hanya file berekstensi .csv yang diterima." });
          continue;
        }
        const normalized = file.name.toUpperCase();
        if (seen.has(normalized)) {
          rejected.push({ name: file.name, message: "Nama file duplikat dalam satu batch." });
          continue;
        }
        seen.add(normalized);
        try {
          const candles = parseMarketCsv(await file.text());
          const indicators = calculateIndicators(candles);
          next.push({
            id: `${normalized}-${index}`,
            name: file.name,
            label: localLabel(file.name, index + 1),
            scan: evaluateTechnicalSnapshot(candles, indicators),
          });
        } catch (cause) {
          rejected.push({
            name: file.name,
            message: cause instanceof Error ? cause.message : "File gagal diproses.",
          });
        }
      }
      setScanned(next);
      setFailures(rejected);
    } finally {
      setBusy(false);
    }
  }

  const displayed = scanned.filter(({ scan }) => filter === "ALL" || scan.trend === filter);
  const numberOf = (trend: TrendRegime) =>
    scanned.filter(({ scan }) => scan.trend === trend).length;

  return (
    <div className="space-y-6">
      <section className="work-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-cyan-400/10 p-3 text-cyan-300"><FileUp size={21}/></span>
            <div>
              <h2 className="text-lg font-bold text-white">Screener beberapa file OHLCV</h2>
              <p className="mt-1 text-sm text-slate-400">Unggah CSV historis asli, satu file per instrumen/timeframe</p>
            </div>
          </div>
          <span className="work-tag">LOCAL ANALYSIS · NO LIVE FEED</span>
        </div>
        <div className="mt-6 grid items-end gap-4 md:grid-cols-[1fr_auto]">
          <label className="block">
            <span className="work-label">Pilih hingga {MAX_FILES} file CSV (maks. 3 MB per file)</span>
            <input
              type="file"
              multiple
              accept=".csv,text/csv"
              onChange={onFiles}
              disabled={busy}
              aria-label="Unggah beberapa file OHLCV untuk pemindaian"
              className="work-input file:mr-3 file:border-0 file:bg-transparent file:text-cyan-300"
            />
          </label>
          <button
            type="button"
            className="work-button-secondary"
            onClick={() => { setScanned([]); setFailures([]); setFilter("ALL"); }}
            disabled={busy || (!scanned.length && !failures.length)}
          ><RotateCcw size={15}/> Bersihkan hasil</button>
        </div>
        <p className="mt-4 text-xs leading-6 text-slate-400">
          Format header: <code className="text-cyan-300">Date,Open,High,Low,Close,Volume</code>.
          Minimal dua candle per file, 50 candle agar EMA50 dan klasifikasi tren tersedia.
          Nama instrumen diambil dari <strong>nama file</strong> sebagai label tidak terverifikasi;
          penyedia, mata uang, timeframe, dan keaslian harga tetap harus diperiksa sendiri.
        </p>
      </section>

      <div className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100">
        <ShieldAlert className="mt-0.5 shrink-0" size={18}/>
        Pemindaian ini adalah deskripsi matematis data CSV, bukan AI prediktif, probabilitas keberhasilan,
        rekomendasi beli/jual, atau evaluasi berita. File hanya diproses dalam browser dan tidak
        disimpan ke Supabase.
      </div>

      {busy && <p role="status" className="text-sm text-cyan-200">Memeriksa file CSV di browser…</p>}

      {failures.length > 0 && (
        <section className="work-card border-rose-400/20 p-5" role="alert">
          <h3 className="flex items-center gap-2 font-semibold text-rose-200"><FileWarning size={18}/> File yang ditolak ({failures.length})</h3>
          <div className="mt-3 space-y-2">
            {failures.map((item, index) => (
              <p key={index} className="break-words text-xs leading-6 text-slate-300">
                <strong>{item.name}:</strong> {item.message}
              </p>
            ))}
          </div>
        </section>
      )}

      {scanned.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              { label: "File valid", value: scanned.length, tone: "text-white" },
              { label: "Tren naik", value: numberOf("UP"), tone: "text-emerald-300" },
              { label: "Tren turun", value: numberOf("DOWN"), tone: "text-rose-300" },
              { label: "Campuran", value: numberOf("MIXED"), tone: "text-amber-200" },
              { label: "Data kurang", value: numberOf("INSUFFICIENT"), tone: "text-slate-300" },
            ].map((item) => (
              <div className="work-card p-4" key={item.label}>
                <p className="text-xs text-slate-400">{item.label}</p>
                <p className={`mt-3 text-3xl font-bold ${item.tone}`}>{item.value}</p>
              </div>
            ))}
          </div>

          <section className="work-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-5">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold"><Layers3 size={18} className="text-cyan-300"/> Perbandingan teknikal</h2>
                <p className="mt-1 text-xs text-slate-400">Perbandingan deskriptif; bukan ranking performa atau instruksi transaksi</p>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-400">
                <Filter size={15}/>
                <span>Filter</span>
                <select
                  className="work-input !w-auto !min-h-0"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value as TrendRegime | "ALL")}
                >
                  <option value="ALL">Semua tren</option>
                  <option value="UP">Tren naik</option>
                  <option value="DOWN">Tren turun</option>
                  <option value="MIXED">Campuran</option>
                  <option value="INSUFFICIENT">Data belum cukup</option>
                </select>
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="work-table">
                <thead><tr>
                  <th>Label file / waktu</th>
                  <th>Close terakhir</th>
                  <th>EMA20 / EMA50</th>
                  <th>RSI14</th>
                  <th>ATR14%</th>
                  <th>Kondisi EMA</th>
                </tr></thead>
                <tbody>
                  {displayed.map(({ id, name, label, scan }) => (
                    <tr key={id}>
                      <td>
                        <p className="max-w-[200px] break-words font-semibold text-white">{label}</p>
                        <p className="mt-1 text-[11px] text-slate-500">{scan.candleCount.toLocaleString("id-ID")} candle</p>
                        <p className="mt-1 text-[11px] text-slate-500">{formatTime(scan.lastCandleTime)}</p>
                        <p className="mt-1 max-w-[200px] break-all text-[10px] text-slate-600">{name}</p>
                      </td>
                      <td className="whitespace-nowrap">
                        <p className="font-bold text-slate-100">{formatNumber(scan.latestClose, 6)}</p>
                        <p className="mt-1 text-[11px] text-slate-500">{formatNumber(scan.changePercent)}% vs candle lalu</p>
                      </td>
                      <td className="whitespace-nowrap">
                        <p>{formatNumber(scan.ema20, 6)}</p>
                        <p className="mt-1 text-[11px] text-slate-500">{formatNumber(scan.ema50, 6)}</p>
                      </td>
                      <td>{formatNumber(scan.rsi14)}</td>
                      <td>{scan.atrPercent === null ? "–" : `${formatNumber(scan.atrPercent)}%`}</td>
                      <td>
                        <span className={`inline-block rounded-full border px-3 py-1 text-[11px] font-semibold ${css[scan.trend]}`}>{labels[scan.trend]}</span>
                        <p className="mt-2 max-w-[210px] text-[11px] leading-5 text-slate-500">{descriptions[scan.trend]}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {scan.momentum === "HIGH" ? "RSI ≥70" :
                            scan.momentum === "LOW" ? "RSI ≤30" :
                              scan.momentum === "MID" ? "RSI 30–70" : "RSI belum tersedia"}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {displayed.length === 0 && <p className="p-6 text-sm text-slate-400">Tidak ada file yang cocok dengan filter.</p>}
            </div>
          </section>

          <section className="work-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold"><BarChart3 size={18} className="text-cyan-300"/> Catatan kualitas data</h2>
            <p className="mt-2 text-xs leading-6 text-slate-400">Jeda besar dapat terjadi karena libur atau penutupan sesi; tidak otomatis berarti data hilang.</p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {scanned.map(({ id, label, scan }) => (
                <article key={id} className="rounded-xl border border-white/10 bg-white/[.02] p-4">
                  <h3 className="break-words text-sm font-semibold text-white">{label}</h3>
                  <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
                    {scan.gapCount ? <AlertTriangle size={14} className="text-amber-300"/> : <CheckCircle2 size={14} className="text-emerald-300"/>}
                    Interval median: {formatNumber(scan.expectedGapMinutes)} menit
                  </div>
                  <div className="mt-3 space-y-2">
                    {scan.observations.map((observation, index) => (
                      <p key={index} className="text-xs leading-6 text-slate-400">{observation}</p>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {!busy && scanned.length === 0 && failures.length === 0 && (
        <div className="work-card flex min-h-[250px] flex-col items-center justify-center p-7 text-center">
          <BarChart3 size={36} className="text-slate-600"/>
          <h3 className="mt-4 text-lg font-semibold">Belum ada file untuk dibandingkan</h3>
          <p className="mt-2 max-w-lg text-sm leading-6 text-slate-400">
            Mulai dengan memilih file OHLCV dari sumbermu. Sistem tidak akan menampilkan
            harga, tren, atau status indikator sebelum datanya tervalidasi.
          </p>
        </div>
      )}
      <p className="flex items-start gap-2 text-xs leading-5 text-slate-500"><Info size={14} className="mt-0.5 shrink-0"/>
        Perbandingan harga atau ATR antar instrumen dengan mata uang dan timeframe berbeda tidak bermakna sebagai peringkat. Periksa unit harga, timeframe, dan sesi masing-masing file.
      </p>
    </div>
  );
}
