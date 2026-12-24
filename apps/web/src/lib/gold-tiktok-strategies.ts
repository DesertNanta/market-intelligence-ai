/** Six XAUUSD strategies described by @tradebydata.id TikTok videos.
 * Closed-broker-candle RESEARCH ONLY; never broker order, fill or final signal.
 */
import type {HfmMt5Bar,HfmMt5Snapshot} from "./hfm-mt5-bridge.ts";
export type Watch="WAIT"|"BUY_WATCH"|"SELL_WATCH"|"BOTH_WATCH";
export type TikTokSetup={
  id:"NY_M30_BUY"|"NY_M5_FVG"|"LONDON_ORB"|"H4_OCO"|
    "NY_M15_ORB"|"SMA20_60_M15";
  title:string;url:string;status:Watch;reason:string;
  buy:number|null;sell:number|null;slBuy:number|null;slSell:number|null;
  tpBuy:number|null;tpSell:number|null;tradeReady:false;automaticOrders:false;
};
const source=[
  ["NY_M30_BUY","New York M30 · BUY only","https://www.tiktok.com/@tradebydata.id/video/7718975249043311878"],
  ["NY_M5_FVG","New York M5 · FVG 2R","https://www.tiktok.com/@tradebydata.id/video/7718686251120856341"],
  ["LONDON_ORB","London 1H · breakout OCO","https://www.tiktok.com/@tradebydata.id/video/7718314528672468276"],
  ["H4_OCO","H4 · rolling breakout OCO","https://www.tiktok.com/@tradebydata.id/video/7718238130339400980"],
  ["NY_M15_ORB","New York M15 · 0.3% SL / 1% TP","https://www.tiktok.com/@tradebydata.id/video/7713472111523663125"],
  ["SMA20_60_M15","SMA20/60 M15 · trend regime","https://www.tiktok.com/@tradebydata.id/video/7715994929968860417"],
] as const;
const mins=300000;
const empty=(i:number,why:string):TikTokSetup=>({
  id:source[i][0],title:source[i][1],url:source[i][2],status:"WAIT",reason:why,
  buy:null,sell:null,slBuy:null,slSell:null,tpBuy:null,tpSell:null,
  tradeReady:false,automaticOrders:false,
});
function zoned(d:Date,zone:string){
  const parts=new Intl.DateTimeFormat("en-GB",{
    timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23",
  }).formatToParts(d);
  const v=(type:string)=>parts.find(p=>p.type===type)?.value??"";
  return {date:v("year")+"-"+v("month")+"-"+v("day"),
    minute:Number(v("hour"))*60+Number(v("minute"))};
}
function box(bars:HfmMt5Bar[],now:Date,zone:string,minute:number,count:number){
  const date=zoned(now,zone).date;
  const i=bars.findIndex(b=>{
    const p=zoned(new Date(b.time),zone);
    return p.date===date&&p.minute===minute;
  });
  if(i<0||i+count>bars.length)return null;
  const start=Date.parse(bars[i].time),slice=bars.slice(i,i+count);
  if(slice.some((b,j)=>Date.parse(b.time)!==start+j*mins)||
     start+count*mins>+now)return null;
  return {high:Math.max(...slice.map(b=>b.high)),
    low:Math.min(...slice.map(b=>b.low)),end:start+count*mins};
}
function quantize(v:number,s:NonNullable<HfmMt5Snapshot["specification"]>,up:boolean){
  return Number(((up?Math.ceil(v/s.tickSize-1e-8):Math.floor(v/s.tickSize+1e-8))
    *s.tickSize).toFixed(s.digits));
}
function m30(s:HfmMt5Snapshot,now:Date):TikTokSetup{
  const base=empty(0,"Menunggu enam M5 tertutup untuk kotak pembukaan New York.");
  const ny=zoned(now,"America/New_York");
  if(ny.minute<600||ny.minute>=960)
    return {...base,reason:"Di luar jam 10.00–16.00 New York."};
  const bars=s.timeframes.M5!.bars,r=box(bars,now,"America/New_York",570,6);
  if(!r)return base;
  const spec=s.specification!,entry=quantize(r.high+spec.tickSize,spec,true);
  const stop=quantize(r.low-spec.tickSize,spec,false);
  if(s.quote!.ask>=entry||entry-s.quote!.ask<=spec.minimumStopDistancePrice||
    bars.some(b=>Date.parse(b.time)>=r.end&&b.high>=entry))
    return {...base,reason:"Breakout mungkin sudah terjadi atau pending terlalu dekat; status fill tidak diketahui."};
  return {...base,status:"BUY_WATCH",buy:entry,slBuy:stop,
    reason:"BUY ONLY: pantau high M30 + 1 tick; SL low - 1 tick; tanpa TP tetap, exit 16.00 ET. Belum ada order."};
}
function fvg(s:HfmMt5Snapshot,now:Date):TikTokSetup{
  const base=empty(1,"Menunggu breakout New York dan FVG tiga candle M5.");
  const ny=zoned(now,"America/New_York");
  if(ny.minute<585||ny.minute>=660)
    return {...base,reason:"Di luar jendela entry FVG 09.45–11.00 ET."};
  const bars=s.timeframes.M5!.bars;
  const r=box(bars,now,"America/New_York",570,1);
  if(!r||bars.length<4)return base;
  const [first,middle,last]=bars.slice(-3);
  if(Date.parse(first.time)<r.end||
     Date.parse(middle.time)!==Date.parse(first.time)+mins||
     Date.parse(last.time)!==Date.parse(middle.time)+mins||
     +now-Date.parse(last.time)-mins>mins)return base;
  if(first.close<r.low||first.close>r.high)return base;
  const spec=s.specification!;
  if(middle.close>r.high&&last.low>first.high){
    const entry=quantize(s.quote!.ask,spec,true),stop=quantize(middle.low,spec,false);
    if(entry<=stop+spec.minimumStopDistancePrice)return base;
    return {...base,status:"BUY_WATCH",buy:entry,slBuy:stop,
      tpBuy:quantize(entry+2*(entry-stop),spec,true),
      reason:"FVG bullish terbaru terkonfirmasi: entry teoritis candle berikutnya, SL low breakout, TP 2R. Belum cek batas 1 trade/hari."};
  }
  if(middle.close<r.low&&last.high<first.low){
    const entry=quantize(s.quote!.bid,spec,false),stop=quantize(middle.high,spec,true);
    if(entry>=stop-spec.minimumStopDistancePrice)return base;
    return {...base,status:"SELL_WATCH",sell:entry,slSell:stop,
      tpSell:quantize(entry-2*(stop-entry),spec,false),
      reason:"FVG bearish terbaru terkonfirmasi: entry teoritis candle berikutnya, SL high breakout, TP 2R. Belum cek batas 1 trade/hari."};
  }
  return base;
}
function london(s:HfmMt5Snapshot,now:Date):TikTokSetup{
  const base=empty(2,"Menunggu kotak jam 08.00–09.00 London.");
  const uk=zoned(now,"Europe/London"),ny=zoned(now,"America/New_York");
  if(uk.minute<540||ny.minute>=1015)return base;
  const bars=s.timeframes.M5!.bars,r=box(bars,now,"Europe/London",480,12);
  if(!r)return base;
  const spec=s.specification!,buy=quantize(r.high+spec.tickSize,spec,true);
  const sell=quantize(r.low-spec.tickSize,spec,false);
  if(s.quote!.ask>=buy||s.quote!.bid<=sell||
     bars.some(b=>Date.parse(b.time)>=r.end&&(b.high>=buy||b.low<=sell))||
     buy-s.quote!.ask<=spec.minimumStopDistancePrice||
     s.quote!.bid-sell<=spec.minimumStopDistancePrice)
    return {...base,reason:"Breakout London telah tersentuh atau jarak broker tidak cukup; status order OCO tidak diketahui."};
  return {...base,status:"BOTH_WATCH",buy,sell,slBuy:sell,slSell:buy,
    reason:"Pantau BUY/SELL OCO London; sisi berlawanan menjadi SL. Cadangan NY menunggu jurnal posisi agar tidak menduplikasi trade."};
}
function h4(s:HfmMt5Snapshot,now:Date):TikTokSetup{
  const base=empty(3,"Menunggu H4 broker yang selaras jam video.");
  const jakarta=zoned(now,"Asia/Jakarta"),ny=zoned(now,"America/New_York");
  if(ny.minute>=1015)return base;
  const tz=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",
    timeZoneName:"shortOffset"}).formatToParts(now)
    .find(p=>p.type==="timeZoneName")?.value;
  if(tz!=="GMT-4"&&tz!=="GMT-5")return base;
  const first=tz==="GMT-4"?540:600;
  if(jakarta.minute<first)return base;
  const candle=s.timeframes.H4!.bars.at(-1);
  if(!candle)return base;
  const end=Date.parse(candle.time)+14400000,close=zoned(new Date(end),"Asia/Jakarta");
  if(close.date!==jakarta.date||close.minute<first||
     (close.minute-first)%240!==0||+now-end>14460000)
    return {...base,reason:"Penutupan H4 broker tidak sejajar 09.00/10.00 WIB; WATCH dinonaktifkan."};
  const spec=s.specification!,buy=quantize(candle.high+spec.tickSize,spec,true);
  const sell=quantize(candle.low-spec.tickSize,spec,false);
  if(s.quote!.ask>=buy||s.quote!.bid<=sell||
     buy-s.quote!.ask<=spec.minimumStopDistancePrice||
     s.quote!.bid-sell<=spec.minimumStopDistancePrice)
    return {...base,reason:"Breakout H4 mungkin sudah terjadi; tidak ada status fill atau OCO."};
  return {...base,status:"BOTH_WATCH",buy,sell,slBuy:sell,slSell:buy,
    reason:"Pantau dua sisi H4; re-anchor di close H4 berikutnya jika belum triggered. Offset 1 tick hanya prototipe, bukan 1 pip video."};
}

