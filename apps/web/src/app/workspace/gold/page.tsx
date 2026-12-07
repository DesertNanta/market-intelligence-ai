import { PageHeading } from "@/components/workspace-shell";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";
import { AutomaticGoldLookup } from "@/components/automatic-gold-lookup";
import { GoldTradingViewSignalPanel } from "@/components/gold-tradingview-signal-panel";
import { GoldIntradayRetestPanel } from "@/components/gold-intraday-retest-panel";
import { HfmMt5ReadOnlyPanel } from "@/components/hfm-mt5-readonly-panel";
import { HfmV2ForwardResearchPanel } from "@/components/hfm-v2-forward-research-panel";

export const metadata = { title: "Gold XAUUSD | Market Intelligence AI" };

export default function GoldAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="PRECIOUS METALS" title="Gold · HFM XAUUSDc" description="Integrasi read-only MT5 HFM untuk Bid/Ask dan candle M5, M15, H1, H4. Menyaring setup teknikal multi-timeframe HFM MT5 secara read-only dengan WAIT jika kondisi tidak memenuhi syarat. EODHD dan TradingView terpisah; tidak ada eksekusi order dan kalender berita belum terintegrasi." />
      <HfmV2ForwardResearchPanel />
      <HfmMt5ReadOnlyPanel />
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-6 text-amber-100">Harga broker HFM XAUUSDc hanya berasal dari bridge lokal ketika aktif. Panel retest berikut masih menggunakan EODHD XAUUSD.FOREX yang tertunda, BUKAN quote broker, dan belum menerima data bridge sebagai input. Sinyal dan level pada panel lama bersifat riset indikatif; jangan langsung menempatkan order. Kalender makro mungkin tidak lengkap.</div>
      <GoldIntradayRetestPanel />
      <GoldTradingViewSignalPanel />
      <AutomaticGoldLookup />
      <div className="rounded-xl border border-white/10 bg-white/[.025] p-4 text-xs leading-6 text-slate-400">Mode CSV tetap tersedia bila ingin menguji candle spot broker milikmu. Data EODHD.FOREX dan CSV broker memiliki cut-off dan karakteristik berbeda; jangan menggabungkan kedua sumber secara diam-diam.</div>
      <MarketCsvWorkbench market="GOLD" />
    </div>
  );
}
