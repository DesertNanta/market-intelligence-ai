import { PageHeading } from "@/components/workspace-shell";
import { HfmMt5ReadOnlyPanel } from "@/components/hfm-mt5-readonly-panel";
import { HfmV2ForwardResearchPanel } from "@/components/hfm-v2-forward-research-panel";
import {UsMacroNewsPanel} from "@/components/us-macro-news-panel";

export const metadata = { title: "Gold XAUUSDc | Market Intelligence AI" };

/**
 * The active Gold workspace uses HFM MT5 local read-only pricing only.
 * Older EODHD/TradingView/CSV research components remain in the repository
 * for audit/reuse, but are deliberately not mounted on this daily dashboard.
 * This avoids duplicated/conflicting quote and signal sources.
 */
export default function GoldAnalysisPage() {
  return <div className="mx-auto max-w-[1120px] space-y-5">
    <PageHeading eyebrow="XAUUSDc · HFM" title="Gold"
      description="Harga terkini, arah pasar, dan satu zona utama yang layak dipantau. Detail lainnya tersedia saat diperlukan." />
    <HfmMt5ReadOnlyPanel/>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-300">
        Kalender berita ekonomi (opsional)
      </summary>
      <div className="mt-4"><UsMacroNewsPanel/></div>
    </details>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-300">
        Jurnal riset, paper, dan audit Gold (opsional)
      </summary>
      <div className="mt-4"><HfmV2ForwardResearchPanel/></div>
    </details>
  </div>;
}
