/**
 * Macro-news directional research for HFM XAUUSDc.
 * This is NOT a fundamental forecast, live consensus feed, trade recommendation,
 * order execution permission or statistical win probability.
 * Pre-release BUY/SELL uses only aligned broker MTF trend; post-release only
 * observed closed M5 price reaction. During news blackout always WAIT.
 */
import {assessUsNewsGuard,type UsMacroCalendar,
  type UsMacroEvent,type UsMacroKind} from "./us-macro-high-impact.ts";
import type {HfmMt5Bar} from "./hfm-mt5-bridge.ts";

export type GoldNewsDirection="BUY"|"SELL"|"WAIT";
export type GoldNewsStage="NO_CALENDAR"|"NO_EVENT"|"PRE_NEWS"|
  "BLACKOUT"|"POST_NEWS"|"DATE_ONLY";
export type GoldNewsBasis="NONE"|"BROKER_TREND"|"CLOSED_M5_REACTION";
export type GoldNewsMarketContext={
  quoteLive:boolean;h4Trend:"BULLISH"|"BEARISH"|"NEUTRAL";
  h1Trend:"BULLISH"|"BEARISH"|"NEUTRAL";
  m5Bars:HfmMt5Bar[]|null;spread:number|null;
};
export type GoldNewsBias={
  direction:GoldNewsDirection;stage:GoldNewsStage;basis:GoldNewsBasis;
  event:UsMacroEvent|null;
  reason:string;dataStatus:"OFFICIAL_SCHEDULE_ONLY"|"CALENDAR_UNVERIFIED";
  confidence:"LOW"|"NOT_ESTIMATED";
  conditions:{buy:string;sell:string;keyRisk:string};
  tradeReady:false;automaticOrders:false;
};
const horizon=72*3600_000;
const m5=300_000;
function scenarios(kind:UsMacroKind):GoldNewsBias["conditions"]{
  if(kind==="CPI"||kind==="PCE"||kind==="PPI")
    return {
      buy:"Inflasi inti/utama lebih dingin dari konsensus → potensi USD/yield turun dan Gold naik.",
      sell:"Inflasi inti/utama lebih panas dari konsensus → potensi USD/yield naik dan Gold turun.",
      keyRisk:"Cek core vs headline, revisi, yield Treasury, USD, dan reaksi candle Gold.",
    };
  if(kind==="NFP")
    return {
      buy:"Payroll lebih lemah + upah melemah/pengangguran naik → potensi Gold naik.",
      sell:"Payroll lebih kuat + upah menguat/pengangguran turun → potensi Gold turun.",
      keyRisk:"Perubahan upah, tingkat pengangguran dan revisi payroll dapat membalik reaksi.",
    };
  if(kind==="FOMC")
    return {
      buy:"Fed lebih dovish dari ekspektasi (statement/dot plot/konferensi) → potensi Gold naik.",
      sell:"Fed lebih hawkish dari ekspektasi → potensi Gold turun.",
      keyRisk:"Waktu statement tidak diverifikasi dari kalender rapat. Dot plot dan konferensi bisa membalik reaksi.",
    };
  return {
    buy:"Pertumbuhan/konsumsi jauh di bawah konsensus → potensi USD/yield turun, Gold naik.",
    sell:"Pertumbuhan/konsumsi jauh di atas konsensus → potensi USD/yield naik, Gold turun.",
    keyRisk:"Revisi, komponen inflasi, respons yield USD dan kondisi pasar dapat mengubah arah.",
  };
}
function empty(why:string,stage:GoldNewsStage,event:UsMacroEvent|null,
  verified:boolean):GoldNewsBias{
  return {direction:"WAIT",stage,basis:"NONE",event,
    reason:why,dataStatus:verified?"OFFICIAL_SCHEDULE_ONLY":"CALENDAR_UNVERIFIED",
    confidence:"NOT_ESTIMATED",
    conditions:scenarios(event?.kind??"CPI"),tradeReady:false,automaticOrders:false};
}
const aligned=(m:GoldNewsMarketContext):GoldNewsDirection=>{
  if(!m.quoteLive||m.h4Trend!==m.h1Trend)return "WAIT";
  return m.h4Trend==="BULLISH"?"BUY":
    m.h4Trend==="BEARISH"?"SELL":"WAIT";
};
function observedM5Direction(m:GoldNewsMarketContext,event:UsMacroEvent,nowMs:number):
  GoldNewsDirection{
  if(!m.quoteLive||!m.m5Bars||m.m5Bars.length<18||
     m.spread===null||!Number.isFinite(m.spread)||m.spread<0)return "WAIT";
  const time=Date.parse(event.atUTC);
  if(!Number.isFinite(time)||event.allDayEastern)return "WAIT";
  const bars=m.m5Bars;
  if(bars.some((b,i)=>!Number.isFinite(Date.parse(b.time))||
     (i>0&&b.time<=bars[i-1].time)))return "WAIT";
  // Fully completed five-minute bars only. Baseline must finish before news.
  const before=bars.filter(b=>Date.parse(b.time)+m5<=time);
  const post=bars.filter(b=>Date.parse(b.time)>=time &&
    Date.parse(b.time)+m5<=nowMs);
  if(before.length<16||post.length<2)return "WAIT";
  const lastPre=before.at(-1)!;
  const last2=post.slice(-2);
  const atrRange=before.slice(-14).reduce((sum,b,i,arr)=>{
    const prev=i===0?before[before.length-15]:arr[i-1];
    return sum+Math.max(b.high-b.low,Math.abs(b.high-prev.close),
      Math.abs(b.low-prev.close));
  },0)/14;
  if(!Number.isFinite(atrRange)||atrRange<=0)return "WAIT";
  const change=post.at(-1)!.close-lastPre.close;
  const minimum=Math.max(atrRange*.65,m.spread*3);
  const bull=last2.every(b=>b.close>b.open);
  const bear=last2.every(b=>b.close<b.open);
  if(change>=minimum&&bull&&aligned(m)==="BUY")return "BUY";
  if(change<=-minimum&&bear&&aligned(m)==="SELL")return "SELL";
  return "WAIT";
}
export function assessGoldNewsBias(
  calendar:UsMacroCalendar|null,market:GoldNewsMarketContext,now:Date=new Date(),
):GoldNewsBias{
  const ms=now.valueOf();
  if(!Number.isFinite(ms))throw Error("Invalid news analysis time");
  const guard=assessUsNewsGuard(calendar,now);
  if(!calendar||calendar.source!=="OFFICIAL_BLS_FED"||
     calendar.status!=="AVAILABLE"){
    return empty("Kalender resmi belum tersedia. Bias berita tidak dapat diverifikasi.",
      "NO_CALENDAR",null,false);
  }
  const eastern=(stamp:number)=>new Intl.DateTimeFormat("en-CA",{
    timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
  }).formatToParts(new Date(stamp)).filter(p=>
    p.type==="year"||p.type==="month"||p.type==="day")
    .map(p=>p.value).join("-");
  const events=calendar.events.filter(e=>{
    const eventMs=Date.parse(e.atUTC);
    return Number.isFinite(eventMs)&&
      (e.allDayEastern
        ?(eastern(eventMs)===eastern(ms)||eventMs>=ms&&eventMs-ms<=horizon)
        :eventMs>=ms-3*3600_000&&eventMs-ms<=horizon);
  });
  const ranked=events.sort((a,b)=>{
    const score=(e:UsMacroEvent)=>{
      if(e.allDayEastern&&eastern(Date.parse(e.atUTC))===eastern(ms))return -1;
      return Math.abs(Date.parse(e.atUTC)-ms);
    };
    return score(a)-score(b);
  });
  const event=guard.activeEvent??ranked[0]??null;
  if(guard.status==="CALENDAR_UNVERIFIED")
    return empty("Jadwal atau cakupan sumber berita belum terverifikasi.",
      "NO_CALENDAR",event,false);
  if(!event)
    return empty("Tidak ada jadwal besar terverifikasi dalam 72 jam. Pantau harga, bukan menebak news.",
      "NO_EVENT",null,true);
  if(guard.status==="BLACKOUT")
    return empty("Jendela berita aktif. Tunggu rilis dan candle tertutup; jangan entry karena bias awal.",
      "BLACKOUT",event,true);
  if(event.allDayEastern)
    return empty("Jadwal FOMC hanya terverifikasi per tanggal; jam statement tidak tersedia.",
      "DATE_ONLY",event,true);
  const diff=Date.parse(event.atUTC)-ms;
  if(diff>0){
    const side=aligned(market);
    if(side==="WAIT")
      return empty("Tren H4/H1 HFM belum selaras atau kuotasi belum LIVE. Tidak memaksakan arah.",
        "PRE_NEWS",event,true);
    return {
      direction:side,stage:"PRE_NEWS",basis:"BROKER_TREND",
      event,confidence:"LOW",dataStatus:"OFFICIAL_SCHEDULE_ONLY",
      reason:"Bias "+side+" pra-news berdasarkan tren H4/H1 MT5, BUKAN prediksi hasil "+
        event.kind+". Bias dapat berbalik ketika rilis keluar.",
      conditions:scenarios(event.kind),tradeReady:false,automaticOrders:false,
    };
  }
  // The first 45min after a known release must remain WAIT, even if a
  // provider accidentally publishes a delayed response or a spike appears.
  const elapsed=-diff;
  if(elapsed<45*60_000)
    return empty("Reaksi awal berita belum melewati 45 menit. Tunggu konfirmasi.",
      "BLACKOUT",event,true);
  const side=observedM5Direction(market,event,ms);
  if(side==="WAIT")
    return empty("Belum ada dua candle M5 selesai searah tren H4/H1 dengan gerak memadai.",
      "POST_NEWS",event,true);
  return {
    direction:side,stage:"POST_NEWS",basis:"CLOSED_M5_REACTION",
    event,confidence:"LOW",dataStatus:"OFFICIAL_SCHEDULE_ONLY",
    reason:"Bias "+side+" dari reaksi harga M5 tertutup setelah "+event.kind+
      " dan tren broker H4/H1. BUKAN kesimpulan aktual vs konsensus; data surprise belum tersedia.",
    conditions:scenarios(event.kind),tradeReady:false,automaticOrders:false,
  };
}
