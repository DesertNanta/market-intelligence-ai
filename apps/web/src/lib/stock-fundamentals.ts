/**
 * Optional EODHD company fundamentals. No valuation ratios are fabricated.
 * Missing coverage blocks a positive investment-screen result.
 */
export type StockFundamentals = {
  source: "EODHD_FUNDAMENTALS";
  updatedAt: string | null;
  recentQuarter: string | null;
  sector: string | null;
  isDelisted: boolean;
  peRatio: number | null;
  roePercent: number | null;
  profitMarginPercent: number | null;
  earningsPerShare: number | null;
  revenueGrowthYoYPercent: number | null;
  marketCapitalization: number | null;
};

const allowed = /^[A-Z0-9]{2,7}$/;

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "" || value === "None" || value === "NA") return null;
  const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function percentOrNull(value: unknown): number | null {
  const valueNum = numberOrNull(value);
  if (valueNum === null) return null;
  // EODHD margins / ROE normally return fractions; tolerate a percentage-form response.
  return Math.abs(valueNum) <= 1 ? valueNum * 100 : valueNum;
}

function recordOrEmpty(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function dateOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date ? date : null;
}

export function parseStockFundamentals(raw: unknown, ticker: string): StockFundamentals {
  const root = recordOrEmpty(raw);
  const general = recordOrEmpty(root.General);
  const highlights = recordOrEmpty(root.Highlights);
  const valuation = recordOrEmpty(root.Valuation);
  const providerCode = String(general.Code ?? "").toUpperCase();
  if (providerCode && providerCode !== ticker.toUpperCase()) {
    throw new Error("Ticker fundamentals tidak sama dengan ticker permintaan.");
  }
  // Empty or error payload means fundamentals unavailable.
  if (!Object.keys(highlights).length) throw new Error("Fundamentals saham tidak tersedia.");
  return {
    source: "EODHD_FUNDAMENTALS",
    updatedAt: dateOrNull(general.UpdatedAt),
    recentQuarter: dateOrNull(highlights.MostRecentQuarter),
    sector: typeof general.Sector === "string" ? general.Sector.slice(0, 80) : null,
    isDelisted: general.IsDelisted === true || general.IsDelisted === 1,
    peRatio: numberOrNull(highlights.PERatio) ?? numberOrNull(valuation.TrailingPE),
    roePercent: percentOrNull(highlights.ReturnOnEquityTTM),
    profitMarginPercent: percentOrNull(highlights.ProfitMargin),
    earningsPerShare: numberOrNull(highlights.EarningsShare),
    revenueGrowthYoYPercent: percentOrNull(highlights.QuarterlyRevenueGrowthYOY),
    marketCapitalization: numberOrNull(highlights.MarketCapitalization),
  };
}

export async function fetchStockFundamentals(ticker: string, token: string | undefined = process.env.EODHD_API_TOKEN, fetcher: typeof fetch = fetch): Promise<StockFundamentals> {
  const symbol = ticker.toUpperCase().replace(/\.JK$/, "");
  if (!allowed.test(symbol)) throw new Error("Kode saham BEI tidak valid.");
  if (!token || !token.trim() || token === "demo") throw new Error("EODHD_API_TOKEN belum dikonfigurasi.");
  const url = new URL(`/api/v1.1/fundamentals/${symbol}.JK`, "https://eodhd.com");
  url.searchParams.set("api_token", token.trim());
  url.searchParams.set("fmt", "json");
  url.searchParams.set("filter", "General,Highlights,Valuation");
  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      signal: AbortSignal.timeout(8500), redirect: "error",
      headers: { Accept: "application/json" }, next: { revalidate: 3600 },
    });
  } catch {
    throw new Error("Layanan fundamental tidak dapat dijangkau.");
  }
  if (!response.ok) throw new Error("Akses fundamental belum tersedia pada paket EODHD.");
  if (!(response.headers.get("content-type") ?? "").toLowerCase().includes("json")) {
    throw new Error("Format fundamental bukan JSON.");
  }
  let raw: unknown;
  try {
    const body = await response.text();
    if (body.length > 2_000_000) throw new Error("oversize");
    raw = JSON.parse(body) as unknown;
  } catch {
    throw new Error("Fundamental tidak dapat dibaca.");
  }
  return parseStockFundamentals(raw, symbol);
}
