/**
 * Server-only free official macro evidence. URL allowlist is hardcoded.
 * Do not put auth tokens, brokerage details or arbitrary user URLs here.
 */
import {
  GOLD_FUNDAMENTAL_SOURCE_URLS as url,
  parseTreasuryCurve,parseEcbEuroUsd,parseFedPolicyHeadlines,
  type GoldFundamentalEvidence,type TreasuryNominal,type TreasuryReal,
  type EuroUsd,type FedHeadline,
} from "./gold-fundamental-evidence.ts";

async function xmlGet(href:string,limit:number,fetcher:typeof fetch){
  const res=await fetcher(href,{
    method:"GET",redirect:"error",cache:"no-store",
    headers:{Accept:"application/xml,text/xml,application/atom+xml,application/rss+xml"},
    signal:AbortSignal.timeout(8500),
  });
  if(!res.ok||Number(res.headers.get("content-length")??0)>limit)
    throw Error("Official macro source unavailable");
  const body=await res.text();
  if(body.length>limit||!body.includes("<"))throw Error("Invalid official XML");
  return body;
}
export async function fetchGoldOfficialEvidence(
  now:Date=new Date(),fetcher:typeof fetch=fetch,
):Promise<GoldFundamentalEvidence>{
  if(!Number.isFinite(now.valueOf()))throw Error("Invalid clock");
  const month=String(now.getUTCFullYear())+
    String(now.getUTCMonth()+1).padStart(2,"0");
  const reqs=[
    xmlGet(url.nominal+month,1_000_000,fetcher).then(xml=>
      parseTreasuryCurve(xml,"NOMINAL",now) as TreasuryNominal),
    xmlGet(url.real+month,1_000_000,fetcher).then(xml=>
      parseTreasuryCurve(xml,"REAL",now) as TreasuryReal),
    xmlGet(url.eurusd,450_000,fetcher).then(xml=>parseEcbEuroUsd(xml,now)),
    xmlGet(url.fed,500_000,fetcher).then(xml=>parseFedPolicyHeadlines(xml,now)),
  ] as const;
  const results=await Promise.allSettled(reqs);
  const nom=results[0].status==="fulfilled"?results[0].value:null;
  const real=results[1].status==="fulfilled"?results[1].value:null;
  const ecb=results[2].status==="fulfilled"?results[2].value:null;
  const fed=results[3].status==="fulfilled"?results[3].value:[];
  return {
    version:"GOLD_OFFICIAL_MACRO_EVIDENCE_V1",checkedAtUTC:now.toISOString(),
    nominal:nom,real,eurusd:ecb,fedHeadlines:fed,
    sources:{treasury:nom?"AVAILABLE":"UNAVAILABLE",
      real:real?"AVAILABLE":"UNAVAILABLE",
      ecb:ecb?"AVAILABLE":"UNAVAILABLE",
      fed:results[3].status==="fulfilled"?"AVAILABLE":"UNAVAILABLE"},
    forecastActualAvailable:false,liveMarketFeed:false,tradeReady:false,
  };
}
