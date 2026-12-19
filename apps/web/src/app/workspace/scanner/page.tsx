import Link from "next/link";
import { ArrowRight, CloudOff, Database, ShieldAlert, Sparkles } from "lucide-react";
import { PageHeading } from "@/components/workspace-shell";
import { ManualTechnicalScreener } from "@/components/manual-technical-screener";
import { AutoWatchlistScanner } from "@/components/auto-watchlist-scanner";
import { IdxScreenerLauncher } from "@/components/idx-screener-launcher";
import { loadWorkspaceData } from "../actions";

export const dynamic = "force-dynamic";

export default async function ScannerPage() {
  const { symbols, loadError } = await loadWorkspaceData();
  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="EODHD WATCHLIST SCANNING"
        title="Technical Market Screener"
        description="Dapatkan kandidat BUY otomatis tanpa memasukkan ticker melalui penyaringan pasar terbatas, lalu lanjutkan scanner watchlist pribadi. Chart TradingView tersedia dengan latensi sesuai hak data."
      />
      {loadError && (
        <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">
          {loadError}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.3fr_.9fr]">
        <section className="work-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Database size={16} className="text-cyan-300" /> Instrumen watchlist
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            {symbols.length} instrumen tersimpan secara pribadi di akunmu. Scanner otomatis
            mengambil lima ticker saham BEI pertama dari daftar ini saat tombol ditekan.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {symbols.length
              ? symbols.slice(0, 20).map((symbol) => (
                <span className="work-tag" key={symbol.symbol}>{symbol.symbol}</span>
              ))
              : <span className="text-xs text-slate-500">Watchlist belum memiliki simbol</span>}
          </div>
          <Link href="/workspace/watchlist" className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-cyan-300 hover:text-cyan-100">
            Kelola watchlist <ArrowRight size={14}/>
          </Link>
        </section>
        <section className="work-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <CloudOff size={16} className="text-amber-300"/> Status layanan market
          </h2>
          <div className="mt-3 space-y-2 text-xs leading-6 text-slate-400">
            <p>Scanner watchlist EODHD (maks. 5): <strong className="text-emerald-300">Satu klik, tanpa CSV</strong></p>
            <p>Analisis multi-CSV: <strong className="text-emerald-300">Tetap tersedia secara lokal</strong></p>
            <p>Chart TradingView (real-time / tertunda): <strong className="text-emerald-300">Tersedia sebagai sumber terpisah</strong></p>
            <p>Feed broker live terverifikasi untuk sinyal: <strong className="text-amber-300">Belum tersedia</strong></p>
            <p>Bias WATCH BUY support/EXIT/WAIT teknikal: <strong className="text-emerald-300">Tersedia dari EOD</strong></p>
            <p>Eksekusi broker / sinyal live: <strong className="text-amber-300">Tidak tersedia</strong></p>
          </div>
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3 text-xs leading-5 text-amber-100">
            <ShieldAlert size={15} className="mt-0.5 shrink-0"/>
            Indikator historis tidak boleh digunakan sebagai sinyal transaksi otomatis.
          </p>
        </section>
      </div>
      <IdxScreenerLauncher />
      <AutoWatchlistScanner />
      <ManualTechnicalScreener />
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <Sparkles size={14}/> Rekomendasi memakai sampel hingga delapan saham hasil filter EODHD atau universe cadangan terbatas, bukan pemindaian lengkap seluruh BEI. Tidak ada eksekusi broker otomatis.
      </p>
    </div>
  );
}
