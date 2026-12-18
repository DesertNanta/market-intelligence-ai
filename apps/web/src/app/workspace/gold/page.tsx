import Link from "next/link";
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
    <div className="grid gap-3 sm:grid-cols-2">
      <Link href="/workspace/mobile" className="rounded-xl border border-emerald-300/25 bg-emerald-300/5 p-4 text-sm text-emerald-100">
        <strong className="block">Analisis Gold dari HP · Cloud</strong>
        <span className="mt-1 block text-xs text-slate-300">Referensi XAU/USD + rencana H1 EODHD tanpa laptop · tidak mengganti HFM</span>
      </Link>
      <Link href="/workspace/gold/news" className="rounded-xl border border-amber-300/25 bg-amber-300/5 p-4 text-sm text-amber-100">
        <strong className="block">High-Impact News · Semua Rilis</strong>
        <span className="mt-1 block text-xs text-slate-300">Analisis terpadu CPI, PPI, NFP, FOMC dan sumber lain yang tersedia. WAIT jika data tidak valid</span>
      </Link>
    </div>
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
