import Link from "next/link";
import {ArrowRight,CalendarClock,BarChart3} from "lucide-react";
import {PageHeading} from "@/components/workspace-shell";
import {MarketQuickActions} from "@/components/market-quick-actions";
import {IdxScreenerLauncher} from "@/components/idx-screener-launcher";
export const metadata={title:"Decision Desk · Saham BEI & News High Impact XAUUSD"};
export default function MarketDecisionDesk(){
  return <div className="space-y-5">
    <PageHeading eyebrow="MARKET INTELLIGENCE AI" title="Decision Desk"
      description="BUY saham hanya di support terkonfirmasi. Gold hanya untuk News High Impact. Tanpa H1/MT5 Gold biasa atau order otomatis."/>
    <div className="grid gap-3 sm:grid-cols-2">
      <Link href="/workspace/stock" className="rounded-xl border border-white/10 p-4">
        <p className="flex items-center gap-2 font-semibold text-white"><BarChart3 size={18}/> Saham BEI</p>
        <p className="mt-2 text-xs text-slate-300">Cari support, SL/TP dan alasan WAIT.</p>
        <p className="mt-3 flex items-center gap-2 text-xs text-emerald-200">Analisis <ArrowRight size={14}/></p>
      </Link>
      <Link href="/workspace/gold/news" className="rounded-xl border border-white/10 p-4">
        <p className="flex items-center gap-2 font-semibold text-white"><CalendarClock size={18}/> News High Impact XAUUSD</p>
        <p className="mt-2 text-xs text-slate-300">Agenda makro, actual dan forecast, dampak Gold.</p>
        <p className="mt-3 flex items-center gap-2 text-xs text-amber-200">Buka news <ArrowRight size={14}/></p>
      </Link>
    </div>
    <MarketQuickActions/>
    <IdxScreenerLauncher/>
  </div>;
}