/** First 15-minute NY opening range, with both contingent sides.
 * Video describes one attempt each side per day; no fill state exists here.
 * 0.3% price stop OR the opposite opening boundary, whichever is NEARER.
 * 1% price target. Currency-risk sizing requires broker contract math and
 * is deliberately NOT calculated here.
 */
function nyM15(s:HfmMt5Snapshot,now:Date):TikTokSetup{
  const base=empty(4,"Menunggu tiga M5 pembentuk candle NY M15 pertama.");
  const ny=zoned(now,"America/New_York");
  if(ny.minute<585||ny.minute>=945)
    return {...base,reason:"Di luar jam 09.45–15.45 New York; time exit video bukan order otomatis."};
  const bars=s.timeframes.M5!.bars;
  const r=box(bars,now,"America/New_York",570,3);
  if(!r)return base;
  const sp=s.specification!,q=s.quote!;
  const buy=quantize(r.high+sp.tickSize,sp,true);
  const sell=quantize(r.low-sp.tickSize,sp,false);
  const historical=bars.some(b=>Date.parse(b.time)>=r.end&&
    (b.high>=buy||b.low<=sell));
  if(q.ask>=buy||q.bid<=sell||historical||
     buy-q.ask<=sp.minimumStopDistancePrice||
     q.bid-sell<=sp.minimumStopDistancePrice)
    return {...base,reason:"ORB M15 mungkin sudah triggered; belum ada jurnal order/fill 1x per sisi per hari."};
  const stopBuy=quantize(Math.max(r.low,buy*(1-.003)),sp,false);
  const stopSell=quantize(Math.min(r.high,sell*(1+.003)),sp,true);
  const tpBuy=quantize(buy*1.01,sp,true);
  const tpSell=quantize(sell*.99,sp,false);
  if(!(buy>stopBuy&&stopSell>sell&&tpBuy>buy&&tpSell<sell))
    return base;
  return {...base,status:"BOTH_WATCH",buy,sell,slBuy:stopBuy,slSell:stopSell,
    tpBuy,tpSell,reason:"M15 NY dual ORB: pantau High/Low +/− tick; SL jarak lebih dekat antara 0,3% dan sisi lawan; TP 1%. Maksimal 1 percobaan per sisi/hari BELUM dilacak; entry belum terjadi."};
}
/** Never mimic the video's always-in-market/no-stop-loss execution.
 * Use SMA20 and SMA60 from closed M15 candles only as a research TREND FILTER;
 * do not output any BUY/SELL entry price, stop, take profit or order.
 */
