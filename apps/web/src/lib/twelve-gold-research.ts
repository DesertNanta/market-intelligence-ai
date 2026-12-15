/** Strict, opt-in Twelve Data XAU/USD M15 adapter for private research.
 * It never claims to be HFM XAUUSDc or to provide executable entry prices.
 * Basic free plan access to XAU/USD/commodities must be verified for the user.
 */
export type TwelveGoldBar={
  atUTC:string;open:number;high:number;low:number;close:number;
};
export type TwelveGoldResearch={
  provider:"TWELVE_DATA";instrument:"XAU/USD";interval:"15min";
  sourceTimeUTC:string;computedAtUTC:string;
  state:"WATCH_UP"|"WATCH_DOWN"|"WAIT";
  sma20:number;sma50:number;lastClose:number;
  reason:string;tradeReady:false;automaticOrders:false;
};
export class TwelveGoldDataError extends Error{
  constructor(readonly code:"ENTITLEMENT_OR_QUOTA"|"INVALID_DATA"|"STALE_DATA"|"UNAVAILABLE",
    message:string){super(message);}
}
const asPrice=(value:unknown):number=>{
  const parsed=(typeof value==="string"&&value.trim())?Number(value):value;
  if(typeof parsed!=="number"||!Number.isFinite(parsed)||
    parsed<100||parsed>100000)throw new TwelveGoldDataError("INVALID_DATA","Harga OHLC di luar rentang.");
  return parsed;
};
export function parseTwelveGoldM15(body:unknown,now:Date=new Date()):TwelveGoldBar[]{
  if(!body||typeof body!=="object"||Array.isArray(body))
    throw new TwelveGoldDataError("INVALID_DATA","Respons provider bukan objek.");
  const data=body as Record<string,unknown>;
  if(data.status==="error"||data.code!==undefined)
    throw new TwelveGoldDataError("ENTITLEMENT_OR_QUOTA","Akses atau kuota data belum tersedia.");
  if(!data.meta||typeof data.meta!=="object"||Array.isArray(data.meta))
    throw new TwelveGoldDataError("INVALID_DATA","Metadata tidak tersedia.");
  const meta=data.meta as Record<string,unknown>;
  if(meta.symbol!=="XAU/USD"||meta.interval!=="15min"||
    !Array.isArray(data.values)||data.values.length<60||data.values.length>300)
    throw new TwelveGoldDataError("INVALID_DATA","Simbol, interval, atau jumlah candle tidak cocok.");
  const parsed=data.values.map(row=>{
    if(!row||typeof row!=="object"||Array.isArray(row))
      throw new TwelveGoldDataError("INVALID_DATA","Data candle tidak valid.");
    const r=row as Record<string,unknown>;
    if(typeof r.datetime!=="string"||
       !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:00$/.test(r.datetime))
      throw new TwelveGoldDataError("INVALID_DATA","Timestamp candle tidak valid.");
    const iso=r.datetime.replace(" ","T")+"Z";
    const t=Date.parse(iso);
    if(!Number.isFinite(t)||new Date(t).toISOString()!==iso.replace("Z",".000Z"))
      throw new TwelveGoldDataError("INVALID_DATA","Waktu candle tidak valid.");
    const open=asPrice(r.open),high=asPrice(r.high);
    const low=asPrice(r.low),close=asPrice(r.close);
    if(high<Math.max(open,low,close)||low>Math.min(open,high,close))
      throw new TwelveGoldDataError("INVALID_DATA","OHLC tidak konsisten.");
    return {atUTC:iso,open,high,low,close};
  }).sort((a,b)=>a.atUTC.localeCompare(b.atUTC));
  const seen=new Set(parsed.map(b=>b.atUTC));
  if(seen.size!==parsed.length)
    throw new TwelveGoldDataError("INVALID_DATA","Candle duplikat.");
  // Latest incomplete M15 bar must never be used in a recommendation.
  const complete=parsed.filter(b=>Date.parse(b.atUTC)+15*60_000<=now.getTime());
  if(complete.length<55)
    throw new TwelveGoldDataError("STALE_DATA","Candle tertutup tidak mencukupi.");
  const recent=complete.slice(-55);
  const last=recent.at(-1)!;
  const age=now.getTime()-(Date.parse(last.atUTC)+15*60_000);
  if(age<0||age>35*60_000)
    throw new TwelveGoldDataError("STALE_DATA","Candle terakhir kedaluwarsa.");
  for(let i=recent.length-10;i<recent.length;i++){
    if(i>0&&Date.parse(recent[i].atUTC)-Date.parse(recent[i-1].atUTC)!==15*60_000)
      throw new TwelveGoldDataError("STALE_DATA","Ada gap pada candle terakhir.");
  }
  return recent;
}
export function analyzeTwelveGoldM15(bars:TwelveGoldBar[],now:Date=new Date()):TwelveGoldResearch{
  if(bars.length<55||!Number.isFinite(now.getTime()))
    throw new TwelveGoldDataError("INVALID_DATA","Riwayat M15 tidak cukup.");
  const last=bars.at(-1)!;
  if(now.getTime()-(Date.parse(last.atUTC)+15*60_000)>35*60_000)
    throw new TwelveGoldDataError("STALE_DATA","Riwayat sudah kedaluwarsa.");
  const sma=(n:number)=>bars.slice(-n).reduce((acc,b)=>acc+b.close,0)/n;
  const sma20=sma(20),sma50=sma(50);
  const close=last.close;
  const directionalGap=Math.abs(sma20-sma50)/sma50;
  const state=directionalGap<0.0005?"WAIT":
    close>sma20&&sma20>sma50?"WATCH_UP":
    close<sma20&&sma20<sma50?"WATCH_DOWN":"WAIT";
  return {provider:"TWELVE_DATA",instrument:"XAU/USD",interval:"15min",
    sourceTimeUTC:last.atUTC,computedAtUTC:now.toISOString(),state,
    sma20:Number(sma20.toFixed(3)),sma50:Number(sma50.toFixed(3)),
    lastClose:close,tradeReady:false,automaticOrders:false,
    reason:state==="WATCH_UP"?"SMA20 > SMA50 dan harga di atas SMA20; riset naik, bukan entry HFM.":
      state==="WATCH_DOWN"?"SMA20 < SMA50 dan harga di bawah SMA20; riset turun, bukan entry HFM.":
        "Kondisi tidak cukup kuat atau SMA sejajar; tunggu."};
}
