"use client";
import {useState} from "react";
import {AutomaticBuyDiscovery} from "@/components/automatic-buy-discovery";

/** EODHD screener may cost many calls. Do not mount it until explicit action:
 * native <details> alone DOES NOT delay mounting child client components.
 */
export function IdxScreenerLauncher(){
  const [active,setActive]=useState(false);
  return <section className="work-card p-4 md:p-5"
    aria-label="Screener saham BEI opsional">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">
          Screener saham BEI · riset lintas emiten
        </h2>
        <p className="mt-1 text-xs leading-5 text-slate-400">
          Pencarian satu kode saham di atas tidak memerlukan screener.
          Scanner ini dapat memakai beberapa panggilan EODHD, tergantung cakupan dan cache.
        </p>
      </div>
      <button type="button" className="work-button-secondary text-xs"
        aria-expanded={active}
        onClick={()=>setActive(value=>!value)}>
        {active?"Tutup screener":"Jalankan screener (gunakan kuota API)"}
      </button>
    </div>
    {active&&<div className="mt-4"><AutomaticBuyDiscovery/></div>}
  </section>;
}
