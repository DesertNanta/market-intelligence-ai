import Link from "next/link";
import { PageHeading } from "@/components/workspace-shell";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";

export const metadata = { title: "Gold XAUUSD | Market Intelligence AI" };

export default function GoldAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="PRECIOUS METALS" title="Gold · XAUUSD" description="Analisis candle XAUUSD yang berasal dari ekspor data spot emasmu. Tidak menggabungkan PAXG atau aset kripto sebagai pengganti spot XAUUSD." />
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-6 text-amber-100">Spread broker, kalender CPI/NFP/FOMC, tick streaming, dan veto risiko otomatis belum terhubung. Jangan menganggap hasil indikator CSV ini sebagai arahan transaksi pada saat berita.</div>
      <Link href="/workspace/gold/news" className="inline-flex rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-4 py-2 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/20">Buka News Intelligence · CPI</Link>
      <MarketCsvWorkbench market="GOLD" />
    </div>
  );
}
