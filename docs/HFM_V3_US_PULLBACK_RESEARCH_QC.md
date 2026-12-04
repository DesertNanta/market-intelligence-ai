# HFM XAUUSDc V3 — US Session Trend Pullback research (Draft PR #28)

## Status — NOT ACTIVE LIVE

V3 is an independent *research-only* strategy. The current Gold live
recommendation engine remains V1. No MT5 order_send, no cloud price
transmission, no trading automation, and no implied approval of live entry.

The owner explicitly requested a new strategy with a higher win rate.
Prior 5y owner dataset produced V1 at 50-point spread floor:
**54 trades, 22.22% win, net +0.0468R, last12 −4.6416R**.
Prior V2 body filter improved only marginally; V2 lower TP2R raised
win rate but worsened net R.

## Hypothesis, closed-candle definitions

1. H4 and H1 last **240 completed bars**: close vs EMA200 and EMA50
   vs EMA200 must agree with BUY/SELL; H1 ADX14 ≥18.
2. M15 closed-bar 3-candle low/high touches EMA20, then last close
   returns beyond EMA20 with RSI14 between (46,65) BUY or (35,54)
   SELL, and last close on the trend side of EMA50.
3. M5 latest closed candle crosses prior M5 candle high/low with
   directional body of at least 0.3 ATR14 M5; closes on same side of EMA20.
4. Signal is eligible only at M5 close between **14:00 and 19:59 UTC**,
   AND the source data available as-of that candle are all complete.
5. During backtest, enter **MARKET at the next M5 open**, with BUY
   approximated by bid open + bar-level broker spread; SELL at bid open.
   Reject a gap >1.3 ATR M5. The live price may differ.
6. Initial SL is structural lowest/highest over last 8 closed M5 bars
   ±0.1 ATR, at least 1.2 ATR from estimated entry and at most
   3 ATR risk. A trade targets **4R**, maximum 72 further M5 bars,
   no overlapping positions.
7. Backtest uses max(M5 spreadPoints, 50 default floor) × point,
   adverse exit slippage 0.05 price/unit, 0.02 fee/unit. Stop always
   wins if both stop and target touched inside one M5 candle. A
   stop gap fills at the worse opening price. No favorable fill credit.

This differs from baseline V1's **pending LIMIT** order and target
3–5R, so the comparison cannot isolate purely predictive quality
from differing execution models.

## Source and exploratory five-year outcomes

Owner HFM XAUUSDc data SHA-256:
`61dcd3dd38e9122d7ec81e728d0378fdfa9840237240a2185cf1c444b25f8354`.
M5 353,982; M15 118,022; H1 29,557; H4 7,739.
Original requested window 2021-12-04T03:00Z–2026-12-04T03:00Z.
Conservative research burn-in ~179 calendar days; assessed after
2022-06-01 with H4 EMA200 computed on 240-bar windows like the live
source. V3 Python prototype tested three core strategy families
(trend pullback, range mean reversion and breakout) followed by
session and trend-strength filters. **Session/target 4R were
selected AFTER seeing parts of the same data.**

| Spread floor | Trades | Win rate | Net R | PF | Max DD |
|---|---:|---:|---:|---:|---:|
| 34 pt | 362 | 35.08% | +46.76 | 1.21 | 14.79 |
| 50 pt | 361 | 34.63% | +29.29 | 1.13 | 21.21 |
| 70 pt | 355 | 34.65% | +12.76 | 1.057 | 22.06 |
| 100 pt | 351 | 32.76% | +1.05 | 1.005 | 27.91 |

**Warning:** This table is from a standalone Python OHLC research
prototype. New in-app TypeScript V3 replay can produce slightly
different totals due to indicator seeding or bar-close alignment.
An exact transaction-level parity check with the user's downloaded
HFM file is required before considering those figures an app result.

| Year (50pt scenario) | Trades | Net R |
|---|---:|---:|
| 2022 | 54 | −5.63 |
| 2023 | 36 | −0.12 |
| 2024 | 48 | +16.52 |
| 2025 | 107 | +5.62 |
| 2026 | 116 | +12.89 |

Before 2025 (historical training segment), 50pt floor +10.78R,
70pt floor +2.59R. The 2025+ chronological portion shows positive
50/70 outcomes, but **is NOT untouched OOS**: outcomes were reviewed
while choosing session/time filters and the 4R target. This is
explicitly exploratory with multiple-testing selection bias.
2022/2023 remained negative or flat. Potentially fragile under larger
spreads, slippage, news or different market regimes.

## Browser and local CLI workflow (after code QC)

The Gold Strategy Lab dropdown now offers
`V3_US_PULLBACK_4R` explicitly. The history remains local in the
browser (or use a Node22 offline CLI using this branch), and the
result labels `releaseStatus=RESEARCH_ONLY` and distinct
`engine=HFM_V3_US_PULLBACK_CLOSED_BAR_V1`.

PowerShell from root folder of ZIP for feature branch:

```powershell
node --experimental-strip-types --max-old-space-size=4096 .\apps\web\scripts\run-hfm-five-year-backtest.mjs --file "$env:USERPROFILE\HFM_Backtest\HFM_XAUUSDc_history_5years.json.gz" --spread 50 --variant V3_US_PULLBACK_4R
```

Result saved to Windows Downloads as unique V3 Markdown and JSON
(not to Production, GitHub, Supabase, or Vercel).

## Release gates — do not call V3 live-ready

- Python-vs-TypeScript **same-owner-file, same-spread, same-bar,
  transaction-level** parity. Validate each entry/exit timestamp,
  risk, price, and R with gaps and MT5 clock treatment.
- True historical tick Bid/Ask (not candle spread proxy), slippage,
  financing, broker sessions, and CPI/NFP/PPI/FOMC calendar.
- Frozen rules then genuinely unseen prospective forward-demo test,
  sufficient trades (>100 across distinct market regimes), win-rate
  confidence ranges and trade-cost robustness under 50/70/100 points.
- Screenshots from exactly matching Vercel Preview, plus owner release
  authorization. Vercel Free build quota must not trigger paid upgrade.
- Any failed gate keeps V3 research-only, while V1's existing WAIT and
  local HFM read-only connection safeguards remain unchanged.

No guaranteed wins, no automatic order placement.
