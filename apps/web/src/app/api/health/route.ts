import {NextResponse} from "next/server";

export const runtime="nodejs";
export const dynamic="force-dynamic";

/**
 * Public PROCESS liveness endpoint for a launch smoke check.
 * A 200 response deliberately does not assert broker/provider availability,
 * news completeness, actual market freshness, trade readiness, or account auth.
 * Never expose environment values or user/session data here.
 */
export function GET(){
  return NextResponse.json({
    ok:true,
    service:"market-intelligence-ai",
    version:"2026.12.19-rc",
    status:"PROCESS_RESPONDING",
    marketFeedsChecked:false,
    brokerVerified:false,
    authSessionChecked:false,
    tradeReady:false,
    automaticOrders:false,
    checkedAtUTC:new Date().toISOString(),
  },{
    headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"},
  });
}
