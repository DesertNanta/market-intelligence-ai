import { PageHeading } from "@/components/workspace-shell";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";
import { AutomaticGoldLookup } from "@/components/automatic-gold-lookup";
import { GoldTradingViewSignalPanel } from "@/components/gold-tradingview-signal-panel";

export const metadata = { title: "Gold XAUUSD | Market Intelligence AI" };

export default function GoldAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="PRECIOUS METALS" title="Gold · XAUUSD" description="Lihat penilaian BUY/SELL teknikal TradingView untuk XAUUSD tanpa CSV, plus analisis independen Entry/SL/TP dari EODHD jika riwayat Forex tersedia. Chart dapat tertunda tergantung izin data." />
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-6 text-amber-100">Spread dan bid/ask broker belum terhubung secara live. Jadwal BLS/FOMC diambil terpisah dan dapat gagal; jika belum diverifikasi, entry tetap ditahan. Penilaian TradingView berbeda dari sinyal historis EODHD.</div>
      <GoldTradingViewSignalPanel />
      <AutomaticGoldLookup />
      <div className="rounded-xl border border-white/10 bg-white/[.025] p-4 text-xs leading-6 text-slate-400">Mode CSV tetap tersedia bila ingin menguji candle spot broker milikmu. Data EODHD.FOREX dan CSV broker memiliki cut-off dan karakteristik berbeda; jangan menggabungkan kedua sumber secara diam-diam.</div>
      <MarketCsvWorkbench market="GOLD" />
    </div>
  );
}
