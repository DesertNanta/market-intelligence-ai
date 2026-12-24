# News Bias Scenario Matrix UI — 14 December 2026

## User-requested appearance
User supplied a CPI scenario combination screenshot with columns Core CPI MoM / Core CPI YoY / CPI MoM; six example rows, 0.1%/2.8%/-0.2% = STRONG BUY through 0.4%/3.1%/0.1% = STRONG SELL; and a short Final Signal pre-CPI (SELL BIAS in the screenshot), confidence, cases, evaluation time and no entry before news. The screenshot is a template and set of HYPOTHETICAL CPI outcomes, **not a live observation or automatic consensus source**.

## Changes
- Adds `gold-news-scenario-matrix.ts` with a typed presentation-only 7-kind matrix generator. CPI reproduces the user's illustrative values verbatim, explicitly marked as examples and not universal inflation thresholds. For PPI/NFP/FOMC/PCE/GDP/Retail, columns describe relevant constituent indicators and relative-to-consensus cases, **without fabricating numeric consensus**.
- Updates `GoldNewsBiasPanel` to display: event name/time WITA, scenario matrix, summary `FINAL SIGNAL PRA-NEWS / PASCA-NEWS`, live computed BUY BIAS / SELL BIAS / WAIT, confidence, basis, if-consensus and bull/bear conditions, and evaluation window / avoid pre-news entry. More caveats behind closed details.
- `FINAL SIGNAL` remains derived solely from already-tested `assessGoldNewsBias` and `assessUsNewsGuard`. No CPI screenshot SELL BIAS is carried over as if it were current forecast. All data and calendar fails -> WAIT; news blackout -30m through +45m -> WAIT; FOMC date-only whole Eastern date -> WAIT; entry remains gated independently by existing `HfmGoldDisplayGate`.
- Macro schedules from free official BLS/Fed/BEA/Census do not supply consensus/actual. The matrix is educational and gives no probability, win rate, fill, PnL or automatic MT5 order. Even STRONG rows are conditional heuristics and cannot approve an entry.
- Evaluation: observe 5–15 minutes post-release; the existing conservative blackout precludes any entry before 45m after release. For date-only FOMC there is no invented release time.

## QC
Synthetic tests assert screenshot CPI rows, event-specific matrix, clear distinction between hypothetical scenarios and live final bias, and no broker order API. GitHub CI/HFM offline workflow plus user Windows visual QC before declaring UI accepted. All MT5/V2-A frozen research and forward logs remain untouched. PR stays draft, no real trades, no subscriptions.
