"use client";
import {useState} from "react";
import {CloudGoldWatchesPanel} from "@/components/cloud-gold-watches-panel";
import {TelegramAlertSettingsPanel} from "@/components/telegram-alert-settings-panel";
import {CloudGoldMomentumPanel} from "@/components/cloud-gold-momentum-panel";
import {CloudAlertHealthPanel} from "@/components/cloud-alert-health-panel";

/** Alert delivery stays in Supabase Cron even when this UI is closed. */
export function MobileCloudUtilitiesPanels(){
  const [expanded,setExpanded]=useState(false);
  return <section className="rounded-xl border border-white/10 p-3"
    aria-label="Pengaturan alert Telegram dan diagnostik cloud">
    <button type="button" className="w-full text-left text-sm font-semibold text-[#cadfd0]"
      aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
      {expanded?"Tutup pengaturan & diagnostik":
        "Pengaturan Telegram, alarm harga & diagnostik · opsional"}
    </button>
    <p className="mt-1 text-[11px] leading-5 text-[#aabbb0]">
      Menutup bagian ini tidak menonaktifkan pengiriman alert cloud
      yang sudah diaktifkan.
    </p>
    {expanded&&<div className="mt-4 space-y-3">
      <CloudAlertHealthPanel/>
      <CloudGoldWatchesPanel/>
      <CloudGoldMomentumPanel/>
      <TelegramAlertSettingsPanel/>
    </div>}
  </section>;
}
