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
  return <div className="space-y-6">
    <PageHeading eyebrow="PRECIOUS METALS" title="Gold · HFM XAUUSDc"
      description="Pantau harga broker HFM, chart, sinyal riset, dan posisi simulasi dalam satu halaman. Data dari bridge MT5 lokal; tidak ada order trading otomatis." />
    <UsMacroNewsPanel/>
    <HfmV2ForwardResearchPanel/>
    <HfmMt5ReadOnlyPanel/>
  </div>;
}
