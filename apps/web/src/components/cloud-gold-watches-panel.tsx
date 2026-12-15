"use client";
import {useCallback,useEffect,useState} from "react";
type Watch={id:string;direction:"ABOVE"|"BELOW";target_price:string|number;
  status:"ACTIVE"|"TRIGGERED";created_at:string;
  triggered_at:string|null;triggered_price:string|number|null};
type WatchDiagnostic={id:string;state:string;explanation:string};
type SpotMonitor={source:string;sampledAt:string|null;
  lastSamplePrice:string|number|null;checkedAt:string;sampleAvailable:boolean};
const fmt=(n:number)=>n.toLocaleString("en-US",{
  minimumFractionDigits:2,maximumFractionDigits:2,
});
export function CloudGoldWatchesPanel(){
  const [watches,setWatches]=useState<Watch[]>([]);
  const [diagnostics,setDiagnostics]=useState<WatchDiagnostic[]>([]);
  const [spotMonitor,setSpotMonitor]=useState<SpotMonitor|null>(null);
  const [monitorError,setMonitorError]=useState("");
  const [direction,setDirection]=useState<"ABOVE"|"BELOW">("ABOVE");
  const [price,setPrice]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    try{
      const res=await fetch("/api/cloud/gold/watch",{cache:"no-store",
        credentials:"same-origin",headers:{Accept:"application/json"}});
      const json=await res.json() as {ok:boolean;watches?:Watch[];
        diagnostics?:WatchDiagnostic[];spotMonitor?:SpotMonitor};
      if(!res.ok||!json.ok||!Array.isArray(json.watches))
        throw Error("Tidak dapat membaca pantauan cloud.");
      setWatches(json.watches);
      setDiagnostics(Array.isArray(json.diagnostics)?json.diagnostics:[]);
      setSpotMonitor(json.spotMonitor??null);
      setMonitorError("");
    }catch{
      // Keep last rows, but make loss of contact visible instead of implying live monitoring.
      setMonitorError("Tidak dapat memperbarui status pantauan dari server.");
    }
  },[]);
  useEffect(()=>{
    const t=window.setTimeout(()=>{void load();},0);
    const every=window.setInterval(()=>{void load();},60_000);
    document.addEventListener("visibilitychange",load);
    return ()=>{window.clearTimeout(t);window.clearInterval(every);
      document.removeEventListener("visibilitychange",load);};
  },[load]);
  async function add(){
    if(busy)return;
    const targetPrice=Number(price);
    if(!Number.isFinite(targetPrice)||targetPrice<100||targetPrice>100000||
       Math.round(targetPrice*100)/100!==targetPrice){
      setError("Masukkan harga spot dalam USD dengan maksimal dua desimal.");return;
    }
    setBusy(true);setError("");
    try{
      const res=await fetch("/api/cloud/gold/watch",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({direction,targetPrice}),
      });
      if(!res.ok)throw Error(res.status===429?"Maksimum 10 level aktif.":"Gagal menyimpan level.");
      setPrice("");await load();
    }catch(e){setError(e instanceof Error?e.message:"Gagal menyimpan level.");}
    finally{setBusy(false);}
  }
  async function cancel(id:string){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const res=await fetch("/api/cloud/gold/watch",{
        method:"PATCH",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({id}),
      });
      if(!res.ok)throw Error("Tidak dapat membatalkan level.");
      await load();
    }catch{setError("Gagal membatalkan level pantau.");}
    finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-[#343d3d] bg-[#1a2024] p-5"
    aria-label="Level harga spot pribadi">
    <h2 className="text-base font-semibold text-[#ecf0eb]">
      Pantau level spot dari HP
    </h2>
    <p className="mt-2 text-xs leading-5 text-[#b8c5bd]">
      Supabase memeriksa persilangan dua sampel spot sekitar setiap lima menit
      meski laptop mati. Hasil muncul di sini ketika aplikasi HP dibuka.
      Bukan candle HFM, bukan push notification, dan dapat melewatkan sentuhan
      harga yang hanya berlangsung di antara dua sampel.
    </p>
    <div className="mt-3 rounded-lg border border-white/10 bg-white/[.025] p-3 text-xs leading-5 text-[#cad6ca]">
      <p className="font-semibold">Sampel terakhir yang dipantau server</p>
      <p className="mt-1">{spotMonitor?.sampleAvailable&&
        spotMonitor.lastSamplePrice!==null&&spotMonitor.sampledAt?
        "$"+fmt(Number(spotMonitor.lastSamplePrice))+" · "+
        new Date(spotMonitor.sampledAt).toLocaleString("id-ID",{timeZone:"Asia/Makassar",
          day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+" WITA":
        "Belum tersedia; notifikasi tidak bisa dianggap real-time."}</p>
      <p className="mt-1 text-[11px] text-[#aebdb3]">
        Harga independen Gold API (bukan HFM). Sampel sekitar 5 menit,
        dapat terlambat dan melewatkan sentuhan harga singkat.
      </p>
    </div>
    {monitorError&&<p role="alert" className="mt-2 text-xs text-amber-200">{monitorError}</p>}
    <div className="mt-4 flex flex-wrap items-end gap-2">
      <label className="min-w-[105px] flex-1 text-xs text-[#b9c5bd]">
        Pantau saat harga
        <select value={direction} onChange={e=>setDirection(e.target.value as "ABOVE"|"BELOW")}
          disabled={busy} className="work-input mt-1">
          <option value="ABOVE">Naik melewati</option>
          <option value="BELOW">Turun melewati</option>
        </select>
      </label>
      <label className="min-w-[125px] flex-[1.3] text-xs text-[#b9c5bd]">
        Harga spot USD
        <input className="work-input mt-1" type="number" min="100" max="100000"
          step=".01" inputMode="decimal" value={price} disabled={busy}
          placeholder="Contoh 3800.00" onChange={e=>setPrice(e.target.value)}/>
      </label>
      <button className="work-button" type="button" disabled={busy||!price}
        onClick={()=>void add()}>Simpan level</button>
    </div>
    {error&&<p role="alert" className="mt-2 text-xs text-[#e5c3ae]">{error}</p>}
    {watches.length===0?<p className="mt-4 text-xs text-[#aebbb5]">
      Belum ada level yang sedang dipantau.
    </p>:<div className="mt-4 space-y-2">
      {watches.map(w=><div key={w.id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#37423e] p-3">
        <div>
          <p className="text-sm font-semibold text-[#e3eae5]">
            {w.direction==="ABOVE"?"Naik melewati ":"Turun melewati "}
            {fmt(Number(w.target_price))}
          </p>
          <p className="mt-1 text-xs text-[#b5c3b9]">
            {w.status==="TRIGGERED"
              ?"TERSENTUH pada sampel spot "+
                (w.triggered_price===null?"—":fmt(Number(w.triggered_price)))
              :"AKTIF · menunggu persilangan sampel"}
          </p>
          {diagnostics.find(d=>d.id===w.id)&&<p className="mt-1 max-w-[440px] text-xs leading-5 text-[#e5d2a3]">
            {diagnostics.find(d=>d.id===w.id)?.explanation}
          </p>}
        </div>
        {w.status==="ACTIVE"?<button disabled={busy} type="button"
          onClick={()=>void cancel(w.id)}
          className="text-xs font-semibold text-[#cebdb1] underline">
          Batalkan</button>:<span className="text-xs font-semibold text-[#badac4]">
          TERCATAT
        </span>}
      </div>)}
    </div>}
  </section>;
}
