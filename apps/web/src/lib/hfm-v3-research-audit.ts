/**
 * Frozen local 2026-12-04 Python exploratory study, NOT live performance.
 * The owner-supplied five-year market source is real HFM XAUUSDc OHLC;
 * signal selection and session window were evaluated on THIS SAME DATA.
 * Results are not independently out-of-sample. Re-run TypeScript engine
 * before claiming bitwise/transaction-level parity.
 */
export const HFM_V3_RESEARCH_AUDIT={
  sourceSha256:"61dcd3dd38e9122d7ec81e728d0378fdfa9840237240a2185cf1c444b25f8354",
  period:"2021-12-04 to 2026-12-04",
  evaluatedFrom:"2022-06-01",
  selectionBias:true,
  dataType:"HFM_XAUUSDc_M5_M15_H1_H4_OHLC_NOT_TICK_EXACT",
  variant:"V3_US_PULLBACK_4R",
  model:"NEXT_M5_MARKET_APPROXIMATION",
  status:"RESEARCH_ONLY",
  scenarios:[
    {spreadFloorPoints:34,trades:362,wins:127,winRate:127/362,
      netR:46.756,maxDrawdownR:14.791,profitFactor:1.21,last12NetR:13.834},
    {spreadFloorPoints:50,trades:361,wins:125,winRate:125/361,
      netR:29.287,maxDrawdownR:21.207,profitFactor:1.13,last12NetR:11.762},
    {spreadFloorPoints:70,trades:355,wins:123,winRate:123/355,
      netR:12.762,maxDrawdownR:22.057,profitFactor:1.057,last12NetR:7.123},
    {spreadFloorPoints:100,trades:351,wins:115,winRate:115/351,
      netR:1.051,maxDrawdownR:27.909,profitFactor:1.005,last12NetR:4.178},
  ],
  caveats:[
    "Research uses previously viewed 2021–2026 data; V3/session chosen after inspecting outcomes.",
    "V3 uses NEXT-M5 MARKET entry and cannot be directly compared to V1 pending LIMIT under identical fills.",
    "Quoted spread approximated by M5 bar spread plus scenario floor, no actual full tick BID/ASK.",
    "Provisional analysis from independently implemented Python prototype. TypeScript replay parity QC pending.",
    "No macro news blackout, liquidity/swap modelling or live HFM fill simulation.",
    "Do not auto-promote to active trading; forward demo and prospective tests required.",
  ],
} as const;
