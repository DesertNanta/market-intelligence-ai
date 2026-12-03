/**
 * Server-only EODHD Gold adapter. Prices are INDICATIVE, never broker bid/ask.
 * REST quote is delayed (~1 minute) and intraday candles may arrive later.
 * The UI must veto trading suggestions if either feed is stale.
 */
import type { Candle } from "./market-csv";

export type GoldQuote = {
  symbol: "XAUUSD.FOREX";
  price: number;
  sourceTime: string;
  retrievedAt: string;
  ageSeconds: number;
  source: "EODHD_DELAYED_FOREX";
};

export class GoldFeedError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 503) {
    super(message);
    this.name = "GoldFeedError";
    this.code = code;
    this.status = status;
  }
}

const apiOrigin = "https://eodhd.com";
const goldSymbol = "XAUUSD.FOREX";

function getToken(): string {
  const key = process.env.EODHD_API_TOKEN;
  if (!key || !key.trim() || key === "demo") {
    throw new GoldFeedError("PROVIDER_NOT_CONFIGURED", "EODHD_API_TOKEN belum aktif di server.");
  }
  return key.trim();
}

async function getJson(path: string, token: string, params: Record<string, string>): Promise<unknown> {
  const url = new URL(path, apiOrigin);
  url.searchParams.set("api_token", token);
  url.searchParams.set("fmt", "json");
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      cache: "no-store", signal: AbortSignal.timeout(8500),
      redirect: "error", headers: { Accept: "application/json" },
    });
  } catch {
    throw new GoldFeedError("NETWORK_ERROR", "Sumber quote/candle XAUUSD belum dapat dijangkau.");
  }
  if (response.status === 429) throw new GoldFeedError("QUOTA", "Kuota EODHD telah tercapai.", 429);
  if ([401, 402, 403].includes(response.status)) {
    throw new GoldFeedError("PLAN_REQUIRED", "Paket EODHD tidak mengizinkan quote atau intraday XAUUSD.");
  }
  if (!response.ok) throw new GoldFeedError("PROVIDER_ERROR", "EODHD tidak dapat menyediakan data XAUUSD.");
  if (!(response.headers.get("content-type") ?? "").toLowerCase().includes("json")) {
    throw new GoldFeedError("INVALID_DATA", "Respons sumber XAUUSD bukan JSON.");
  }
  try {
    const body = await response.text();
    if (body.length > 1_000_000) throw new Error("oversize");
    return JSON.parse(body) as unknown;
  } catch {
    throw new GoldFeedError("INVALID_DATA", "Isi respons XAUUSD tidak valid.");
  }
}

function positive(value: unknown): number {
  const num = typeof value === "string" && value.trim() ? Number(value) : value;
  if (typeof num !== "number" || !Number.isFinite(num) || num <= 0) {
    throw new GoldFeedError("INVALID_DATA", "Harga XAUUSD yang diterima tidak valid.");
  }
  return num;
}

export function parseGoldQuote(raw: unknown, now: Date = new Date()): GoldQuote {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new GoldFeedError("INVALID_DATA", "Quote XAUUSD tidak tersedia.");
  }
  const row = raw as Record<string, unknown>;
  if (String(row.code).toUpperCase() !== goldSymbol) {
    throw new GoldFeedError("INVALID_DATA", "Identitas simbol quote berbeda dari XAUUSD.FOREX.");
  }
  const timestamp = Number(row.timestamp);
  if (!Number.isSafeInteger(timestamp) || timestamp < 1_500_000_000) {
    throw new GoldFeedError("INVALID_DATA", "Quote XAUUSD tidak mencantumkan waktu valid.");
  }
  const ageSeconds = Math.floor(now.getTime() / 1000) - timestamp;
  if (ageSeconds < -90) {
    throw new GoldFeedError("INVALID_DATA", "Waktu quote XAUUSD berada di masa depan.");
  }
  return {
    symbol: goldSymbol, price: positive(row.close),
    sourceTime: new Date(timestamp * 1000).toISOString(),
    retrievedAt: now.toISOString(), ageSeconds, source: "EODHD_DELAYED_FOREX",
  };
}

export function parseGoldIntraday(raw: unknown, now: Date = new Date()): Candle[] {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 3000) {
    throw new GoldFeedError("INVALID_DATA", "Candle intraday XAUUSD tidak cukup atau tidak valid.");
  }
  const seen = new Set<number>();
  const rows = raw.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new GoldFeedError("INVALID_DATA", "Baris candle XAUUSD tidak valid.");
    }
    const row = item as Record<string, unknown>;
    const timestamp = Number(row.timestamp);
    if (!Number.isSafeInteger(timestamp) || timestamp < 1_500_000_000 || timestamp * 1000 > now.getTime() + 90_000) {
      throw new GoldFeedError("INVALID_DATA", "Timestamp candle XAUUSD tidak valid.");
    }
    const epoch = timestamp * 1000;
    if (seen.has(epoch)) throw new GoldFeedError("INVALID_DATA", "Candle XAUUSD duplikat.");
    seen.add(epoch);
    const open = positive(row.open), high = positive(row.high), low = positive(row.low), close = positive(row.close);
    if (high < Math.max(open, close, low) || low > Math.min(open, close, high)) {
      throw new GoldFeedError("INVALID_DATA", "OHLC XAUUSD tidak konsisten.");
    }
    return { time: new Date(epoch).toISOString(), epoch, open, high, low, close, volume: null } satisfies Candle;
  });
  return rows.sort((a, b) => a.epoch - b.epoch).slice(-350);
}

export async function fetchGoldMarket(now: Date = new Date()): Promise<{
  quote: GoldQuote;
  candles: Candle[];
  warnings: string[];
}> {
  const token = getToken();
  const to = Math.floor(now.getTime() / 1000);
  const from = to - 3 * 86400;
  const [quoteResult, intradayResult] = await Promise.allSettled([
    getJson(`/api/real-time/${goldSymbol}`, token, {}),
    getJson(`/api/intraday/${goldSymbol}`, token, {
      interval: "5m", from: String(from), to: String(to),
    }),
  ]);
  if (quoteResult.status === "rejected") throw quoteResult.reason;
  const quote = parseGoldQuote(quoteResult.value, now);
  if (intradayResult.status === "rejected") {
    return {
      quote, candles: [],
      warnings: ["Candle intraday tidak tersedia. Sinyal transaksi dinonaktifkan sampai data teknikal valid."],
    };
  }
  try {
    return { quote, candles: parseGoldIntraday(intradayResult.value, now), warnings: [] };
  } catch {
    return {
      quote, candles: [],
      warnings: ["Candle intraday gagal validasi. Sinyal transaksi dinonaktifkan."],
    };
  }
}
