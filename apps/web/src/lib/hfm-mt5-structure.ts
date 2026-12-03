/**
 * Conservative, closed-candle market-structure observations for HFM XAUUSDc.
 * These are deterministic descriptions, NOT predictive SMC trade triggers.
 * A two-sided swing pivot becomes known only after 2 following bars close.
 */
import type {HfmMt5Bar} from "./hfm-mt5-bridge.ts";

export type StructureSide="BULLISH"|"BEARISH";
export type StructureEvent={
  kind:"BOS"|"CHoCH";
  side:StructureSide;
  at:string;level:number;close:number;barsAgo:number;
};
export type LiquiditySweep={
  side:StructureSide;
  at:string;level:number;wick:number;barsAgo:number;
};
export type FairValueGap={
  side:StructureSide;
  at:string;low:number;high:number;barsAgo:number;
};
export type MarketStructure={
  lastEvent:StructureEvent|null;
  lastSwingHigh:number|null;
  lastSwingLow:number|null;
  lastSweep:LiquiditySweep|null;
  nearestUntouchedFvg:FairValueGap|null;
};

function valid(b:HfmMt5Bar):boolean{
  return Number.isFinite(b.high)&&Number.isFinite(b.low)&&
    Number.isFinite(b.open)&&Number.isFinite(b.close)&&
    b.low>0&&b.high>=Math.max(b.open,b.close,b.low)&&
    b.low<=Math.min(b.open,b.close);
}

export function inspectMarketStructure(
  bars:HfmMt5Bar[],tickSize=.01,
):MarketStructure{
  const empty:MarketStructure={
    lastEvent:null,lastSwingHigh:null,lastSwingLow:null,
    lastSweep:null,nearestUntouchedFvg:null,
  };
  if(bars.length<20||bars.some(b=>!valid(b))||
    !Number.isFinite(tickSize)||tickSize<=0)return empty;
  let latestHigh:{price:number;index:number}|null=null;
  let latestLow:{price:number;index:number}|null=null;
  let lastHighBreak=-1,lastLowBreak=-1;
  let precedingSide:StructureSide|null=null;
  let lastEvent:StructureEvent|null=null;
  let lastSweep:LiquiditySweep|null=null;
  // Only process confirmed closed candles, never ask for a future bar.
  for(let k=4;k<bars.length;k++){
    const candidate=k-2;
    const p=bars[candidate];
    if(p.high>bars[candidate-1].high&&p.high>bars[candidate-2].high&&
      p.high>bars[candidate+1].high&&p.high>bars[candidate+2].high)
      latestHigh={price:p.high,index:candidate};
    if(p.low<bars[candidate-1].low&&p.low<bars[candidate-2].low&&
      p.low<bars[candidate+1].low&&p.low<bars[candidate+2].low)
      latestLow={price:p.low,index:candidate};
    const close=bars[k].close;
    const up=latestHigh&&k>latestHigh.index&&
      latestHigh.index>lastHighBreak&&close>latestHigh.price+tickSize;
    const down=latestLow&&k>latestLow.index&&
      latestLow.index>lastLowBreak&&close<latestLow.price-tickSize;
    if(up){
      const kind=precedingSide==="BEARISH"?"CHoCH":"BOS";
      lastEvent={kind,side:"BULLISH",at:bars[k].time,
        level:latestHigh!.price,close,barsAgo:bars.length-1-k};
      precedingSide="BULLISH";lastHighBreak=latestHigh!.index;
    }else if(down){
      const kind=precedingSide==="BULLISH"?"CHoCH":"BOS";
      lastEvent={kind,side:"BEARISH",at:bars[k].time,
        level:latestLow!.price,close,barsAgo:bars.length-1-k};
      precedingSide="BEARISH";lastLowBreak=latestLow!.index;
    }
    // Sweep of a completed 10-bar range by wick, with close back inside.
    // "BULLISH" = sweep below support, "BEARISH" = sweep above resistance.
    if(k>=10){
      const range=bars.slice(k-10,k);
      const support=Math.min(...range.map(b=>b.low));
      const resistance=Math.max(...range.map(b=>b.high));
      if(bars[k].low<support-tickSize&&close>support+tickSize){
        lastSweep={side:"BULLISH",at:bars[k].time,
          level:support,wick:bars[k].low,barsAgo:bars.length-1-k};
      }else if(bars[k].high>resistance+tickSize&&close<resistance-tickSize){
        lastSweep={side:"BEARISH",at:bars[k].time,
          level:resistance,wick:bars[k].high,barsAgo:bars.length-1-k};
      }
    }
  }
  // A gap is three fully closed candles. Future candles must not have touched
  // the gap's near edge. This deliberately conservative unmitigated definition.
  const gaps:FairValueGap[]=[];
  const last=bars.length-1;
  for(let k=Math.max(2,last-24);k<=last;k++){
    const a=bars[k-2],c=bars[k];
    const bull=c.low>a.high+tickSize*2;
    const bear=c.high<a.low-tickSize*2;
    if(!bull&&!bear)continue;
    const lower=bull?a.high:c.high,upper=bull?c.low:a.low;
    let touched=false;
    for(let j=k+1;j<=last;j++){
      if(bull?bars[j].low<=upper:bars[j].high>=lower){
        touched=true;break;
      }
    }
    if(!touched)gaps.push({side:bull?"BULLISH":"BEARISH",at:c.time,
      low:lower,high:upper,barsAgo:last-k});
  }
  const close=bars.at(-1)!.close;
  gaps.sort((a,b)=>{
    const distance=(z:FairValueGap)=>Math.min(
      Math.abs(close-z.low),Math.abs(close-z.high));
    return distance(a)-distance(b);
  });
  return {
    lastEvent,
    lastSwingHigh:latestHigh?.price??null,
    lastSwingLow:latestLow?.price??null,
    lastSweep,
    nearestUntouchedFvg:gaps[0]??null,
  };
}
