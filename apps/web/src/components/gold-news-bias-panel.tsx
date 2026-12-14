"use client";

import type {UsMacroCalendar} from "@/lib/us-macro-high-impact";
import type {HfmMt5Bar} from "@/lib/hfm-mt5-bridge";
import {assessGoldNewsBias} from "@/lib/gold-news-bias";
import {macroScenarioMatrix,type MacroCaseSignal} from "@/lib/gold-news-scenario-matrix";
import {GoldFundamentalOutlookPanel} from "@/components/gold-fundamental-outlook-panel";
import {GoldCoreCpiNewsLensPanel} from "@/components/gold-core-cpi-news-lens-panel";

type Trend="BULLISH"|"BEARISH"|"NEUTRAL";
const wita=(stamp:string)=>new Date(stamp).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",day:"numeric",month:"short",year:"numeric",
  hour:"2-digit",minute:"2-digit",
})+" WITA";
const tone=(side:MacroCaseSignal|"WAIT"|"BUY"|"SELL")=>
  side.includes("BUY")?"text-emerald-300":
  side.includes("SELL")?"text-rose-300":"text-amber-200";

/**
 * A one-glance research summary with a scenario table just like the user's
 * supplied example. The table is educational and cannot override news guard.
 */
export function GoldNewsBiasPanel({
  calendar,nowMs,quoteLive,h4Trend,h1Trend,m5Bars,spread,
}:{
  calendar:UsMacroCalendar|null;nowMs:number;quoteLive:boolean;
  h4Trend:Trend;h1Trend:Trend;m5Bars:HfmMt5Bar[]|null;spread:number|null;
}){
  const report=assessGoldNewsBias(calendar,{
    quoteLive,h4Trend,h1Trend,m5Bars,spread,
  },new Date(nowMs>0?nowMs:0));
  const event=report.event;
  const matrix=event?macroScenarioMatrix(event.kind):null;
  const scheduled=event?(event.allDayEastern
    ?"Tanggal rapat New York; jam pernyataan belum terverifikasi"
    :wita(event.atUTC)):null;
  const finalSignal=report.direction==="WAIT"?"WAIT":report.direction+" BIAS";
  const entryReview=event?.allDayEastern
    ?"Setelah waktu keputusan/konferensi terverifikasi dan blackout selesai"
    :event
      ?"Amati 5–15 menit setelah rilis; pertimbangan entry paling cepat setelah blackout (+45 menit), dengan konfirmasi harga"
      :"Menunggu jadwal resmi";
  return <section className="mt-4 rounded-xl border border-white/10 bg-slate-950/20 p-4"
    aria-label="Bias analisis berita berdampak tinggi untuk Gold">
    <GoldCoreCpiNewsLensPanel/>
    <GoldFundamentalOutlookPanel calendar={calendar} nowMs={nowMs}/>
    <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-100">
          Bias teknikal dan skenario news · XAUUSDc
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          {event?event.kind+" · "+scheduled:"Kalender berita belum terverifikasi"}
        </p>
      </div>
      <div className={"rounded-lg border px-3 py-2 text-lg font-bold "+
        (report.direction==="BUY"?"border-emerald-400/30 text-emerald-200":
          report.direction==="SELL"?"border-rose-400/30 text-rose-200":
          "border-amber-400/30 text-amber-200")}>
        {finalSignal}
      </div>
    </div>
    <p className="mt-3 text-xs leading-5 text-slate-300">{report.reason}</p>

    {matrix&&<div className="mt-4">
      <h4 className="text-sm font-semibold text-slate-100">
        Kombinasi data yang perlu diperhatikan
      </h4>
      <p className="mt-1 text-[11px] leading-5 text-amber-100">
        {matrix.description}
      </p>
      <div className="mt-2 overflow-x-auto rounded-lg border border-white/10">
        <table className="w-full min-w-[610px] text-left text-xs" aria-label={"Matriks skenario "+matrix.kind}>
          <thead className="bg-white/[.035] text-slate-300">
            <tr>
              {matrix.headers.map(header=>
                <th key={header} className="px-3 py-3 font-semibold">{header}</th>)}
              <th className="px-3 py-3 font-semibold">Bias skenario</th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row,index)=>
              <tr key={index} className="border-t border-white/10">
                {row.inputs.map((cell,i)=>
                  <td key={i} className="px-3 py-3 text-slate-200">{cell}</td>)}
                <td className={"px-3 py-3 font-semibold "+tone(row.signal)}>
                  {row.signal}
                </td>
              </tr>)}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Matriks adalah skenario jika data benar-benar dirilis dan diverifikasi,
        bukan angka aktual atau prediksi dengan kepastian tinggi.
      </p>
    </div>}

    <div className="mt-4 rounded-xl border border-white/10 p-4"
      aria-label="Kesimpulan akhir analisis news Gold">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
        Bias teknikal {report.stage==="POST_NEWS"?"pasca-news":"pra-news"}
      </p>
      <p className={"mt-1 text-2xl font-bold "+tone(report.direction)}>
        {finalSignal}
      </p>
      <div className="mt-3 divide-y divide-white/10 border-t border-white/10 text-xs">
        {([
          ["Keyakinan",report.confidence==="LOW"?"Rendah":"Belum dapat dinilai"],
          ["Dasar analisis",report.basis==="BROKER_TREND"
            ?"Tren H4/H1 HFM (bukan prediksi hasil berita)"
            :report.basis==="CLOSED_M5_REACTION"
              ?"Reaksi dua candle M5 tertutup (bukan hasil forecast vs aktual)"
              :"Syarat sumber dan konfirmasi belum mencukupi"],
          ["Jika data sesuai forecast","Arah tidak otomatis jelas; periksa komponen dan reaksi Gold"],
          ["Skenario BUY",report.conditions.buy],
          ["Skenario SELL",report.conditions.sell],
          ["Waktu evaluasi",entryReview],
          ["Entry sebelum news","Tidak disarankan"],
        ] as [string,string][]).map(([label,value])=>
          <div key={label} className="grid grid-cols-[minmax(105px,1fr)_minmax(0,1.6fr)] gap-3 py-2">
            <span className="text-slate-400">{label}</span>
            <span className="text-right text-slate-200">{value}</span>
          </div>)}
      </div>
    </div>

    <details className="mt-3 border-t border-white/10 pt-3">
      <summary className="cursor-pointer text-xs font-medium text-cyan-200">
        Detail analisis news (opsional)
      </summary>
      <div className="mt-2 space-y-2 text-xs leading-5 text-slate-400">
        <p>Faktor pembalik: {report.conditions.keyRisk}</p>
        {matrix&&<p>Catatan matriks: {matrix.metricCaveat}</p>}
        <p>Sumber otomatis saat ini adalah kalender resmi: waktu/tanggal rilis,
          BUKAN konsensus pasar maupun hasil angka aktual.</p>
        <p>BUY/SELL pada tabel hanyalah skenario kualitatif. Kekuatan skenario
          tidak sama dengan peluang menang atau rekomendasi order. News blackout
          tetap mengharuskan WAIT dan tidak dibuka oleh bias.</p>
      </div>
    </details>
    <p className="mt-3 text-[11px] text-slate-500">
      Bias riset, bukan sinyal entry. Order hanya manual dengan konfirmasi broker.
    </p>
  </section>;
}
