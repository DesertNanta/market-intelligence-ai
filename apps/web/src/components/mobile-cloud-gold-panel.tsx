"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {ExternalLink,RefreshCw,Smartphone,Wifi,WifiOff,ShieldCheck} from "lucide-react";
import type {CloudSpotQuote,CloudSpotTrend} from "@/lib/cloud-gold-spot";

type Payload={
  ok:boolean;version:"CLOUD_GOLD_REFERENCE_V1";
  state:"SPOT_REFERENCE_FRESH"|"SPOT_REFERENCE_STALE"|"NO_SOURCE";
  price:CloudSpotQuote|null;trend:CloudSpotTrend;
  source:string;snapshotHistoryKind:string;
  phoneAvailable:true;hfmLiveAvailable:false;executableSignal:"WAIT";
  entry:null;stopLoss:null;takeProfit:null;
  tradeReady:false;automaticOrders:false;
  note:string;fetchedAt:string;
};
const fmt=(v:number)=>v.toLocaleString("en-US",{
  minimumFractionDigits:2,maximumFractionDigits:2,
});
const clock=(v:string)=>new Date(v).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",day:"numeric",month:"short",
  hour:"2-digit",minute:"2-digit",second:"2-digit",
});
export function MobileCloudGoldPanel(){
  const [value,setValue]=useState<Payload|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const refresh=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setLoading(true);
    try{
      const res=await fetch("/api/cloud/gold",{
        cache:"no-store",credentials:"same-origin",
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(11000),
      });
      const json=await res.json() as Partial<Payload>;
      if(res.status===401){setValue(null);setError("Sesi berakhir. Login kembali.");return;}
      if(!res.ok||json.ok!==true||
         json.version!=="CLOUD_GOLD_REFERENCE_V1"||
         json.tradeReady!==false||json.automaticOrders!==false||
         json.executableSignal!=="WAIT"||
         json.hfmLiveAvailable!==false||json.entry!==null)
        throw Error("Sumber cloud tidak lolos verifikasi.");
      setValue(json as Payload);setError("");
    }catch{
      setValue(null);
      setError("Koneksi atau sumber harga cloud gagal. Tidak ada sinyal yang dapat dipercaya.");
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{
    const t=window.setTimeout(()=>{void refresh();},0);
    const interval=window.setInterval(()=>{void refresh();},60_000);
    const onVisible=()=>{if(document.visibilityState==="visible")void refresh();};
    document.addEventListener("visibilitychange",onVisible);
    window.addEventListener("online",onVisible);
    return ()=>{
      window.clearTimeout(t);window.clearInterval(interval);
      document.removeEventListener("visibilitychange",onVisible);
      window.removeEventListener("online",onVisible);
    };
  },[refresh]);
  const fresh=value?.state==="SPOT_REFERENCE_FRESH";
  const price=value?.price;
  return <div className="space-y-4">
    <section className="rounded-2xl border border-[#34403d] bg-[#1b2326] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-[#a6c5b8]">
            GOLD · MODE CLOUD
          </p>
          <h2 className="mt-2 text-lg font-semibold text-[#e7eeea]">
            Referensi XAU/USD dari internet
          </h2>
          <p className="mt-1 text-xs leading-5 text-[#aebbb5]">
            Berjalan di hosting cloud, tidak bergantung pada laptop.
            BUKAN harga atau spread HFM XAUUSDc.
          </p>
        </div>
        <button type="button" disabled={loading} onClick={()=>void refresh()}
          className="work-button-secondary text-xs"
          aria-label="Perbarui harga cloud">
          <RefreshCw size={14} className={loading?"animate-spin":""}/>
          {loading?"Memeriksa…":"Perbarui"}
        </button>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[#acbcb6]">Harga spot · USD per troy oz</p>
          <p className="mt-1 text-[36px] font-semibold tracking-tight tabular-nums text-[#eaf0eb]">
            {price?fmt(price.price):"—"}
          </p>
          {price&&<p className="mt-1 text-xs text-[#aebbb6]">
            Update sumber: {clock(price.observedAt)} WITA
          </p>}
        </div>
        <span className={"inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold "+(
          fresh?"border-[#486155] bg-[#243a32] text-[#c8e0d1]":
            "border-[#5a4940] bg-[#382c29] text-[#e6c7b2]")}>
          {fresh?<Wifi size={14}/>:<WifiOff size={14}/>}
          {fresh?"SPOT SEGAR":value?.state==="SPOT_REFERENCE_STALE"?
            "HARGA LAMA":"TIDAK TERSEDIA"}
        </span>
      </div>
      {error&&<p role="alert" className="mt-3 text-sm text-[#e9c8b1]">{error}</p>}
      <p className="mt-4 text-xs leading-5 text-[#b5c3bd]">
        {value?.note??"Menunggu referensi harga yang terverifikasi."}
      </p>
    </section>

    <section className="rounded-2xl border border-[#343d3d] bg-[#1a2024] p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#aebbb6]">Sinyal entry broker</p>
          <p className="mt-1 text-2xl font-semibold text-[#ead4b7]">WAIT</p>
        </div>
        <ShieldCheck size={24} className="text-[#b6c6ba]"/>
      </div>
      <p className="mt-3 text-sm leading-6 text-[#d3dbd6]">
        Tanpa feed candle HFM M5/M15/H1/H4 saat laptop mati, aplikasi
        tidak dapat memverifikasi harga entry, SL, TP, dan spread broker.
        Referensi spot tidak diubah menjadi perintah trading.
      </p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {["Entry","Stop Loss","Take Profit"].map(label=>
          <div key={label} className="rounded-lg bg-[#252d30] p-3 text-center">
            <p className="text-[11px] text-[#b3beb9]">{label}</p>
            <p className="mt-1 font-semibold text-[#e6e9e6]">—</p>
          </div>)}
      </div>
      {value?.trend&&<div className="mt-4 rounded-lg border border-[#3a4642] p-3">
        <p className="text-xs font-semibold text-[#c5d4c8]">
          Tren referensi 1 jam (sampel, bukan candle)
        </p>
        <p className="mt-1 text-sm text-[#dce3df]">
          {value.trend.status==="REFERENCE_TREND"
            ?(value.trend.direction==="UP"?"Naik":value.trend.direction==="DOWN"?
              "Turun":"Relatif datar")+
              " · "+(value.trend.changeUsd??0).toFixed(2)+" USD"
            :"Sampel belum cukup atau belum teratur."}
        </p>
        <p className="mt-1 text-[11px] text-[#adbbb4]">
          Hanya perubahan spot historis; bukan sinyal beli/jual.
        </p>
      </div>}
    </section>

    <section className="rounded-2xl border border-[#343d3d] bg-[#1a2024] p-5">
      <p className="text-sm font-semibold text-[#e9efea]">Entry manual dari HP</p>
      <p className="mt-2 text-xs leading-5 text-[#b8c5bd]">
        Jika Anda memutuskan trading berdasarkan analisis dan risiko sendiri,
        buka aplikasi MetaTrader 5 di HP, pilih akun HFM yang benar,
        lalu verifikasi Bid/Ask, spread, lot, SL dan TP sebelum mengonfirmasi
        order di MT5. Aplikasi ini tidak mengirim order.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a className="work-button" href="https://www.metatrader5.com/en/mobile-trading"
          target="_blank" rel="noopener noreferrer">
          <ExternalLink size={15}/> Halaman resmi MT5 Mobile
        </a>
        <Link href="/workspace/gold" className="work-button-secondary">
          Analisis Gold lengkap
        </Link>
        <Link href="/workspace/history" className="work-button-secondary">
          Jurnal trading
        </Link>
      </div>
    </section>

    <p className="text-xs leading-5 text-[#a8b8ae]">
      <Smartphone size={14} className="mr-1 inline-block align-[-2px]"/>
      Buka halaman ini lewat HP dan pilih “Tambahkan ke Layar Utama”.
      Saat dibuka, harga diambil kembali dari cloud. Menutup browser
      tidak berarti analisis broker berjalan atau notifikasi otomatis aktif.
    </p>
  </div>;
}
