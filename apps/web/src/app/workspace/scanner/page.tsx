import Link from "next/link";
import { ArrowRight, CloudOff, Database, ShieldAlert, Sparkles } from "lucide-react";
import { PageHeading } from "@/components/workspace-shell";
import { ManualTechnicalScreener } from "@/components/manual-technical-screener";
import { loadWorkspaceData } from "../actions";

export const dynamic = "force-dynamic";

export default async function ScannerPage() {
  const { symbols, loadError } = await loadWorkspaceData();
  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="LOCAL MARKET SCREENING"
        title="Technical Market Screener"
        description="Bandingkan tren EMA20/EMA50, RSI14, volatilitas ATR, dan kualitas candle dari beberapa CSV asli. Tidak memerlukan feed pasar atau akun broker."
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
            {symbols.length} instrumen tersimpan secara pribadi di akunmu. File CSV
            screener tidak otomatis ditautkan ke simbol watchlist.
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
            <p>Analisis multi-CSV: <strong className="text-emerald-300">Tersedia secara lokal</strong></p>
            <p>Feed harga live BEI / XAUUSD: <strong className="text-amber-300">Belum tersedia</strong></p>
            <p>AI signals, SMC/ICT dan eksekusi: <strong className="text-amber-300">Belum aktif</strong></p>
          </div>
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3 text-xs leading-5 text-amber-100">
            <ShieldAlert size={15} className="mt-0.5 shrink-0"/>
            Indikator historis tidak boleh digunakan sebagai sinyal transaksi otomatis.
          </p>
        </section>
      </div>
      <ManualTechnicalScreener />
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <Sparkles size={14}/> AI scorer dan trade plan akan dikembangkan setelah data provider, pengujian strategi, dan risk veto disetujui.
      </p>
    </div>
  );
}
