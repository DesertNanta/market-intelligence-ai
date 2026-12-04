export const HFM_MT5_LOCAL_URL="http://127.0.0.1:8765/v1/snapshot";
export const HFM_MT5_TIMEFRAMES={
  M5:300,M15:900,H1:3600,H4:14400,
} as const;
export type HfmTimeframe=keyof typeof HFM_MT5_TIMEFRAMES;
export type HfmBridgeStatus=
  "LIVE"|"STALE"|"CLOCK_MISMATCH"|"PARTIAL"|"OFFLINE"|"BROKER_MISMATCH"|
  "SPEC_UNAVAILABLE"|"SYMBOL_UNAVAILABLE";
export type HfmMt5Bar={
  time:string;open:number;high:number;low:number;close:number;tickVolume:number;
};
export type HfmMt5Timeframe={
  intervalSeconds:number;
  volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS";
  lastCompletedAt:string;
  lastCompletedAgeSeconds:number;
  bars:HfmMt5Bar[];
};
export type HfmMt5Snapshot={
  version:"HFM_MT5_BRIDGE_V1";
  broker:"HFM";platform:"MT5";symbol:"XAUUSDc";mode:"LOCAL_READ_ONLY";
  brokerVerified:boolean;status:HfmBridgeStatus;generatedAt:string;
  quote:null|{
    bid:number;ask:number;spread:number;tickAt:string;tickAgeSeconds:number;
    rawTickAt?:string;rawTickAgeSeconds?:number;clockOffsetHours?:number|null;
    clockBasis?:"RAW_MT5_TICK_TIME"|"EXPLICIT_LOCAL_OFFSET"|"AUTO_TWO_ADVANCING_TICKS";
  };
  specification:null|{
    digits:number;point:number;tickSize:number;stopsLevelPoints:number;
    minimumStopDistancePrice:number;contractSizePerLot:number;
    volumeMin:number;volumeStep:number;
  };
  timeframes:Partial<Record<HfmTimeframe,HfmMt5Timeframe>>;
  warnings:string[];
};
export type HfmBridgeAssessment={
  snapshot:HfmMt5Snapshot|null;
  dataReady:boolean;
  blockers:string[];
};
const statuses=new Set<string>([
  "LIVE","STALE","CLOCK_MISMATCH","PARTIAL","OFFLINE","BROKER_MISMATCH",
  "SPEC_UNAVAILABLE","SYMBOL_UNAVAILABLE",
]);
const record=(x:unknown):x is Record<string,unknown>=>(
  typeof x==="object"&&x!==null&&!Array.isArray(x)
);
const n=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const positive=(x:unknown):x is number=>n(x)&&x>0;
const iso=(x:unknown):x is string=>
  typeof x==="string"&&x.length>=20&&x.length<=35&&Number.isFinite(Date.parse(x));
const safeMessages=(x:unknown):string[]=>Array.isArray(x)
  ?x.filter((v):v is string=>typeof v==="string").slice(0,8).map(v=>v.slice(0,160)):[];
