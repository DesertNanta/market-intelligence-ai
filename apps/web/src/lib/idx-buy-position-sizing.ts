/**
 * Conservative, fully local, long-only risk-budget worksheet for an IDX
 * EOD BUY plan. Does not place orders, use a broker quote, or guarantee
 * a stop fill. All fees and slippage inputs are hypothetical user values.
 */
export type IdxBuySizingInput={
  equityIDR:number;
  riskPercent:number;
  maxAllocationPercent:number;
  buyFeePercent:number;
  sellFeePercent:number;
  slippagePercent:number;
  entryIDR:number;
  stopIDR:number;
  takeProfit1IDR:number;
};
export type IdxBuySizingResult={
  status:"VALID"|"INSUFFICIENT_CAPITAL"|"INVALID";
  reason:string;
  lots:number;
  shares:number;
  lotSize:100;
  modeledEntryCostPerShareIDR:number|null;
  modeledStopProceedsPerShareIDR:number|null;
  modeledPriceRiskPerShareIDR:number|null;
  modeledPriceRiskIDR:number|null;
  riskBudgetIDR:number|null;
  cashAllocationLimitIDR:number|null;
  estimatedCashRequiredIDR:number|null;
  theoreticalTarget1NetPerShareIDR:number|null;
  caveats:string[];
};
const caveats=[
  "Harga entry, stop dan target berasal dari candle EODHD; bukan kuotasi atau antrian order real-time.",
  "Biaya dan slippage merupakan asumsi pengguna; belum memperhitungkan pajak tambahan, biaya minimum broker atau margin.",
  "Stop loss bukan jaminan batas kerugian ketika terjadi gap, suspensi atau likuiditas rendah.",
  "Perhitungan ini hanya untuk BUY/long BEI dalam kelipatan satu lot 100 saham. Tidak ada transaksi nyata.",
] as const;
const cap=Number.MAX_SAFE_INTEGER;
const valid=(n:number)=>Number.isFinite(n)&&n>=0&&n<=cap;
const result=(status:IdxBuySizingResult["status"],reason:string):IdxBuySizingResult=>({
  status,reason,lotSize:100,lots:0,shares:0,
  modeledEntryCostPerShareIDR:null,modeledStopProceedsPerShareIDR:null,
  modeledPriceRiskPerShareIDR:null,modeledPriceRiskIDR:null,
  riskBudgetIDR:null,cashAllocationLimitIDR:null,
  estimatedCashRequiredIDR:null,theoreticalTarget1NetPerShareIDR:null,
  caveats:[...caveats],
});

export function calculateIdxBuySizing(x:IdxBuySizingInput):IdxBuySizingResult{
  if(!Object.values(x).every(valid)||
    x.equityIDR<=0||x.riskPercent<=0||x.riskPercent>5||
    x.maxAllocationPercent<=0||x.maxAllocationPercent>100||
    x.buyFeePercent>5||x.sellFeePercent>5||x.slippagePercent>5||
    x.entryIDR<=0||x.stopIDR<=0||x.takeProfit1IDR<=0||
    !(x.stopIDR<x.entryIDR&&x.entryIDR<x.takeProfit1IDR)){
    return result("INVALID",
      "Isi nominal modal, risiko 0–5%, alokasi 0–100%, asumsi biaya/slippage 0–5% dan level BUY–SL–TP valid.");
  }
  // Conservative 2-sided slippage estimate, not an observed bid/ask spread.
  const grossEntry=x.entryIDR*(1+x.slippagePercent/100)*(1+x.buyFeePercent/100);
  const netStop=x.stopIDR*(1-x.slippagePercent/100)*(1-x.sellFeePercent/100);
  const netTP1=x.takeProfit1IDR*(1-x.slippagePercent/100)*(1-x.sellFeePercent/100);
  const perShareLoss=grossEntry-netStop;
  const priceTargetProfit=netTP1-grossEntry;
  if(!Number.isFinite(priceTargetProfit)||priceTargetProfit<=0)
    return result("INVALID","Target TP1 tidak cukup untuk menutup fee dan slippage model.");
  const riskBudget=x.equityIDR*x.riskPercent/100;
  const cashLimit=x.equityIDR*x.maxAllocationPercent/100;
  if(![grossEntry,netStop,netTP1,perShareLoss,riskBudget,cashLimit].every(
    n=>Number.isFinite(n)&&n>0)){
    return result("INVALID","Nilai simulasi melebihi rentang angka yang aman.");
  }
  const lotRisk=perShareLoss*100;
  const lotCash=grossEntry*100;
  const lots=Math.min(
    Math.floor(riskBudget/lotRisk),
    Math.floor(cashLimit/lotCash),
    Math.floor(x.equityIDR/lotCash),
  );
  if(!Number.isSafeInteger(lots)||lots<0)
    return result("INVALID","Jumlah lot matematis tidak aman.");
  const xResult:IdxBuySizingResult={
    status:lots>=1?"VALID":"INSUFFICIENT_CAPITAL",
    reason:lots>=1
      ?"Perkiraan jumlah lot dengan asumsi biaya dan slippage yang dimasukkan; bukan sinyal eksekusi."
      :"Tidak cukup anggaran risiko, batas alokasi atau uang tunai untuk membeli satu lot pada asumsi harga ini.",
    lots,shares:lots*100,lotSize:100,
    modeledEntryCostPerShareIDR:grossEntry,
    modeledStopProceedsPerShareIDR:netStop,
    modeledPriceRiskPerShareIDR:perShareLoss,
    modeledPriceRiskIDR:lots*lotRisk,
    riskBudgetIDR:riskBudget,
    cashAllocationLimitIDR:cashLimit,
    estimatedCashRequiredIDR:lots*lotCash,
    theoreticalTarget1NetPerShareIDR:priceTargetProfit,
    caveats:[...caveats],
  };
  return xResult;
}
