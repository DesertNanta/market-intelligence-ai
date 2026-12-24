"use client";
import Link from "next/link";
import {useState} from "react";
import {GoldHighImpactNewsAnalyzerPanel} from "@/components/gold-high-impact-news-analyzer-panel";
import {UsMacroNewsPanel} from "@/components/us-macro-news-panel";
import {IdxScreenerLauncher} from "@/components/idx-screener-launcher";
type Section="NEWS"|"IDX";
const tabs:{key:Section;label:string;detail:string}[]=[
  {key:"NEWS",label:"News High Impact XAUUSD",detail:"CPI, PPI, NFP, FOMC dan makro"},
  {key:"IDX",label:"Analisis Saham",detail:"Entry support atau WAIT"},
];
export function MobileCloudResearchPanels(){
  const [active,setActive]=useState<Section>("NEWS");
  const [showCalendar,setShowCalendar]=useState(false);
  return <section className="space-y-3" aria-label="Analisis saham dan news XAUUSD dari HP">
    <nav className="grid grid-cols-2 gap-2" aria-label="Pilih fokus analisis">
      {tabs.map(tab=><button type="button" key={tab.key}
        aria-pressed={active===tab.key} onClick={()=>setActive(tab.key)}
        className={"min-h-[72px] rounded-xl border p-3 text-left transition "+
          (active===tab.key?"border-[#88b7a1] bg-[#263c34] text-white":
            "border-[#394642] bg-[#222b2b] text-[#cbd6d0]")}>
        <span className="block text-xs font-semibold">{tab.label}</span>
        <span className="mt-1 block text-[10px] opacity-80">{tab.detail}</span>
      </button>)}
    </nav>
    {active==="NEWS"&&<div className="space-y-3">
      <GoldHighImpactNewsAnalyzerPanel/>
      <div className="rounded-lg border border-white/10 p-3">
        <button type="button" className="text-xs font-semibold text-[#cbe3d2]"
          aria-expanded={showCalendar} onClick={()=>setShowCalendar(v=>!v)}>
          {showCalendar?"Tutup kalender dan pengingat":
            "Lihat kalender resmi dan pengingat Telegram"}
        </button>
        {showCalendar&&<div className="mt-3"><UsMacroNewsPanel/></div>}
      </div>
    </div>}
    {active==="IDX"&&<div className="space-y-3">
      <Link href="/workspace/stock" className="block rounded-xl border border-emerald-300/30 p-4 text-sm font-semibold text-emerald-100">
        Buka analisis saham BEI · support, entry, SL, TP
      </Link>
      <p className="text-xs text-slate-400">Tidak ada breakout sebagai pengganti support. Jalankan screener hanya jika memiliki kuota API.</p>
      <IdxScreenerLauncher/>
    </div>}
  </section>;
}