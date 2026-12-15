import Link from "next/link";
import type {Metadata} from "next";
import {MobileCloudGoldPanel} from "@/components/mobile-cloud-gold-panel";
import {CloudGoldWatchesPanel} from "@/components/cloud-gold-watches-panel";
import {TelegramAlertSettingsPanel} from "@/components/telegram-alert-settings-panel";
import {CloudNotificationAuditPanel} from "@/components/cloud-notification-audit-panel";
import {CloudGoldMomentumPanel} from "@/components/cloud-gold-momentum-panel";
import {MobileCloudResearchPanels} from "@/components/mobile-cloud-research-panels";
export const metadata:Metadata={
  title:"Market Cloud Mobile · Gold, News & Saham | Market Intelligence AI",
  description:"Akses cloud: Gold referensi, news ekonomi resmi, dan rekomendasi saham tanpa menyalakan laptop.",
};
export default function MobileGoldPage(){
  return <div className="mx-auto w-full max-w-[760px] space-y-4 pb-8">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#abc9b8]">
          MARKET INTELLIGENCE AI
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-[#eef2ed]">
          Market Intelligence · HP
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#aebbb4]">
          Dashboard cloud yang dapat dibuka dari HP saat laptop mati. Modul HFM lokal tetap terpisah.
        </p>
      </div>
      <Link href="/workspace/stock" className="text-xs font-semibold text-[#b9d4c4] underline">
        Analisis saham BEI
      </Link>
    </div>
    <MobileCloudGoldPanel/>
    <MobileCloudResearchPanels/>
    <CloudGoldWatchesPanel/>
    <CloudGoldMomentumPanel/>
    <TelegramAlertSettingsPanel/>
    <CloudNotificationAuditPanel/>
  </div>;
}
