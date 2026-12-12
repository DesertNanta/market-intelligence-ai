import { MarketDataError } from "./eodhd-provider.ts";

export type IdxFundamentalEvaluation={
  source:"EODHD_FUNDAMENTALS";
  status:"PASS"|"FAIL"|"UNAVAILABLE";
  financialYear:string|null;
  roePercent:number|null;
  netMarginPercent:number|null;
  peTrailing:number|null;
  epsIDR:number|null;
  annualNetIncomeGrowthPercent:number|null;
  reasons:string[];
};
const numeric=(v:unknown):number|null=>{
  if(typeof v==="string"&&v.trim())v=Number(v);
  return typeof v==="number"&&Number.isFinite(v)?v:null;
};
const dict=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)
  ?x as Record<string,unknown>:{};
const result=(status:IdxFundamentalEvaluation["status"],reasons:string[]):
  IdxFundamentalEvaluation=>({
    source:"EODHD_FUNDAMENTALS",status,financialYear:null,
    roePercent:null,netMarginPercent:null,peTrailing:null,epsIDR:null,
    annualNetIncomeGrowthPercent:null,reasons,
  });

/**
 * Two profitable annual filings + reasonable valuation + ROE + margin.
 * All heuristics. Sector-specific balance sheet and sector peer valuation
 * are outside this screen, so it cannot establish intrinsic fair value.
 */
export function evaluateIdxFundamentals(
  payload:unknown,now:Date=new Date(),expectedTicker?:string,
):IdxFundamentalEvaluation{
  const data=dict(payload),h=dict(data.Highlights),v=dict(data.Valuation);
  const general=dict(data.General);
  const code=String(general.Code??"").toUpperCase().replace(/\.JK$/,"");
  const currency=String(general.CurrencyCode??"").toUpperCase();
  const roe=numeric(h.ReturnOnEquityTTM);
  const margin=numeric(h.ProfitMargin);
  const pe=numeric(v.TrailingPE)??numeric(h.PERatio);
  const eps=numeric(h.EarningsShare);
  const yearly=dict(dict(dict(data.Financials).Income_Statement).yearly);
  const available=Object.keys(yearly).filter(d=>/^\d{4}-12-31$/.test(d)).sort().reverse();
  const futureReports=available.some(date=>
    Date.parse(date+"T00:00:00Z")>now.valueOf());
  const dates=available.slice(0,2);
  const latest=dict(yearly[dates[0]??""]);
  const before=dict(yearly[dates[1]??""]);
  const net=numeric(latest.netIncome);
  const prior=numeric(before.netIncome);
  const growth=net!==null&&prior!==null&&prior>0?(net/prior-1)*100:null;
  const r:IdxFundamentalEvaluation={
    source:"EODHD_FUNDAMENTALS",status:"FAIL",
    financialYear:dates[0]?.slice(0,4)??null,
    roePercent:roe===null?null:roe*100,
    netMarginPercent:margin===null?null:margin*100,
    peTrailing:pe,epsIDR:eps,
    annualNetIncomeGrowthPercent:growth,reasons:[],
  };
  const calendarYear=now.getUTCFullYear();
  const financialYear=r.financialYear?Number(r.financialYear):0;
  if(expectedTicker && (!/^[A-Z0-9]{2,7}$/.test(expectedTicker)||
    code!==expectedTicker||currency!=="IDR"))
    r.reasons.push("Identitas kode saham atau mata uang laporan fundamental tidak sesuai IDX/IDR.");
  if(futureReports)
    r.reasons.push("Ada laporan keuangan tahunan bertanggal setelah waktu evaluasi.");
  if(dates.length===2&&Number(dates[0].slice(0,4))-
    Number(dates[1].slice(0,4))!==1)
    r.reasons.push("Dua laporan laba bersih tidak berasal dari tahun fiskal berurutan.");
  if(!Number.isFinite(now.valueOf())||financialYear<calendarYear-2)
    r.reasons.push("Laporan laba tahunan terbaru terlalu lama atau tanggal tidak ada.");
  if(dates.length<2||net===null||prior===null||net<=0||prior<=0)
    r.reasons.push("Minimal dua tahun laba bersih positif wajib tersedia.");
  else if(growth!==null&&growth< -25)
    r.reasons.push("Laba bersih tahunan turun lebih dari 25%.");
  if(roe===null||roe<.08||roe>5)
    r.reasons.push("ROE TTM kurang dari 8% atau tidak dapat divalidasi.");
  if(margin===null||margin<=0||margin>1)
    r.reasons.push("Margin laba tidak positif atau datanya tidak valid.");
  if(eps===null||eps<=0)
    r.reasons.push("EPS tidak positif atau tidak tersedia.");
  if(pe===null||pe<=0||pe>40)
    r.reasons.push("P/E trailing harus positif dan tidak lebih dari 40×.");
  if(r.reasons.length===0){
    r.status="PASS";
    r.reasons.push("Lolos filter laba tahunan, ROE, margin, EPS, dan P/E; bukan bukti harga wajar.");
  }
  return r;
}

export async function fetchIdxFundamentals(
  ticker:string,
  token:string|undefined=process.env.EODHD_API_TOKEN,
  fetcher:typeof fetch=fetch,
):Promise<unknown>{
  if(!/^[A-Z0-9]{2,7}$/.test(ticker))throw new MarketDataError(
    "INVALID_QUERY","Ticker fundamental IDX tidak valid.",422);
  if(!token||!token.trim()||token.trim().toLowerCase()==="demo")
    throw new MarketDataError("PROVIDER_NOT_CONFIGURED","EODHD_API_TOKEN tidak tersedia.",503);
  const url=new URL("https://eodhd.com/api/fundamentals/"+ticker+".JK");
  url.searchParams.set("api_token",token.trim());
  url.searchParams.set("fmt","json");
  let res:Response;
  try{
    res=await fetcher(url.toString(),{method:"GET",redirect:"error",
      signal:AbortSignal.timeout(9000),headers:{Accept:"application/json"},
      next:{revalidate:86400}});
  }catch{throw new MarketDataError("PROVIDER_UNAVAILABLE","Fundamental API tidak dapat diakses.",503);}
  if(res.status===429)throw new MarketDataError("PROVIDER_QUOTA","Kuota data fundamental habis.",429);
  if([401,402,403].includes(res.status))
    throw new MarketDataError("PROVIDER_UNAVAILABLE","Izin paket Fundamental EODHD tidak tersedia.",503);
  if(!res.ok)throw new MarketDataError("PROVIDER_UNAVAILABLE","Data fundamental tidak tersedia.",503);
  if(!(res.headers.get("content-type")??"").includes("json"))
    throw new MarketDataError("DATA_UNUSABLE","Format fundamental bukan JSON.",502);
  const len=Number(res.headers.get("content-length")??"0");
  if(len>2_000_000)throw new MarketDataError("DATA_UNUSABLE","Respons fundamental terlalu besar.",502);
  try{
    const raw=await res.text();
    if(raw.length>2_000_000)throw Error("oversized");
    const payload=JSON.parse(raw) as unknown;
    if(!payload||Array.isArray(payload)||typeof payload!=="object"||
      "error" in payload||"code" in payload)
      throw Error("bad object");
    return payload;
  }catch{throw new MarketDataError("DATA_UNUSABLE","Fundamental tidak valid.",502);}
}
export function unavailableIdxFundamentals(reason:string):IdxFundamentalEvaluation{
  return result("UNAVAILABLE",[reason]);
}
