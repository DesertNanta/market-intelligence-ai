import { PageHeading } from "@/components/workspace-shell";
import { GoldLiveDesk } from "@/components/gold-live-desk";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";

export const metadata = { title: "Gold XAUUSD · Technical Entry Desk | Market Intelligence AI" };

export default function GoldAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="PRECIOUS METALS · XAUUSD.FOREX"
        title="Gold · XAUUSD"
        description="Quote indikatif terbaru, grafik candle M5, dan skenario BUY LIMIT atau SELL LIMIT dekat harga referensi hanya jika validasi data serta teknikal lulus. Analisis dimuat otomatis tanpa CSV."
      />
      <GoldLiveDesk />
      <details className="work-card p-6">
        <summary className="cursor-pointer text-sm font-semibold text-slate-200">Analisis alternatif dari CSV pribadi (opsional, bukan sinyal live)</summary>
        <p className="mt-3 text-xs leading-6 text-slate-400">
          Riwayat CSV hanya untuk riset dan pemeriksaan indikator; tidak boleh menjadi titik entry langsung.
        </p>
        <div className="mt-6"><MarketCsvWorkbench market="GOLD"/></div>
      </details>
    </div>
  );
}
