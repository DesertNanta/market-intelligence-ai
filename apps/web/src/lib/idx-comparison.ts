/**
 * Strict, client-side bounded IDX ticker normalization for on-demand comparison.
 * No hidden name search, no broad 800-stock crawl, no automatic data refresh.
 */
export function parseIdxComparisonSymbols(input: string): string[] {
  if (input.length > 200) {
    throw new Error("Daftar terlalu panjang; maksimal lima kode saham BEI.");
  }
  const parts = input.split(/[,;\s]+/).map(part => part.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 5) {
    throw new Error("Masukkan 2–5 kode saham BEI, dipisahkan koma atau spasi.");
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of parts) {
    const code = raw.replace(/\.JK$/i, "").toUpperCase();
    // Match the currently supported 4-letter EODHD JK ticker contract.
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      throw new Error("Kode " + raw.slice(0, 20) + " tidak valid. Gunakan ticker 4 karakter, misalnya BBCA.");
    }
    if (seen.has(code)) throw new Error("Ticker " + code + " berulang; hapus duplikat.");
    result.push(code);
    seen.add(code);
  }
  return result;
}
