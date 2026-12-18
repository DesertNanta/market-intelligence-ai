import Link from "next/link";
import {ArrowRight,BarChart3,BookOpenText,Eye,FileClock,TrendingUp} from "lucide-react";
import {PageHeading} from "@/components/workspace-shell";
import {loadWorkspaceData} from "./actions";
import {MarketQuickActions} from "@/components/market-quick-actions";
import {CloudGoldSpotStrip} from "@/components/cloud-gold-spot-strip";
import {MarketEntryPulsePanel} from "@/components/market-entry-pulse-panel";

export const dynamic="force-dynamic";
export const metadata={title:"Market Overview | Market Intelligence AI"};

/** The first authenticated screen must offer working actions even when
 * the daily scan, Forex entitlement or a news agency is unavailable.
 */
export default async function WorkspaceHome(){
  const {symbols,journal,loadError}=await loadWorkspaceData();
  return <div className="space-y-5">
    <PageHeading eyebrow="MARKET INTELLIGENCE AI"
      title="Market Overview · Riset Harian"
      description="Analisis saham langsung, pantau Gold dan news, dan lihat alasan ketika feed tidak siap. Semua entry memerlukan konfirmasi broker; tidak ada order otomatis."/>
    {loadError&&<p role="alert" className="rounded-xl border border-amber-300/20 p-3 text-sm text-amber-100">{loadError}</p>}
    <MarketQuickActions/>
    <CloudGoldSpotStrip/>
    <MarketEntryPulsePanel/>
    <div className="grid gap-3 sm:grid-cols-2">
      <Link href="/workspace/gold" className="rounded-xl border border-white/10 p-4 hover:border-cyan-300/30">
        <p className="flex items-center gap-2 font-semibold text-white"><TrendingUp size={18}/> Analisis XAUUSD</p>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Retest H1 cloud, quote referensi dan sumber HFM lokal bila bridge aktif.
        </p>
        <p className="mt-3 flex items-center gap-2 text-xs text-cyan-200">Buka analisis Gold <ArrowRight size={14}/></p>
      </Link>
      <Link href="/workspace/gold/news" className="rounded-xl border border-white/10 p-4 hover:border-cyan-300/30">
        <p className="flex items-center gap-2 font-semibold text-white"><FileClock size={18}/> Semua High-Impact News</p>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          CPI, PPI, NFP, FOMC dan kategori lain. Simulasi actual vs forecast tersedia meskipun feed belum lengkap.
        </p>
        <p className="mt-3 flex items-center gap-2 text-xs text-cyan-200">Buka news terpadu <ArrowRight size={14}/></p>
      </Link>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {[
        {href:"/workspace/watchlist",icon:Eye,title:"Watchlist",count:symbols.length,desc:"simbol tersimpan"},
        {href:"/workspace/history",icon:BookOpenText,title:"Jurnal",count:journal.length,desc:"catatan tersimpan"},
        {href:"/workspace/stock",icon:BarChart3,title:"Analisis BEI",count:null,desc:"cari saham berdasarkan kode"},
      ].map(item=><Link key={item.href} href={item.href}
        className="rounded-xl border border-white/10 p-4 hover:border-cyan-300/30">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <item.icon size={16}/>{item.title}
        </p>
        <p className="mt-2 text-xs text-slate-400">
          {item.count===null?item.desc:item.count+" "+item.desc}
        </p>
      </Link>)}
    </div>
    <p className="text-xs text-slate-400">
      WATCH adalah setup riset bersyarat; WAIT berarti tidak ada izin menggunakan level yang belum valid.
      Data BEI EOD bukan harga pasar live dan harga Forex cloud tidak sama dengan feed HFM.
    </p>
  </div>;
}
