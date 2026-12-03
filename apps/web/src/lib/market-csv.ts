/**
 * Deterministic analysis of user-supplied OHLCV files.
 * No remote pricing services, fabricated quotes, or trade recommendations.
 */
export type Candle = {
  time: string;
  epoch: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

export type Indicators = {
  sma20: number | null;
  ema20: number | null;
  ema50: number | null;
  rsi14: number | null;
  atr14: number | null;
  lastChangePct: number | null;
};

const maxRows = 10000;
const numeric = (v: string): number => {
  if (!v.trim()) throw new Error("Kolom harga wajib memiliki angka.");
  const normalized = v.trim().replace(/^(\+?)([0-9]+),([0-9]+)$/, "$1$2.$3");
  const n = Number(normalized);
  if (!Number.isFinite(n)) throw new Error("Ditemukan nilai numerik yang tidak valid.");
  return n;
};

function fields(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = !quoted;
    } else if (ch === delimiter && !quoted) {
      result.push(cell.trim());
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error("Tanda kutip CSV tidak berpasangan.");
  result.push(cell.trim());
  return result;
}

function parseTimestamp(value: string): number {
  const t = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(t)) {
    throw new Error("Format tanggal harus YYYY-MM-DD atau ISO 8601 dengan zona waktu.");
  }
  const dt = Date.parse(t);
  if (!Number.isFinite(dt)) throw new Error("Tanggal candle tidak valid.");
  // Avoid silent JS rollover on impossible calendar dates.
  if (t.length === 10 && new Date(dt).toISOString().slice(0, 10) !== t) {
    throw new Error("Tanggal kalender candle tidak valid.");
  }
  return dt;
}

export function parseMarketCsv(text: string): Candle[] {
  if (!text || text.length > 3_000_000) throw new Error("CSV kosong atau melebihi 3 MB.");
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((x) => x.trim().length);
  if (lines.length < 3) throw new Error("File perlu header dan minimal dua baris candle.");
  if (lines.length - 1 > maxRows) throw new Error("Batas 10.000 baris candle per file.");
  const header = lines[0];
  const delimiter = ["\t", ";", ","].map((d) => ({ d, hits: header.split(d).length - 1 })).sort((a, b) => b.hits - a.hits)[0].d;
  const names = fields(header, delimiter).map((v) => v.replace(/\s+/g, "").toLowerCase());
  const get = (possible: string[]) => names.findIndex((n) => possible.includes(n));
  const cols = {
    date: get(["date", "datetime", "timestamp", "time"]),
    open: get(["open"]), high: get(["high"]), low: get(["low"]), close: get(["close"]),
    volume: get(["volume", "tickvolume", "tick_volume"]),
  };
  if (Object.entries(cols).some(([name, idx]) => name !== "volume" && idx < 0)) {
    throw new Error("Header wajib memuat Date, Open, High, Low, Close. Volume opsional.");
  }
  const seen = new Set<number>();
  const data = lines.slice(1).map((line, index) => {
    const row = fields(line, delimiter);
    try {
      const epoch = parseTimestamp(row[cols.date] ?? "");
      if (seen.has(epoch)) throw new Error("Waktu candle duplikat.");
      seen.add(epoch);
      const open = numeric(row[cols.open] ?? "");
      const high = numeric(row[cols.high] ?? "");
      const low = numeric(row[cols.low] ?? "");
      const close = numeric(row[cols.close] ?? "");
      const v = cols.volume < 0 || !row[cols.volume]?.trim() ? null : numeric(row[cols.volume]);
      if ([open, high, low, close].some((x) => x <= 0)) throw new Error("Harga harus lebih besar dari nol.");
      if (high < Math.max(open, close, low) || low > Math.min(open, close, high)) {
        throw new Error("OHLC tidak konsisten: High / Low tidak mencakup Open dan Close.");
      }
      if (v !== null && v < 0) throw new Error("Volume negatif.");
      return {
        time: new Date(epoch).toISOString(),
        epoch, open, high, low, close, volume: v,
      } satisfies Candle;
    } catch (cause) {
      const why = cause instanceof Error ? cause.message : "Data tidak valid.";
      throw new Error("Baris " + (index + 2) + ": " + why);
    }
  });
  return data.sort((a, b) => a.epoch - b.epoch);
}

function emaOf(values: number[], period: number): number | null {
  if (values.length < period) return null;
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const multiplier = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) ema = values[i] * multiplier + ema * (1 - multiplier);
  return ema;
}

function rsiOf(closes: number[], period = 14): number | null {
  if (closes.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = closes[i] - closes[i - 1];
    gains += Math.max(delta, 0);
    losses += Math.max(-delta, 0);
  }
  gains /= period;
  losses /= period;
  for (let i = period + 1; i < closes.length; i += 1) {
    const delta = closes[i] - closes[i - 1];
    gains = (gains * (period - 1) + Math.max(delta, 0)) / period;
    losses = (losses * (period - 1) + Math.max(-delta, 0)) / period;
  }
  if (gains === 0 && losses === 0) return 50;
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

function atrOf(rows: Candle[], period = 14): number | null {
  if (rows.length < period + 1) return null;
  const tr = rows.map((row, i) => i === 0 ? row.high - row.low : Math.max(
    row.high - row.low,
    Math.abs(row.high - rows[i - 1].close),
    Math.abs(row.low - rows[i - 1].close),
  ));
  let atr = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  for (let i = period + 1; i < tr.length; i += 1) atr = (atr * (period - 1) + tr[i]) / period;
  return atr;
}

export function calculateIndicators(rows: Candle[]): Indicators {
  const closes = rows.map((r) => r.close);
  const last = closes.at(-1);
  const prev = closes.at(-2);
  return {
    sma20: closes.length >= 20 ? closes.slice(-20).reduce((a, b) => a + b, 0) / 20 : null,
    ema20: emaOf(closes, 20),
    ema50: emaOf(closes, 50),
    rsi14: rsiOf(closes),
    atr14: atrOf(rows),
    lastChangePct: last !== undefined && prev ? (last / prev - 1) * 100 : null,
  };
}
