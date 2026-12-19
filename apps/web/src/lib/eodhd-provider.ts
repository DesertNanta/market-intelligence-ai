/**
 * Narrow, server-only EODHD adapter for IDX daily candles.
 * This file intentionally has no dynamic URL host or arbitrary remote ticker.
 * An EODHD_API_TOKEN is required; no demo / scraped data fallback.
 * These functions must only be invoked from authenticated server routes.
 */
import type { Candle } from "./market-csv";

export type StockCandidate = {
  symbol: string;
  name: string;
  exchange: "JK";
  currency: "IDR";
};

export type MarketErrorCode =
  | "INVALID_QUERY"
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_QUOTA"
  | "SYMBOL_NOT_FOUND"
  | "DATA_UNUSABLE"
  | "AMBIGUOUS_NAME";

export class MarketDataError extends Error {
  readonly code: MarketErrorCode;
  readonly status: number;

  constructor(code: MarketErrorCode, message: string, status: number) {
    super(message);
    this.name = "MarketDataError";
    this.code = code;
    this.status = status;
  }
}

type Fetcher = typeof fetch;
type EodRow = Record<string, unknown>;

function validTicker(ticker: string): boolean {
  return /^[A-Z0-9]{2,7}$/.test(ticker);
}

export function parseIdxQuery(input: string): { kind: "TICKER" | "NAME"; term: string } {
  const normalized = input.trim()
    .replace(/\s+/g, " ")
    .replace(/[?!]+$/, "")
    .replace(/^(tolong\s+)?(analisis|analisa|cek|lihat|bagaimana|tampilkan)\s+(harga\s+)?(saham\s+|emiten\s+)?/i, "")
    .replace(/^(saham|emiten)\s+/i, "")
    .replace(/\s+(hari ini|sekarang)$/i, "")
    .trim();
  if (/^[A-Za-z0-9]{4}$/.test(normalized) || /^(?=.*[0-9])[A-Z0-9]{2,7}$/.test(normalized)) {
    return { kind: "TICKER", term: normalized.toUpperCase() };
  }
  if (/^[A-Za-z0-9]{2,7}\.JK$/i.test(normalized)) {
    return { kind: "TICKER", term: normalized.slice(0, -3).toUpperCase() };
  }
  if (!/^[a-zA-Z0-9 .,&'()-]{3,70}$/.test(normalized)) {
    throw new MarketDataError(
      "INVALID_QUERY", "Masukkan kode BEI (contoh: BBCA) atau nama perusahaan (3–70 karakter).", 400,
    );
  }
  return { kind: "NAME", term: normalized };
}

function ensureToken(token: string | undefined): string {
  if (!token || !token.trim() || token === "demo") {
    throw new MarketDataError(
      "PROVIDER_NOT_CONFIGURED",
      "Sumber data otomatis belum diaktifkan. Admin perlu mengatur EODHD_API_TOKEN pada Vercel.",
      503,
    );
  }
  return token.trim();
}

async function providerJson(
  url: URL,
  fetcher: Fetcher,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
      headers: { Accept: "application/json" },
      next: { revalidate: 900 },
    });
  } catch {
    throw new MarketDataError(
      "PROVIDER_UNAVAILABLE", "Koneksi penyedia data sedang tidak tersedia. Coba kembali.", 503,
    );
  }
  if (response.status === 429) {
    throw new MarketDataError("PROVIDER_QUOTA", "Kuota penyedia data sudah tercapai.", 429);
  }
  if ([401, 402, 403].includes(response.status)) {
    throw new MarketDataError(
      "PROVIDER_UNAVAILABLE",
      "Kunci atau paket penyedia data belum mengizinkan akses saham BEI.",
      503,
    );
  }
  if (response.status === 404) {
    throw new MarketDataError("SYMBOL_NOT_FOUND", "Saham tidak ditemukan pada penyedia data.", 404);
  }
  if (!response.ok) {
    throw new MarketDataError("PROVIDER_UNAVAILABLE", "Penyedia data gagal merespons.", 503);
  }
  const type = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!type.includes("json")) {
    throw new MarketDataError("DATA_UNUSABLE", "Format respons penyedia data tidak sesuai.", 502);
  }
  const size = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(size) && size > 3_000_000) {
    throw new MarketDataError("DATA_UNUSABLE", "Respons penyedia data terlalu besar.", 502);
  }
  try {
    const raw = await response.text();
    if (raw.length > 3_000_000) {
      throw new Error("oversized");
    }
    const payload: unknown = JSON.parse(raw);
    if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
      const error = payload as Record<string, unknown>;
      if (error.code === 429) {
        throw new MarketDataError("PROVIDER_QUOTA", "Kuota penyedia data sudah tercapai.", 429);
      }
      throw new MarketDataError(
        "PROVIDER_UNAVAILABLE",
        "Penyedia data tidak dapat memproses permintaan dengan paket API saat ini.",
        503,
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof MarketDataError) throw error;
    throw new MarketDataError(
      "DATA_UNUSABLE", "Respons harga tidak dapat divalidasi.", 502,
    );
  }
}

