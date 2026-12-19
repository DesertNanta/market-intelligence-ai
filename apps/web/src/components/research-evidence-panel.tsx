"use client";

import { useState } from "react";
import { Calculator, Layers3, ShieldAlert } from "lucide-react";
import type { AutomaticStockAnalysis } from "@/lib/automatic-stock-analysis";
import type { ConfluenceReport } from "@/lib/research-confluence";
import type { SmcResearch } from "@/lib/smc-research";
import { calculateLongOnlyRiskBudget } from "@/lib/idx-risk-budget";

const fmt = (n: number | null, digits = 2) => n === null ? "–"
  : n.toLocaleString("id-ID", { maximumFractionDigits: digits });
const money = (n: number | null) => n === null ? "–" : "Rp" + fmt(n, 2);

function RiskBudgetCalculator({ report }: { report: AutomaticStockAnalysis }) {
  const [equity, setEquity] = useState("");
  const [riskPct, setRiskPct] = useState("");
  const [stop, setStop] = useState("");
  const [target, setTarget] = useState("");
  const entered = [equity, riskPct, stop, target].every(v => v.trim().length > 0);
  const result = entered
    ? calculateLongOnlyRiskBudget({
        equityIDR: Number(equity), riskPercent: Number(riskPct),
        referenceEntryIDR: report.close, stopIDR: Number(stop), targetIDR: Number(target),
      })
    : null;
  return (
    <section className="work-card p-6" aria-label="Kalkulator risiko riset IDX">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
        <Calculator size={18} className="text-cyan-300"/> Kalkulator risiko saham · simulasi LONG
      </h2>
      <p className="mt-3 text-sm leading-6 text-slate-400">
        Referensi entry = harga penutupan {report.lastTradingDate}: <strong className="text-slate-200">{money(report.close)}</strong>.
        Bukan harga transaksi real-time. Masukkan ekuitas, risiko, stop, dan target pilihan sendiri;
        sistem tidak menentukan angka entry/SL/TP secara spekulatif.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Ekuitas (IDR)", value: equity, setter: setEquity, placeholder: "Contoh: 4500000" },
          { label: "Batas risiko (%)", value: riskPct, setter: setRiskPct, placeholder: "Maksimum 5" },
          { label: "Stop hipotetis (IDR)", value: stop, setter: setStop, placeholder: "Di bawah penutupan" },
          { label: "Target hipotetis (IDR)", value: target, setter: setTarget, placeholder: "Di atas penutupan" },
        ].map(({ label, value, setter, placeholder }) => (
          <label key={label} className="block">
            <span className="work-label">{label}</span>
            <input className="work-input mt-2" type="number" min="0" step="any"
              placeholder={placeholder} value={value} onChange={event => setter(event.target.value)} />
          </label>
        ))}
      </div>
      {!result ? (
        <p className="mt-4 text-xs leading-6 text-slate-400">Isi empat parameter untuk menghitung batas jumlah lot tanpa menempatkan order.</p>
      ) : (
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[.025] p-4">
          <p className={result.status === "VALID" ? "text-sm font-semibold text-cyan-200" : "text-sm font-semibold text-amber-200"}>
            {result.status === "VALID" ? "Perhitungan matematis tersedia" : "Simulasi belum dapat digunakan"}
          </p>
          <p className="mt-1 text-xs leading-6 text-slate-400">{result.reason}</p>
          {result.status !== "INVALID" && (
            <div className="mt-4 grid gap-3 text-sm text-slate-200 sm:grid-cols-2 xl:grid-cols-4">
              <div><span className="block text-xs text-slate-500">Anggaran risiko</span>{money(result.amountAtRiskIDR)}</div>
              <div><span className="block text-xs text-slate-500">Lot / saham (100 lembar/lot)</span>{fmt(result.lots, 0)} lot / {fmt(result.shares, 0)} lembar</div>
              <div><span className="block text-xs text-slate-500">Nominal posisi</span>{money(result.estimatedNotionalIDR)}</div>
              <div><span className="block text-xs text-slate-500">Risiko harga / reward:risk</span>
                {money(result.maximumPriceRiskIDR)} / {fmt(result.rewardRiskRatio)}R
              </div>
            </div>
          )}
        </div>
      )}
      <p className="mt-4 text-xs leading-6 text-amber-100">
        Belum memasukkan biaya, pajak, slippage, perubahan tick, likuiditas atau gap stop.
        Rugi aktual bisa melebihi simulasi. SELL saham adalah keluar posisi, bukan short.
        Kalkulator ini tidak mengirim instruksi transaksi.
      </p>
    </section>
  );
}

