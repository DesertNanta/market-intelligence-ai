import { PageHeading } from "@/components/workspace-shell";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";

export const metadata = { title: "Analisis Saham BEI | Market Intelligence AI" };

export default function StockAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="INDONESIA STOCK MARKET" title="Analisis Saham BEI" description="Unggah OHLCV historis yang kamu miliki untuk menghitung SMA, EMA, RSI, dan ATR secara transparan. Tidak ada harga atau sinyal yang dibuat-buat." />
      <MarketCsvWorkbench market="STOCK" />
    </div>
  );
}
