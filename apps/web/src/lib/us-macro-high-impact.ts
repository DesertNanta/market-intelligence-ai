/**
 * Strictly bounded US macro-event normalization and XAUUSD research blackout.
 *
 * EODHD /economic-events: date is a UTC clock string "YYYY-MM-DD HH:mm:ss";
 * no importance field is supplied. Importance below is a *local category
 * heuristic*, NEVER a provider-certified "high impact" or a BUY/SELL signal.
 */
export type UsMacroKind="CPI"|"NFP"|"FOMC"|"PCE"|"PPI"|"GDP"|
  "RETAIL_SALES"|"JOLTS"|"UNEMPLOYMENT"|"JOBLESS_CLAIMS"|
  "ISM_MANUFACTURING"|"ISM_SERVICES"|"ADP"|"ECI"|"DURABLE_GOODS";
export type UsMacroEvent={
  id:string;kind:UsMacroKind;label:string;atUTC:string;
  actual:number|null;estimate:number|null;previous:number|null;
  period:string|null;country:"US";
  /** Only Fed meeting DATE is known; block entire US/Eastern meeting day. */
  allDayEastern?:true;
  priority:"HIGH_CATEGORY_HEURISTIC";
};
export type UsMacroCalendar={
  source:"EODHD_ECONOMIC_EVENTS"|"OFFICIAL_BLS_FED";status:"AVAILABLE"|"PARTIAL"|"UNAVAILABLE";
  fetchedAtUTC:string;fromUTC:string;throughUTC:string;
  events:UsMacroEvent[];reason:string|null;
  primaryCoverage?:{bls:"AVAILABLE"|"UNVERIFIED";fed:"AVAILABLE"|"UNVERIFIED"};
  supplementaryCoverage?:{bea:"AVAILABLE"|"UNVERIFIED";census:"AVAILABLE"|"UNVERIFIED"};
};
export type UsNewsGuard={
  status:"BLACKOUT"|"CALENDAR_UNVERIFIED"|"NO_BLACKOUT_DETECTED";
  nearestEvent:UsMacroEvent|null;
  minutesToNearest:number|null;
  activeEvent:UsMacroEvent|null;
  reason:string;
};
const record=(v:unknown):v is Record<string,unknown>=>
  !!v&&typeof v==="object"&&!Array.isArray(v);
const text=(v:unknown,limit:number)=>
  typeof v==="string"?v.slice(0,limit).trim():"";
const value=(v:unknown):number|null=>
  typeof v==="number"&&Number.isFinite(v)?v:
    typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v))
      ?Number(v):null;
