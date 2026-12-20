import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  fetchIdxDailyCandles, MarketDataError, parseIdxQuery,
  searchIdxStocks, type StockCandidate,
} from "@/lib/eodhd-provider";
import { analyzeIdxEod } from "@/lib/automatic-stock-analysis";
import { aggregateCalendarWeeks, inspectCandleQuality, toChartBars } from "@/lib/eod-chart-quality";
import { inspectEodSessionCoverage } from "@/lib/eod-session-coverage";
import { analyzeSmcStructure } from "@/lib/smc-research";
import { evaluateResearchConfluence } from "@/lib/research-confluence";
import { generateConditionalEodPlan } from "@/lib/conditional-trade-plan";
import { auditConditionalPlanHistory } from "@/lib/signal-outcome-audit";
import { inspectRecentSignalQuality } from "@/lib/recent-signal-quality";
import { buildIdxDecisionBrief } from "@/lib/idx-decision-brief";
import {analyzeIdxSupportPullback} from "@/lib/idx-support-pullback";
import {analyzeIdxSwingDecision} from "@/lib/idx-swing-decision";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers });
}

function nameWithoutCompanySuffix(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(pt|tbk|persero|terbuka|the)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim().replace(/\s+/g, " ");
}

function identifyStock(query: string, results: StockCandidate[]): StockCandidate | null {
  if (results.length === 1) return results[0];
  const normalized = nameWithoutCompanySuffix(query);
  const exact = results.filter((row) =>
    nameWithoutCompanySuffix(row.name) === normalized
    || row.symbol.toLowerCase() === normalized,
  );
  return exact.length === 1 ? exact[0] : null;
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return json({ ok: false, code: "AUTH_REQUIRED", message: "Silakan masuk ke akun dahulu." }, 401);
  }

  try {
    const query = req.nextUrl.searchParams.get("q") ?? "";
    const parsed = parseIdxQuery(query);
    let symbol = parsed.term;
    let displayName = parsed.term;

    if (parsed.kind === "NAME") {
      const candidates = await searchIdxStocks(parsed.term);
      if (candidates.length === 0) {
        return json({
          ok: false, code: "SYMBOL_NOT_FOUND",
          message: "Nama saham tidak ditemukan di daftar BEI milik penyedia data.",
        }, 404);
      }
      const result = identifyStock(parsed.term, candidates);
      if (!result) {
        return json({
          ok: false,
          code: "AMBIGUOUS_NAME",
          message: "Ada beberapa saham yang cocok. Pilih kode yang dimaksud agar tidak salah emiten.",
          candidates,
        }, 409);
      }
      symbol = result.symbol;
      displayName = result.name;
    }

    // Prices are retrieved only from EODHD on the server after authentication.
    const candles = await fetchIdxDailyCandles(symbol);
    const report = analyzeIdxEod(symbol, displayName, candles);
    const quality = inspectCandleQuality(candles);
    const signalQuality = inspectRecentSignalQuality(candles, quality);
    const sessionCoverage = inspectEodSessionCoverage(candles);
    const structure = analyzeSmcStructure(candles, 2);
    const confluence = evaluateResearchConfluence(report, structure, quality, sessionCoverage);
    const tradePlan = generateConditionalEodPlan("IDX", symbol, candles, signalQuality.recent);
    const pullbackPlan = analyzeIdxSupportPullback(symbol,candles,report,signalQuality);
    const swingDecision = analyzeIdxSwingDecision(candles,report,pullbackPlan,signalQuality);
    const decisionBrief = buildIdxDecisionBrief(report,tradePlan,signalQuality,pullbackPlan,swingDecision);
    const signalAudit = auditConditionalPlanHistory("IDX", symbol, candles);
    const weekly = aggregateCalendarWeeks(candles);
    return json({
      ok: true,
      report,
      dailyBars: toChartBars(candles, 85),
      backtestBars: toChartBars(candles, 500), // Same provider response; read-only offline research.
      weeklyBars: weekly.slice(-52),
      quality,
      signalQuality,
      sessionCoverage,
      structure,
      confluence,
      tradePlan,
      decisionBrief,
      pullbackPlan,
      swingDecision,
      signalAudit,
    });
  } catch (e) {
    if (e instanceof MarketDataError) {
      return json({ ok: false, code: e.code, message: e.message }, e.status);
    }
    // Errors never disclose provider token, URLs, raw response or user context.
    return json({
      ok: false, code: "ANALYSIS_UNAVAILABLE",
      message: "Analisis tidak dapat diselesaikan dari sumber data saat ini.",
    }, 502);
  }
}
