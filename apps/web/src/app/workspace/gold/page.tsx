import { PageHeading } from "@/components/workspace-shell";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";
import { AutomaticGoldLookup } from "@/components/automatic-gold-lookup";
import { GoldTradingViewSignalPanel } from "@/components/gold-tradingview-signal-panel";
import { GoldIntradayRetestPanel } from "@/components/gold-intraday-retest-panel";
import { HfmMt5ReadOnlyPanel } from "@/components/hfm-mt5-readonly-panel";

export const metadata = { title: "Gold XAUUSD | Market Intelligence AI" };

export default function GoldAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="MARKET INTELLIGENCE AI" title="Analisis Gold" description="Harga HFM LIVE · rekomendasi V4 · jurnal pengujian" />
      <HfmMt5ReadOnlyPanel />
      <details className="rounded-xl border border-white/10 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-slate-300">
          Analisis lama & data tambahan
        </summary>
        <div className="mt-4 space-y-6">
          <p className="text-xs text-amber-100">
            Panel lama menggunakan sumber EODHD/TradingView berbeda dari harga broker HFM.
            Bukan sumber sinyal V4.
          </p>
          <GoldIntradayRetestPanel />
          <GoldTradingViewSignalPanel />
          <AutomaticGoldLookup />
        <MarketCsvWorkbench market="GOLD" />
        </div>
      </details>
    </div>
  );
}
