import { PageHeading } from "@/components/workspace-shell";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";

export const metadata = { title: "Gold XAUUSD | Market Intelligence AI" };

export default function GoldAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="PRECIOUS METALS" title="Gold · XAUUSD" description="Analisis candle XAUUSD yang berasal dari ekspor data spot emasmu. Tidak menggabungkan PAXG atau aset kripto sebagai pengganti spot XAUUSD." />
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-6 text-amber-100">Spread broker, kalender CPI/NFP/FOMC, tick streaming, dan veto risiko otomatis belum terhubung. Jangan menganggap hasil indikator CSV ini sebagai arahan transaksi pada saat berita.</div>
      <MarketCsvWorkbench market="GOLD" />
    </div>
  );
}
