import {MarketDataError} from "./eodhd-provider.ts";
import type {Candle} from "./market-csv.ts";

export type GoldQuoteSnapshot={
  source:"EODHD_DELAYED_FOREX"|"USER_ENTERED_BROKER_UNVERIFIED";
  providerSymbol:"XAUUSD.FOREX"|"BROKER_XAUUSD";
  asOf:string;
  fetchedAt:string;
  last:number;
  bid:number|null;
  ask:number|null;
  delayNotice:string;
};
const url=(path:string,token:string)=>{
  const u=new URL("https://eodhd.com"+path);
  u.searchParams.set("api_token",token);
  u.searchParams.set("fmt","json");
  return u;
};
const key=(token:string|undefined)=>{
  if(!token||!token.trim()||token.trim().toLowerCase()==="demo")
    throw new MarketDataError("PROVIDER_NOT_CONFIGURED","Akses EODHD_API_TOKEN belum tersedia.",503);
  return token.trim();
};
const number=(v:unknown):number|null=>{
  const n=typeof v==="string"&&v.trim()?Number(v):v;
  return typeof n==="number"&&Number.isFinite(n)?n:null;
};
async function read(urlString:string,fetcher:typeof fetch,ttl:number):Promise<unknown>{
  let r:Response;
  try{
    r=await fetcher(urlString,{method:"GET",redirect:"error",
      signal:AbortSignal.timeout(9000),headers:{Accept:"application/json"},
      next:{revalidate:ttl}});
  }catch{throw new MarketDataError("PROVIDER_UNAVAILABLE",
    "Koneksi data XAUUSD intraday/quote tidak tersedia.",503);}
  if(r.status===429)throw new MarketDataError("PROVIDER_QUOTA","Kuota Forex API habis.",429);
  if([401,402,403].includes(r.status))
    throw new MarketDataError("PROVIDER_UNAVAILABLE",
      "Paket EODHD belum mengizinkan akses intraday atau quote XAUUSD.FOREX.",503);
  if(!r.ok)throw new MarketDataError("PROVIDER_UNAVAILABLE","Data Forex tidak tersedia.",503);
  if(!(r.headers.get("content-type")??"").includes("json"))
    throw new MarketDataError("DATA_UNUSABLE","Respons Forex bukan JSON.",502);
  if(Number(r.headers.get("content-length")??"0")>800_000)
    throw new MarketDataError("DATA_UNUSABLE","Respons Forex terlalu besar.",502);
  try{
    const raw=await r.text();
    if(raw.length>800_000)throw Error("oversized");
    return JSON.parse(raw) as unknown;
  }catch{throw new MarketDataError("DATA_UNUSABLE","Respons Forex rusak.",502);}
}
export function parseGoldDelayedQuote(payload:unknown,now:Date=new Date()):GoldQuoteSnapshot{
  if(!payload||typeof payload!=="object"||Array.isArray(payload))
    throw new MarketDataError("DATA_UNUSABLE","Quote Forex tidak berbentuk objek.",502);
  const q=payload as Record<string,unknown>;
  const code=String(q.code??"").toUpperCase();
  const close=number(q.close);
  const epoch=number(q.timestamp);
  const age=epoch===null?Infinity:now.getTime()-epoch*1000;
  if(!["XAUUSD.FOREX","XAUUSD"].includes(code)||close===null||close<=0
    ||!Number.isInteger(epoch)||age< -30_000||age>180_000)
    throw new MarketDataError("DATA_UNUSABLE",
      "Quote Forex EODHD tidak segar (maks. 3 menit), kode berbeda, atau nilai tidak valid.",422);
  return {
    source:"EODHD_DELAYED_FOREX",providerSymbol:"XAUUSD.FOREX",
    asOf:new Date(epoch!*1000).toISOString(),fetchedAt:now.toISOString(),
    last:close,bid:null,ask:null,
    delayNotice:"Harga EODHD live-delayed Forex (sekitar satu menit), bukan bid/ask broker dan tidak langsung dapat dieksekusi.",
  };
}

export function parseGoldHourlyCandles(payload:unknown,now:Date=new Date()):Candle[]{
  if(!Array.isArray(payload)||payload.length<55||payload.length>600)
    throw new MarketDataError("DATA_UNUSABLE","Diperlukan minimal 55 candle intraday Gold 1 jam.",502);
  const seen=new Set<number>();
  const rows:Candle[]=payload.map((item:unknown)=>{
    if(!item||typeof item!=="object")
      throw new MarketDataError("DATA_UNUSABLE","Candle intraday tidak valid.",502);
    const data=item as Record<string,unknown>;
    const epoch=number(data.timestamp);
    const o=number(data.open),h=number(data.high),l=number(data.low),c=number(data.close);
    if(epoch===null||!Number.isInteger(epoch)||epoch<=0||seen.has(epoch)
      ||[o,h,l,c].some(x=>x===null||x<=0)
      ||h!>=Math.max(o!,l!,c!)||l!<=Math.min(o!,h!,c!)
      ||epoch*1000>now.getTime()+30_000)
      throw new MarketDataError("DATA_UNUSABLE","OHLC intraday tidak konsisten, berulang, atau dari masa depan.",502);
    seen.add(epoch);
    return {time:new Date(epoch*1000).toISOString(),epoch:epoch*1000,
      open:o!,high:h!,low:l!,close:c!,volume:null};
  }).sort((a,b)=>a.epoch-b.epoch);
  // Discard any still-forming 1h bar; no intrabar lookahead.
  const complete=rows.filter(x=>x.epoch+3_600_000<=now.getTime());
  const last=complete.at(-1);
  if(complete.length<55||!last||now.getTime()-(last.epoch+3_600_000)>3*3_600_000)
    throw new MarketDataError("DATA_UNUSABLE",
      "Candle H1 terakhir sudah terlalu lama atau belum selesai. Tidak boleh membuat setup intraday.",422);
  for(let i=1;i<complete.length;i++){
    const old=complete[i-1],bar=complete[i];
    if(bar.epoch<=old.epoch)
      throw new MarketDataError("DATA_UNUSABLE","Urutan candle intraday salah.",502);
    // Extreme gap may signal an unreliable quote, contract change or news shock.
    if(Math.abs(bar.open-old.close)/old.close>0.06)
      throw new MarketDataError("DATA_UNUSABLE","Ada gap harga intraday lebih dari 6%. Periksa sumber harga.",422);
  }
  return complete.slice(-220);
}
export async function fetchGoldDelayedQuote(
  token:string|undefined=process.env.EODHD_API_TOKEN,
  fetcher:typeof fetch=fetch,now:Date=new Date(),
):Promise<GoldQuoteSnapshot>{
  const data=await read(url("/api/real-time/XAUUSD.FOREX",key(token)).toString(),fetcher,45);
  return parseGoldDelayedQuote(data,now);
}
export async function fetchGoldHourlyCandles(
  token:string|undefined=process.env.EODHD_API_TOKEN,
  fetcher:typeof fetch=fetch,now:Date=new Date(),
):Promise<Candle[]>{
  const uri=url("/api/intraday/XAUUSD.FOREX",key(token));
  uri.searchParams.set("interval","1h");
  uri.searchParams.set("from",String(Math.floor(now.getTime()/1000)-15*86400));
  uri.searchParams.set("to",String(Math.floor(now.getTime()/1000)));
  return parseGoldHourlyCandles(await read(uri.toString(),fetcher,180),now);
}
