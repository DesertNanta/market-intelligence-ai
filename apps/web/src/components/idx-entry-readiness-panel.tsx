"use client";

import { useState,type FormEvent } from "react";
import { ClipboardCheck,ShieldAlert,ShieldCheck } from "lucide-react";
import {
  assessIdxManualEntry,
  type IdxEntryCheck,type IdxResearchBuySetup,
} from "@/lib/idx-entry-readiness";

type Inputs={
  bid:string;ask:string;quoteAt:string;maxSpread:string;maxChase:string;
  equity:string;risk:string;allocation:string;
  buyFee:string;sellFee:string;slippage:string;
};
const empty:Inputs={
  bid:"",ask:"",quoteAt:"",maxSpread:"",maxChase:"",
  equity:"",risk:"",allocation:"",
  buyFee:"",sellFee:"",slippage:"",
};
const number=(value:string)=>value.trim()===""?null:Number(value);
const iso=(value:string)=>{
  if(!value.trim())return null;
  const d=new Date(value);
  return Number.isFinite(d.valueOf())?d.toISOString():null;
};
const rupiah=(value:number|null)=>value===null?"–":"Rp"+
  value.toLocaleString("id-ID",{maximumFractionDigits:2});
const items:{key:keyof Inputs;label:string;hint:string;timestamp?:boolean}[]=[
  {key:"bid",label:"Bid broker (Rp/saham)",hint:"Dari order book broker"},
  {key:"ask",label:"Ask broker (Rp/saham)",hint:"Dari order book broker"},
  {key:"quoteAt",label:"Waktu cek harga (zona lokal)",hint:"",timestamp:true},
  {key:"maxSpread",label:"Spread maksimum (%)",hint:"Masukkan batas pribadi, 0–2"},
  {key:"maxChase",label:"Toleransi chase di atas entry (%)",hint:"Batas pribadi, 0–2"},
  {key:"equity",label:"Dana yang digunakan (Rp)",hint:"Tidak otomatis diambil dari akun"},
  {key:"risk",label:"Risiko maksimum per posisi (%)",hint:"Masukkan batas pribadi, 0–5"},
  {key:"allocation",label:"Batas alokasi posisi (%)",hint:"Persentase dana, 0–100"},
  {key:"buyFee",label:"Asumsi fee beli (%)",hint:"Sesuai broker"},
  {key:"sellFee",label:"Asumsi fee jual (%)",hint:"Sesuai broker"},
  {key:"slippage",label:"Cadangan slippage per sisi (%)",hint:"Isi 0 bila asumsi nol"},
];

