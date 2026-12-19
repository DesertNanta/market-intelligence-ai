"use client";
import {useState} from "react";
import type {GoldNewsBrief} from "@/lib/gold-high-impact-hub";
import type {BlsResultItem} from "@/lib/gold-official-bls-results";

type ResponseBody={
  ok:boolean;status?:"AVAILABLE"|"PARTIAL"|"PENDING";
  kind?:string;period?:string;observations?:BlsResultItem[];
  explanation?:string;message?:string;code?:string;
  source?:string;retrievedAtUTC?:string;
  actualFirstReleaseVerified?:false;forecastVerified?:false;
  tradeReady?:false;automaticOrders?:false;
};
const fmt=(v:number)=>v.toLocaleString("id-ID",{maximumFractionDigits:3});
export function GoldOfficialBlsResultsPanel({event}:{event:GoldNewsBrief}){
  const [response,setResponse]=useState<{eventId:string;data:ResponseBody}|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState<{id:string;message:string}|null>(null);
  const now=Date.now();
  const age=now-Date.parse(event.releaseAtUTC);
  const supported=event.officialScheduleVerified&&event.id.startsWith("BLS:")&&
    ["CPI","NFP","PPI"].includes(event.kind)&&!event.allDayEastern;
  if(!supported)return null;
  const allowed=age>=45*60_000&&age<=23*3600_000;
  const current=response?.eventId===event.id?response.data:null;
  async function check(){
    if(!allowed||loading)return;
    setLoading(true);setError(null);
    try{
      const result=await fetch("/api/macro/gold-high-impact/bls-results?eventId="+
        encodeURIComponent(event.id),{
          credentials:"same-origin",cache:"no-store",
          headers:{Accept:"application/json"},
          signal:AbortSignal.timeout(15_000),
        });
      const data=await result.json() as ResponseBody;
      if(!result.ok||!data.ok||!Array.isArray(data.observations)||
        data.tradeReady!==false||data.automaticOrders!==false)
        throw Error(data.message??"Seri BLS belum dapat diverifikasi.");
      setResponse({eventId:event.id,data});
      setError(null);
    }catch(e){
      setResponse(null);
      setError({id:event.id,
        message:e instanceof Error?e.message:"Permintaan sumber resmi gagal."});
    }finally{setLoading(false);}
  }
  return <div className="mt-3 rounded-xl border border-sky-300/20 bg-sky-300/[.025] p-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold text-[#d1e5df]">
          Angka BLS resmi yang telah dipublikasikan
        </p>
        <p className="mt-1 text-[11px] leading-5 text-[#acbfb2]">
          {event.kind==="CPI"?"Headline & Core CPI m/m":
            event.kind==="PPI"?"PPI final demand m/m":
            "Perubahan NFP dan unemployment"} · API pemerintah tanpa langganan.
        </p>
      </div>
      <button className="work-button-secondary text-xs" type="button"
        disabled={!allowed||loading} onClick={()=>void check()}>
        {loading?"Memeriksa BLS…":"Periksa angka BLS"}
      </button>
    </div>
    {!allowed&&<p className="mt-2 text-xs text-amber-100">
      {age<45*60_000?
        "Pemeriksaan seri tersedia paling cepat 45 menit setelah jadwal resmi, agar tidak mendahului rilis.":
        "Pemeriksaan peristiwa ini melewati jendela 23 jam. Buka seri historis langsung di situs BLS."}
    </p>}
    {error?.id===event.id&&
      <p role="alert" className="mt-2 text-xs text-amber-200">{error.message}</p>}
    {current&&<div className="mt-3 space-y-2">
      <p className="text-xs text-[#cbdaca]">
        Status {current.status} · Periode data {current.period??"—"}
      </p>
      {current.observations?.length?
        <div className="grid gap-2 sm:grid-cols-2">
          {current.observations.map(x=>
            <div key={x.metric} className="rounded-lg border border-white/10 p-3">
              <p className="text-xs text-[#bfcfbe]">{x.label}</p>
              <p className="mt-1 text-base font-semibold text-white">
                {fmt(x.value)} <span className="text-xs font-normal">{x.unit}</span>
              </p>
              <p className="mt-2 text-[11px] text-[#aabcb1]">
                Seri BLS {x.seriesId} · {x.period}
              </p>
            </div>)}
        </div>:
        <p className="text-xs text-amber-200">
          Belum ada angka resmi yang cocok dengan bulan rilis ini.
        </p>}
      <p className="text-[11px] leading-5 text-[#b4c8ba]">
        {current.explanation}
      </p>
      <p className="text-[11px] text-amber-100">
        Ini bukan actual pertama saat detik rilis. Forecast tetap harus
        diverifikasi dari sumber konsensus yang cocok dengan metrik dan periodenya.
      </p>
    </div>}
    <a href="https://www.bls.gov/developers/" target="_blank"
      rel="noopener noreferrer" className="mt-2 inline-block text-xs text-[#b4d8ca] underline">
      Dokumentasi dan sumber angka BLS
    </a>
  </div>;
}