export function ResearchEvidencePanel({
  report, structure, confluence,
}: {
  report: AutomaticStockAnalysis;
  structure: SmcResearch;
  confluence: ConfluenceReport;
}) {
  return (
    <>
      <section className="work-card p-6" aria-label="SMC struktur pasar EOD">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <Layers3 size={18} className="text-cyan-300"/> Struktur pasar SMC · Riset deterministik
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Fractal swing N={structure.strength}, divalidasi setelah {structure.strength} candle kanan selesai.
          BOS/CHoCH wajib penembusan berdasarkan <strong className="text-slate-200">penutupan candle</strong>,
          bukan hanya wick. FVG historis memerlukan celah minimal 0,5× ATR14.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[
            ["Arah struktur", structure.direction],
            ["Swing terkonfirmasi", String(structure.swings.length) + " terakhir"],
            ["BOS / CHoCH", String(structure.events.length) + " terakhir"],
            ["FVG historis", String(structure.fairValueGaps.length) + " terakhir"],
          ].map(([title, value]) => (
            <div key={title} className="rounded-xl border border-white/10 bg-white/[.025] p-4">
              <p className="text-xs text-slate-500">{title}</p>
              <p className="mt-2 text-sm font-semibold text-slate-100">{value}</p>
            </div>
          ))}
        </div>
        {structure.events.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold text-slate-300">Peristiwa struktur terakhir</p>
            {structure.events.slice(-4).map((event, i) => (
              <p key={event.date + event.kind + i} className="text-xs leading-6 text-slate-400">
                {event.date} · {event.kind} {event.direction} · close menembus level {money(event.level)}
                {" "}(fractal {event.pivotDate})
              </p>
            ))}
          </div>
        )}
        {structure.fairValueGaps.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold text-slate-300">Observasi FVG terakhir (belum diuji mitigasi)</p>
            {structure.fairValueGaps.slice(-3).map((gap, i) => (
              <p key={gap.date + gap.side + i} className="text-xs leading-6 text-slate-400">
                {gap.date} · {gap.side} · {money(gap.lower)}–{money(gap.upper)} · threshold {money(gap.threshold)}
              </p>
            ))}
          </div>
        )}
        <p className="mt-4 text-xs leading-6 text-amber-100">
          Ini struktur berbasis candle harian tak disesuaikan aksi korporasi. Tidak ada konfirmasi
          order block, zona aktif, likuiditas order book, multi-timeframe intraday, atau probabilitas keberhasilan.
        </p>
      </section>
      <section className="work-card p-6" aria-label="Penilaian confluence riset tujuh pilar">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <ShieldAlert size={18} className="text-amber-300"/> Confluence · Inventaris 7 pilar
          </h2>
          <span className="rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-200">
            WAIT · BELUM MENJADI SINYAL
          </span>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          {confluence.observedPillars} dari 7 pilar memiliki data yang dapat dihitung.
          Skor eksploratif pilar yang tersedia: <strong className="text-white">
            {confluence.observationalScore === null ? "Tidak tersedia" : fmt(confluence.observationalScore) + "/100"}
          </strong>. Nilai ini <strong className="text-amber-100">bukan skor confluence penuh,
          probabilitas untung, atau dasar sinyal BUY/SELL</strong>.
        </p>
        <p className="mt-2 text-xs leading-6 text-amber-200">{confluence.actionReason}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {confluence.pillars.map((pillar) => (
            <div key={pillar.id} className="rounded-xl border border-white/10 bg-white/[.025] p-4">
              <p className="text-xs font-semibold text-slate-300">{pillar.label}</p>
              <p className={pillar.status === "OBSERVED" ? "mt-2 text-sm font-semibold text-cyan-200"
                : "mt-2 text-sm font-semibold text-amber-200"}>
                {pillar.status === "OBSERVED" ? fmt(pillar.exploratoryScore) + "/100 · eksploratif" : "BELUM ADA DATA"}
              </p>
              <p className="mt-2 text-xs leading-6 text-slate-500">{pillar.evidence}</p>
            </div>
          ))}
        </div>
        {confluence.riskVeto.map((veto, index) => (
          <p key={index} className="mt-3 text-xs leading-6 text-rose-300">VETO DATA: {veto}</p>
        ))}
        {confluence.dataWarnings.map((warning, index) => (
          <p key={index} className="mt-3 text-xs leading-6 text-amber-200">REVIEW: {warning}</p>
        ))}
        <p className="mt-4 text-xs leading-6 text-slate-500">
          7-pillar scoring masih riset awal; bobot final, validasi out-of-sample,
          fundamental, berita, korporasi, dan risk-veto PRD belum selesai.
          Tidak ada sinyal yang disimpan atau dieksekusi.
        </p>
      </section>
      <RiskBudgetCalculator key={report.symbol} report={report}/>
    </>
  );
}
