import { PageHeading } from "@/components/workspace-shell";
import { MarketCsvWorkbench } from "@/components/market-csv-workbench";
import { AutomaticGoldLookup } from "@/components/automatic-gold-lookup";

export const metadata = { title: "Gold XAUUSD | Market Intelligence AI" };

export default function GoldAnalysisPage() {
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="PRECIOUS METALS" title="Gold · XAUUSD" description="Analisis XAUUSD dari referensi harga EODHD XAUUSD.FOREX tanpa CSV, atau gunakan CSV spot broker secara opsional. Tidak menggabungkan PAXG sebagai pengganti emas spot." />
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-6 text-amber-100">Spread broker, kalender CPI/NFP/FOMC, tick streaming, dan veto risiko otomatis belum terhubung. Jangan menganggap hasil indikator CSV ini sebagai arahan transaksi pada saat berita.</div>
      <AutomaticGoldLookup />
      <div className="rounded-xl border border-white/10 bg-white/[.025] p-4 text-xs leading-6 text-slate-400">Mode CSV tetap tersedia bila ingin menguji candle spot broker milikmu. Data EODHD.FOREX dan CSV broker memiliki cut-off dan karakteristik berbeda; jangan menggabungkan kedua sumber secara diam-diam.</div>
      <MarketCsvWorkbench market="GOLD" />
    </div>
  );
}