export function IdxEntryReadinessPanel({setup}:{setup:IdxResearchBuySetup}){
  const [values,setValues]=useState<Inputs>(empty);
  const [marketSessionReviewed,setSessionReviewed]=useState(false);
  const [corporateActionReviewed,setCorpReviewed]=useState(false);
  const [result,setResult]=useState<IdxEntryCheck|null>(null);
  function change(key:keyof Inputs,value:string){
    setValues(prev=>({...prev,[key]:value}));
    setResult(null);
  }
  function evaluate(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setResult(assessIdxManualEntry(setup,{
      brokerBidIDR:number(values.bid),brokerAskIDR:number(values.ask),
      brokerQuoteTimeIso:iso(values.quoteAt),
      maxSpreadPercent:number(values.maxSpread),
      maxChasePercent:number(values.maxChase),
      equityIDR:number(values.equity),
      riskPercent:number(values.risk),
      maxAllocationPercent:number(values.allocation),
      buyFeePercent:number(values.buyFee),sellFeePercent:number(values.sellFee),
      slippagePercent:number(values.slippage),
      marketSessionReviewed,corporateActionReviewed,
    }));
  }
  return (
    <section className="work-card p-6" aria-label={"Pemeriksaan entry BEI "+setup.symbol}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            <ClipboardCheck size={18} className="text-cyan-200"/>
            Checklist entry BUY saham · {setup.symbol}.JK
          </h3>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">
            Setup EOD: entry {rupiah(setup.entry)}, stop {rupiah(setup.stopLoss)},
            TP1 {rupiah(setup.takeProfit1)} (tanggal {setup.referenceDate}).
            Gunakan kutipan bid/ask terbaru dari aplikasi broker dan hitung ulang jumlah lot
            sebelum mempertimbangkan order. Tidak perlu CSV dan tidak ada login broker di sini.
          </p>
        </div>
        <span className="rounded-lg border border-amber-400/20 px-3 py-1 text-xs text-amber-200">
          BELUM DIVERIFIKASI BROKER
        </span>
      </div>
      <form className="mt-5 space-y-4" onSubmit={evaluate}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map(({key,label,hint,timestamp})=>(
            <label key={key}>
              <span className="work-label">{label}</span>
              <input className="work-input mt-2" type={timestamp?"datetime-local":"number"}
                step={timestamp?undefined:"any"} min={timestamp?undefined:"0"}
                value={values[key]} placeholder={hint}
                onChange={event=>change(key,event.target.value)}/>
            </label>
          ))}
        </div>
        <div className="space-y-3 rounded-xl border border-white/10 p-4">
          <label className="flex items-start gap-3 text-sm leading-6 text-slate-300">
            <input type="checkbox" className="mt-1 accent-cyan-400"
              checked={marketSessionReviewed}
              onChange={e=>{setSessionReviewed(e.target.checked);setResult(null);}}/>
            Saya telah memeriksa sesi perdagangan BEI, status suspensi dan papan saham di broker.
          </label>
          <label className="flex items-start gap-3 text-sm leading-6 text-slate-300">
            <input type="checkbox" className="mt-1 accent-cyan-400"
              checked={corporateActionReviewed}
              onChange={e=>{setCorpReviewed(e.target.checked);setResult(null);}}/>
            Saya telah memeriksa berita emiten, corporate action, serta risiko pengumuman terbaru.
          </label>
          <p className="text-xs text-amber-100">
            Dua pernyataan ini tidak diverifikasi otomatis oleh aplikasi.
            Waktu harga memakai zona waktu lokal perangkat, bukan UTC tanpa konversi.
          </p>
        </div>
        <button className="work-button" type="submit">
          <ShieldCheck size={16}/> Hitung lot & periksa kesiapan entry
        </button>
      </form>
      {result&&(
        <div className="mt-5 rounded-xl border border-amber-300/15 bg-amber-300/[.025] p-4" aria-live="polite">
          <p className={"flex items-center gap-2 text-sm font-bold "+(
            result.clearance==="BLOCKED"?"text-rose-200":"text-amber-100")}>
            <ShieldAlert size={16}/>
            {result.clearance==="BLOCKED"?"ENTRY DITAHAN — SYARAT BELUM TERPENUHI":
              "TINJAU MANUAL SEBELUM ORDER — BUKAN KONFIRMASI BUY"}
          </p>
          {result.sizing&&(
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ["Lot simulasi",String(result.sizing.lots)+" lot"],
                ["Estimasi dana",rupiah(result.sizing.estimatedCashRequiredIDR)],
                ["Risiko harga+biaya",rupiah(result.sizing.modeledPriceRiskIDR)],
                ["Anggaran risiko",rupiah(result.sizing.riskBudgetIDR)],
              ].map(([label,value])=>(
                <div key={label} className="rounded-lg border border-white/10 p-3">
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="mt-1 font-semibold text-white">{value}</p>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-amber-100">
            Spread snapshot: {result.brokerSpreadPercent===null?"Belum valid":
              result.brokerSpreadPercent.toLocaleString("id-ID",{maximumFractionDigits:3})+"%"}.
            Posisi harga terhadap pemicu: {result.quoteRelativeToEntry}.
          </p>
          <div className="mt-3 space-y-2">
            {result.findings.map((finding,index)=>(
              <p key={finding.key+"-"+index} className="text-xs leading-6 text-slate-300">
                <strong className={finding.verdict==="BLOCK"?"mr-2 text-rose-200":
                  finding.verdict==="PASS"?"mr-2 text-cyan-200":"mr-2 text-amber-200"}>
                  {finding.verdict}
                </strong>
                {finding.message}
              </p>
            ))}
          </div>
          {result.limitations.map((msg,index)=>(
            <p className="mt-2 text-xs leading-5 text-slate-500" key={index}>{msg}</p>
          ))}
        </div>
      )}
    </section>
  );
}
