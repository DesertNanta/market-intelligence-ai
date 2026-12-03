"use client";

import {useMemo,useState} from "react";
import {
  HFM_MT5_TIMEFRAMES,
  type HfmMt5Snapshot,type HfmMt5Bar,type HfmTimeframe,
} from "@/lib/hfm-mt5-bridge";
import {emaSeries} from "@/lib/hfm-mt5-technical";

const WIDTH=1000,HEIGHT=366;
const LEFT=18,RIGHT=86,TOP=18,PRICE_BOTTOM=265;
const VOLUME_TOP=280,VOLUME_BOTTOM=327;
const maxVisible=72;
const fmt=(v:number,digits:number)=>v.toFixed(Math.min(8,Math.max(0,digits)));
const yCoord=(v:number,hi:number,lo:number)=>
  TOP+(hi-v)/(hi-lo)*(PRICE_BOTTOM-TOP);
type Plan={entry:number|null;stopLoss:number|null;takeProfit:number|null};
type LineInfo={name:string;value:number;color:string};

function pathFromSeries(values:number[],first:number,high:number,low:number,step:number){
  const points:string[]=[];
  for(let i=first;i<values.length;i++){
    if(!Number.isFinite(values[i]))continue;
    points.push((points.length===0?"M":"L")+
      (LEFT+(i-first+.5)*step).toFixed(2)+","+
      yCoord(values[i],high,low).toFixed(2));
  }
  return points.join(" ");
}

