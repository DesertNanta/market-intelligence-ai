"use client";

import { useState, type FormEvent } from "react";
import { ClipboardCheck, ShieldAlert, ExternalLink } from "lucide-react";
import type { ConditionalTradePlan } from "@/lib/conditional-trade-plan";
import {
  assessManualGoldReadiness,
  applyOfficialMacroSafety,
  type GoldExecutionReadiness,
  type GoldMacroReview,
} from "@/lib/gold-manual-readiness";
import type { OfficialMacroCalendar } from "@/lib/official-macro-calendar";

type Field = "bid" | "ask" | "quoteAt" | "maxSpread" | "slippage"
  | "equity" | "risk" | "ouncesPerLot" | "minimumLot" | "lotStep"
  | "calendarAt" | "eventAt";
type Fields = Record<Field,string>;

const initial: Fields = {
  bid:"",ask:"",quoteAt:"",maxSpread:"",slippage:"",
  equity:"",risk:"",ouncesPerLot:"",minimumLot:"",lotStep:"",
  calendarAt:"",eventAt:"",
};
const num = (value:string):number|null =>
  value.trim() === "" ? null : Number(value);
const iso = (value:string):string|null => {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? date.toISOString() : null;
};
const money = (n:number|null):string =>
  n === null ? "–" : "$"+n.toLocaleString("en-US",{maximumFractionDigits:3});

