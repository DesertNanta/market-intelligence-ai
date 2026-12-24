"use client";

import {useCallback,useEffect,useState,type FormEvent} from "react";
import {ArrowDownRight,ArrowUpRight,Clock3,RefreshCcw,ShieldAlert} from "lucide-react";
import type {GoldRetestPlan} from "@/lib/gold-intraday-retest";
import type {GoldQuoteSnapshot} from "@/lib/gold-intraday-provider";

type ResponseData={
  ok:true;
  mode:"EODHD_DELAYED_INDICATIVE"|"MANUAL_QUOTE_UNVERIFIED";
  plan:GoldRetestPlan;
  quote:GoldQuoteSnapshot;
  entryReady:false;
  macro:{status:string;risk:string;checkedAt:string};
  blockingReasons:string[];
  warnings:string[];
};
type ErrorData={ok:false;code:string;message:string;note?:string};
const dollars=(n:number|null)=>n===null?"–":"$"+
  n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
function localNow(){
  const d=new Date();
  return new Date(d.valueOf()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function GoldIntradayRetestPanel(){
  const [result,setResult]=useState<ResponseData|null>(null);
  const [failure,setFailure]=useState<ErrorData|null>(null);
  const [loading,setLoading]=useState(false);
  const [bid,setBid]=useState("");
  const [ask,setAsk]=useState("");
  const [quoteAt,setQuoteAt]=useState("");
  const load=useCallback(async(manual=false)=>{
    setLoading(true);setFailure(null);
    setResult(null);
    try{
      const options:RequestInit={
        credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
      };
      if(manual){
        options.method="POST";
        options.headers={"Content-Type":"application/json",Accept:"application/json"};
        options.body=JSON.stringify({
          bid:bid.trim()?Number(bid):null,
          ask:ask.trim()?Number(ask):null,
          observedAt:quoteAt?new Date(quoteAt).toISOString():"",
        });
      }
      const response=await fetch("/api/market/gold/retest",options);
      const parsed=await response.json() as ResponseData|ErrorData;
      if(!response.ok||!parsed.ok)throw new Error(
        parsed.ok?"Tidak dapat menyusun retest.":parsed.message);
      setResult(parsed);
    }catch(e){
      setFailure({ok:false,code:"QUOTE_OR_DATA_UNAVAILABLE",
        message:e instanceof Error?e.message:"Rencana Gold tidak dapat dihitung.",
        note:"Tidak ada entry valid tanpa riwayat H1 dan quote terbaru yang terverifikasi."});
    }finally{setLoading(false);}
  },[ask,bid,quoteAt]);
  // Initial GET only once on mount. Input changes must not trigger paid requests.
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      void fetch("/api/market/gold/retest",{
        credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},
      }).then(async response=>{
        const payload=await response.json() as ResponseData|ErrorData;
        if(!response.ok||!payload.ok)
          throw new Error(payload.ok?"Analisis intraday gagal.":payload.message);
        setResult(payload);
      }).catch(e=>setFailure({
        ok:false,code:"PROVIDER_UNAVAILABLE",
        message:e instanceof Error?e.message:"Data intraday tidak tersedia.",
        note:"Periksa apakah paket EODHD mendukung Forex intraday 1 jam dan quote live-delayed.",
      }));
    },0);
    return ()=>window.clearTimeout(timer);
  },[]);
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    void load(true);
  };
  const p=result?.plan;
  const signal=p?.decision??"WAIT";
  const macroOk=result?.macro.status==="AVAILABLE"&&result.macro.risk==="MONITOR";
  return (
    <section className="work-card p-6" aria-label="XAUUSD entry retest dekat harga aktual">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-200">
            GOLD ENTRY PLANNER · H1 RETEST
          </p>
          <h2 className="mt-2 text-xl font-semibold text-white">
            XAUUSD · SELL LIMIT / BUY LIMIT dekat harga terbaru
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Otomatis membandingkan quote terbaru EODHD dengan area swing H1
            terkonfirmasi, EMA20/50, RSI14, dan ATR14.
            <strong> Sell Limit selalu di atas harga referensi; Buy Limit di bawahnya.</strong>
            Jarak maksimal 1%, bukan entry EOD lama yang sudah jauh dari pasar.
          </p>
        </div>
        <button type="button" disabled={loading} onClick={()=>void load(false)} className="work-button">
          <RefreshCcw size={16} className={loading?"animate-spin":""}/>
          {loading?"Memeriksa…":"Muat harga terbaru"}
        </button>
      </div>
      {loading&&!result&&<p className="mt-4 text-sm text-cyan-200" role="status">
        Mengambil quote Forex dan swing H1. Paket provider harus mencakup intraday dan live-delayed Forex.
      </p>}
      {failure&&(
        <div className="mt-4 rounded-xl border border-rose-400/25 bg-rose-400/[.04] p-4" role="alert">
          <p className="font-semibold text-rose-100">
            ENTRY LIVE BELUM TERSEDIA · {failure.code}
          </p>
          <p className="mt-2 text-sm text-slate-300">{failure.message}</p>
          <p className="mt-2 text-xs text-slate-400">{failure.note}</p>
        </div>
      )}
      {result&&p&&(
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-white/10 p-4">
              <p className="text-xs text-slate-500">Referensi terbaru (bukan eksekusi)</p>
              <p className="mt-2 text-2xl font-bold text-white">{dollars(result.quote.last)}</p>
              <p className="mt-1 text-xs text-slate-400">{new Date(result.quote.asOf).toLocaleString("id-ID")} · {result.mode==="EODHD_DELAYED_INDICATIVE"?"EODHD tertunda":"Bid/ask broker input manual"}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-4">
              <p className="text-xs text-slate-500">Bias teknikal H1</p>
              <p className={"mt-2 flex items-center gap-2 text-2xl font-bold "+(
                signal==="BUY"?"text-cyan-200":signal==="SELL"?"text-rose-200":"text-amber-200")}>
                {signal==="BUY"?<ArrowUpRight size={22}/>:signal==="SELL"?<ArrowDownRight size={22}/>:<Clock3 size={22}/>}
                {signal} {p.orderType?"· "+p.orderType.replace("_"," "):""}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                H1 selesai: {p.lastCompletedH1?new Date(p.lastCompletedH1).toLocaleString("id-ID"):"belum valid"}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 p-4">
              <p className="text-xs text-slate-500">Kesiapan order</p>
              <p className="mt-2 font-bold text-rose-200">BELUM SIAP EKSEKUSI</p>
              <p className="mt-1 text-xs text-slate-400">
                Makro: {result.macro.risk} · {macroOk?"Tetap periksa broker":"Blackout / sumber belum lengkap"}
              </p>
            </div>
          </div>
          {p.entry!==null&&(
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ["Pending "+p.orderType,p.entry],
                  ["Stop loss",p.stopLoss],
                  ["TP1 · "+(p.rewardRisk1??0).toFixed(2)+"R",p.takeProfit1],
                  ["TP2 · "+(p.rewardRisk2??0).toFixed(2)+"R",p.takeProfit2],
                ].map(([label,value])=>(
                  <div className="rounded-lg border border-cyan-400/15 p-3" key={String(label)}>
                    <p className="text-xs text-slate-400">{label}</p>
                    <p className="mt-2 text-xl font-semibold text-white">{dollars(value as number)}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-cyan-100">
                Jarak entry {dollars(p.distanceFromReferenceUsd)} atau {p.distanceFromReferencePercent?.toFixed(2)}%
                {" "}dari quote referensi. Ini hasil struktur H1, bukan penambahan/pengurangan dolar acak.
              </p>
            </>
          )}
          {signal==="WAIT"&&(
            <p className="rounded-lg border border-amber-400/25 p-3 text-sm text-amber-100">
              Tidak ada retracement yang lolos persyaratan; aplikasi sengaja tidak mengeluarkan level entry.
            </p>
          )}
          <div className="rounded-xl border border-white/10 p-4">
            <p className="text-sm font-semibold text-slate-100">Dasar teknikal dan syarat</p>
            <p className="mt-2 text-xs text-slate-300">
              EMA20 {dollars(p.evidence.ema20)}, EMA50 {dollars(p.evidence.ema50)},
              RSI14 {p.evidence.rsi14?.toFixed(2)??"–"},
              ATR14 {dollars(p.evidence.atr14)},
              Support {dollars(p.evidence.support)},
              Resistance {dollars(p.evidence.resistance)}.
            </p>
            {p.reasons.map((line,i)=>(
              <p className="mt-2 text-xs leading-6 text-slate-400" key={i}>{line}</p>
            ))}
            {result.blockingReasons.map((line,i)=>(
              <p className="mt-2 text-xs leading-6 text-amber-100" key={i}>{line}</p>
            ))}
          </div>
        </div>
      )}
      <form onSubmit={submit} className="mt-5 rounded-xl border border-white/10 p-4">
        <p className="text-sm font-semibold text-white">
          Opsional: masukkan kuotasi broker MT5/MT4 terbaru
        </p>
        <p className="mt-2 text-xs leading-6 text-slate-400">
          Gunakan hanya harga bid/ask XAUUSD pada broker yang digunakan, bukan harga screenshot lama.
          Jam pengamatan harus kurang dari dua menit. Isian ini tetap tidak membuktikan feed broker benar,
          dan mesin memerlukan riwayat H1 dari EODHD untuk menentukan zona teknikal.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-slate-300">Bid (USD/oz)
            <input className="work-input mt-2" type="number" step="any" min="0"
              value={bid} onChange={e=>setBid(e.target.value)} placeholder="Harga bid broker"/>
          </label>
          <label className="text-xs text-slate-300">Ask (USD/oz)
            <input className="work-input mt-2" type="number" step="any" min="0"
              value={ask} onChange={e=>setAsk(e.target.value)} placeholder="Harga ask broker"/>
          </label>
          <label className="text-xs text-slate-300">Waktu kuotasi (lokal)
            <input className="work-input mt-2" type="datetime-local"
              value={quoteAt} onChange={e=>setQuoteAt(e.target.value)}/>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="work-button-secondary"
            onClick={()=>setQuoteAt(localNow())}>Isi waktu saat ini</button>
          <button type="submit" disabled={loading} className="work-button">
            Periksa retest dari kuotasi broker
          </button>
        </div>
      </form>
      <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-amber-100">
        <ShieldAlert size={16} className="mt-1 shrink-0"/>
        Penghitungan ini bukan eksekusi broker atau verifikasi keberhasilan strategi.
        Harga EODHD Forex live-delayed dapat berbeda dari harga broker; cek minimum stop-level,
        digit, margin, swap, spread, sesi trading dan rilis CPI/NFP/FOMC.
        Jangan salin Entry/SL/TP ke MT5 sebelum dikonfirmasi terhadap kondisi broker.
      </p>
    </section>
  );
}
