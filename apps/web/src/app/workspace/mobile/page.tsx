import Link from "next/link";
import type {Metadata} from "next";
import {MarketQuickActions} from "@/components/market-quick-actions";
import {MobileCloudResearchPanels} from "@/components/mobile-cloud-research-panels";
export const metadata:Metadata={title:"Market Mobile · Saham & News XAUUSD",description:"Saham BEI support-only dan news high impact XAUUSD."};
export default function MobileGoldPage(){
  return <div className="mx-auto w-full max-w-[760px] space-y-4 pb-8">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#abc9b8]">MARKET INTELLIGENCE AI</p>
        <h1 className="mt-1 text-2xl font-semibold text-[#eef2ed]">Saham & News XAUUSD</h1>
        <p className="mt-2 text-sm leading-6 text-[#aebbb4]">Dua fokus: entry saham di support, dan dampak berita besar terhadap Gold.</p>
      </div>
      <Link href="/workspace/stock" className="text-xs font-semibold text-[#b9d4c4] underline">Analisis saham BEI</Link>
    </div>
    <MarketQuickActions/>
    <MobileCloudResearchPanels/>
  </div>;
}