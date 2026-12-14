/** Pure validation of independently sourced XAU/USD spot references.
 * NEVER confuse this with broker HFM XAUUSDc Bid/Ask or candle streams.
 */
export type CloudSpotQuote={
  provider:"gold-api.com";symbol:"XAU/USD";unit:"USD per troy oz";
  price:number;observedAt:string;receivedAt:string|null;
  freshness:"FRESH"|"STALE";brokerComparable:false;tradeReady:false;
};
export type CloudSpotTrend={
  status:"REFERENCE_TREND"|"INSUFFICIENT";
  direction:"UP"|"DOWN"|"FLAT"|"UNKNOWN";
  changeUsd:number|null;changePct:number|null;
  sampleCount:number;periodMinutes:number|null;
  brokerSignal:false;tradeReady:false;
};
export function parseGoldApiSpot(
  input:unknown,now:Date=new Date(),
):CloudSpotQuote|null{
  if(!input||typeof input!=="object"||Array.isArray(input))return null;
  const o=input as Record<string,unknown>;
  const px=o.price,ts=o.updatedAt;
  if(o.symbol!=="XAU"||o.currency!=="USD"||typeof px!=="number"||
    !Number.isFinite(px)||px<100||px>100000||typeof ts!=="string")
    return null;
  const when=Date.parse(ts),age=+now-when;
  if(!Number.isFinite(+now)||!Number.isFinite(when)||age< -30000)return null;
  return {
    provider:"gold-api.com",symbol:"XAU/USD",unit:"USD per troy oz",
    price:px,observedAt:new Date(when).toISOString(),receivedAt:null,
    freshness:age<=8*60000?"FRESH":"STALE",
    brokerComparable:false,tradeReady:false,
  };
}
export function parseStoredCloudSpot(
  input:unknown,now:Date=new Date(),
):CloudSpotQuote|null{
  if(!input||typeof input!=="object"||Array.isArray(input))return null;
  const o=input as Record<string,unknown>;
  const px=typeof o.price_usd_oz==="string"?Number(o.price_usd_oz):
    o.price_usd_oz;
  if(o.provider!=="gold-api.com"||o.symbol!=="XAU/USD"||
    typeof px!=="number"||!Number.isFinite(px)||px<100||px>100000||
    typeof o.observed_at!=="string")return null;
  const t=Date.parse(o.observed_at),age=+now-t;
  if(!Number.isFinite(t)||age< -30000)return null;
  return {provider:"gold-api.com",symbol:"XAU/USD",unit:"USD per troy oz",
    price:px,observedAt:new Date(t).toISOString(),
    receivedAt:typeof o.received_at==="string"?o.received_at:null,
    freshness:age<=10*60000?"FRESH":"STALE",
    brokerComparable:false,tradeReady:false};
}
export function deriveCloudSpotTrend(
  rows:unknown,now:Date=new Date(),
):CloudSpotTrend{
  const empty:CloudSpotTrend={status:"INSUFFICIENT",direction:"UNKNOWN",
    changeUsd:null,changePct:null,sampleCount:0,periodMinutes:null,
    brokerSignal:false,tradeReady:false};
  if(!Array.isArray(rows))return empty;
  const quotes=rows.map(x=>parseStoredCloudSpot(x,now))
    .filter((x):x is CloudSpotQuote=>x!==null)
    .sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
  const recent=quotes.filter(q=>+now-Date.parse(q.observedAt)<=70*60000);
  if(recent.length<10)return {...empty,sampleCount:recent.length};
  const first=recent[0],last=recent.at(-1)!;
  const period=(Date.parse(last.observedAt)-Date.parse(first.observedAt))/60000;
  if(period<40||period>70||last.freshness!=="FRESH")
    return {...empty,sampleCount:recent.length};
  for(let i=1;i<recent.length;i++){
    const gap=(Date.parse(recent[i].observedAt)-
      Date.parse(recent[i-1].observedAt))/60000;
    if(gap<=0||gap>12)return {...empty,sampleCount:recent.length};
  }
  const change=last.price-first.price,changePct=change/first.price*100;
  const direction=Math.abs(changePct)<.05?"FLAT":change>0?"UP":"DOWN";
  return {status:"REFERENCE_TREND",direction,changeUsd:Number(change.toFixed(2)),
    changePct:Number(changePct.toFixed(3)),sampleCount:recent.length,
    periodMinutes:Math.round(period),brokerSignal:false,tradeReady:false};
}