export function classifyUsMacro(title:string):UsMacroKind|null{
  const event=title.trim().toLowerCase();
  // Distinguish labor components: unemployment or claims rising can imply
  // the OPPOSITE risk to higher-than-consensus payrolls.
  if(/unemployment rate|jobless rate/.test(event))return "UNEMPLOYMENT";
  if(/initial (?:jobless|unemployment) claims|continuing (?:jobless|unemployment) claims|weekly jobless claims/.test(event))
    return "JOBLESS_CLAIMS";
  if(/jolts|job openings and labor turnover|job openings(?: rate)?/.test(event))
    return "JOLTS";
  if(/ism\s+(?:services?|non[\s-]?manufacturing)|non[\s-]?manufacturing\s+(?:ism|pmi)/.test(event))
    return "ISM_SERVICES";
  if(/ism\s+manufacturing|manufacturing\s+ism\s+(?:pmi|index)/.test(event))
    return "ISM_MANUFACTURING";
  if(/\badp\b.*(?:employment|payroll|nonfarm)|adp national employment/.test(event))
    return "ADP";
  if(/employment cost index|\beci\b/.test(event))return "ECI";
  if(/durable goods orders|durable goods new orders/.test(event))
    return "DURABLE_GOODS";
  if(/\b(core\s+)?cpi\b|consumer price index|inflation rate/.test(event))return "CPI";
  if(/non[\s-]?farm|nonfarm payroll|employment situation|payrolls/.test(event))return "NFP";
  if(/fomc|federal funds|fed rate decision|interest rate decision/.test(event))return "FOMC";
  if(/\bpce\b|personal consumption expenditures.*price|personal income and outlays/.test(event))return "PCE";
  if(/\bppi\b|producer price index/.test(event))return "PPI";
  if(/\bgdp\b|gross domestic product/.test(event))return "GDP";
  if(/retail sales/.test(event))return "RETAIL_SALES";
  return null;
}
function utcDate(raw:unknown):string|null{
  if(typeof raw!=="string")return null;
  const match=/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:Z)?$/.exec(raw);
  if(!match)return null;
  const asUTC=match[1]+"-"+match[2]+"-"+match[3]+"T"+
    match[4]+":"+match[5]+":"+match[6]+".000Z";
  const epoch=Date.parse(asUTC);
  if(!Number.isFinite(epoch)||new Date(epoch).toISOString()!==asUTC)return null;
  return asUTC;
}
export function normalizeUsMacroEvents(raw:unknown):UsMacroEvent[]{
  if(!Array.isArray(raw)||raw.length>1000)throw Error("Invalid macro calendar payload");
  const found=new Map<string,UsMacroEvent>();
  for(const row of raw){
    if(!record(row)||text(row.country,4).toUpperCase()!=="US")continue;
    const label=text(row.type,110);
    const kind=classifyUsMacro(label);
    const atUTC=utcDate(row.date);
    if(!kind||!atUTC||!label)continue;
    const id=kind+":"+atUTC+":"+label.toLowerCase();
    if(found.has(id))continue;
    found.set(id,{
      id,kind,label,atUTC,actual:value(row.actual),
      estimate:value(row.estimate),previous:value(row.previous),
      period:text(row.period,36)||null,
      country:"US",priority:"HIGH_CATEGORY_HEURISTIC",
    });
  }
  return [...found.values()].sort((a,b)=>
    a.atUTC.localeCompare(b.atUTC)||a.kind.localeCompare(b.kind)).slice(0,60);
}
export function assessUsNewsGuard(
  calendar:UsMacroCalendar|null,now:Date=new Date(),
):UsNewsGuard{
  const time=now.valueOf();
  if(!Number.isFinite(time))throw Error("Invalid time");
  const unknown=(reason:string):UsNewsGuard=>({
    status:"CALENDAR_UNVERIFIED",nearestEvent:null,
    minutesToNearest:null,activeEvent:null,reason,
  });
  if(!calendar||!["AVAILABLE","PARTIAL"].includes(calendar.status))
    return unknown(calendar?.reason||"Jadwal berita ekonomi belum diverifikasi.");
  const fetched=Date.parse(calendar.fetchedAtUTC);
  const from=Date.parse(calendar.fromUTC);
  const through=Date.parse(calendar.throughUTC);
  if(!Number.isFinite(fetched)||fetched>time+30_000||
     time-fetched>35*60_000||
     !Number.isFinite(from)||!Number.isFinite(through)||
     from>time||through<time+6*3600_000)
    return unknown("Jadwal tidak segar atau cakupan waktu belum memadai.");
  if(calendar.events.length>60)return unknown("Jumlah event tidak valid.");
  const events=calendar.events.filter(e=>
    Number.isFinite(Date.parse(e.atUTC))&&
    e.country==="US"&&e.priority==="HIGH_CATEGORY_HEURISTIC"&&
    classifyUsMacro(e.label)===e.kind&&
    (e.allDayEastern===undefined||(e.allDayEastern===true&&e.kind==="FOMC")));
  if(events.length!==calendar.events.length)
    return unknown("Validasi jadwal berita gagal.");
  const eastern=(timestamp:number)=>{
    const parts=new Intl.DateTimeFormat("en-CA",{
      timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
    }).formatToParts(new Date(timestamp));
    const get=(k:string)=>parts.find(p=>p.type===k)?.value??"";
    return get("year")+"-"+get("month")+"-"+get("day");
  };
  const day=eastern(time);
  const meeting=events.find(e=>e.allDayEastern===true&&
    e.kind==="FOMC"&&eastern(Date.parse(e.atUTC))===day);
  if(meeting)return {
    status:"BLACKOUT",nearestEvent:meeting,minutesToNearest:null,
    activeEvent:meeting,reason:"FOMC tercatat pada tanggal ini menurut The Fed. Waktu statement belum diverifikasi; hindari entry berbasis kalender sepanjang hari New York.",
  };
  const ranked=events.map(e=>({
    event:e,minutes:(Date.parse(e.atUTC)-time)/60_000,
  })).sort((a,b)=>Math.abs(a.minutes)-Math.abs(b.minutes));
  const active=ranked.find(e=>e.event.allDayEastern!==true&&
    e.minutes>=-45&&e.minutes<=30);
  if(active){
    return {
      status:"BLACKOUT",nearestEvent:active.event,
      minutesToNearest:Math.round(active.minutes),
      activeEvent:active.event,
      reason:"Jendela risiko: 30 menit sebelum hingga 45 menit sesudah rilis kategori besar. Tidak ada entry otomatis.",
    };
  }
  // A known verified release can still impose a blackout if another
  // government source failed, but absence of a blackout cannot be asserted
  // from a partially available calendar.
  if(calendar.status==="PARTIAL")
    return unknown("Kalender resmi hanya tersedia sebagian. "+
      (calendar.reason??"Sumber BLS/Fed belum lengkap.")+
      " Rilis yang tampak tetap resmi; tanpa seluruh sumber, keputusan entry WAIT.");
  // Do not claim a safe news window if optional official PCE/GDP or Retail
  // calendars are missing. Verified blackouts above take precedence.
  if(calendar.source==="OFFICIAL_BLS_FED"&&
      (calendar.supplementaryCoverage?.bea!=="AVAILABLE"||
       calendar.supplementaryCoverage?.census!=="AVAILABLE"))
    return unknown("Cakupan kalender gratis BEA (PCE/GDP) atau Census (Retail Sales) belum lengkap; tidak aman menyimpulkan bebas berita.");
  return {
    status:"NO_BLACKOUT_DETECTED",nearestEvent:ranked[0]?.event??null,
    minutesToNearest:ranked[0]?Math.round(ranked[0].minutes):null,
    activeEvent:null,
    reason:"Tidak ada rilis kategori besar yang terdeteksi pada jendela ± berita dalam cakupan data provider. Bukan jaminan tidak ada berita lain.",
  };
}
export function newsScenario(kind:UsMacroKind):string{
  switch(kind){
    case "CPI":case "PCE":case "PPI":
      return "Inflasi aktual di atas konsensus dapat mendukung USD/yield dan menekan gold; hasil sebaliknya dapat mendukung gold. Konfirmasi reaksi harga diperlukan; bukan sinyal BUY/SELL.";
    case "NFP":
      return "Payroll jauh di atas perkiraan dapat menguatkan USD/yield; di bawah perkiraan dapat mendukung gold. Revisi, upah, dan pengangguran dapat mengubah arah reaksi.";
    case "UNEMPLOYMENT":case "JOBLESS_CLAIMS":
      return "Angka pengangguran/klaim lebih tinggi dapat menandakan pasar kerja melemah dan mendukung gold; konfirmasi payroll, revisi, USD dan yield diperlukan.";
    case "JOLTS":case "ADP":
      return "Pembacaan tenaga kerja lebih kuat dari konsensus dapat mendukung USD/yield dan menekan gold; revisi dan NFP resmi bisa memberi arah berbeda.";
    case "ISM_MANUFACTURING":case "ISM_SERVICES":
      return "PMI lebih tinggi dapat menandakan aktivitas AS lebih kuat, tetapi subindeks harga/pekerjaan dapat membalik tafsir gold; jangan eksekusi dari PMI saja.";
    case "ECI":
      return "Upah/biaya tenaga kerja lebih panas dari forecast dapat mengubah prospek inflasi dan Fed; beberapa komponen membuat respons gold tidak linear.";
    case "DURABLE_GOODS":
      return "Pesanan barang tahan lama lebih kuat dapat mendukung USD tetapi komponen transportasi dan revisi menimbulkan volatilitas; ini bukan sinyal order.";
    case "FOMC":
      return "Bukan hanya keputusan suku bunga: pernyataan, proyeksi dan konferensi pers dapat membalik reaksi awal gold. Hindari entry pada volatilitas rilis.";
    default:
      return "Selisih aktual versus konsensus dapat mengubah ekspektasi USD dan yield. Tidak ada arah XAUUSD yang bisa dipastikan dari angka tunggal.";
  }
}