function baseUrl(path: string, token: string): URL {
  // Hard-coded vetted API origin and explicitly accepted internal path only.
  const url = new URL(path, "https://eodhd.com");
  url.searchParams.set("api_token", token);
  url.searchParams.set("fmt", "json");
  return url;
}

export function normalizeIdxSearchPayload(payload: unknown): StockCandidate[] {
  if (!Array.isArray(payload)) {
    throw new MarketDataError("DATA_UNUSABLE", "Daftar saham dari penyedia tidak valid.", 502);
  }
  const dedup = new Set<string>();
  const out: StockCandidate[] = [];
  for (const item of payload.slice(0, 30)) {
    if (typeof item !== "object" || item === null) continue;
    const row = item as EodRow;
    const exchange = String(row.Exchange ?? "").toUpperCase();
    const code = String(row.Code ?? "").toUpperCase().replace(/\.JK$/, "");
    const name = String(row.Name ?? "").trim();
    const type = String(row.Type ?? "").toLowerCase();
    if (
      exchange !== "JK" || !validTicker(code) || !name || name.length > 150
      || !["IDR", ""].includes(String(row.Currency ?? "").toUpperCase())
      || (type && !type.includes("stock"))
      || dedup.has(code)
    ) continue;
    dedup.add(code);
    out.push({ symbol: code, name, exchange: "JK", currency: "IDR" });
    if (out.length >= 8) break;
  }
  return out;
}

export async function searchIdxStocks(
  name: string,
  token: string | undefined = process.env.EODHD_API_TOKEN,
  fetcher: Fetcher = fetch,
): Promise<StockCandidate[]> {
  const key = ensureToken(token);
  const parsed = parseIdxQuery(name);
  if (parsed.term.length > 70) {
    throw new MarketDataError("INVALID_QUERY", "Nama terlalu panjang.", 400);
  }
  const url = baseUrl(`/api/search/${encodeURIComponent(parsed.term)}`, key);
  url.searchParams.set("exchange", "JK");
  url.searchParams.set("type", "stock");
  url.searchParams.set("limit", "8");
  const payload = await providerJson(url, fetcher);
  return normalizeIdxSearchPayload(payload);
}

function requiredPrice(value: unknown, field: string): number {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) {
    throw new MarketDataError("DATA_UNUSABLE", "Harga " + field + " tidak valid.", 502);
  }
  return n;
}

function parseDailyDate(date: unknown): { time: string; epoch: number } {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new MarketDataError("DATA_UNUSABLE", "Tanggal EOD tidak valid.", 502);
  }
  const epoch = Date.parse(date + "T00:00:00.000Z");
  if (!Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0, 10) !== date) {
    throw new MarketDataError("DATA_UNUSABLE", "Tanggal kalender EOD tidak valid.", 502);
  }
  return { time: new Date(epoch).toISOString(), epoch };
}

