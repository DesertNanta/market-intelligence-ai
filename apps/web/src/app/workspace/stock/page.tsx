import { PageHeading } from "@/components/workspace-shell";
import { AutomaticStockLookup } from "@/components/automatic-stock-lookup";
import { IdxScreenerLauncher } from "@/components/idx-screener-launcher";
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
        eyebrow="SAHAM BEI"
        title="Rekomendasi Saham"
        description="Entry BUY hanya di support terkonfirmasi di bawah penutupan EOD. Jika belum ada support valid, WAIT tanpa memaksakan harga. Broker dan fundamental tetap diverifikasi manual."
      />
      <AutomaticStockLookup initialQuery={initialQuery} />
      <IdxScreenerLauncher />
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