export function sma20_60_m15(bars:HfmMt5Bar[]):{
  trend:"BULLISH"|"BEARISH"|"NEUTRAL";
  fast:number|null;slow:number|null;previousFast:number|null;previousSlow:number|null;
}{
  const invalid={trend:"NEUTRAL" as const,fast:null,slow:null,
    previousFast:null,previousSlow:null};
  if(bars.length<61||bars.some((b,i)=>i>0&&
    Date.parse(b.time)<=Date.parse(bars[i-1].time)))return invalid;
  const closes=bars.map(b=>b.close);
  if(closes.some(c=>!Number.isFinite(c)||c<=0))return invalid;
  const avg=(arr:number[])=>arr.reduce((a,b)=>a+b,0)/arr.length;
  const fast=avg(closes.slice(-20)),slow=avg(closes.slice(-60));
  const previousFast=avg(closes.slice(-21,-1));
  const previousSlow=avg(closes.slice(-61,-1));
  return {trend:Math.abs(fast-slow)<=1e-10?"NEUTRAL":
    fast>slow?"BULLISH":"BEARISH",
    fast,slow,previousFast,previousSlow};
}
function smaRegime(s:HfmMt5Snapshot):TikTokSetup{
  const base=empty(5,"Menunggu minimal 61 candle M15 yang sudah selesai.");
  const bars=s.timeframes.M15?.bars;
  if(!bars)return base;
  const r=sma20_60_m15(bars);
  if(r.trend==="NEUTRAL")return {...base,reason:"SMA20 dan SMA60 belum dapat dibedakan."};
  const was=r.previousFast!>r.previousSlow!?"BULLISH":
    r.previousFast!<r.previousSlow!?"BEARISH":"NEUTRAL";
  const changed=was!=="NEUTRAL"&&was!==r.trend;
  return {...base,status:r.trend==="BULLISH"?"BUY_WATCH":"SELL_WATCH",
    reason:"Trend filter: SMA20 "+(r.trend==="BULLISH"?"di atas":"di bawah")+
      " SMA60 (M15 close). "+(changed?"Crossover baru teramati. ":"")+
      "Video asli menyebut selalu posisi tanpa SL/TP; bagian itu TIDAK diikuti. Status WATCH saja, bukan entry."};
}

export function assessGoldTikTokStrategies(
  snapshot:HfmMt5Snapshot|null|undefined,ready:boolean,
  newsClear:boolean,now:Date=new Date(),
):TikTokSetup[]{
  if(!Number.isFinite(+now))throw Error("Invalid research clock");
  const fail=(reason:string)=>source.map((_,i)=>empty(i,reason));
  if(!ready||!snapshot?.quote||!snapshot.specification||
     !snapshot.timeframes.M5?.bars||!snapshot.timeframes.H4?.bars)
    return fail("WAIT: snapshot LIVE HFM dan candle tertutup belum siap.");
  if(!newsClear)return fail("WAIT: news blackout atau jadwal high-impact tidak terverifikasi.");
  if(snapshot.status!=="LIVE"||!snapshot.brokerVerified||
     Math.abs(+now-Date.parse(snapshot.generatedAt))>15000||
     +now-Date.parse(snapshot.quote.tickAt)>15000)
    return fail("WAIT: quote HFM tidak LIVE atau timestamp kedaluwarsa.");
  return [m30(snapshot,now),fvg(snapshot,now),london(snapshot,now),
    h4(snapshot,now),nyM15(snapshot,now),smaRegime(snapshot)];
}