export function GoldManualReadinessPanel({plan,calendar}:{plan:ConditionalTradePlan;calendar:OfficialMacroCalendar|null}) {
  const [fields,setFields] = useState<Fields>(initial);
  const [macro,setMacro] = useState<GoldMacroReview>("UNCHECKED");
  const [result,setResult] = useState<GoldExecutionReadiness|null>(null);
  const update=(key:Field,value:string)=>{
    setFields(old=>({...old,[key]:value}));
    setResult(null);
  };
  function evaluate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const manual=assessManualGoldReadiness(plan,{
      brokerBidUsd:num(fields.bid),brokerAskUsd:num(fields.ask),
      brokerQuoteTimeIso:iso(fields.quoteAt),
      maxAcceptableSpreadUsd:num(fields.maxSpread),
      slippageAllowanceUsdPerOz:num(fields.slippage),
      equityUsd:num(fields.equity),maxRiskPercent:num(fields.risk),
      ouncesPerLot:num(fields.ouncesPerLot),minimumLot:num(fields.minimumLot),
      lotStep:num(fields.lotStep),macroReview:macro,
      calendarReviewedAtIso:iso(fields.calendarAt),
      eventTimeIso:macro==="EVENT_TIME_RECORDED"?iso(fields.eventAt):null,
    });
    setResult(applyOfficialMacroSafety(manual,calendar));
  }
  const fieldsMeta:{field:Field;label:string;placeholder:string;date?:boolean}[]=[
    {field:"bid",label:"Bid broker XAUUSD (USD/oz)",placeholder:"Ketik harga dari broker"},
    {field:"ask",label:"Ask broker XAUUSD (USD/oz)",placeholder:"Ketik harga dari broker"},
    {field:"quoteAt",label:"Waktu snapshot bid/ask (zona lokal)",placeholder:"",date:true},
    {field:"maxSpread",label:"Spread maksimum yang Anda izinkan (USD/oz)",placeholder:"Diisi sendiri"},
    {field:"equity",label:"Modal simulasi USD",placeholder:"Diisi sendiri"},
    {field:"risk",label:"Batas risiko per posisi (%)",placeholder:"0 sampai 5"},
    {field:"ouncesPerLot",label:"Kontrak broker (ons per lot)",placeholder:"Sesuai spesifikasi broker"},
    {field:"minimumLot",label:"Lot minimum broker",placeholder:"Contoh bergantung broker"},
    {field:"lotStep",label:"Kenaikan lot broker",placeholder:"Sesuai broker"},
    {field:"slippage",label:"Cadangan slippage (USD/oz)",placeholder:"Isi 0 bila memang diasumsikan nol"},
  ];
  return (
    <section className="work-card p-6" aria-label="Pemeriksaan manual risiko sebelum XAUUSD dipertimbangkan untuk eksekusi">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <ClipboardCheck size={18} className="text-cyan-300"/>
          Pemeriksaan broker & berita XAUUSD (opsional)
        </h2>
        <span className="rounded-lg border border-amber-400/30 px-3 py-1 text-xs font-semibold text-amber-200">
          BELUM ADA VERIFIKASI LIVE
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-300">
        Rekomendasi dan Entry/SL/TP di atas <strong className="text-slate-100">sudah dihitung otomatis
        dari EODHD tanpa CSV</strong>. Bagian ini terpisah: isi snapshot bid/ask dari broker
        serta pemeriksaan kalender ekonomi secara manual bila ingin menilai batas risikonya.
        Isian tidak disimpan ataupun dikirim ke server. Status kalender resmi otomatis dari panel sebelumnya
        adalah veto tambahan yang tidak dapat dilewati oleh pengakuan manual.
      </p>
      {!plan.mainSetup && (
        <p className="mt-3 rounded-xl border border-amber-400/15 p-3 text-xs leading-6 text-amber-200">
          Tidak ada setup utama BUY/SELL yang lolos filter sekarang. Pemeriksaan broker
          tidak dapat mengubah WAIT menjadi rekomendasi.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3 text-xs text-cyan-200">
        <a href="https://www.bls.gov/schedule/2026/"
          rel="noopener noreferrer" target="_blank" className="inline-flex items-center gap-1 underline">
          Jadwal resmi CPI/NFP (BLS) <ExternalLink size={12}/>
        </a>
        <a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"
          rel="noopener noreferrer" target="_blank" className="inline-flex items-center gap-1 underline">
          Kalender resmi FOMC <ExternalLink size={12}/>
        </a>
      </div>
      <p className="mt-2 text-xs leading-6 text-amber-100">
        Waktu BLS biasanya ditampilkan dalam Eastern Time, bukan WITA.
        Saat mengisi tanggal/jam di bawah, gunakan <strong>zona waktu lokal perangkat</strong>.
        Aplikasi membaca kalender BLS/FOMC secara terpisah dari server, tetapi isian manual
        dan jam dari broker tetap tidak diverifikasi secara live.
      </p>

      <form className="mt-5 space-y-4" onSubmit={evaluate}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {fieldsMeta.map(({field,label,placeholder,date})=>(
            <label key={field} className="block">
              <span className="work-label">{label}</span>
              <input className="work-input mt-2" value={fields[field]}
                type={date?"datetime-local":"number"} min={date?undefined:"0"}
                step={date?undefined:"any"} placeholder={placeholder}
                onChange={event=>update(field,event.target.value)}/>
            </label>
          ))}
          <label className="block">
            <span className="work-label">Status kalender ekonomi (periksa sumber resmi)</span>
            <select className="work-input mt-2" value={macro}
              onChange={event=>{
                setMacro(event.target.value as GoldMacroReview);
                setResult(null);
              }}>
              <option value="UNCHECKED">Belum diperiksa</option>
              <option value="NO_HIGH_IMPACT_REPORTED">Saya tidak menemukan event berdampak tinggi dekat sesi</option>
              <option value="EVENT_TIME_RECORDED">Saya mencatat jadwal event berdampak tinggi</option>
            </select>
          </label>
          <label className="block">
            <span className="work-label">Waktu terakhir memeriksa kalender (zona lokal)</span>
            <input className="work-input mt-2" type="datetime-local" value={fields.calendarAt}
              onChange={event=>update("calendarAt",event.target.value)}/>
          </label>
          {macro==="EVENT_TIME_RECORDED" && (
            <label className="block">
              <span className="work-label">Waktu event berikutnya (zona lokal)</span>
              <input className="work-input mt-2" type="datetime-local" value={fields.eventAt}
                onChange={event=>update("eventAt",event.target.value)}/>
            </label>
          )}
        </div>
        <button className="work-button" type="submit">
          <ClipboardCheck size={16}/> Evaluasi risiko input manual
        </button>
      </form>
      {result && (
        <div className="mt-5 rounded-xl border border-white/10 bg-white/[.025] p-4" aria-live="polite">
          <p className={result.clearance==="BLOCKED"?
            "text-sm font-semibold text-rose-200":"text-sm font-semibold text-amber-200"}>
            {result.clearance==="BLOCKED"
              ? "DITAHAN · Syarat pemeriksaan belum terpenuhi"
              : "MASIH MEMERLUKAN REVIEW MANUAL · Bukan izin membuka posisi"}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Snapshot manual {new Date(result.checkedAt).toLocaleString("id-ID")}.
            Broker dan kalender belum diverifikasi aplikasi.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Spread snapshot",money(result.brokerSpreadUsd)],
              ["Anggaran risiko",money(result.riskBudgetUsd)],
              ["Lot simulasi",result.estimatedLots===null?"–":String(result.estimatedLots)],
              ["Risiko harga model",money(result.modelRiskUsd)],
              ["TP1 model setelah biaya",money(result.modelTp1Usd)],
              ["TP2 model setelah biaya",money(result.modelTp2Usd)],
              ["R/R1 model",result.modeledRewardRisk1===null?"–":result.modeledRewardRisk1.toFixed(2)+"R"],
              ["R/R2 model",result.modeledRewardRisk2===null?"–":result.modeledRewardRisk2.toFixed(2)+"R"],
            ].map(([label,value])=>(
              <div key={label} className="rounded-lg border border-white/10 p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 font-semibold text-white">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs leading-6 text-amber-100">
            Angka TP dan R/R ini hanya simulasi saat semua target tercapai pada harga EOD;
            belum memakai harga fill broker sesungguhnya, swap, margin, spread berubah atau stop gap.
            Tidak boleh diperlakukan sebagai proyeksi laba.
          </p>
          <p className="mt-3 text-xs text-amber-200">
            Posisi harga relatif terhadap entry: {result.priceRelativeToTrigger==="AT_OR_BEYOND"
              ? "Sudah di/di luar level trigger; harga fill tidak diketahui"
              : result.priceRelativeToTrigger==="APPROACHING"
                ? "Belum melewati level trigger snapshot" : "Belum dapat diperiksa"}.
          </p>
          <div className="mt-3 space-y-2">
            {result.findings.map((item,i)=>(
              <p key={item.key+"-"+i} className="text-xs leading-6 text-slate-300">
                <span className={item.verdict==="BLOCK"?"mr-2 font-semibold text-rose-300"
                  :item.verdict==="WARN"?"mr-2 font-semibold text-amber-200"
                    :"mr-2 font-semibold text-cyan-200"}>{item.verdict}</span>
                {item.explanation}
              </p>
            ))}
          </div>
          <div className="mt-4 border-t border-white/10 pt-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-amber-100">
              <ShieldAlert size={15}/> Tidak ada status GO, auto-trade, atau data live terverifikasi
            </p>
            {result.caveats.map((line,i)=>(
              <p key={i} className="mt-2 text-xs leading-6 text-slate-500">{line}</p>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
