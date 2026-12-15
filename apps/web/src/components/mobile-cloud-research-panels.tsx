"use client";
import {useState} from "react";
import {AutomaticBuyDiscovery} from "@/components/automatic-buy-discovery";
import {CloudIdxDailyPanel} from "@/components/cloud-idx-daily-panel";
import {GoldIntradayRetestPanel} from "@/components/gold-intraday-retest-panel";
import {GoldHighImpactNewsAnalyzerPanel} from "@/components/gold-high-impact-news-analyzer-panel";
import {UsMacroNewsPanel} from "@/components/us-macro-news-panel";
import {MobileCloudGoldPanel} from "@/components/mobile-cloud-gold-panel";

type Section="NEWS"|"GOLD"|"IDX";
const tabs:{key:Section;label:string;detail:string}[]=[
  {key:"NEWS",label:"News & Dampak Gold",
    detail:"Kalender + actual/forecast + semua jenis news"},
  {key:"GOLD",label:"XAUUSD",detail:"H1 retest, quote dan rincian SL/TP"},
  {key:"IDX",label:"Saham BEI",detail:"EODHD, teknikal dan fundamental"},
];
/** One primary panel per market. Providers are mounted lazily when needed,
 * rather than doing duplicate CPI/news requests on the phone.
 */
export function MobileCloudResearchPanels(){
  const [active,setActive]=useState<Section>("NEWS");
  const [manualIdx,setManualIdx]=useState(false);
  const [showCalendar,setShowCalendar]=useState(false);
  return <section className="space-y-3" aria-label="Analisis pasar terpadu dari HP">
    <nav className="grid grid-cols-3 gap-2" aria-label="Pilih satu ruang analisis">
      {tabs.map(tab=><button type="button" key={tab.key}
        aria-pressed={active===tab.key}
        onClick={()=>setActive(tab.key)}
        className={"min-h-[72px] rounded-xl border p-2 text-left transition "+
          (active===tab.key?"border-[#88b7a1] bg-[#263c34] text-white":
            "border-[#394642] bg-[#222b2b] text-[#cbd6d0]")}>
        <span className="block text-xs font-semibold">{tab.label}</span>
        <span className="mt-1 block text-[10px] leading-4 opacity-80">
          {tab.detail}
        </span>
      </button>)}
    </nav>
    {active==="NEWS"&&<div className="space-y-3">
      <GoldHighImpactNewsAnalyzerPanel/>
      <div className="rounded-lg border border-white/10 p-3">
        <button type="button" className="text-xs font-semibold text-[#cbe3d2]"
          aria-expanded={showCalendar}
          onClick={()=>setShowCalendar(v=>!v)}>
          {showCalendar?"Tutup kalender risiko dan pengingat Telegram":
            "Kalender risiko & pengingat Telegram · detail opsional"}
        </button>
        {showCalendar&&<div className="mt-3"><UsMacroNewsPanel/></div>}
      </div>
    </div>}
    {active==="GOLD"&&<div className="space-y-3">
      <GoldIntradayRetestPanel/>
      <details className="rounded-xl border border-white/10 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-[#c8decf]">
          Harga spot referensi · bukan harga HFM
        </summary>
        <div className="mt-3"><MobileCloudGoldPanel/></div>
      </details>
    </div>}
    {active==="IDX"&&<div className="space-y-3">
      <CloudIdxDailyPanel/>
      <button type="button" className="work-button-secondary text-xs"
        onClick={()=>setManualIdx(value=>!value)}>
        {manualIdx?"Tutup riset saham mendalam":
          "Buka riset saham mendalam · dapat memakai kuota EODHD"}
      </button>
      {manualIdx&&<AutomaticBuyDiscovery/>}
    </div>}
  </section>;
}
