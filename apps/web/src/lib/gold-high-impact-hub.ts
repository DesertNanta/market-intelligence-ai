/**
 * Unified XAUUSD high-impact NEWS RESEARCH: no fabricated data, win rate, or
 * pre-release trade. Official schedules are NOT actual/consensus statistics.
 * EODHD Economic Events is optional and may lack entitlement or real-time data.
 */
import {type UsMacroCalendar,type UsMacroEvent,type UsMacroKind,
  interpretUsMacroSurprise,newsScenario} from "./us-macro-high-impact.ts";
import type {BlsOfficialRelease,BlsResultItem} from "./gold-official-bls-results.ts";

export type GoldNewsKind=UsMacroKind|"FED_SPEECH"|"GEOPOLITICAL"|"TREASURY_AUCTION";
export type NewsImpactFamily="INFLATION"|"LABOR"|"FED"|"ACTIVITY"|"RISK";
export type GoldNewsCatalogItem={
  kind:GoldNewsKind;label:string;family:NewsImpactFamily;
  priority:"CRITICAL"|"HIGH"|"CONDITIONAL";
  source:string;officialUrl:string;
  explanation:string;keyFactors:string[];
  autoSchedule:"SUPPORTED"|"NOT_CONNECTED"|"UNSCHEDULED";
  inverseSurprise:boolean;multiFactor:boolean;
};
const item=(v:GoldNewsCatalogItem)=>v;
export const GOLD_HIGH_IMPACT_CATALOG:GoldNewsCatalogItem[]=[
  item({kind:"FOMC",label:"FOMC · suku bunga, dot plot, Powell",family:"FED",
    priority:"CRITICAL",source:"Federal Reserve",
    officialUrl:"https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:true,
    explanation:"Keputusan suku bunga, pernyataan, proyeksi dan konferensi pers dapat saling bertentangan.",
    keyFactors:["Fed funds decision","Dot plot / SEP","Pernyataan dan konferensi pers","USD, Treasury yield, spread"]}),
  item({kind:"CPI",label:"CPI · headline & core (m/m, y/y)",family:"INFLATION",
    priority:"CRITICAL",source:"Bureau of Labor Statistics",
    officialUrl:"https://www.bls.gov/schedule/news_release/cpi.htm",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:false,
    explanation:"Inflasi di atas konsensus sering mendukung USD/yield; headline dan core bisa berbeda.",
    keyFactors:["Core CPI m/m","Headline CPI m/m","Komponen jasa/perumahan","USD/yield"]}),
  item({kind:"NFP",label:"NFP / Employment Situation",family:"LABOR",
    priority:"CRITICAL",source:"Bureau of Labor Statistics",
    officialUrl:"https://www.bls.gov/schedule/news_release/empsit.htm",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:false,
    explanation:"Payroll lebih kuat dapat mendukung USD, namun revisi, upah dan pengangguran mengubah interpretasi.",
    keyFactors:["Nonfarm payroll","Unemployment rate","Average hourly earnings","Revisi bulan sebelumnya"]}),
  item({kind:"PCE",label:"PCE / Core PCE inflation",family:"INFLATION",
    priority:"CRITICAL",source:"Bureau of Economic Analysis",
    officialUrl:"https://www.bea.gov/news/schedule/full",autoSchedule:"SUPPORTED",
    inverseSurprise:false,multiFactor:false,
    explanation:"Inflasi PCE dipantau Fed; kejutan core dan headline dapat memberi arah berbeda.",
    keyFactors:["Core PCE m/m","Headline PCE","Personal income / spending","USD/yield"]}),
  item({kind:"PPI",label:"PPI / Core PPI inflation",family:"INFLATION",
    priority:"HIGH",source:"Bureau of Labor Statistics",
    officialUrl:"https://www.bls.gov/schedule/news_release/ppi.htm",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:false,
    explanation:"Harga produsen dapat memengaruhi ekspektasi inflasi lanjutan, tetapi transmisi ke PCE tidak otomatis.",
    keyFactors:["Core PPI","Headline PPI","Komponen jasa","Revisi data"]}),
  item({kind:"UNEMPLOYMENT",label:"US unemployment rate",family:"LABOR",
    priority:"HIGH",source:"Bureau of Labor Statistics (Employment Situation)",
    officialUrl:"https://www.bls.gov/schedule/news_release/empsit.htm",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:true,multiFactor:false,
    explanation:"Pengangguran lebih tinggi dapat melemahkan USD; jangan menerapkan arah payroll pada metrik ini.",
    keyFactors:["Partisipasi angkatan kerja","Payroll resmi","Upah","Revisi"]}),
  item({kind:"JOLTS",label:"JOLTS Job Openings",family:"LABOR",
    priority:"HIGH",source:"Bureau of Labor Statistics",
    officialUrl:"https://www.bls.gov/schedule/news_release/jolts.htm",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:false,
    explanation:"Lowongan pekerjaan di atas konsensus mengindikasikan permintaan tenaga kerja relatif kuat.",
    keyFactors:["Job openings","Quits rate","Hiring","Revisi"]}),
  item({kind:"JOBLESS_CLAIMS",label:"Initial / Continuing Jobless Claims",family:"LABOR",
    priority:"HIGH",source:"US Department of Labor",
    officialUrl:"https://www.dol.gov/agencies/eta/ui-data",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:true,multiFactor:false,
    explanation:"Klaim lebih tinggi dapat menandakan pelemahan tenaga kerja; bandingkan tren multi-minggu.",
    keyFactors:["Initial claims","Continuing claims","4-week average","Revisi"]}),
  item({kind:"ADP",label:"ADP Private Employment",family:"LABOR",
    priority:"CONDITIONAL",source:"ADP Research",
    officialUrl:"https://adpemploymentreport.com/",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:false,multiFactor:false,
    explanation:"ADP bukan data NFP resmi; kejutan ADP tidak boleh diterjemahkan satu banding satu menjadi NFP.",
    keyFactors:["Payroll sektor swasta","Komposisi industri","NFP","USD/yield"]}),
  item({kind:"ISM_MANUFACTURING",label:"ISM Manufacturing PMI",family:"ACTIVITY",
    priority:"HIGH",source:"Institute for Supply Management",
    officialUrl:"https://www.ismworld.org/supply-management-news-and-reports/reports/rob-report-calendar/",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:false,multiFactor:true,
    explanation:"PMI tinggi dapat mengindikasikan pertumbuhan kuat, tetapi prices paid bisa mendominasi.",
    keyFactors:["PMI headline","Prices paid","Employment","New orders"]}),
  item({kind:"ISM_SERVICES",label:"ISM Services PMI",family:"ACTIVITY",
    priority:"HIGH",source:"Institute for Supply Management",
    officialUrl:"https://www.ismworld.org/supply-management-news-and-reports/reports/rob-report-calendar/",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:false,multiFactor:true,
    explanation:"Sektor jasa dan harga jasa dapat memengaruhi Fed; komponen bisa saling bertentangan.",
    keyFactors:["Services PMI","Prices paid","Employment","Business activity"]}),
  item({kind:"GDP",label:"US GDP / real growth",family:"ACTIVITY",
    priority:"HIGH",source:"Bureau of Economic Analysis",
    officialUrl:"https://www.bea.gov/news/schedule/full",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:true,
    explanation:"GDP tinggi bisa menaikkan USD/yield atau risk appetite; komposisi dan revisi penting.",
    keyFactors:["Advance vs revised GDP","GDP price index","Consumption","Inventories"]}),
  item({kind:"RETAIL_SALES",label:"US Retail Sales",family:"ACTIVITY",
    priority:"HIGH",source:"US Census Bureau",
    officialUrl:"https://www.census.gov/retail/release_schedule.html",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:true,
    explanation:"Belanja kuat dapat menggeser ekspektasi Fed, tetapi kontrol grup dan revisi penting.",
    keyFactors:["Headline retail sales","Control group","Revisi","Inflasi"]}),
  item({kind:"ECI",label:"Employment Cost Index",family:"LABOR",
    priority:"HIGH",source:"Bureau of Labor Statistics",
    officialUrl:"https://www.bls.gov/schedule/news_release/eci.htm",
    autoSchedule:"SUPPORTED",inverseSurprise:false,multiFactor:true,
    explanation:"Biaya pekerja dapat menggeser proyeksi inflasi Fed; bukan sinyal arah gold tunggal.",
    keyFactors:["Wages & salaries","Benefits","Inflation context","USD/yield"]}),
  item({kind:"DURABLE_GOODS",label:"Durable Goods Orders",family:"ACTIVITY",
    priority:"CONDITIONAL",source:"US Census Bureau",
    officialUrl:"https://www.census.gov/manufacturing/m3/",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:false,multiFactor:true,
    explanation:"Data barang tahan lama volatil karena pesanan pesawat/transportasi; cek core orders.",
    keyFactors:["Core capital goods","Aircraft exclusions","Revisions","USD/yield"]}),
  item({kind:"FED_SPEECH",label:"Fed Chair / Fedspeak / testimony",family:"FED",
    priority:"HIGH",source:"Federal Reserve",
    officialUrl:"https://www.federalreserve.gov/newsevents/calendar.htm",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:false,multiFactor:true,
    explanation:"Pidato tidak dapat diterjemahkan ke angka actual-forecast; baca isi pernyataan.",
    keyFactors:["Nada hawkish/dovish","Panduan suku bunga","Tanya jawab","Yield 2y/10y"]}),
  item({kind:"TREASURY_AUCTION",label:"US Treasury auction / yield shock",family:"RISK",
    priority:"CONDITIONAL",source:"US Treasury",
    officialUrl:"https://www.treasurydirect.gov/auctions/announcements-data-results/",
    autoSchedule:"NOT_CONNECTED",inverseSurprise:false,multiFactor:true,
    explanation:"Lelang besar dan pergerakan imbal hasil dapat berdampak, tetapi tidak semua lelang high-impact.",
    keyFactors:["Yield tail","Bid-to-cover","Real yields","USD"]}),
  item({kind:"GEOPOLITICAL",label:"Geopolitik / tariff / emergency headlines",family:"RISK",
    priority:"HIGH",source:"Sumber berita resmi terkait; belum terintegrasi",
    officialUrl:"https://www.whitehouse.gov/briefings-statements/",
    autoSchedule:"UNSCHEDULED",inverseSurprise:false,multiFactor:true,
    explanation:"Kejadian tak terjadwal dapat memengaruhi safe haven, USD, risiko dan likuiditas.",
    keyFactors:["Konfirmasi sumber","Waktu kejadian","Risk sentiment","USD/yield dan spread"]}),
];
const catalog=new Map(GOLD_HIGH_IMPACT_CATALOG.map(x=>[x.kind,x]));
export const goldNewsCatalog=(kind:GoldNewsKind)=>catalog.get(kind)??null;
export type GoldNewsBrief={
  id:string;kind:UsMacroKind;label:string;releaseAtUTC:string;
  allDayEastern:boolean;
  priority:"CRITICAL"|"HIGH"|"CONDITIONAL";
  officialScheduleVerified:boolean;
  scheduleSource:string;
  dataSource:"EODHD_ECONOMIC_EVENTS"|"NONE";
  measureLabel:string|null;
  previous:number|null;estimate:number|null;actual:number|null;
  officialPublished:{label:string;metric:string;period:string;value:number;
    retrievedAtUTC:string;disclaimer:string;
    source:"BLS_OFFICIAL_PRESS_RELEASE"|"BLS_PUBLIC_API_V1"}|null;
  phase:"SCHEDULE_ONLY"|"PRE_RELEASE"|"BLACKOUT"|"POST_RELEASE"|"SCHEDULE_UNVERIFIED";
  direction:"WAIT"|"NEUTRAL"|"GOLD_UP_PRESSURE"|"GOLD_DOWN_PRESSURE"|"MULTI_FACTOR";
  deltaActualForecast:number|null;
  reason:string;scenario:string;
  period:string|null;
};
export type GoldNewsHub={
  version:"GOLD_HIGH_IMPACT_HUB_V1";checkedAtUTC:string;
  officialCalendarStatus:"AVAILABLE"|"PARTIAL"|"UNAVAILABLE";
  officialSourceHealth:{
    bls:"AVAILABLE"|"UNVERIFIED";
    fed:"AVAILABLE"|"UNVERIFIED";
    bea:"AVAILABLE"|"UNVERIFIED";
    census:"AVAILABLE"|"UNVERIFIED";
  };
  providerEventsStatus:"AVAILABLE"|"UNAVAILABLE";
  providerReason:string|null;
  officialReason:string|null;
  blsPublishedStatus:"AVAILABLE"|"PARTIAL"|"UNAVAILABLE";
  sourceCoverage:string;
  events:GoldNewsBrief[];
  categories:GoldNewsCatalogItem[];
  orderAction:"WAIT";entry:null;stopLoss:null;takeProfit:null;
  confidence:null;tradeReady:false;automaticOrders:false;
};
const numeric=(v:number|null):v is number=>v!==null&&Number.isFinite(v);
const etDate=(stamp:string)=>new Intl.DateTimeFormat("en-CA",{
  timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
}).format(new Date(stamp));
const matchOfficial=(item:UsMacroEvent,official:UsMacroEvent)=>{
  // Related release time is NOT the same metric: never interpret an
  // unemployment-rate upside as a higher nonfarm-payroll reading.
  if(item.kind!==official.kind)return false;
  if(official.allDayEastern)return false;
  const a=Date.parse(item.atUTC),b=Date.parse(official.atUTC);
  return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=30*60_000;
};
function chooseMeasure(candidates:UsMacroEvent[],kind:UsMacroKind):UsMacroEvent|null{
  const preferred=(e:UsMacroEvent)=>{
    const s=e.label.toLowerCase();
    let score=(numeric(e.estimate)?2:0)+(numeric(e.actual)?2:0)+
      (numeric(e.previous)?1:0);
    if(kind==="CPI"||kind==="PPI"||kind==="PCE"){
      if(/\bcore\b/.test(s)&&/m\/m|mom|monthly|month/.test(s))score+=5;
      else if(/\bcore\b/.test(s))score+=3;
    }
    if(kind==="NFP"&&/non[ -]?farm payroll/.test(s))score+=6;
    if(kind==="JOLTS"&&/job openings/.test(s))score+=4;
    return score;
  };
  return candidates.slice().sort((a,b)=>preferred(b)-preferred(a)||
    a.label.localeCompare(b.label))[0]??null;
}
export function buildGoldHighImpactNewsHub(
  official:UsMacroCalendar|null,provider:UsMacroCalendar|null,
  now:Date=new Date(),published:readonly BlsOfficialRelease[]=[],
):GoldNewsHub{
  if(!Number.isFinite(now.getTime()))throw Error("Invalid analysis time");
  const officialAvailable=official?.source==="OFFICIAL_BLS_FED"&&
    ["AVAILABLE","PARTIAL"].includes(official.status);
  const providerAvailable=provider?.status==="AVAILABLE"&&
    provider.source==="EODHD_ECONOMIC_EVENTS";
  const o=officialAvailable?official.events:[];
  const p=providerAvailable?provider.events:[];
  const verifiedPublished=published.filter(x=>
    x.version==="BLS_PUBLISHED_SERIES_V1"&&
    (x.status==="AVAILABLE"||x.status==="PARTIAL")&&
    /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(x.period)&&
    Number.isFinite(Date.parse(x.retrievedAtUTC)));
  const publishedStatus:GoldNewsHub["blsPublishedStatus"]=
    !verifiedPublished.length?"UNAVAILABLE":
    verifiedPublished.every(x=>x.status==="AVAILABLE")?"AVAILABLE":"PARTIAL";
  const used=new Set<string>();
  const output:GoldNewsBrief[]=[];
  const summarize=(evt:UsMacroEvent,verified:boolean,
    measure:UsMacroEvent|null):GoldNewsBrief=>{
    const def=goldNewsCatalog(evt.kind);
    const t=Date.parse(evt.atUTC),nowMs=now.getTime();
    const dateOnly=evt.allDayEastern===true;
    const minutes=(t-nowMs)/60000;
    const during=verified&&(dateOnly?etDate(evt.atUTC)===etDate(now.toISOString()):
      minutes>=-45&&minutes<=30);
    const phase:GoldNewsBrief["phase"]=!verified?"SCHEDULE_UNVERIFIED":
      during?"BLACKOUT":minutes<0?"POST_RELEASE":
      measure?"PRE_RELEASE":"SCHEDULE_ONLY";
    const referenceMonth=/\bfor\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\b/i.exec(evt.label);
    const monthNames=["january","february","march","april","may","june",
      "july","august","september","october","november","december"];
    const releasePeriod=referenceMonth?
      referenceMonth[2]+"-"+String(monthNames.indexOf(referenceMonth[1].toLowerCase())+1).padStart(2,"0"):null;
    const officialResult=verified&&releasePeriod&&
      t<=nowMs-2*60_000&&["CPI","PPI"].includes(evt.kind)?
      verifiedPublished.find(x=>x.period===releasePeriod&&
        x.items.some(i=>i.metric===(evt.kind==="PPI"?"HEADLINE_PPI_MOM":
          measure&&/\bcore\b/i.test(measure.label)?"CORE_CPI_MOM":"HEADLINE_CPI_MOM"))):null;
    const primaryMetric=evt.kind==="PPI"?"HEADLINE_PPI_MOM":
      measure&&/\bcore\b/i.test(measure.label)?"CORE_CPI_MOM":"HEADLINE_CPI_MOM";
    const publishedMetric=officialResult?.items.find((i:BlsResultItem)=>i.metric===primaryMetric)??null;
    const officialPublished=publishedMetric?{
      label:publishedMetric.label,metric:publishedMetric.metric,
      period:publishedMetric.period,value:publishedMetric.value,
      retrievedAtUTC:officialResult!.retrievedAtUTC,
      disclaimer:officialResult!.disclaimer,
      source:officialResult!.source==="BLS_OFFICIAL_PRESS_RELEASE"?
        "BLS_OFFICIAL_PRESS_RELEASE" as const:"BLS_PUBLIC_API_V1" as const,
    }:null;
    const actual=measure&&t<=nowMs?measure.actual:null;
    const forecast=measure?.estimate??null;
    const delta=numeric(actual)&&numeric(forecast)?Math.round((actual-forecast)*1000)/1000:null;
    let direction:GoldNewsBrief["direction"]="WAIT";
    let reason=dateOnly?
      "Kalender The Fed hanya mengonfirmasi hari rapat. Jam rilis dan konferensi pers tidak diandaikan.":
      !verified?"Jadwal hanya dilaporkan penyedia; sumber resmi belum cocok. Analisis arah diblokir.":
      !measure?"Jadwal resmi ada, tetapi previous/forecast/actual belum tersedia dari sumber angka.":
      minutes>0?"Forecast masih ekspektasi. Actual belum dirilis; arah emas belum dapat dipastikan.":
      "Data angka provider ada; tunggu hasil terverifikasi dan konfirmasi USD/yield serta harga Gold.";
    if(verified&&!dateOnly&&!during&&t<=nowMs&&
      numeric(actual)&&numeric(forecast)){
      const result=interpretUsMacroSurprise({
        ...evt,actual,estimate:forecast,previous:measure?.previous??null,
      },now);
      direction=result.status==="NO_VERIFIED_SURPRISE"?
        actual===forecast?"NEUTRAL":"WAIT":result.status==="NOT_RELEASED"?
        "WAIT":result.status;
      // Prevent appearance of source-certified gold signals.
      reason=result.text+" Angka berasal dari EODHD, belum dicocokkan dengan rilis resmi.";
    }else if(during){
      reason="NEWS BLACKOUT: 30 menit pra-rilis hingga 45 menit pascarilis; bias bukan izin entry.";
    }
    return {
      id:evt.id,kind:evt.kind,label:evt.label,
      releaseAtUTC:evt.atUTC,allDayEastern:dateOnly,
      priority:def?.priority??"HIGH",
      officialScheduleVerified:verified,
      scheduleSource:verified?evt.id.split(":")[0]:"NOT_VERIFIED",
      dataSource:measure?"EODHD_ECONOMIC_EVENTS":"NONE",
      measureLabel:measure?.label??null,
      previous:measure?.previous??null,estimate:forecast,
      actual:actual??null,officialPublished,
      period:measure?.period??releasePeriod??evt.period,
      phase,direction,deltaActualForecast:delta,
      reason,scenario:newsScenario(evt.kind),
    };
  };
  for(const event of o){
    const matches=p.filter(x=>matchOfficial(x,event));
    const metric=event.allDayEastern?null:chooseMeasure(matches,event.kind);
    for(const x of matches)used.add(x.id);
    if(event.allDayEastern&&event.kind==="FOMC"){
      // Never expose a provider-only clock as an officially verified FOMC
      // statement time when the official source confirms a meeting DAY only.
      for(const x of p){
        if(x.kind==="FOMC"&&etDate(x.atUTC)===etDate(event.atUTC))
          used.add(x.id);
      }
    }
    output.push(summarize(event,true,metric));
  }
  for(const event of p){
    if(used.has(event.id))continue;
    // Provider-only rows still represent possible event risk, NEVER a fully
    // source-verified release. They can aid discovery but cannot clear blackout.
    output.push(summarize(event,false,event));
  }
  // Keep CPI/PPI available for at least one publication cycle, not just 72h.
  const from=now.getTime()-45*86400_000;
  const until=now.getTime()+65*86400_000;
  const events=output.filter(x=>{
    const t=Date.parse(x.releaseAtUTC);
    const relevantPast=x.kind==="CPI"||x.kind==="PPI"?from:now.getTime()-7*86400_000;
    return Number.isFinite(t)&&t>=relevantPast&&t<=until;
  }).sort((a,b)=>a.releaseAtUTC.localeCompare(b.releaseAtUTC)||
    Number(b.officialScheduleVerified)-Number(a.officialScheduleVerified))
    .slice(0,80);
  return {
    version:"GOLD_HIGH_IMPACT_HUB_V1",
    checkedAtUTC:now.toISOString(),
    officialCalendarStatus:officialAvailable?official!.status:"UNAVAILABLE",
    officialSourceHealth:{
      bls:officialAvailable?(official!.primaryCoverage?.bls??
        (official!.status==="AVAILABLE"?"AVAILABLE":"UNVERIFIED")):"UNVERIFIED",
      fed:officialAvailable?(official!.primaryCoverage?.fed??
        (official!.status==="AVAILABLE"?"AVAILABLE":"UNVERIFIED")):"UNVERIFIED",
      bea:officialAvailable?(official!.supplementaryCoverage?.bea??"UNVERIFIED"):"UNVERIFIED",
      census:officialAvailable?(official!.supplementaryCoverage?.census??"UNVERIFIED"):"UNVERIFIED",
    },
    providerEventsStatus:providerAvailable?"AVAILABLE":"UNAVAILABLE",
    providerReason:providerAvailable?null:provider?.reason??"Economic Events tidak tersedia.",
    officialReason:officialAvailable?official?.reason??null:official?.reason??"Jadwal resmi belum tersedia.",
    blsPublishedStatus:publishedStatus,
    sourceCoverage:"Jadwal resmi terhubung hanya BLS, Fed (tanggal rapat), BEA dan Census jika tersedia. ISM, ADP, Jobless Claims, pidato Fed, geopolitis dan headline tak terjadwal belum memiliki verifikasi jam otomatis; daftar kosong bukan jaminan aman.",
    events,categories:GOLD_HIGH_IMPACT_CATALOG,
    orderAction:"WAIT",entry:null,stopLoss:null,takeProfit:null,
    confidence:null,tradeReady:false,automaticOrders:false,
  };
}
export function simulateGoldNewsScenario(
  kind:GoldNewsKind,previous:number|null,forecast:number|null,
  actual:number|null,
):{status:"INCOMPLETE"|"NEUTRAL"|"GOLD_UP_PRESSURE"|"GOLD_DOWN_PRESSURE"|"MULTI_FACTOR";
  message:string}{
  const definition=goldNewsCatalog(kind);
  if(!definition||definition.autoSchedule==="UNSCHEDULED"||
    !numeric(previous)||!numeric(forecast)||!numeric(actual)||
    [previous,forecast,actual].some(x=>Math.abs(x!)>1_000_000))
    return {status:"INCOMPLETE",
      message:"Isi previous, forecast dan actual dalam satuan yang sama untuk simulasi. Angka ini bukan data rilis."};
  if(definition.multiFactor)
    return {status:"MULTI_FACTOR",
      message:"MULTI-FAKTOR · angka tidak cukup untuk menentukan arah Gold. Periksa komponen dan reaksi USD/yield."};
  if(forecast===actual)return {status:"NEUTRAL",
    message:"NETRAL · actual sama forecast pada simulasi; tidak otomatis SELL."};
  const supportsGold=definition.inverseSurprise?actual>forecast:actual<forecast;
  return supportsGold
    ?{status:"GOLD_UP_PRESSURE",
      message:"SIMULASI · tekanan naik Gold mungkin terjadi, bukan sinyal BUY atau angka aktual."}
    :{status:"GOLD_DOWN_PRESSURE",
      message:"SIMULASI · tekanan turun Gold mungkin terjadi, bukan sinyal SELL atau angka aktual."};
}
