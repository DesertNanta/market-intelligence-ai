"use client";
import {useMemo,useState} from "react";
import {calculateIdxBuySizing} from "@/lib/idx-buy-position-sizing";

const money=(n:number|null)=>n===null?"—":
  "Rp"+Math.round(n).toLocaleString("id-ID",{maximumFractionDigits:0});
/** Optional local-only risk worksheet; never persists balance or sends orders. */
export function IdxRiskSizingWorksheet({entry,stop,tp1}:{
  entry:number;stop:number;tp1:number;
}){
  const [capital,setCapital]=useState("");
  const [risk,setRisk]=useState("1");
  const [allocation,setAllocation]=useState("25");
  const [buyFee,setBuyFee]=useState("0.15");
  const [sellFee,setSellFee]=useState("0.25");
  const [slippage,setSlippage]=useState("0.2");
  const result=useMemo(()=>calculateIdxBuySizing({
    equityIDR:Number(capital),riskPercent:Number(risk),
    maxAllocationPercent:Number(allocation),
    buyFeePercent:Number(buyFee),sellFeePercent:Number(sellFee),
    slippagePercent:Number(slippage),
    entryIDR:entry,stopIDR:stop,takeProfit1IDR:tp1,
  }),[capital,risk,allocation,buyFee,sellFee,slippage,entry,stop,tp1]);
  return <details className="mt-4 rounded-lg border border-white/10 p-3">
    <summary className="cursor-pointer text-sm font-semibold text-slate-200">
      Hitung jumlah lot berdasarkan modal dan risiko (opsional)
    </summary>
    <p className="mt-2 text-xs leading-5 text-slate-400">
      Perhitungan lokal dari SL struktural/ATR; isi modal sendiri. Tidak
      terhubung ke saldo broker dan tidak menyimpan nominal. Harga belum live.
    </p>
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {([
        ["Modal (Rp)",capital,setCapital,"1000000"],
        ["Risiko % modal",risk,setRisk,"1"],
        ["Maks alokasi %",allocation,setAllocation,"25"],
        ["Asumsi fee BUY %",buyFee,setBuyFee,"0.15"],
        ["Asumsi fee SELL %",sellFee,setSellFee,"0.25"],
        ["Asumsi slippage %",slippage,setSlippage,"0.2"],
      ] as const).map(([label,value,update,placeholder])=>
        <label className="block text-xs text-slate-300" key={label}>
          <span className="mb-1 block">{label}</span>
          <input type="number" min="0" step="any" inputMode="decimal"
            className="work-input w-full" value={value} placeholder={placeholder}
            onChange={e=>update(e.target.value)}/>
        </label>)}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {([
        ["Lot simulasi",String(result.lots)],
        ["Modal diperlukan",money(result.estimatedCashRequiredIDR)],
        ["Batas risiko",money(result.riskBudgetIDR)],
        ["Rugi model pada SL",money(result.modeledPriceRiskIDR)],
      ] as const).map(([label,value])=><div className="rounded-lg border border-white/10 p-2"
        key={label}><p className="text-[11px] text-slate-400">{label}</p>
        <p className="mt-1 text-sm font-bold text-white">{value}</p></div>)}
    </div>
    <p className="mt-2 text-xs text-slate-300">
      Status: {result.status} — {result.reason}
    </p>
    <p className="mt-1 text-xs leading-5 text-amber-100">
      Perhitungan biaya dan slippage hanya asumsi. Stop loss dapat gagal
      karena gap, suspensi, atau likuiditas rendah. Tidak ada order otomatis.
    </p>
  </details>;
}
