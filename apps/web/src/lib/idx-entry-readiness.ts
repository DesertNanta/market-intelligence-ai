import { idxTickPolicy } from "./idx-tick-size.ts";
import {
  calculateIdxBuySizing,type IdxBuySizingResult,
} from "./idx-buy-position-sizing.ts";

export type IdxResearchBuySetup={
  market:"IDX";
  symbol:string;
  referenceDate:string;
  referenceClose:number;
  decision:"BUY"|"WAIT";
  entry:number|null;
  stopLoss:number|null;
  takeProfit1:number|null;
  vetoes:string[];
};
export type IdxManualExecutionInput={
  brokerBidIDR:number|null;
  brokerAskIDR:number|null;
  brokerQuoteTimeIso:string|null;
  maxSpreadPercent:number|null;
  maxChasePercent:number|null;
  equityIDR:number|null;
  riskPercent:number|null;
  maxAllocationPercent:number|null;
  buyFeePercent:number|null;
  sellFeePercent:number|null;
  slippagePercent:number|null;
  marketSessionReviewed:boolean;
  corporateActionReviewed:boolean;
};
export type IdxEntryCheck={
  version:"IDX_MANUAL_ENTRY_GATE_V1";
  clearance:"BLOCKED"|"MANUAL_REVIEW_REQUIRED";
  action:"NO_AUTOMATED_ORDER";
  quoteSource:"USER_ENTERED_UNVERIFIED";
  checkedAt:string;
  referenceDate:string;
  brokerSpreadPercent:number|null;
  quoteRelativeToEntry:"UNKNOWN"|"BELOW_TRIGGER"|"AT_OR_BEYOND"|"TOO_FAR";
  sizing:IdxBuySizingResult|null;
  findings:{key:string;verdict:"BLOCK"|"WARN"|"PASS";message:string}[];
  limitations:string[];
};
const safe=(v:number|null):v is number=>
  v!==null&&Number.isFinite(v)&&v>0;
const validNonnegative=(v:number|null):v is number=>
  v!==null&&Number.isFinite(v)&&v>=0;
const hasTick=(price:number,tick:number)=>
  Math.abs(price/tick-Math.round(price/tick))<1e-7;
