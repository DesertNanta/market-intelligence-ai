import { PageHeading } from "@/components/workspace-shell";
import { AutomaticStockLookup } from "@/components/automatic-stock-lookup";
import { AutomaticBuyDiscovery } from "@/components/automatic-buy-discovery";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";

export const metadata = { title: "Analisis Saham Otomatis BEI | Market Intelligence AI" };

export default async function StockAnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const initialQuery = typeof params.q === "string" ? params.q.slice(0, 70) : "";
  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="IDX · AUTOMATIC EOD ANALYSIS"
        title="Analisis Saham Otomatis"
        description="Dapatkan kandidat BUY BEI dari penyaringan otomatis tanpa mengetik ticker, kemudian lihat chart interaktif TradingView atau analisis detail. Level transaksi tetap berdasarkan data historis EODHD dan memerlukan verifikasi."
      />
      <AutomaticBuyDiscovery />
      <AutomaticStockLookup initialQuery={initialQuery} />
      <details className="work-card group p-6">
        <summary className="cursor-pointer font-semibold text-slate-200">
          Alternatif: analisis dari file CSV sendiri (opsional)
        </summary>
        <p className="mt-3 text-xs leading-6 text-slate-400">
          Mode manual tetap tersedia jika API penyedia tidak aktif atau untuk memeriksa sumber lain.
          File diproses di browser, tidak diunggah ke server.
        </p>
        <div className="mt-6">
          <MarketCsvWorkbench market="STOCK" />
        </div>
      </details>
    </div>
  );
}
