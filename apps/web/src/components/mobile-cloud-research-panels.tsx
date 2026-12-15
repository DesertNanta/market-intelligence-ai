"use client";

import {useState} from "react";
import Link from "next/link";
import {AutomaticBuyDiscovery} from "@/components/automatic-buy-discovery";
import {CloudIdxDailyPanel} from "@/components/cloud-idx-daily-panel";
import {GoldIntradayRetestPanel} from "@/components/gold-intraday-retest-panel";
import {GoldCoreCpiNewsLensPanel} from "@/components/gold-core-cpi-news-lens-panel";
import {UsMacroNewsPanel} from "@/components/us-macro-news-panel";

type Section="NEWS"|"GOLD"|"IDX"|"ANALYZER";
const tabs:{key:Section;label:string;detail:string}[]=[
  {key:"NEWS",label:"News High Impact",detail:"Jadwal BLS/Fed/BEA/Census dan blackout"},
  {key:"GOLD",label:"Rencana Entry XAU",detail:"Retest H1 cloud jika Forex EODHD tersedia"},
  {key:"IDX",label:"Rekomendasi Saham",detail:"Screener EODHD, teknikal dan fundamental"},
  {key:"ANALYZER",label:"News Analyzer Lengkap",detail:"Analisis semua kategori high-impact Gold"},
];

/** Lazy-mount paid/provider-intensive panels only on a direct tap.
 * Each module keeps its own auth, data freshness checks and fail-closed WAIT.
 */
export function MobileCloudResearchPanels(){
  const [active,setActive]=useState<Section>("NEWS");
  const [manualIdx,setManualIdx]=useState(false);
  return <section className="space-y-4" aria-label="Riset market cloud tanpa laptop">
    <div className="rounded-2xl border border-[#34403d] bg-[#1b2326] p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-[#e8eeea]">Analisis market langsung dari HP</h2>
      <p className="mt-2 text-xs leading-5 text-[#b4c3bc]">
        Server Vercel mengambil data dari sumber cloud. Harga Gold API berbeda dari HFM XAUUSDc;
        rencana H1 EODHD juga bukan Bid/Ask broker. Rekomendasi bersyarat hanya muncul ketika
        sumber, waktu, kalender, dan indikator valid. Semua transaksi dikonfirmasi sendiri di broker/MT5.
      </p>
      <nav className="mt-4 grid grid-cols-2 gap-2" aria-label="Pilihan pasar">
        {tabs.map(tab=><button key={tab.key} type="button"
          aria-pressed={active===tab.key}
          onClick={()=>setActive(tab.key)}
          className={"min-h-[82px] rounded-xl border p-3 text-left transition "+
            (active===tab.key?"border-[#88b7a1] bg-[#263c34] text-white":
              "border-[#394642] bg-[#222b2b] text-[#cbd6d0] hover:border-[#739686]")}>
          <span className="block text-sm font-semibold">{tab.label}</span>
          <span className="mt-1 block text-[11px] leading-4 opacity-80">{tab.detail}</span>
        </button>)}
      </nav>
      <Link href="/workspace/gold/news"
        className="mt-4 block rounded-lg border border-amber-200/20 bg-amber-200/5 p-3 text-sm text-[#ead9ac] hover:bg-amber-200/10">
        News Intelligence semua high-impact · previous, forecast, actual dan skenario →
      </Link>
    </div>
    {active==="NEWS"&&<UsMacroNewsPanel/>}
    {active==="GOLD"&&<div className="space-y-3">
      <p className="rounded-lg border border-amber-400/20 p-3 text-xs leading-5 text-amber-100">
        H1 Forex EODHD dapat menyediakan zona BUY LIMIT / SELL LIMIT bersyarat hanya jika paket
        API mendukung quote dan OHLC intraday. Jika provider menolak, aplikasi menampilkan WAIT,
        bukan mengubah snapshot spot menjadi candle HFM palsu.
      </p>
      <GoldIntradayRetestPanel/>
    </div>}
    {active==="IDX"&&<div className="space-y-3">
      <p className="rounded-lg border border-white/10 p-3 text-xs leading-5 text-slate-300">
        Rekomendasi BEI diambil dari EODHD dan diperiksa melalui server.
        Harga EOD bukan kuotasi real-time; jika fundamental atau data tidak valid, hasil WAIT.
      </p>
      <CloudIdxDailyPanel/>
      <button className="work-button-secondary text-xs" type="button"
        onClick={()=>setManualIdx(value=>!value)}>
        {manualIdx?"Tutup scanner manual":
          "Jalankan scanner mendalam manual · memakai kuota EODHD"}
      </button>
      {manualIdx&&<AutomaticBuyDiscovery/>}
    </div>}
    {active==="ANALYZER"&&<GoldCoreCpiNewsLensPanel/>}
  </section>;
}
