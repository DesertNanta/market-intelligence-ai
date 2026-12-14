"use client";

import { useState } from "react";
import { analyzeCoreCpi } from "@/lib/news-scenario";

function parseOptional(raw: string): number | null {
  if (!raw.trim()) return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

export function NewsScenarioLab() {
  const [previous, setPrevious] = useState("");
  const [forecast, setForecast] = useState("");
  const [actual, setActual] = useState("");
  const [ppiPrevious, setPpiPrevious] = useState("");
  const [ppiLatest, setPpiLatest] = useState("");
  const [corePcePrevious, setCorePcePrevious] = useState("");
  const [corePceLatest, setCorePceLatest] = useState("");
  const [priceConfirmed, setPriceConfirmed] = useState(false);
  const [spreadChecked, setSpreadChecked] = useState(false);
  const [releaseAt, setReleaseAt] = useState("");
  const [source, setSource] = useState("");
  const input = { previous: parseOptional(previous), forecast: parseOptional(forecast),
    actual: parseOptional(actual), ppiPrevious: parseOptional(ppiPrevious),
    ppiLatest: parseOptional(ppiLatest), corePcePrevious: parseOptional(corePcePrevious),
    corePceLatest: parseOptional(corePceLatest), priceConfirmed, spreadChecked };
  const result = analyzeCoreCpi(input);
  const fields = [
    ["Core CPI previous (%)", previous, setPrevious],
    ["Core CPI forecast (%)", forecast, setForecast],
    ["Core CPI actual (%) — kosongkan sebelum rilis", actual, setActual],
    ["PPI previous (%) — opsional", ppiPrevious, setPpiPrevious],
    ["PPI latest (%) — opsional", ppiLatest, setPpiLatest],
    ["Core PCE previous (%) — opsional", corePcePrevious, setCorePcePrevious],
    ["Core PCE latest (%) — opsional", corePceLatest, setCorePceLatest],
  ] as const;
  return (
    <section className="space-y-5 rounded-2xl border border-cyan-400/20 bg-slate-900/60 p-5">
      <div>
        <h2 className="text-lg font-bold text-white">News Intelligence · Core CPI Scenario Lab</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">Adaptasi dari metode TikTok: bandingkan previous, forecast, actual, PPI dan Core PCE. Ini kalkulator skenario manual — bukan kalender otomatis, prediksi statistik, ataupun sinyal broker live.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-300">Waktu rilis & zona waktu (catat manual)
          <input value={releaseAt} onChange={e => setReleaseAt(e.target.value)} placeholder="Contoh: 2026-12-XX 21:30 WITA" className="mt-1 w-full rounded-lg border border-white/15 bg-slate-950 p-2 text-sm text-white" />
        </label>
        <label className="text-xs text-slate-300">Sumber data dan waktu pembaruan
          <input value={source} onChange={e => setSource(e.target.value)} placeholder="Mis. BLS, diperiksa pada ..." className="mt-1 w-full rounded-lg border border-white/15 bg-slate-950 p-2 text-sm text-white" />
        </label>
        {fields.map(([label, value, setter]) => (
          <label key={label} className="text-xs text-slate-300">{label}
            <input inputMode="decimal" value={value} onChange={e => setter(e.target.value)} placeholder="Masukkan angka, tanpa tanda %" className="mt-1 w-full rounded-lg border border-white/15 bg-slate-950 p-2 text-sm text-white" />
          </label>
        ))}
      </div>
      <div className="space-y-2 text-sm text-slate-200">
        <label className="flex items-start gap-2"><input type="checkbox" checked={priceConfirmed} onChange={e=>setPriceConfirmed(e.target.checked)} /> Saya sudah memeriksa konfirmasi arah harga setelah rilis (bukan hanya candle spike).</label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={spreadChecked} onChange={e=>setSpreadChecked(e.target.checked)} /> Saya sudah memeriksa spread/slippage broker masih dapat diterima.</label>
      </div>
      <div className="rounded-xl border border-white/10 bg-slate-950/70 p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">{result.phase} · Bias konteks: {result.bias}</p>
        <p className="mt-2 text-2xl font-bold text-white">{result.decision.replace("_", " ")}</p>
        <p className="mt-1 text-xs text-slate-400">Surprise aktual − forecast: {result.surprise === null ? "Belum tersedia" : `${result.surprise.toFixed(3)} percentage point`}</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-300">{result.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>
      </div>
      <p className="text-xs leading-5 text-amber-200">Tidak ada auto-order, layering, countdown live, nilai probabilitas, atau angka CPI otomatis. Label kandidat bukan perintah entry. Hindari entry hanya karena angka aktual di atas/bawah forecast. Verifikasi di sumber primer, tunggu kondisi pasar stabil, dan gunakan akun demo lebih dahulu.</p>
    </section>
  );
}
