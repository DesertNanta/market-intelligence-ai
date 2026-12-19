"use client";
import {useCallback,useEffect,useState} from "react";
import type {UsMacroEvent} from "@/lib/us-macro-high-impact";

type Reminder={id:string;event_id:string;kind:string;source:string;event_at:string;
  status:"ARMED"|"INFLIGHT"|"RETRY"|"SENT"|"FAILED"|"EXPIRED"|"CANCELLED"};
const wita=(d:string)=>new Date(d).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",dateStyle:"medium",timeStyle:"short"})+" WITA";

export function OfficialMacroReminderPanel({events}:{events:UsMacroEvent[]}){
  const [existing,setExisting]=useState<Reminder[]>([]);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [ready,setReady]=useState(false);
  const load=useCallback(async()=>{
    try{
      const res=await fetch("/api/cloud/news/reminders",{
        credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(9000),
      });
      const data=await res.json() as {ok:boolean;reminders?:Reminder[]};
      if(!res.ok||!data.ok||!Array.isArray(data.reminders))throw Error();
      setExisting(data.reminders);setError("");
    }catch{setError("Status pengingat Telegram belum dapat dibaca.");}
    finally{setReady(true);}
  },[]);
  useEffect(()=>{void load();},[load]);
  async function save(eventId:string){
    if(busy)return;
    setBusy(eventId);setError("");
    try{
      const res=await fetch("/api/cloud/news/reminders",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({eventId}),
      });
      const result=await res.json() as {ok:boolean;message?:string;code?:string};
      if(!res.ok||!result.ok)
        throw Error(result.message??(result.code==="ALREADY_SCHEDULED"?
          "Pengingat sebelumnya sudah tersimpan.":"Jadwal resmi tidak dapat diverifikasi atau Telegram belum aktif."));
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Gagal menyimpan pengingat.");}
    finally{setBusy(null);}
  }
  async function cancel(id:string){
    if(busy)return;
    setBusy(id);setError("");
    try{
      const res=await fetch("/api/cloud/news/reminders",{
        method:"PATCH",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({id}),
      });
      const data=await res.json() as {ok:boolean;cancelled?:boolean};
      if(!res.ok||!data.ok||!data.cancelled)throw Error();
      await load();
    }catch{setError("Pengingat tidak dapat dibatalkan; periksa status terbarunya.");}
    finally{setBusy(null);}
  }
  const upcoming=events.filter(e=>
    !e.allDayEastern&&["CPI","PPI","NFP","PCE","GDP","RETAIL_SALES","JOLTS","ECI"].includes(e.kind)
    &&Date.parse(e.atUTC)>Date.now()+32*60_000
    &&Date.parse(e.atUTC)<Date.now()+14*86400_000).slice(0,8);
  return <section className="mt-4 rounded-xl border border-cyan-200/20 bg-cyan-200/[.035] p-4"
    aria-label="Pengingat Telegram jadwal berita resmi">
    <h3 className="text-sm font-semibold text-cyan-100">Pengingat berita AS ke Telegram · H-30 menit</h3>
    <p className="mt-2 text-xs leading-5 text-slate-300">
      Opsional. Hanya jadwal rilis dengan jam yang diverifikasi server dari BLS,
      BEA atau Census. Jadwal bisa berubah setelah disimpan. FOMC hanya diketahui
      tanggal rapatnya, sehingga jam pernyataan tidak diasumsikan.
      Pesan hanya pengingat, bukan hasil news atau sinyal BUY/SELL.
    </p>
    {upcoming.length===0&&<p className="mt-3 text-xs text-amber-100">
      Tidak ada acara berjam resmi yang memenuhi syarat pengingat saat ini.
    </p>}
    <div className="mt-3 space-y-2">
      {upcoming.map(e=>{
        const saved=existing.find(v=>v.event_id===e.id&&v.status!=="CANCELLED");
        return <div key={e.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 p-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-100">{e.kind} · {e.label}</p>
            <p className="mt-1 text-xs text-slate-400">{wita(e.atUTC)}</p>
            {saved&&<p className="mt-1 text-xs text-cyan-100">Status: {saved.status}</p>}
          </div>
          {saved?.status==="ARMED"?
            <button type="button" disabled={!!busy||!ready}
              className="work-button-secondary text-xs"
              onClick={()=>void cancel(saved.id)}>Batalkan</button>:
            saved?
              <span className="text-xs text-slate-300">{saved.status}</span>:
              <button type="button" disabled={!!busy||!ready}
                className="work-button text-xs"
                onClick={()=>void save(e.id)}>
                {busy===e.id?"Menyimpan…":"Ingatkan lewat Telegram"}
              </button>}
        </div>;
      })}
    </div>
    {error&&<p role="alert" className="mt-3 text-xs text-rose-200">{error}</p>}
  </section>;
}
