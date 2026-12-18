import {PageHeading} from "@/components/workspace-shell";
import {MarketQuickActions} from "@/components/market-quick-actions";
import {MarketEntryPulsePanel} from "@/components/market-entry-pulse-panel";
import {AutomaticBuyDiscovery} from "@/components/automatic-buy-discovery";
import {HfmMt5ReadOnlyPanel} from "@/components/hfm-mt5-readonly-panel";
import {HfmV2ForwardResearchPanel} from "@/components/hfm-v2-forward-research-panel";

export const metadata={
  title:"Decision Desk · Saham BEI, Gold & High-Impact News | Market Intelligence AI",
};
export default function MarketDecisionDesk(){
  return <div className="space-y-5">
    <PageHeading eyebrow="MARKET INTELLIGENCE AI" title="Decision Desk"
      description="Mulai riset BEI/Gold di sini. Status WATCH/WAIT berdasarkan data terverifikasi, bukan perintah transaksi."/>
    <MarketQuickActions/>
    <MarketEntryPulsePanel/>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-white">
        Screening BEI lebih mendalam · EODHD
      </summary>
      <div className="mt-4"><AutomaticBuyDiscovery/></div>
    </details>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-white">
        HFM MT5 lokal · hanya bila bridge Windows menyala
      </summary>
      <div className="mt-4"><HfmMt5ReadOnlyPanel/></div>
    </details>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-300">
        Jurnal penelitian Gold lanjutan
      </summary>
      <div className="mt-4"><HfmV2ForwardResearchPanel/></div>
    </details>
  </div>;
}