/**
 * Observed macro surprise, not a price forecast. Directional associations
 * are contingent on all else being equal. Cannot identify a profitable
 * XAUUSD entry, especially through FOMC/volatile first minutes.
 */
export function interpretUsMacroSurprise(
  event:UsMacroEvent,now:Date=new Date(),
):{
  status:"NOT_RELEASED"|"NO_VERIFIED_SURPRISE"|"GOLD_UP_PRESSURE"|
    "GOLD_DOWN_PRESSURE"|"MULTI_FACTOR";
  text:string;
}{
  const release=Date.parse(event.atUTC);
  if(!Number.isFinite(now.valueOf())||!Number.isFinite(release)||
    now.valueOf()<release)
    return {status:"NOT_RELEASED",
      text:"Angka aktual belum jatuh tempo. Jangan memilih BUY/SELL hanya dari forecast."};
  if(event.actual===null||event.estimate===null||
    !Number.isFinite(event.actual)||!Number.isFinite(event.estimate))
    return {status:"NO_VERIFIED_SURPRISE",
      text:"Aktual atau konsensus belum tersedia/terverifikasi dari provider."};
  if(event.actual===event.estimate)
    return {status:"NO_VERIFIED_SURPRISE",
      text:"Aktual sama dengan konsensus pada nilai provider; reaksi gold belum dapat disimpulkan."};
  if(event.kind==="FOMC"||event.kind==="ECI"||
     event.kind==="GDP"||event.kind==="RETAIL_SALES"||
     event.kind==="ISM_MANUFACTURING"||event.kind==="ISM_SERVICES")
    return {status:"MULTI_FACTOR",
      text:"Angka di atas/bawah konsensus perlu dikaitkan dengan komponen, revisi, pernyataan, USD dan yield; belum ada bias gold yang aman."};
  const high=event.actual>event.estimate;
  const weakerLabor=event.kind==="UNEMPLOYMENT"||
    event.kind==="JOBLESS_CLAIMS";
  if(weakerLabor)return high
    ?{status:"GOLD_UP_PRESSURE",
      text:"Pengangguran/klaim melebihi konsensus; secara heuristik bisa melemahkan USD dan mendukung gold. Bukan sinyal BUY."}
    :{status:"GOLD_DOWN_PRESSURE",
      text:"Pengangguran/klaim di bawah konsensus; secara heuristik bisa mendukung USD dan menekan gold. Bukan sinyal SELL."};
  return high
    ?{status:"GOLD_DOWN_PRESSURE",
      text:"Aktual melebihi konsensus; secara heuristik dapat menambah tekanan turun gold melalui USD/yield. Bukan perintah SELL, tunggu reaksi harga/spread."}
    :{status:"GOLD_UP_PRESSURE",
      text:"Aktual di bawah konsensus; secara heuristik dapat menambah dukungan gold melalui USD/yield. Bukan perintah BUY, tunggu reaksi harga/spread."};
}
