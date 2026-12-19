"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {RefreshCw,TrendingUp} from "lucide-react";

type Spot={price:number;observedAt:string};
type Response={
  ok:boolean;version:string;
  state:"SPOT_REFERENCE_FRESH"|"SPOT_REFERENCE_STALE"|"NO_SOURCE";
  price?:{price:number;observedAt:string;freshness:string;
    provider:string;brokerComparable:boolean;tradeReady:boolean}|null;
  tradeReady:false;automaticOrders:false;entry:null;
};
const fresh=(q:Spot|null,now:number)=>Boolean(q&&
  Number.isFinite(q.price)&&q.price>100&&q.price<100000&&
  Number.isFinite(Date.parse(q.observedAt))&&
  now-Date.parse(q.observedAt)>=-30000&&
  now-Date.parse(q.observedAt)<=240000);
const label=(iso:string)=>new Date(iso).toLocaleString("id-ID",{
  timeZone:"Asia/Jakarta",day:"numeric",month:"short",
  hour:"2-digit",minute:"2-digit",
})+" WIB";

/** Keyless independently verified Gold reference. Never a broker quote. */
export function CloudGoldSpotStrip(){
  const [spot,setSpot]=useState<Spot|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [now,setNow]=useState(0);
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setBusy(true);
    try{
      const response=await fetch("/api/cloud/gold",{
        credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(12000),
      });
      const body=await response.json() as Response;
      const q=body.price;
      if(!response.ok||body.ok!==true||
        body.version!=="CLOUD_GOLD_REFERENCE_V1"||
        body.state!=="SPOT_REFERENCE_FRESH"||
        body.tradeReady!==false||body.automaticOrders!==false||
        body.entry!==null||!q||
        q.provider!=="gold-api.com"||
        q.brokerComparable!==false||q.tradeReady!==false||
        q.freshness!=="FRESH"||
        !fresh({price:q.price,observedAt:q.observedAt},Date.now()))
        throw Error(response.status===401?
          "Sesi habis. Silakan login kembali.":
          "Harga spot terverifikasi belum tersedia.");
      setSpot({price:q.price,observedAt:q.observedAt});
      setError("");
    }catch(e){
      setSpot(null);
      setError(e instanceof Error?e.message:"Sumber spot tidak dapat diakses.");
    }finally{setBusy(false);setNow(Date.now());}
  },[]);
  useEffect(()=>{
    const init=window.setTimeout(()=>void load(),0);
    const poll=window.setInterval(()=>{setNow(Date.now());void load();},60_000);
    const age=window.setInterval(()=>setNow(Date.now()),15_000);
    return ()=>{window.clearTimeout(init);window.clearInterval(poll);
      window.clearInterval(age);};
  },[load]);
  const valid=fresh(spot,now);
  return <section aria-label="Harga spot XAU/USD independen"
    className="rounded-2xl border border-[#3b6555] bg-[#1a3028] p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-[#b6dbbf]">
          <TrendingUp size={15}/> GOLD SPOT · SUMBER INDEPENDEN
        </p>
        <p className="mt-1 text-xs text-[#bccec1]">
          XAU/USD · gold-api.com · bukan Bid/Ask HFM
        </p>
      </div>
      <button type="button" onClick={()=>void load()} disabled={busy}
        className="work-button-secondary text-xs">
        <RefreshCw size={14} className={busy?"animate-spin":""}/>
        {busy?"Memeriksa…":"Perbarui"}
      </button>
    </div>
    <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-2xl font-bold tracking-tight tabular-nums text-white">
          {valid?"$"+spot!.price.toLocaleString("en-US",{
            minimumFractionDigits:2,maximumFractionDigits:2,
          }):"Harga belum valid"}
        </p>
        <p className="mt-1 text-[11px] text-[#bbd0c0]">
          {valid?"Waktu sumber: "+label(spot!.observedAt):
            "Tidak menampilkan angka lama sebagai harga saat ini."}
        </p>
      </div>
      <span className={"rounded-full border px-2.5 py-1 text-xs font-semibold "+
        (valid?"border-emerald-300/20 text-emerald-100":
          "border-amber-300/20 text-amber-100")}>
        {valid?"REFERENSI SEGAR":"WAIT · DATA"}
      </span>
    </div>
    {error&&<p role="status" className="mt-2 text-xs text-amber-200">{error}</p>}
    <p className="mt-3 text-[11px] leading-5 text-[#afc3b6]">
      Referensi harga tidak menghasilkan entry/SL/TP. Analisis struktur H1,
      spread, news dan kuotasi broker harus diperiksa terpisah.
      {" "}<Link href="/workspace/gold" className="font-semibold text-[#b9e6c9] underline">
        Riset Gold
      </Link>.
    </p>
  </section>;
}
