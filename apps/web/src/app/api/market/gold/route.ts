import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchXauusdDailyCandles, MarketDataError } from "@/lib/eodhd-provider";
import { analyzeGoldEod } from "@/lib/gold-eod-analysis";
import { aggregateCalendarWeeks, inspectCandleQuality, toChartBars } from "@/lib/eod-chart-quality";
import { analyzeSmcStructure } from "@/lib/smc-research";
import { inspectEodSessionCoverage } from "@/lib/eod-session-coverage";
import { generateConditionalEodPlan } from "@/lib/conditional-trade-plan";
import { auditConditionalPlanHistory } from "@/lib/signal-outcome-audit";
import { inspectRecentSignalQuality } from "@/lib/recent-signal-quality";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return json({ ok: false, code: "AUTH_REQUIRED", message: "Silakan masuk ke akun dahulu." }, 401);
  }
  try {
    // Single fixed symbol. No user-supplied provider URLs or trading actions.
    const bars = await fetchXauusdDailyCandles();
    const quality = inspectCandleQuality(bars);
    const signalQuality = inspectRecentSignalQuality(bars, quality);
    const tradePlan = generateConditionalEodPlan("XAUUSD", "XAUUSD", bars, signalQuality.recent);
    const signalAudit = auditConditionalPlanHistory("XAUUSD", "XAUUSD", bars);
    return json({
      ok: true,
      report: analyzeGoldEod(bars),
      dailyBars: toChartBars(bars, 85),
      weeklyBars: aggregateCalendarWeeks(bars).slice(-52),
      quality,
      signalQuality,
      tradePlan,
      signalAudit,
      sessionCoverage: inspectEodSessionCoverage(bars),
      structure: analyzeSmcStructure(bars, 2),
    });
  } catch (e) {
    if (e instanceof MarketDataError) {
      return json({ ok: false, code: e.code, message: e.message }, e.status);
    }
    return json({ ok: false, code: "GOLD_ANALYSIS_UNAVAILABLE",
      message: "Data XAUUSD tidak dapat dianalisis dari penyedia saat ini." }, 502);
  }
}