export function normalizeEodhdDailyPayload(payload: unknown): Candle[] {
  if (!Array.isArray(payload) || !payload.length || payload.length > 2000) {
    throw new MarketDataError("DATA_UNUSABLE", "Riwayat harian tidak ada atau melebihi batas.", 502);
  }
  const seen = new Set<number>();
  const candles: Candle[] = payload.map((data) => {
    if (typeof data !== "object" || data === null) {
      throw new MarketDataError("DATA_UNUSABLE", "Baris harga tidak valid.", 502);
    }
    const row = data as EodRow;
    const { time, epoch } = parseDailyDate(row.date);
    if (seen.has(epoch)) {
      throw new MarketDataError("DATA_UNUSABLE", "Duplikasi tanggal dari penyedia data.", 502);
    }
    seen.add(epoch);
    const open = requiredPrice(row.open, "open");
    const high = requiredPrice(row.high, "high");
    const low = requiredPrice(row.low, "low");
    const close = requiredPrice(row.close, "close");
    if (high < Math.max(open, low, close) || low > Math.min(open, high, close)) {
      throw new MarketDataError("DATA_UNUSABLE", "Data OHLC penyedia tidak konsisten.", 502);
    }
    let volume: number | null = null;
    if (row.volume !== null && row.volume !== undefined && row.volume !== "") {
      const v = typeof row.volume === "string" ? Number(row.volume) : row.volume;
      if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) {
        throw new MarketDataError("DATA_UNUSABLE", "Volume penyedia tidak valid.", 502);
      }
      volume = v;
    }
    return { time, epoch, open, high, low, close, volume };
  });
  return candles.sort((a, b) => a.epoch - b.epoch);
}

export async function fetchIdxDailyCandles(
  ticker: string,
  token: string | undefined = process.env.EODHD_API_TOKEN,
  fetcher: Fetcher = fetch,
  today: Date = new Date(),
): Promise<Candle[]> {
  const symbol = ticker.trim().toUpperCase().replace(/\.JK$/, "");
  if (!validTicker(symbol)) {
    throw new MarketDataError("INVALID_QUERY", "Kode saham BEI tidak valid.", 400);
  }
  const key = ensureToken(token);
  const from = new Date(today.valueOf() - 750 * 86400000).toISOString().slice(0, 10);
  const to = today.toISOString().slice(0, 10);
  const url = baseUrl(`/api/eod/${symbol}.JK`, key);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  url.searchParams.set("period", "d");
  url.searchParams.set("order", "a");
  const candles = normalizeEodhdDailyPayload(await providerJson(url, fetcher));
  if (candles.some((candle) => candle.epoch > Date.parse(to + "T00:00:00Z"))) {
    throw new MarketDataError("DATA_UNUSABLE", "Penyedia mengirim data dengan tanggal di masa depan.", 502);
  }
  return candles;
}


/**
 * Fixed-symbol XAUUSD OTC spot reference, NOT gold futures or PAXG crypto.
 * EODHD's documented XAUUSD.FOREX daily history may require an additional
 * provider entitlement. Forex volume is intentionally discarded: there is
 * no single consolidated spot-gold traded-share volume.
 */
export async function fetchXauusdDailyCandles(
  token: string | undefined = process.env.EODHD_API_TOKEN,
  fetcher: Fetcher = fetch,
  today: Date = new Date(),
): Promise<Candle[]> {
  const key = ensureToken(token);
  const from = new Date(today.valueOf() - 750 * 86_400_000).toISOString().slice(0, 10);
  const to = today.toISOString().slice(0, 10);
  const url = baseUrl("/api/eod/XAUUSD.FOREX", key);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  url.searchParams.set("period", "d");
  url.searchParams.set("order", "a");
  const raw = await providerJson(url, fetcher);
  if (!Array.isArray(raw)) {
    throw new MarketDataError("DATA_UNUSABLE", "Riwayat emas tidak tersedia atau tidak berbentuk candle.", 502);
  }
  // Do NOT interpret or validate the provider's OTC FX volume as share volume.
  const withoutVolume = raw.map(item =>
    typeof item === "object" && item !== null ? { ...item, volume: null } : item);
  const candles = normalizeEodhdDailyPayload(withoutVolume);
  if (candles.some(candle => candle.epoch > Date.parse(to + "T00:00:00.000Z"))) {
    throw new MarketDataError("DATA_UNUSABLE", "Penyedia mengirim tanggal emas di masa depan.", 502);
  }
  return candles;
}
