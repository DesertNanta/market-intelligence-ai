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
    <PageHeading eyebrow="ONE-STOP MARKET INTELLIGENCE"
      title="Decision Desk · Saham, Gold & Berita Ekonomi"
      description="Buka satu halaman untuk melihat filter saham BEI, sinyal riset broker HFM XAUUSDc, dan jadwal berita AS. Status WAIT dipertahankan jika data, strategi atau berita belum terverifikasi. Tidak menempatkan order."/>
    <section className="rounded-xl border border-amber-400/20 bg-amber-400/[.04] p-4 text-sm leading-6 text-amber-100"
      aria-label="Batas kesiapan transaksi">
      <strong>Mode analisis — bukan auto-trading.</strong>
      {" "}Screener saham hanya boleh memberi BUY bersyarat setelah data teknikal,
      fundamental, dan risiko diverifikasi. Gold XAUUSDc masih eksperimental,
      audit forward belum membuktikan keunggulan setelah biaya; berita CPI/NFP/FOMC
      dapat menyebabkan gap, slippage dan pembalikan arah. Aplikasi tidak mengirim
      perintah beli/jual ke BEI maupun MetaTrader 5.
    </section>
    <UsMacroNewsPanel/>
    <HfmMt5ReadOnlyPanel/>
    <AutomaticBuyDiscovery/>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer font-semibold text-slate-200">
        Audit teknis Gold V2-A · jurnal, paper, kualitas sumber & QC
      </summary>
      <div className="mt-4"><HfmV2ForwardResearchPanel/></div>
    </details>
  </div>;
}
