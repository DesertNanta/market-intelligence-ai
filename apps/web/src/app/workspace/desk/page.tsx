import Link from "next/link";
import {PageHeading} from "@/components/workspace-shell";
import {UsMacroNewsPanel} from "@/components/us-macro-news-panel";
import {HfmMt5ReadOnlyPanel} from "@/components/hfm-mt5-readonly-panel";
import {HfmV2ForwardResearchPanel} from "@/components/hfm-v2-forward-research-panel";
import {AutomaticBuyDiscovery} from "@/components/automatic-buy-discovery";

export const metadata={
  title:"Decision Desk · Saham BEI, Gold & High-Impact News | Market Intelligence AI",
};

/**
 * Daily single destination. Reuses the exact verified components so that
 * stock and gold signal logic does not fork into conflicting dashboards.
 * Zero brokerage actions and no simulated fills are ever sent from here.
 */
export default function MarketDecisionDesk(){
  return <div className="space-y-6">
    <PageHeading eyebrow="MARKET INTELLIGENCE AI"
      title="Rekomendasi Market"
      description="Gold BUY / SELL / WAIT dan emiten saham dengan Entry, TP, SL. Data harus valid; semua keputusan tetap manual."/>
    <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-4 text-sm text-slate-200">
      Laptop mati? Buka <Link className="font-semibold text-emerald-200 underline" href="/workspace/mobile">Market Cloud Mobile</Link> untuk berita resmi,
      kandidat saham BEI, dan riset zona H1 XAUUSD saat paket data Forex tersedia. 
      Harga HFM hanya valid dengan bridge lokal yang benar-benar aktif.
    </div>
    <HfmMt5ReadOnlyPanel/>
    <AutomaticBuyDiscovery/>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-300">
        Kalender berita ekonomi (opsional)
      </summary>
      <div className="mt-4"><UsMacroNewsPanel/></div>
    </details>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer font-semibold text-slate-200">
        Riset Gold dan jurnal teknis (opsional)
      </summary>
      <div className="mt-4"><HfmV2ForwardResearchPanel/></div>
    </details>
  </div>;
}
