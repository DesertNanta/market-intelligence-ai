import Link from "next/link";
import type {Metadata} from "next";
import {MobileCloudGoldPanel} from "@/components/mobile-cloud-gold-panel";
import {CloudGoldWatchesPanel} from "@/components/cloud-gold-watches-panel";
import {GoldCoreCpiNewsLensPanel} from "@/components/gold-core-cpi-news-lens-panel";
export const metadata:Metadata={
  title:"Gold Cloud Mobile | Market Intelligence AI",
  description:"Pantau referensi harga XAU/USD cloud dan akses jurnal tanpa menyalakan laptop.",
};
export default function MobileGoldPage(){
  return <div className="mx-auto w-full max-w-[760px] space-y-4 pb-8">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#abc9b8]">
          MARKET INTELLIGENCE AI
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-[#eef2ed]">
          Trading Desk · HP
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#aebbb4]">
          Tampilan ringan yang bisa dibuka saat laptop mati.
        </p>
      </div>
      <Link href="/workspace/stock" className="text-xs font-semibold text-[#b9d4c4] underline">
        Analisis saham BEI
      </Link>
    </div>
    <GoldCoreCpiNewsLensPanel/>
    <MobileCloudGoldPanel/>
    <CloudGoldWatchesPanel/>
  </div>;
}
