import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchGoldMarket, GoldFeedError } from "@/lib/gold-feed";
import { buildGoldPlan } from "@/lib/gold-plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ ok: false, code: "AUTH_REQUIRED", message: "Silakan masuk dahulu." }, { status: 401, headers });
  }
  try {
    const now = new Date();
    const { quote, candles, warnings } = await fetchGoldMarket(now);
    const plan = buildGoldPlan(quote, candles, now);
    plan.reason.unshift(...warnings);
    return NextResponse.json({
      ok: true, quote, plan,
      candles: candles.slice(-110).map(({ time, open, high, low, close }) => ({ time, open, high, low, close })),
      disclaimer: "Feed EODHD forex indikatif (~1 menit tertunda), bukan bid/ask broker. Tidak melakukan order.",
    }, { headers });
  } catch (err) {
    if (err instanceof GoldFeedError) {
      return NextResponse.json({ ok: false, code: err.code, message: err.message }, { status: err.status, headers });
    }
    return NextResponse.json({
      ok: false, code: "GOLD_UNAVAILABLE",
      message: "Analisis Gold gagal. Tidak ada harga atau sinyal rekaan yang ditampilkan.",
    }, { status: 502, headers });
  }
}
