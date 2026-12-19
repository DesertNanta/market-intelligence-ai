"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {
  evaluateGoldEntryPulse,evaluateIdxEntryPulse,type Pulse,
} from "@/lib/market-entry-pulse";

type Phase={gold:Pulse|null;idx:Pulse|null;
  goldError:string;idxError:string;lastChecked:string|null};
const empty:Phase={
  gold:null,idx:null,goldError:"",idxError:"",lastChecked:null,
};
const price=(n:number|null,currency:"USD"|"IDR")=>n===null?"—":
  (currency==="USD"?"$":"Rp")+n.toLocaleString(
    currency==="USD"?"en-US":"id-ID",{
      minimumFractionDigits:currency==="USD"?2:0,
      maximumFractionDigits:2,
    });
const seen=(time:string|null)=>time?new Date(time).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",day:"numeric",month:"short",
  hour:"2-digit",minute:"2-digit",
})+" WITA":"Tidak tersedia";
async function readJson(url:string,seconds=26):Promise<unknown>{
  const res=await fetch(url,{
    credentials:"same-origin",cache:"no-store",
    headers:{Accept:"application/json"},
    signal:AbortSignal.timeout(seconds*1000),
  });
  const data=await res.json() as {ok?:boolean;message?:string};
  if(!res.ok||data.ok!==true)
    throw Error(data.message??"Sumber tidak dapat diverifikasi.");
  return data;
}
const isRecord=(x:unknown):x is Record<string,unknown>=>
  !!x&&typeof x==="object"&&!Array.isArray(x);
const asString=(x:unknown)=>typeof x==="string"?x:null;

/** A single compact, auto-on-open research cockpit.
 * No browser-entered orders, no server-side order placement.
 */
