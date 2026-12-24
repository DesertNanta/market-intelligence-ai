import Link from "next/link";
import {ArrowRight,BarChart3,CalendarClock,BookOpenText,Eye} from "lucide-react";
import {PageHeading} from "@/components/workspace-shell";
import {loadWorkspaceData} from "./actions";
import {MarketQuickActions} from "@/components/market-quick-actions";
export const dynamic="force-dynamic";
export const metadata={title:"Saham BEI & News XAUUSD | Market Intelligence AI"};
/** No Gold H1/MT5, cloud spot or breakout recommender on open. */
export default async function WorkspaceHome(){
  const {symbols,journal,loadError}=await loadWorkspaceData();
  return <div className="space-y-5">
    <PageHeading eyebrow="MARKET INTELLIGENCE AI"
      title="Analisis Saham & News High Impact XAUUSD"
      description="Saham BEI: entry di support terkonfirmasi atau WAIT. Gold: analisa semua news high impact, tanpa analisa teknikal Gold harian."/>
    {loadError&&<p role="alert" className="rounded-xl border border-amber-300/20 p-3 text-sm text-amber-100">{loadError}</p>}
    <div className="grid gap-4 md:grid-cols-2">
      <Link href="/workspace/stock" className="rounded-xl border border-emerald-300/25 bg-emerald-300/[.045] p-5 hover:border-emerald-300/60">
        <p className="flex items-center gap-2 text-lg font-semibold text-white"><BarChart3 size={21}/> Analisis Saham BEI</p>
        <p className="mt-3 text-sm leading-6 text-slate-300">Kondisi teknikal, support terkonfirmasi, entry BUY di bawah penutupan, stop loss dan target resistance. Jika support tidak valid, WAIT tanpa entry.</p>
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-emerald-200">Cari saham <ArrowRight size={16}/></p>
      </Link>
      <Link href="/workspace/gold/news" className="rounded-xl border border-amber-300/25 bg-amber-300/[.04] p-5 hover:border-amber-300/60">
        <p className="flex items-center gap-2 text-lg font-semibold text-white"><CalendarClock size={21}/> News High Impact XAUUSD</p>
        <p className="mt-3 text-sm leading-6 text-slate-300">CPI, PPI, NFP, FOMC dan rilis ekonomi penting lainnya: jadwal, actual vs forecast, risiko blackout serta skenario dampak Gold.</p>
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-amber-200">Buka analisa news <ArrowRight size={16}/></p>
      </Link>
    </div>
    <MarketQuickActions/>
    <div className="grid gap-3 sm:grid-cols-2">
      <Link href="/workspace/watchlist" className="rounded-xl border border-white/10 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-200"><Eye size={16}/> Watchlist</p>
        <p className="mt-2 text-xs text-slate-400">{symbols.length} simbol tersimpan</p>
      </Link>
      <Link href="/workspace/history" className="rounded-xl border border-white/10 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-200"><BookOpenText size={16}/> Jurnal</p>
        <p className="mt-2 text-xs text-slate-400">{journal.length} catatan tersimpan</p>
      </Link>
    </div>
    <p className="text-xs leading-5 text-slate-400">Data saham EODHD bukan harga live; keputusan broker dan risiko tetap manual. Analisa news XAUUSD tidak mengirim order.</p>
  </div>;
}