/**
 * Strictly bounded US macro-event normalization and XAUUSD research blackout.
 *
 * EODHD /economic-events: date is a UTC clock string "YYYY-MM-DD HH:mm:ss";
 * no importance field is supplied. Importance below is a *local category
 * heuristic*, NEVER a provider-certified "high impact" or a BUY/SELL signal.
 */
export type UsMacroKind="CPI"|"NFP"|"FOMC"|"PCE"|"PPI"|"GDP"|"RETAIL_SALES";
export type UsMacroEvent={
  id:string;kind:UsMacroKind;label:string;atUTC:string;
  actual:number|null;estimate:number|null;previous:number|null;
  period:string|null;country:"US";
  priority:"HIGH_CATEGORY_HEURISTIC";
};
export type UsMacroCalendar={
  source:"EODHD_ECONOMIC_EVENTS";status:"AVAILABLE"|"UNAVAILABLE";
  fetchedAtUTC:string;fromUTC:string;throughUTC:string;
  events:UsMacroEvent[];reason:string|null;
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
  if(/\b(core\s+)?cpi\b|consumer price index|inflation rate/.test(event))return "CPI";
  if(/non[\s-]?farm|nonfarm payroll|employment situation|payrolls/.test(event))return "NFP";
  if(/fomc|federal funds|fed rate decision|interest rate decision/.test(event))return "FOMC";
  if(/\bpce\b|personal consumption expenditures.*price/.test(event))return "PCE";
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
  if(!calendar||calendar.status!=="AVAILABLE")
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
    classifyUsMacro(e.label)===e.kind);
  if(events.length!==calendar.events.length)
    return unknown("Validasi jadwal berita gagal.");
  const ranked=events.map(e=>({
    event:e,minutes:(Date.parse(e.atUTC)-time)/60_000,
  })).sort((a,b)=>Math.abs(a.minutes)-Math.abs(b.minutes));
  const active=ranked.find(e=>e.minutes>=-45&&e.minutes<=30);
  if(active){
    return {
      status:"BLACKOUT",nearestEvent:active.event,
      minutesToNearest:Math.round(active.minutes),
      activeEvent:active.event,
      reason:"Jendela risiko: 30 menit sebelum hingga 45 menit sesudah rilis kategori besar. Tidak ada entry otomatis.",
    };
  }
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
    case "FOMC":
      return "Bukan hanya keputusan suku bunga: pernyataan, proyeksi dan konferensi pers dapat membalik reaksi awal gold. Hindari entry pada volatilitas rilis.";
    default:
      return "Selisih aktual versus konsensus dapat mengubah ekspektasi USD dan yield. Tidak ada arah XAUUSD yang bisa dipastikan dari angka tunggal.";
  }
}