function validateQuote(x:unknown){
  if(!record(x)||!positive(x.bid)||!positive(x.ask)||x.ask<=x.bid||
    !n(x.spread)||x.spread<0||!iso(x.tickAt)||!n(x.tickAgeSeconds)||
    Math.abs(x.spread-(x.ask-x.bid))>0.1)return null;
  const offset=x.clockOffsetHours;
  if(offset!==undefined&&offset!==null&&
    (!Number.isInteger(offset)||!n(offset)||offset< -12||offset>14))return null;
  const clockBasis=x.clockBasis;
  if(clockBasis!==undefined&&clockBasis!=="RAW_MT5_TICK_TIME"&&
    clockBasis!=="EXPLICIT_LOCAL_OFFSET"&&
    clockBasis!=="AUTO_TWO_ADVANCING_TICKS")return null;
  if(x.rawTickAt!==undefined&&!iso(x.rawTickAt))return null;
  if(x.rawTickAgeSeconds!==undefined&&!n(x.rawTickAgeSeconds))return null;
  if(clockBasis==="EXPLICIT_LOCAL_OFFSET"||clockBasis==="AUTO_TWO_ADVANCING_TICKS"){
    if(!n(offset)||!iso(x.rawTickAt)||!n(x.rawTickAgeSeconds)||
      Math.abs(Date.parse(x.rawTickAt)-Date.parse(x.tickAt)-offset*3600_000)>2000)
      return null;
  }else if(clockBasis==="RAW_MT5_TICK_TIME"&&offset!==null&&offset!==undefined){
    return null;
  }
  return {
    bid:x.bid,ask:x.ask,spread:x.spread,tickAt:x.tickAt,tickAgeSeconds:x.tickAgeSeconds,
    ...(x.rawTickAt!==undefined?{rawTickAt:x.rawTickAt}:{}),
    ...(x.rawTickAgeSeconds!==undefined?{rawTickAgeSeconds:x.rawTickAgeSeconds}:{}),
    ...(offset!==undefined?{clockOffsetHours:offset as number|null}:{}),
    ...(clockBasis!==undefined?{clockBasis:clockBasis as "RAW_MT5_TICK_TIME"|"EXPLICIT_LOCAL_OFFSET"|"AUTO_TWO_ADVANCING_TICKS"}:{}),
  };
}
function validateSpec(x:unknown){
  if(!record(x)||!n(x.digits)||!Number.isInteger(x.digits)||x.digits<0||x.digits>10||
    !positive(x.point)||!positive(x.tickSize)||!n(x.stopsLevelPoints)||
    !Number.isInteger(x.stopsLevelPoints)||x.stopsLevelPoints<0||
    !n(x.minimumStopDistancePrice)||x.minimumStopDistancePrice<0||
    !positive(x.contractSizePerLot)||!positive(x.volumeMin)||!positive(x.volumeStep)||
    Math.abs(x.minimumStopDistancePrice-x.stopsLevelPoints*x.point)>0.00001)
    return null;
  return {
    digits:x.digits,point:x.point,tickSize:x.tickSize,
    stopsLevelPoints:x.stopsLevelPoints,
    minimumStopDistancePrice:x.minimumStopDistancePrice,
    contractSizePerLot:x.contractSizePerLot,
    volumeMin:x.volumeMin,volumeStep:x.volumeStep,
  };
}
function validateBars(raw:unknown,intervalSeconds:number,nowMs:number){
  if(!record(raw)||raw.intervalSeconds!==intervalSeconds||
    raw.volumeKind!=="MT5_TICK_VOLUME_NOT_TRADED_LOTS"||
    !Array.isArray(raw.bars)||raw.bars.length>240||
    !iso(raw.lastCompletedAt)||!n(raw.lastCompletedAgeSeconds))return null;
  const bars:HfmMt5Bar[]=[];
  let lastMs=0;
  for(const x of raw.bars){
    if(!record(x)||!iso(x.time)||!positive(x.open)||!positive(x.high)||
      !positive(x.low)||!positive(x.close)||!n(x.tickVolume)||
      !Number.isSafeInteger(x.tickVolume)||x.tickVolume<0||
      x.high<Math.max(x.open,x.low,x.close)||
      x.low>Math.min(x.open,x.high,x.close))return null;
    const when=Date.parse(x.time);
    // No forming bars, future dates, duplicates or unsorted data.
    if(when<=lastMs||when+intervalSeconds*1000>nowMs+30000)return null;
    lastMs=when;
    bars.push({time:x.time,open:x.open,high:x.high,low:x.low,
      close:x.close,tickVolume:x.tickVolume});
  }
  if(bars.length===0||bars.at(-1)!.time!==raw.lastCompletedAt)return null;
  const age=(nowMs-(lastMs+intervalSeconds*1000))/1000;
  if(Math.abs(age-raw.lastCompletedAgeSeconds)>35)return null;
  return {
    intervalSeconds,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS" as const,
    lastCompletedAt:raw.lastCompletedAt,lastCompletedAgeSeconds:raw.lastCompletedAgeSeconds,bars,
  };
}
/** Strictly parses a read-only local market snapshot. Does not create trade orders. */
export function inspectHfmMt5Snapshot(
  payload:unknown,now:Date=new Date(),
):HfmBridgeAssessment{
  const blockers:string[]=[];
  if(!record(payload)||payload.version!=="HFM_MT5_BRIDGE_V1"||
    payload.broker!=="HFM"||payload.platform!=="MT5"||
    payload.symbol!=="XAUUSDc"||payload.mode!=="LOCAL_READ_ONLY"||
    typeof payload.brokerVerified!=="boolean"||
    typeof payload.status!=="string"||!statuses.has(payload.status)||
    !iso(payload.generatedAt)){
    return {snapshot:null,dataReady:false,
      blockers:["Respons bridge lokal bukan snapshot HFM XAUUSDc read-only yang valid."]};
  }
  const nowMs=now.valueOf();
  if(!Number.isFinite(nowMs))throw Error("Waktu pemeriksaan tidak valid.");
  const generatedMs=Date.parse(payload.generatedAt);
  const quote=validateQuote(payload.quote);
  const specification=validateSpec(payload.specification);
  const timeframes:HfmMt5Snapshot["timeframes"]={};
  if(record(payload.timeframes)){
    for(const [label,seconds] of Object.entries(HFM_MT5_TIMEFRAMES)){
      const parsed=validateBars(payload.timeframes[label],seconds,nowMs);
      if(parsed)timeframes[label as HfmTimeframe]=parsed;
    }
  }
  const snapshot:HfmMt5Snapshot={
    version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",
    brokerVerified:payload.brokerVerified,
    status:payload.status as HfmBridgeStatus,
    generatedAt:payload.generatedAt,
    quote,specification,timeframes,warnings:safeMessages(payload.warnings),
  };
  if(!snapshot.brokerVerified)blockers.push("Identitas broker HFM belum berhasil diverifikasi.");
  if(snapshot.status!=="LIVE")blockers.push(
    "Status bridge bukan LIVE: "+snapshot.status+".");
  if(generatedMs>nowMs+5000||nowMs-generatedMs>15000)
    blockers.push("Snapshot bridge sudah kedaluwarsa atau timestamp tidak sinkron.");
  if(quote){
    const computedAge=(generatedMs-Date.parse(quote.tickAt))/1000;
    if(Math.abs(computedAge-quote.tickAgeSeconds)>3)
      blockers.push("Umur tick yang dilaporkan bridge tidak konsisten dengan timestamp MT5.");
    if(quote.rawTickAt!==undefined&&quote.rawTickAgeSeconds!==undefined){
      const rawAge=(generatedMs-Date.parse(quote.rawTickAt))/1000;
      if(Math.abs(rawAge-quote.rawTickAgeSeconds)>3)
        blockers.push("Timestamp mentah tick MT5 tidak konsisten dengan umur tick mentah.");
    }
  }
  if(!quote)blockers.push("Bid/Ask dari MT5 belum valid.");
  else if(Date.parse(quote.tickAt)>nowMs+5000||
    nowMs-Date.parse(quote.tickAt)>15000)
    blockers.push("Tick HFM lebih dari 15 detik atau waktu terminal tidak sinkron.");
  if(!specification)blockers.push("Spesifikasi kontrak XAUUSDc tidak valid.");
  for(const [label,seconds] of Object.entries(HFM_MT5_TIMEFRAMES)){
    const tf=timeframes[label as HfmTimeframe];
    if(!tf||tf.bars.length<200)
      blockers.push(label+" belum tersedia dengan minimal 200 candle selesai.");
    else if(tf.lastCompletedAgeSeconds>seconds*2+60 ||
      tf.lastCompletedAgeSeconds< -30)
      blockers.push(label+" candle terakhir terlalu lama atau timestamp salah.");
  }
  return {snapshot,dataReady:blockers.length===0,blockers};
}
