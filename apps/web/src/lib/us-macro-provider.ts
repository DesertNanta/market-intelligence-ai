import {normalizeUsMacroEvents,type UsMacroCalendar} from "./us-macro-high-impact.ts";

/**
 * Optional EODHD economic-events endpoint. EODHD event 'date' is UTC.
 * Package access is NOT assumed (existing user subscription denies fundamentals).
 * A failure returns UNAVAILABLE, never a made-up empty economic calendar.
 */
export async function fetchUsMacroCalendar(
  token:string|undefined=process.env.EODHD_API_TOKEN,
  now:Date=new Date(),fetcher:typeof fetch=fetch,
):Promise<UsMacroCalendar>{
  if(!Number.isFinite(now.valueOf()))throw Error("Invalid clock");
  const from=new Date(now.valueOf()-24*3600_000);
  const through=new Date(now.valueOf()+10*24*3600_000);
  const base={
    source:"EODHD_ECONOMIC_EVENTS" as const,
    fetchedAtUTC:now.toISOString(),fromUTC:from.toISOString(),
    throughUTC:through.toISOString(),
  };
  const unavailable=(reason:string):UsMacroCalendar=>({
    ...base,status:"UNAVAILABLE",events:[],reason,
  });
  if(!token||token.trim().length<8||token.trim().toLowerCase()==="demo")
    return unavailable("EODHD_API_TOKEN belum dikonfigurasi secara privat di server.");
  const url=new URL("https://eodhd.com/api/economic-events");
  url.searchParams.set("api_token",token.trim());
  url.searchParams.set("fmt","json");
  url.searchParams.set("country","US");
  url.searchParams.set("from",from.toISOString().slice(0,10));
  url.searchParams.set("to",through.toISOString().slice(0,10));
  url.searchParams.set("limit","500");
  let res:Response;
  try{
    res=await fetcher(url.toString(),{
      method:"GET",redirect:"error",signal:AbortSignal.timeout(9000),
      headers:{Accept:"application/json"},cache:"no-store",
    });
  }catch{
    return unavailable("Economic Events API tidak terjangkau; jadwal belum diverifikasi.");
  }
  if([401,402,403].includes(res.status))
    return unavailable("Paket EODHD tidak menyediakan Economic Events API atau token ditolak.");
  if(res.status===429)
    return unavailable("Kuota EODHD mencapai batas; tidak ada izin untuk entry berbasis berita.");
  if(!res.ok)
    return unavailable("Economic Events API tidak mengembalikan data valid.");
  if(!(res.headers.get("content-type")??"").toLowerCase().includes("json"))
    return unavailable("Format Economic Events API bukan JSON.");
  if(Number(res.headers.get("content-length")??0)>450_000)
    return unavailable("Respons Economic Events terlalu besar.");
  try{
    const raw=await res.text();
    if(raw.length>450_000)throw Error("oversized");
    const payload:unknown=JSON.parse(raw);
    // Pagination may truncate US scheduled events. Fail closed, do not claim
    // that an unlisted macro event does not exist.
    if(!Array.isArray(payload)||payload.length>=500)
      throw Error("invalid-or-truncated");
    const events=normalizeUsMacroEvents(payload);
    // This endpoint is optional. Empty provider response cannot establish
    // "no high-impact news" or guarantee future schedule coverage.
    if(events.length===0)throw Error("no-supported-events");
    return {...base,status:"AVAILABLE",events,reason:null};
  }catch{
    return unavailable("Daftar berita ekonomi kosong, terpotong atau tidak valid; belum terverifikasi.");
  }
}
