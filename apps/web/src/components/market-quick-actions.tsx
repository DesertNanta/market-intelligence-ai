"use client";

import Link from "next/link";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {ArrowRight,RefreshCw,Search} from "lucide-react";

type Health={
  ok:true;version:"MARKET_OPERABILITY_V1";checkedAtUTC:string;
  eodConfigured:boolean;schedulerReady:boolean;databaseReadable:boolean;
  dailyIdx:{status:string;lastAttemptAt:string|null;generatedAt:string|null};
  liveBrokerFeed:false;providerEntitlementVerified:false;
};
const samples=["BBCA","BBRI","TLKM","BMRI","ASII"];
const time=(value:string|null)=>value?
  new Date(value).toLocaleString("id-ID",{
    timeZone:"Asia/Jakarta",dateStyle:"medium",timeStyle:"short",
  })+" WIB":"Belum ada";

export function MarketQuickActions(){
  const router=useRouter();
  const [symbol,setSymbol]=useState("");
  const [inputError,setInputError]=useState("");
  const [health,setHealth]=useState<Health|null>(null);
  const [healthError,setHealthError]=useState("");
  const [checking,setChecking]=useState(true);
  const check=useCallback(async()=>{
    setChecking(true);
    try{
      const res=await fetch("/api/market/health",{
        credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(12000),
      });
      const body=await res.json() as Health&{message?:string};
      if(!res.ok||!body.ok||body.version!=="MARKET_OPERABILITY_V1")
        throw Error(body.message??"Pemeriksaan sumber tidak dapat dilakukan.");
      setHealth(body);setHealthError("");
    }catch(e){
      setHealth(null);
      setHealthError(e instanceof Error?e.message:"Status sumber tidak tersedia.");
    }finally{setChecking(false);}
  },[]);
  useEffect(()=>{
    const task=window.setTimeout(()=>void check(),0);
    return()=>window.clearTimeout(task);
  },[check]);
  const openSymbol=(raw:string)=>{
    const code=raw.trim().toUpperCase().replace(/\.JK$/,"");
    if(!/^[A-Z0-9]{2,7}$/.test(code)){
      setInputError("Masukkan kode saham BEI yang benar, misalnya BBCA atau TLKM.");
      return;
    }
    setInputError("");
    router.push("/workspace/stock?q="+encodeURIComponent(code));
  };
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();openSymbol(symbol);
  };
  return <section className="rounded-2xl border border-[#486051] bg-[#1d2e28] p-4 sm:p-5"
    aria-label="Mulai analisis pasar">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#b1dcc1]">
          MULAI DARI SINI
        </p>
        <h2 className="mt-1 text-lg font-semibold text-white">
          Analisis langsung, tanpa menunggu scanner harian
        </h2>
        <p className="mt-1 text-xs leading-5 text-[#c6d8cb]">
          Pilih saham untuk meminta indikator, chart dan rencana bersyarat dari histori EODHD.
          Jika sumber tidak tersedia, alasan kegagalan ditampilkan — bukan angka buatan.
        </p>
      </div>
      <Link href="/workspace/gold/news" className="text-xs font-semibold text-[#b9ead0] underline">
        Buka semua news
      </Link>
    </div>
    <form onSubmit={submit} className="mt-4 flex flex-wrap gap-2">
      <label className="min-w-[150px] flex-1">
        <span className="sr-only">Kode saham BEI</span>
        <input className="work-input w-full" value={symbol}
          onChange={event=>{setSymbol(event.target.value);setInputError("");}}
          placeholder="Ketik BBCA, BBRI, TLKM..." maxLength={10}
          autoComplete="off" aria-label="Kode saham BEI"/>
      </label>
      <button type="submit" className="work-button min-h-[42px]">
        <Search size={16}/> Analisis saham <ArrowRight size={15}/>
      </button>
    </form>
    {inputError&&<p role="alert" className="mt-2 text-xs text-amber-200">{inputError}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      {samples.map(code=><button key={code} type="button"
        className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-[#d8eadc] hover:border-[#a8d8bd]"
        onClick={()=>openSymbol(code)}>{code}</button>)}
      <Link href="/workspace/gold/news" className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-[#d8eadc]">
        News High Impact XAUUSD
      </Link>
      <Link href="/workspace/mobile" className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-[#d8eadc]">
        Tampilan HP
      </Link>
    </div>
    <div className="mt-4 border-t border-white/10 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[#d4e6d8]">
          Kondisi sumber analisis
        </h3>
        <button type="button" onClick={()=>void check()} disabled={checking}
          className="inline-flex items-center gap-1.5 text-xs text-[#b4ddc4] underline">
          <RefreshCw size={13} className={checking?"animate-spin":""}/>
          {checking?"Memeriksa…":"Cek ulang sumber"}
        </button>
      </div>
      {healthError&&<p role="alert" className="mt-2 text-xs text-amber-200">
        {healthError}
      </p>}
      {health&&<div className="mt-2 grid gap-2 text-xs text-[#c2d4c8] sm:grid-cols-2">
        <p>EODHD: <strong className="text-white">{health.eodConfigured?
          "Token terpasang; hak akses API belum diuji":"Token belum ada"}</strong></p>
        <p>Scanner BEI harian: <strong className="text-white">
          {health.schedulerReady&&health.dailyIdx.status==="READY"?
            "Ada hasil scan":health.schedulerReady?
              "Terkonfigurasi; hasil belum READY":"Belum diaktifkan"}
        </strong></p>
        <p>Database scanner: <strong className="text-white">
          {health.databaseReadable?health.dailyIdx.status:"Tidak dapat dibaca"}</strong></p>
        <p>Hasil terakhir: <strong className="text-white">
          {time(health.dailyIdx.generatedAt)}</strong></p>
        {!health.schedulerReady&&<p className="sm:col-span-2 text-amber-100">
          Scan otomatis perlu konfigurasi kredensial cron dan penerbit di server.
          Pencarian saham manual tetap dapat digunakan dengan paket API yang mendukung.
        </p>}
        <p className="sm:col-span-2 text-[11px] text-[#a9c0b0]">
          Token terpasang tidak berarti kuota atau paket fundamental tersedia.
          Tidak ada transaksi broker otomatis.
        </p>
      </div>}
      {!health&&!healthError&&<p className="mt-2 text-xs text-[#b0c8b8]">
        Sedang memeriksa data dan konfigurasi tanpa menampilkan kredensial...
      </p>}
    </div>
  </section>;
}
