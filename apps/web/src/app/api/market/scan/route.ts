import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchIdxDailyCandles } from "@/lib/eodhd-provider";
import { fetchStockFundamentals } from "@/lib/stock-fundamentals";
import { analyzeIdxEod } from "@/lib/automatic-stock-analysis";
import { inspectCandleQuality } from "@/lib/eod-chart-quality";
import { evaluateStockQuality } from "@/lib/stock-quality";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;

// An explicit starter universe, NOT a claim to screen all IDX equities.
const universe = [
  ["BBCA", "Bank Central Asia"], ["BBRI", "Bank Rakyat Indonesia"],
  ["BMRI", "Bank Mandiri"], ["TLKM", "Telkom Indonesia"],
  ["ASII", "Astra International"], ["ICBP", "Indofood CBP"],
  ["UNTR", "United Tractors"], ["PGAS", "Perusahaan Gas Negara"],
] as const;

type ScanRow = {
  symbol: string;
  name: string;
  close: number;
  lastTradingDate: string;
  score: number;
  decision: "WATCH_BUY" | "NO_BUY" | "INSUFFICIENT_DATA";
  trend: string;
  rsi14: number | null;
  estimatedTurnoverIdr: number | null;
  roePercent: number | null;
  peRatio: number | null;
  passed: number;
  total: number;
  reasons: string[];
};

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ ok: false, code: "AUTH_REQUIRED", message: "Silakan masuk dahulu." }, { status: 401, headers });
  }
  const results: ScanRow[] = [];
  const errors: string[] = [];
  for (let i = 0; i < universe.length; i += 4) {
    const batch = universe.slice(i, i + 4);
    const scanned = await Promise.all(batch.map(async ([symbol, name]) => {
      try {
        const [candles, fundamentals] = await Promise.all([
          fetchIdxDailyCandles(symbol),
          fetchStockFundamentals(symbol).catch(() => null),
        ]);
        const analysis = analyzeIdxEod(symbol, name, candles);
        const quality = evaluateStockQuality(analysis, fundamentals, inspectCandleQuality(candles));
        return {
          symbol, name, close: analysis.close,
          lastTradingDate: analysis.lastTradingDate,
          score: quality.score, decision: quality.decision,
          trend: analysis.trend, rsi14: analysis.rsi14,
          estimatedTurnoverIdr: quality.estimatedTurnoverIdr,
          roePercent: fundamentals?.roePercent ?? null,
          peRatio: fundamentals?.peRatio ?? null,
          passed: quality.checks.filter((check) => check.passed).length,
          total: quality.checks.length,
          reasons: quality.checks.filter((check) => !check.passed).slice(0, 3).map((check) => check.name),
        } satisfies ScanRow;
      } catch {
        return { symbol, name, failed: true } as const;
      }
    }));
    for (const item of scanned) {
      if ("failed" in item) errors.push(item.symbol);
      else results.push(item);
    }
  }
  results.sort((a, b) =>
    (a.decision === "WATCH_BUY" ? -1 : 0) - (b.decision === "WATCH_BUY" ? -1 : 0)
    || b.score - a.score,
  );
  return NextResponse.json({
    ok: true, asOf: new Date().toISOString(), universe: universe.map(([symbol]) => symbol),
    rows: results, shortlist: results.filter((x) => x.decision === "WATCH_BUY"),
    unavailable: errors, screenedCount: results.length,
    note: "Daftar terbatas 8 saham untuk riset, bukan seluruh BEI. Sinyal berdasarkan EOD, volume, tren dan fundamental; bukan streaming transaksi, orderbook atau broker flow.",
  }, { headers });
}