export function MarketEntryPulsePanel(){
  const [phase,setPhase]=useState<Phase>(empty);
  const [loading,setLoading]=useState(false);
  const [clock,setClock]=useState(0);
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setLoading(true);
    const [gold,news,daily]=await Promise.allSettled([
      readJson("/api/market/gold/retest",25),
      readJson("/api/macro/gold-high-impact",29),
      readJson("/api/cloud/idx/daily",12),
    ]);
    const now=new Date();
    const goldData=gold.status==="fulfilled"?gold.value:null;
    const newsData=news.status==="fulfilled"?news.value:null;
    const goldPulse=evaluateGoldEntryPulse(goldData,newsData,now);
    let idxReport:unknown=null;
    let idxSource:"DAILY"|"DISCOVERY"="DAILY";
    let idxError="";
    // Prefer shared daily snapshot, then read ONLY an existing signed
    // per-user discovery cache. Never start an 8-ticker provider scan
    // automatically on page open or browser visibility change.
    const snapshot=daily.status==="fulfilled"&&isRecord(daily.value)?
      daily.value.snapshot:null;
    if(isRecord(snapshot)&&snapshot.status==="READY"){
      idxReport=snapshot;
    }else{
      idxSource="DISCOVERY";
      try{
        const res=await readJson("/api/market/discover?mode=cache",12);
        if(!isRecord(res)||!isRecord(res.data))
          throw Error("Tidak ada hasil screener terverifikasi.");
        idxReport=res.data;
      }catch(e){
        idxError=e instanceof Error?e.message:"EODHD belum tersedia.";
      }
    }
    const idxPulse=evaluateIdxEntryPulse(idxReport,new Date(),idxSource);
    setPhase({gold:goldPulse,idx:idxPulse,
      goldError:gold.status==="rejected"?
        "Provider Forex H1/quote tidak tersedia. "+String(gold.reason).slice(0,130):
        news.status==="rejected"?
          "Kalender resmi gagal diperiksa; entry ditahan.":"",
      idxError,lastChecked:new Date().toISOString()});
    setClock(Date.now());
    setLoading(false);
  },[]);
  useEffect(()=>{
    const start=window.setTimeout(()=>{setClock(Date.now());void load();},0);
    const timer=window.setInterval(()=>setClock(Date.now()),15_000);
    const onVisible=()=>{if(document.visibilityState==="visible"){
      setClock(Date.now());void load();
    }};
    document.addEventListener("visibilitychange",onVisible);
    return()=>{window.clearTimeout(start);window.clearInterval(timer);
      document.removeEventListener("visibilitychange",onVisible);};
  },[load]);
  // An on-open research view must expire watch levels without waiting for
  // a new browser refresh (Gold ~2m, discovery EOD ~30m, daily ~96h).
  const expired=(p:Pulse|null)=>Boolean(p?.validUntil&&clock&&
    clock>=Date.parse(p.validUntil));
  const gold=expired(phase.gold)?
    evaluateGoldEntryPulse(null,null,new Date(clock)):phase.gold;
  const render=(p:Pulse|null,type:"GOLD"|"IDX",err:string)=>{
    const stale=expired(p);
    const active=!stale&&(p?.status==="WATCH_BUY"||p?.status==="WATCH_SELL");
    const money=type==="GOLD"?"USD":"IDR";
    const title=type==="GOLD"?"XAUUSD · H1 RETEST":"SAHAM BEI · EOD";
    return <article className="rounded-xl border border-white/10 bg-white/[.035] p-3"
      aria-label={title+" analisis otomatis"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[#d6e6d8]">{title}</h3>
        <span className={"rounded-full border px-2.5 py-1 text-xs font-semibold "+
          (active?"border-cyan-300/30 text-cyan-100":
            "border-amber-300/25 text-amber-100")}>
          {stale?"WAIT · KEDALUWARSA":p?.label??"MEMERIKSA"}
        </span>
      </div>
      <p className="mt-2 text-[11px] text-[#bfcebd]">
        {p?.symbol??(type==="GOLD"?"XAUUSD":"Kandidat belum ada")} ·
        {p?.reference!==null&&p?.reference!==undefined?
          " Referensi "+price(p.reference,money):" harga belum valid"}
      </p>
      <p className="mt-2 text-xs leading-5 text-[#c5d4c9]">
        {stale?"Data penelitian sudah melewati masa berlaku. Periksa ulang sebelum mempertimbangkan entry.":
          p?.reason??"Mengambil hasil riset dari sumber yang tersedia."}
      </p>
      {err&&<p className="mt-2 text-[11px] text-amber-200">{err}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ["Entry",p?.entry??null],["SL",p?.stopLoss??null],
          ["TP1",p?.takeProfit1??null],
        ].map(([label,value])=><div key={String(label)}
          className="rounded-lg border border-white/10 p-2">
          <p className="text-[11px] text-[#a7bbb0]">{label}</p>
          <p className="mt-1 text-xs font-semibold tabular-nums text-[#e9f0e8]">
            {active?price(value as number|null,money):"—"}
          </p>
        </div>)}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#aabbaf]">
        {p?.source??"Sumber menunggu verifikasi."}
        {p?.asOf?" · "+seen(p.asOf):""}
        {p?.score!==null&&p?.score!==undefined?" · Skor riset "+p.score:""}
      </p>
    </article>;
  };
  return <section className="rounded-2xl border border-[#46574c] bg-[#1b2926] p-4"
    aria-label="Ringkasan riset entry Gold dan Saham otomatis">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold tracking-widest text-[#a7d8bd]">
          MARKET PULSE · AUTO ON OPEN
        </p>
        <h2 className="mt-1 text-lg font-semibold text-[#f0f5ee]">
          Sinyal riset XAUUSD & saham BEI
        </h2>
        <p className="mt-1 text-xs leading-5 text-[#b8cabd]">
          Diperiksa saat halaman dibuka. WATCH = setup bersyarat, bukan
          izin order. WAIT berarti data atau persyaratan belum cukup.
        </p>
      </div>
      <button type="button" className="work-button-secondary text-xs"
        disabled={loading} onClick={()=>void load()}>
        {loading?"Menganalisis…":"Periksa ulang"}
      </button>
    </div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {render(gold,"GOLD",phase.goldError)}
      {render(phase.idx,"IDX",phase.idxError)}
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-[11px] text-[#b1c1b5]">
        {phase.lastChecked?"Terakhir: "+seen(phase.lastChecked):
          "Sumber sedang diperiksa."} · Status saham membaca cache tanpa menghabiskan kuota EODHD.
        Jalankan screener hanya bila Anda memilihnya.
      </p>
      <div className="flex gap-3 text-xs">
        <Link href="/workspace/gold" className="text-[#d0e7d6] underline">
          Detail Gold
        </Link>
        <Link href="/workspace/stock" className="text-[#d0e7d6] underline">
          Detail saham
        </Link>
      </div>
    </div>
    <p className="mt-3 text-[11px] leading-5 text-amber-100">
      Rencana bersifat penelitian dan membutuhkan konfirmasi harga Bid/Ask,
      spread, sesi pasar, rilis berita dan risiko di broker. Tidak mengirim
      transaksi atau mengklaim feed HFM live.
    </p>
  </section>;
}