/** Client-only read-only broker chart. Does not query a remote price service. */
export function HfmGoldChart({
  snapshot,fresh,plan,
}:{
  snapshot:HfmMt5Snapshot|null;fresh:boolean;plan?:Plan;
}){
  const [timeframe,setTimeframe]=useState<HfmTimeframe>("M15");
  const chart=useMemo(()=>{
    const tf=snapshot?.timeframes[timeframe];
    const bars=tf?.bars;
    if(!bars||bars.length<2)return null;
    const first=Math.max(0,bars.length-maxVisible);
    const visible=bars.slice(first);
    const closes=bars.map(v=>v.close);
    const ema20=emaSeries(closes,20),ema50=emaSeries(closes,50);
    const prices=[...visible.map(v=>v.high),...visible.map(v=>v.low),
      ...ema20.slice(first).filter(Number.isFinite),
      ...ema50.slice(first).filter(Number.isFinite)];
    const low=Math.min(...prices),high=Math.max(...prices);
    if(!Number.isFinite(high)||!Number.isFinite(low)||high<=low)return null;
    const spread=(high-low)*.09;
    const domainHigh=high+spread,domainLow=Math.max(.001,low-spread);
    const step=(WIDTH-LEFT-RIGHT)/visible.length;
    const volumeMax=Math.max(1,...visible.map(v=>v.tickVolume));
    const digits=snapshot.specification?.digits??2;
    const ticks=Array.from({length:5},(_,i)=>
      domainLow+(domainHigh-domainLow)*i/4);
    const overlay:LineInfo[]=[];
    if(fresh&&snapshot.quote){
      overlay.push({name:"BID",value:snapshot.quote.bid,color:"#67e8f9"});
      overlay.push({name:"ASK",value:snapshot.quote.ask,color:"#fbbf24"});
    }
    if(fresh&&plan?.entry!==null&&plan?.entry!==undefined)
      overlay.push({name:"ENTRY",value:plan.entry,color:"#c4b5fd"});
    if(fresh&&plan?.stopLoss!==null&&plan?.stopLoss!==undefined)
      overlay.push({name:"SL",value:plan.stopLoss,color:"#fda4af"});
    if(fresh&&plan?.takeProfit!==null&&plan?.takeProfit!==undefined)
      overlay.push({name:"TP",value:plan.takeProfit,color:"#86efac"});
    return {visible,first,ema20,ema50,domainHigh,domainLow,step,
      volumeMax,digits,ticks,overlay};
  },[snapshot,timeframe,fresh,plan?.entry,plan?.stopLoss,plan?.takeProfit]);
  const tfButtons=Object.keys(HFM_MT5_TIMEFRAMES) as HfmTimeframe[];
  return (
    <div className="rounded-xl border border-white/10 p-4" aria-label="Chart candlestick XAUUSDc HFM">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            Chart broker HFM · XAUUSDc
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            72 candle tertutup terakhir · EMA20/50 · volume tick MT5
          </p>
        </div>
        <div role="group" aria-label="Timeframe chart HFM MT5"
          className="flex gap-1 rounded-lg border border-white/10 p-1">
          {tfButtons.map(tf=>(
            <button type="button" key={tf} onClick={()=>setTimeframe(tf)}
              aria-pressed={tf===timeframe}
              className={"rounded-md px-3 py-2 text-xs font-semibold "+
                (tf===timeframe?"bg-cyan-400/20 text-cyan-100":
                  "text-slate-300 hover:bg-white/10")}>
              {tf}
            </button>
          ))}
        </div>
      </div>
      {!fresh&&(
        <p role="status" className="mt-3 rounded-lg border border-amber-400/20 p-3 text-xs text-amber-100">
          WAIT — data broker tidak segar. Chart berikut hanya histori;
          garis harga BID/ASK dan level setup tidak ditampilkan.
        </p>
      )}
      {chart?(
        <div className="mt-3 overflow-hidden rounded-lg border border-white/10 bg-slate-950/40">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img"
            aria-label={`Candlestick ${timeframe} HFM XAUUSDc dengan EMA20, EMA50 dan volume tick, tidak memuat candle berjalan`}
            className="h-auto w-full" preserveAspectRatio="xMidYMid meet">
            {chart.ticks.map((price,i)=>(
              <g key={i}>
                <line x1={LEFT} x2={WIDTH-RIGHT+8}
                  y1={yCoord(price,chart.domainHigh,chart.domainLow)}
                  y2={yCoord(price,chart.domainHigh,chart.domainLow)}
                  stroke="#334155" strokeWidth=".8" strokeDasharray="3 5"/>
                <text x={WIDTH-RIGHT+12}
                  y={yCoord(price,chart.domainHigh,chart.domainLow)+4}
                  fill="#94a3b8" fontSize="11">{fmt(price,chart.digits)}</text>
              </g>
            ))}
            {chart.visible.map((bar:HfmMt5Bar,i)=>{
              const x=LEFT+(i+.5)*chart.step;
              const green=bar.close>=bar.open;
              const color=green?"#34d399":"#fb7185";
              const openY=yCoord(bar.open,chart.domainHigh,chart.domainLow);
              const closeY=yCoord(bar.close,chart.domainHigh,chart.domainLow);
              const highY=yCoord(bar.high,chart.domainHigh,chart.domainLow);
              const lowY=yCoord(bar.low,chart.domainHigh,chart.domainLow);
              const bodyWidth=Math.max(2,chart.step*.62);
              const volHeight=(bar.tickVolume/chart.volumeMax)*(VOLUME_BOTTOM-VOLUME_TOP);
              return (
                <g key={bar.time}>
                  <line x1={x} x2={x} y1={highY} y2={lowY}
                    stroke={color} strokeWidth="1.2"/>
                  <rect x={x-bodyWidth/2} y={Math.min(openY,closeY)}
                    width={bodyWidth} height={Math.max(1.2,Math.abs(closeY-openY))}
                    rx=".5" fill={color}/>
                  <rect x={x-bodyWidth/2} y={VOLUME_BOTTOM-volHeight}
                    width={bodyWidth} height={volHeight} fill={color} opacity=".40"/>
                  {(i===0||i===chart.visible.length-1||i%12===0)&&(
                    <text x={x} y={HEIGHT-16} fill="#94a3b8"
                      textAnchor={i===0?"start":i===chart.visible.length-1?"end":"middle"}
                      fontSize="10">
                      {new Date(bar.time).toLocaleDateString("id-ID",{
                        day:"2-digit",month:"2-digit",timeZone:"Asia/Makassar",
                      })+" "+new Date(bar.time).toLocaleTimeString("id-ID",{
                        hour:"2-digit",minute:"2-digit",timeZone:"Asia/Makassar",
                      })}
                    </text>
                  )}
                </g>
              );
            })}
            <path d={pathFromSeries(chart.ema20,chart.first,
                chart.domainHigh,chart.domainLow,chart.step)}
              fill="none" stroke="#fbbf24" strokeWidth="1.7"/>
            <path d={pathFromSeries(chart.ema50,chart.first,
                chart.domainHigh,chart.domainLow,chart.step)}
              fill="none" stroke="#60a5fa" strokeWidth="1.7"/>
            {chart.overlay.filter(line=>
              line.value>=chart.domainLow&&line.value<=chart.domainHigh
            ).map(line=>{
              const y=yCoord(line.value,chart.domainHigh,chart.domainLow);
              return (
                <g key={line.name}>
                  <line x1={LEFT} x2={WIDTH-RIGHT} y1={y} y2={y}
                    stroke={line.color} strokeDasharray="6 4" opacity=".80"/>
                  <text x={WIDTH-RIGHT+12} y={y-4} fill={line.color}
                    fontSize="11" fontWeight="bold">{line.name}</text>
                </g>
              );
            })}
            <text x={LEFT} y={VOLUME_TOP-4} fill="#94a3b8" fontSize="10">
              TICK VOL
            </text>
          </svg>
        </div>
      ):(
        <p className="mt-3 text-xs text-slate-400">
          Histori candle HFM belum tersedia untuk timeframe ini.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-300">
        <span><span className="text-emerald-300">●</span> Candle naik</span>
        <span><span className="text-rose-300">●</span> Candle turun</span>
        <span><span className="text-amber-300">━</span> EMA20</span>
        <span><span className="text-blue-300">━</span> EMA50</span>
        <span><span className="text-cyan-300">┄</span> Bid HFM (bila LIVE)</span>
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-400">
        Seluruh waktu label dalam WITA. Chart ini hanya menampilkan candle
        yang sudah selesai dan berfungsi sebagai visualisasi riwayat pasar,
        bukan fasilitas penempatan order.
      </p>
    </div>
  );
}
