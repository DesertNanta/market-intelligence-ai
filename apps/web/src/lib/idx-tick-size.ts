/**
 * IDX Regular/Cash Market tick fractions, Regulation II-A
 * Kep-00158/BEI/10-2026 (effective 20 Oct 2026).
 * The tick group is selected from the PREVIOUS EOD CLOSE and applies
 * for the next exchange day, even if price crosses the group boundary
 * intraday. This module does NOT calculate ARA/ARB/maximum movement,
 * special-board exceptions, or validate actual broker order acceptance.
 * Source: https://www.idx.co.id/id/produk-layanan/jam-dan-mekanisme-perdagangan
 */
export type IdxTickPolicy = {
  referenceCloseIDR:number;
  tickSizeIDR:1|2|5|10|25;
  basis:"PREVIOUS_CLOSE_NEXT_SESSION_FIXED";
  regime:"IDX_REG_II_A_KEP_00158_2026";
};

export function idxTickPolicy(referenceCloseIDR:number):IdxTickPolicy {
  if(!Number.isFinite(referenceCloseIDR)||referenceCloseIDR<1) {
    throw new Error("Referensi harga BEI wajib minimal Rp1 dan finite.");
  }
  const tickSizeIDR:IdxTickPolicy["tickSizeIDR"]=referenceCloseIDR<200?1:
    referenceCloseIDR<500?2:referenceCloseIDR<2000?5:
    referenceCloseIDR<5000?10:25;
  return {
    referenceCloseIDR,tickSizeIDR,
    basis:"PREVIOUS_CLOSE_NEXT_SESSION_FIXED",
    regime:"IDX_REG_II_A_KEP_00158_2026",
  };
}

export function alignIdxPrice(
  rawIDR:number,
  tickSizeIDR:IdxTickPolicy["tickSizeIDR"],
  direction:"UP"|"DOWN",
):number {
  if(!Number.isFinite(rawIDR)||rawIDR<0)throw new Error("Harga indikatif tidak valid.");
  if(![1,2,5,10,25].includes(tickSizeIDR))throw new Error("Fraksi harga tidak valid.");
  const units=Math.round(rawIDR/tickSizeIDR*1e9)/1e9;
  return (direction==="UP"?Math.ceil(units):Math.floor(units))*tickSizeIDR;
}
