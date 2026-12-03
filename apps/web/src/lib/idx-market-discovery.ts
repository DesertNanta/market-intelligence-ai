import { MarketDataError } from "./eodhd-provider.ts";

export type DiscoveryUniverseMode="EODHD_SCREENER"|"CURATED_IDX_SAMPLE";
export type DiscoveryCandidate={
  symbol:string;
  name:string;
  marketCapUsd:number|null;
  avgVolume200:number|null;
  sector:string|null;
};
export type DiscoveryUniverse={
  mode:DiscoveryUniverseMode;
  candidates:DiscoveryCandidate[];
  candidateUniverseCount:number;
  coverageNote:string;
  source:"EODHD_SCREENER"|"CURATED_TICKER_LIST";
  providerCreditsPerDiscovery:number;
};
const defaultUniverse=[
  ["BBCA","Bank Central Asia"],["TLKM","Telkom Indonesia"],
  ["ASII","Astra International"],["ANTM","Aneka Tambang"],
  ["ICBP","Indofood CBP"],["AMRT","Sumber Alfaria Trijaya"],
  ["BBRI","Bank Rakyat Indonesia"],["UNTR","United Tractors"],
  ["KLBF","Kalbe Farma"],["BMRI","Bank Mandiri"],
  ["INDF","Indofood Sukses Makmur"],["BBNI","Bank Negara Indonesia"],
] as const;
const ticker=/^[A-Z0-9]{2,7}$/;
const limit=8;
const parsePositive=(x:unknown):number|null=>{
  const n=typeof x==="number"?x:typeof x==="string"&&x.trim()?Number(x):NaN;
  return Number.isFinite(n)&&n>0?n:null;
};
export function curatedIdxCandidates(max=limit):DiscoveryCandidate[]{
  if(!Number.isInteger(max)||max<1||max>limit)throw Error("Ukuran universe tidak valid.");
  return defaultUniverse.slice(0,max).map(([symbol,name])=>({
    symbol,name,marketCapUsd:null,avgVolume200:null,sector:null,
  }));
}
/** Strict exchange validation: a foreign ticker cannot be scored as an IDX issuer. */
export function normalizeIdxScreenerResponse(payload:unknown,max=limit):DiscoveryCandidate[]{
  if(!payload||typeof payload!=="object"||Array.isArray(payload))
    throw new MarketDataError("DATA_UNUSABLE","Format daftar kandidat pasar EODHD tidak sesuai.",502);
  const data=(payload as Record<string,unknown>).data;
  if(!Array.isArray(data)||data.length>100)
    throw new MarketDataError("DATA_UNUSABLE","Daftar kandidat pasar tidak valid.",502);
  const output:DiscoveryCandidate[]=[];
  const used=new Set<string>();
  for(const x of data){
    if(!x||typeof x!=="object")continue;
    const v=x as Record<string,unknown>;
    const exchange=String(v.exchange??"").toUpperCase();
    const code=String(v.code??"").toUpperCase().replace(/\.JK$/,"");
    if(exchange!=="JK"||!ticker.test(code)||used.has(code))continue;
    const name=typeof v.name==="string"?v.name.trim().slice(0,120):"";
    const cap=parsePositive(v.market_capitalization);
    const vol=parsePositive(v.avgvol_200d);
    const sector=typeof v.sector==="string"&&v.sector.trim()&&v.sector.length<=80
      ?v.sector.trim().replace(/[<>]/g,""):null;
    if(!name||cap===null||vol===null)continue;
    used.add(code);
    output.push({symbol:code,name,marketCapUsd:cap,avgVolume200:vol,sector});
    if(output.length>=max)break;
  }
  return output;
}
type Fetcher=typeof fetch;
export async function discoverIdxUniverse(
  token:string|undefined=process.env.EODHD_API_TOKEN,
  fetcher:Fetcher=fetch,
):Promise<DiscoveryUniverse>{
  if(!token||!token.trim()||token.trim()==="demo")
    throw new MarketDataError("PROVIDER_NOT_CONFIGURED",
      "EODHD_API_TOKEN belum tersedia untuk penemuan saham.",503);
  const url=new URL("https://eodhd.com/api/screener");
  url.searchParams.set("api_token",token.trim());
  url.searchParams.set("fmt","json");
  url.searchParams.set("filters",JSON.stringify([
    ["exchange","=","jk"],
    ["market_capitalization",">",25_000_000],
    ["avgvol_200d",">",1_000_000],
    ["adjusted_close",">",50],
    ["adjusted_close","<=",5000],
  ]));
  url.searchParams.set("sort","avgvol_200d.desc");
  url.searchParams.set("limit","25");
  let response:Response;
  try{
    response=await fetcher(url.toString(),{
      method:"GET",redirect:"error",signal:AbortSignal.timeout(9000),
      headers:{Accept:"application/json"},next:{revalidate:1800},
    });
  }catch{
    // Price-history endpoint may remain available when screener service is down.
    return {
      mode:"CURATED_IDX_SAMPLE",source:"CURATED_TICKER_LIST",
      candidates:curatedIdxCandidates(),candidateUniverseCount:defaultUniverse.length,
      providerCreditsPerDiscovery:0,
      coverageNote:"Screener EODHD tidak terjangkau. Menganalisis sampel saham besar BEI yang sudah didefinisikan; ini bukan pencarian seluruh bursa.",
    };
  }
  if(response.status===429)throw new MarketDataError("PROVIDER_QUOTA",
    "Kuota EODHD habis; pemindaian tidak akan dilanjutkan.",429);
  if(response.status===401)throw new MarketDataError("PROVIDER_UNAVAILABLE",
    "Kunci EODHD tidak valid untuk penemuan pasar.",503);
  if(response.status===403||response.status===402){
    return {
      mode:"CURATED_IDX_SAMPLE",source:"CURATED_TICKER_LIST",
      candidates:curatedIdxCandidates(),candidateUniverseCount:defaultUniverse.length,
      providerCreditsPerDiscovery:0,
      coverageNote:"Paket EODHD tidak menyediakan Screener. Menilai 8 saham dari sampel likuid terbatas, bukan seluruh BEI.",
    };
  }
  if(!response.ok)return {
    mode:"CURATED_IDX_SAMPLE",source:"CURATED_TICKER_LIST",
    candidates:curatedIdxCandidates(),candidateUniverseCount:defaultUniverse.length,
    providerCreditsPerDiscovery:0,
    coverageNote:"Screener EODHD gagal merespons. Sumber kandidat sementara memakai sampel yang dinyatakan, bukan seluruh BEI.",
  };
  const size=Number(response.headers.get("content-length")??"0");
  if(Number.isFinite(size)&&size>150_000)
    throw new MarketDataError("DATA_UNUSABLE","Respons Screener terlalu besar.",502);
  let payload:unknown;
  try{
    const raw=await response.text();
    if(raw.length>150_000)throw Error("too large");
    payload=JSON.parse(raw);
  }catch{throw new MarketDataError("DATA_UNUSABLE","Respons Screener tidak valid.",502);}
  const candidateUniverseCount=Array.isArray((payload as {data?:unknown})?.data)
    ?((payload as {data:unknown[]}).data.length):0;
  const candidates=normalizeIdxScreenerResponse(payload);
  return {
    mode:"EODHD_SCREENER",source:"EODHD_SCREENER",
    candidates,candidateUniverseCount,providerCreditsPerDiscovery:5,
    coverageNote:candidates.length
      ? "Pencarian saham otomatis dari EODHD Screener difilter BEI, kapitalisasi dan volume; hanya delapan saham ber-volume tinggi yang diuji (harga penutupan provider >Rp50 hingga Rp5.000), bukan cakupan semua saham atau hasil pasti."
      : "Screener tidak menemukan saham valid sesuai filter. Tidak ada kandidat BUY yang dibuat-buat.",
  };
}