function parsedTime(value:string|null){
  if(!value||!/^\d{4}-\d{2}-\d{2}T/.test(value)||
    !/(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
  const n=Date.parse(value);
  return Number.isFinite(n)?n:null;
}

/**
 * A manually checked estimate only; no direct quote feed and NEVER a GO order.
 * An EOD breakout trigger is not a confirmation of a valid broker fill.
 */
export function assessIdxManualEntry(
  setup:IdxResearchBuySetup, user:IdxManualExecutionInput,
  now:Date=new Date(),
):IdxEntryCheck{
  if(!Number.isFinite(now.valueOf()))throw Error("Waktu pemeriksaan tidak valid.");
  const findings:IdxEntryCheck["findings"]=[];
  const add=(key:string,verdict:"BLOCK"|"WARN"|"PASS",message:string)=>
    findings.push({key,verdict,message});
  const out:IdxEntryCheck={
    version:"IDX_MANUAL_ENTRY_GATE_V1",clearance:"BLOCKED",
    action:"NO_AUTOMATED_ORDER",quoteSource:"USER_ENTERED_UNVERIFIED",
    checkedAt:now.toISOString(),referenceDate:setup.referenceDate,
    brokerSpreadPercent:null,quoteRelativeToEntry:"UNKNOWN",
    sizing:null,findings,
    limitations:[
      "Bid/ask, status sesi perdagangan, suspensi dan aksi korporasi diisi pengguna, belum diverifikasi dari BEI atau broker live.",
      "Sentuhan trigger EOD bukan bukti breakout intraday berurutan maupun kepastian antrean order terisi.",
      "Simulasi lot/biaya bukan pemeriksaan ARA/ARB, regulasi papan khusus, ketersediaan dana broker atau risiko gap.",
      "Bahkan jika semua cek manual lengkap, status hanya memerlukan pemeriksaan manusia; aplikasi tidak mengeksekusi order.",
    ],
  };
  const date=Date.parse(setup.referenceDate+"T00:00:00.000Z");
  const day=Date.parse(now.toISOString().slice(0,10)+"T00:00:00.000Z");
  const validPlan=setup.market==="IDX"&&/^[A-Z0-9]{2,7}$/.test(setup.symbol)
    &&setup.decision==="BUY"&&setup.vetoes.length===0
    &&safe(setup.referenceClose)&&safe(setup.entry)
    &&safe(setup.stopLoss)&&safe(setup.takeProfit1)
    &&setup.stopLoss<setup.entry&&setup.entry<setup.takeProfit1
    &&Number.isFinite(date)&&date<=day
    &&new Date(date).toISOString().slice(0,10)===setup.referenceDate
    &&(day-date)/86_400_000<=5;
  if(!validPlan) {
    add("PLAN","BLOCK","Rencana BUY BEI sudah tidak valid, WAIT, atau tanggal/level EOD terlalu lama.");
  }else{
    const tick=idxTickPolicy(setup.referenceClose).tickSizeIDR;
    if(![setup.entry!,setup.stopLoss!,setup.takeProfit1!].every(n=>hasTick(n,tick))){
      add("PLAN","BLOCK","Level EOD tidak memenuhi fraksi BEI berdasarkan penutupan sebelumnya.");
    }else{
      add("PLAN","PASS","Setup BUY EOD ada; tetap perlu validasi sesi dan data broker.");
    }
  }
  const quoteTime=parsedTime(user.brokerQuoteTimeIso);
  const bid=user.brokerBidIDR;
  const ask=user.brokerAskIDR;
  let spread:number|null=null;
  if(!safe(bid)||!safe(ask)||ask<=bid||quoteTime===null
    ||quoteTime>now.getTime()+30_000||now.getTime()-quoteTime>120_000){
    add("BROKER_QUOTE","BLOCK","Bid/ask broker harus positif, ask>bid dan snapshot maksimal 2 menit terakhir.");
  }else{
    spread=(ask-bid)/ask*100;
    out.brokerSpreadPercent=spread;
    add("BROKER_QUOTE","WARN","Kuotasi dimasukkan manual dan belum terverifikasi dari feed broker.");
    if(validPlan){
      const tick=idxTickPolicy(setup.referenceClose).tickSizeIDR;
      if(!hasTick(bid,tick)||!hasTick(ask,tick)){
        add("TICK","BLOCK","Bid dan ask tidak berada pada kelipatan fraksi harga BEI berdasarkan penutupan referensi.");
      }
      if(ask<setup.entry!) {
        out.quoteRelativeToEntry="BELOW_TRIGGER";
        add("TRIGGER","BLOCK","Harga ask masih di bawah breakout entry; belum ada pemicu BUY.");
      }else{
        out.quoteRelativeToEntry="AT_OR_BEYOND";
        if(!validNonnegative(user.maxChasePercent)
          ||user.maxChasePercent>2){
          add("TRIGGER","BLOCK","Isi toleransi chase 0–2% agar harga yang terlalu jauh tidak dikejar.");
        }else if(ask>setup.entry!*(1+user.maxChasePercent/100)){
          out.quoteRelativeToEntry="TOO_FAR";
          add("TRIGGER","BLOCK","Ask telah melewati toleransi chase dari entry EOD; setup harus dinilai ulang.");
        }else if(ask>=setup.takeProfit1!){
          add("TRIGGER","BLOCK","Ask sudah mencapai/di atas target TP1, risk/reward setup lama tidak layak.");
        }else{
          add("TRIGGER","WARN","Harga mencapai pemicu pada snapshot. Urutan breakout dan kemungkinan fill BELUM dapat dikonfirmasi.");
        }
      }
    }
  }
  if(spread===null||!validNonnegative(user.maxSpreadPercent)
    ||user.maxSpreadPercent>2||spread>user.maxSpreadPercent){
    add("SPREAD","BLOCK","Spread melebihi batas pribadi atau batas spread 0–2% belum diisi.");
  }
  if(!user.marketSessionReviewed){
    add("SESSION","BLOCK","Pengguna belum mengonfirmasi bahwa sesi BEI aktif, saham tidak disuspensi dan papan transaksi sesuai.");
  }else add("SESSION","WARN","Status sesi diperiksa pengguna; belum dikonfirmasi otomatis oleh BEI.");
  if(!user.corporateActionReviewed){
    add("CORPORATE_ACTION","BLOCK","Cek aksi korporasi, keterbukaan informasi dan berita emiten belum dikonfirmasi.");
  }else add("CORPORATE_ACTION","WARN","Berita/keterbukaan emiten dikonfirmasi manual tanpa verifikasi penyedia berita.");

  const numbers=[
    user.equityIDR,user.riskPercent,user.maxAllocationPercent,
    user.buyFeePercent,user.sellFeePercent,user.slippagePercent,
  ];
  if(validPlan&&safe(ask)&&numbers.every(validNonnegative)){
    const sim=calculateIdxBuySizing({
      equityIDR:user.equityIDR!,riskPercent:user.riskPercent!,
      maxAllocationPercent:user.maxAllocationPercent!,
      buyFeePercent:user.buyFeePercent!,sellFeePercent:user.sellFeePercent!,
      slippagePercent:user.slippagePercent!,
      entryIDR:ask,stopIDR:setup.stopLoss!,takeProfit1IDR:setup.takeProfit1!,
    });
    out.sizing=sim;
    if(sim.status!=="VALID")add("POSITION","BLOCK",sim.reason);
    else add("POSITION","WARN","Simulasi jumlah lot memperhitungkan harga ask manual dan estimasi biaya; bukan konfirmasi order.");
  }else add("POSITION","BLOCK","Modal, persentase risiko, alokasi maksimum dan asumsi biaya/slippage wajib diisi.");
  out.clearance=findings.some(f=>f.verdict==="BLOCK")
    ?"BLOCKED":"MANUAL_REVIEW_REQUIRED";
  return out;
}
