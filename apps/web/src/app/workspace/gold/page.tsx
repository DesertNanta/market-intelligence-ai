import Link from "next/link";
import {PageHeading} from "@/components/workspace-shell";
import {GoldIntradayRetestPanel} from "@/components/gold-intraday-retest-panel";
import {CloudGoldSpotStrip} from "@/components/cloud-gold-spot-strip";
import {HfmMt5ReadOnlyPanel} from "@/components/hfm-mt5-readonly-panel";
import {HfmV2ForwardResearchPanel} from "@/components/hfm-v2-forward-research-panel";

export const metadata={title:"Gold XAUUSD · Market Intelligence AI"};

export default function GoldAnalysisPage(){
  return <div className="mx-auto max-w-[1120px] space-y-5">
    <PageHeading eyebrow="XAUUSD · GOLD" title="Analisis Gold"
      description="Rencana H1 cloud tersedia saat paket EODHD mendukung Forex. HFM MT5 lokal hanya aktif saat bridge Windows tersambung."/>
    <div className="grid gap-3 sm:grid-cols-2">
      <Link href="/workspace/gold/news"
        className="rounded-xl border border-amber-300/25 bg-amber-300/5 p-4 text-sm text-amber-100">
        <strong className="block">News Analyzer · Semua High Impact</strong>
        <span className="mt-1 block text-xs text-slate-300">
          Analisis dan simulasi CPI/PPI/NFP/FOMC tanpa membuat data rilis.
        </span>
      </Link>
      <Link href="/workspace/mobile"
        className="rounded-xl border border-emerald-300/25 bg-emerald-300/5 p-4 text-sm text-emerald-100">
        <strong className="block">Market Pulse Gold & Saham</strong>
        <span className="mt-1 block text-xs text-slate-300">
          Gabungan kondisi makro, rencana cloud dan saham BEI.
        </span>
      </Link>
    </div>
    <CloudGoldSpotStrip/>
    <GoldIntradayRetestPanel/>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-200">
        HFM MT5 harga broker lokal · opsional
      </summary>
      <div className="mt-4"><HfmMt5ReadOnlyPanel/></div>
    </details>
    <details className="work-card p-4 md:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-300">
        Penelitian dan jurnal Gold lanjutan
      </summary>
      <div className="mt-4"><HfmV2ForwardResearchPanel/></div>
    </details>
  </div>;
}
