/** Deterministic long-only IDX sizing for a user-provided hypothetical plan. */
export type RiskBudgetInput = {
  equityIDR: number;
  riskPercent: number;
  referenceEntryIDR: number;
  stopIDR: number;
  targetIDR: number;
};
export type RiskBudgetResult = {
  status: "VALID" | "INSUFFICIENT_CAPITAL" | "INVALID";
  reason: string;
  lotSize: 100;
  amountAtRiskIDR: number | null;
  riskPerShareIDR: number | null;
  rewardPerShareIDR: number | null;
  rewardRiskRatio: number | null;
  lots: number;
  shares: number;
  estimatedNotionalIDR: number | null;
  maximumPriceRiskIDR: number | null;
  caveats: string[];
};
const caveats = [
  "Entry hanyalah harga penutupan EOD sebagai contoh; bukan harga yang bisa dieksekusi.",
  "Stop/target diberikan pengguna, bukan hasil rekomendasi AI.",
  "Biaya, pajak, slippage, gap harga, likuiditas dan aturan tick BEI belum dimodelkan.",
  "Maksimum kerugian sebenarnya dapat melampaui risiko teoritis saat stop tidak tereksekusi.",
  "Saham IDX hanya LONG; SELL berarti keluar dari posisi, bukan membuka short.",
];

/** Fail-closed: no guessed stop, target, account size or available equity. */
export function calculateLongOnlyRiskBudget(input: RiskBudgetInput): RiskBudgetResult {
  const invalid = (reason: string): RiskBudgetResult => ({
    status: "INVALID", reason, lotSize: 100, amountAtRiskIDR: null,
    riskPerShareIDR: null, rewardPerShareIDR: null, rewardRiskRatio: null,
    lots: 0, shares: 0, estimatedNotionalIDR: null, maximumPriceRiskIDR: null,
    caveats,
  });
  const values = Object.values(input);
  if (values.length !== 5 || values.some(v => !Number.isFinite(v) || v <= 0)) {
    return invalid("Isi ekuitas, persentase risiko, referensi entry, stop dan target dengan angka positif.");
  }
  if (input.riskPercent > 5) return invalid("Batas kalkulator riset adalah maksimum 5% dari ekuitas; bukan rekomendasi risiko.");
  if (!(input.stopIDR < input.referenceEntryIDR && input.referenceEntryIDR < input.targetIDR)) {
    return invalid("Untuk simulasi LONG, harga stop harus lebih rendah dari entry dan target di atas entry.");
  }
  const riskPerShareIDR = input.referenceEntryIDR - input.stopIDR;
  const rewardPerShareIDR = input.targetIDR - input.referenceEntryIDR;
  const amountAtRiskIDR = input.equityIDR * input.riskPercent / 100;
  const shareCapByBudget = Math.floor(amountAtRiskIDR / riskPerShareIDR);
  const shareCapByCash = Math.floor(input.equityIDR / input.referenceEntryIDR);
  const lots = Math.min(Math.floor(shareCapByBudget / 100), Math.floor(shareCapByCash / 100));
  const shares = Math.max(0, lots) * 100;
  return {
    status: shares > 0 ? "VALID" : "INSUFFICIENT_CAPITAL",
    reason: shares > 0 ? "Simulasi numerik sebelum biaya; bukan perintah transaksi."
      : "Anggaran risiko atau ekuitas belum cukup untuk satu lot penuh pada harga referensi.",
    lotSize: 100,
    amountAtRiskIDR,
    riskPerShareIDR,
    rewardPerShareIDR,
    rewardRiskRatio: rewardPerShareIDR / riskPerShareIDR,
    lots: Math.max(0, lots), shares,
    estimatedNotionalIDR: shares * input.referenceEntryIDR,
    maximumPriceRiskIDR: shares * riskPerShareIDR,
    caveats,
  };
}
