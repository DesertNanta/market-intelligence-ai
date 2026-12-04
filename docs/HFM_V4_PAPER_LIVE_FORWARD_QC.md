# HFM XAUUSDc — V4 adaptive pullback, current broker quote and forward paper journal

**Development status: Draft PR, not Production.** This is a new hypothesis, not
a validated 75% strategy. User explicitly requested a fresh-price signal and
a workflow to report how each recommendation performed. No brokerage
execution, no automatic order placement, no secret or account data upload.

## On-screen signal: current quote, not historical price

The Gold page reads only the owner's existing **read-only local HFM MT5
bridge** on the same Windows PC. When `inspectHfmMt5Snapshot` rejects the
data (not HFM, wrong symbol, stale tick, 5+ second future clock, inconsistent
age metadata, missing closed candles, wide spread, etc.), **V4 = WAIT** with
**no entry, SL or TP**.

Live candidate hypothesis `HFM_V4_US_SESSION_PULLBACK_PAPER_V2`.

**Reason for revision:** A frozen unrestricted-pullback V4 pilot was
replayed on genuine 2021–2026 HFM historical candles using a separate
Python OHLC approximation. At 50-point floor it yielded **1,171
completed trades, 36.04% win, −41.26R, PF 0.943**. This failed
preliminary risk vetting and was **NOT enabled in the app**. The active
Draft candidate therefore reuses a US-session trend/ADX screen
from the exploratory V3 family, while adding current-quote validation
and forward-result capture. This change is *post hoc*, and neither
this revision nor V3 has independently validated future profitability.

1. H4 and H1: 240 completed closed candles; latest close and EMA50
   vs EMA200 aligned, EMA50 slopes in same direction. Require H1
   Wilder ADX14 >=18 and tick time within research session
   **14:00–20:00 UTC** (22:00–04:00 WITA).
2. M15: at least one of four latest completed bars touched EMA20;
   latest close crossed back onto trend side of EMA20 and EMA50;
   RSI14 BUY strictly 46–65 or SELL strictly 35–54.
3. M5: last closed bar breaks prior closed M5 high/low in trend
   direction, closes on correct side of M5 EMA20; body >=0.30
   ATR14. Reject current quote if it has already traveled too far
   from signal candle.
4. Current live broker spread must be <= max(0.05, 8% M15 ATR).
5. **Reference market entry** is actual current HFM Ask for BUY,
   Bid for SELL, with no pending orders. Proposed SL uses eight
   closed M5 bars, structural min/max plus ATR buffer and broker
   stop/tick constraints; TP is fixed experimental **4R**.
6. This is a research suggestion, not a filled or fillable order:
   a broker quote can change before the user's attempt, and
   market slippage, economic news and market sessions may invalidate
   the plan. No claim the strategy beats V1 or V3 yet.

No automatic economic-calendar CPI/NFP/PPI/FOMC veto has been
integrated. The panel explicitly says **news risk not checked**,
`execution=NONE`, and is restricted to demo / paper observation.

## Forward signal journal — opt-in / privacy

- **Historical V4 numbers remain a diagnostic only**: five-year
  comparison of V4 US-session live quote execution with V3's
  next-M5-market execution is not an apples-to-apples backtest.
  No >=75% win-rate claim, no automatic signal when the
  MTF or session gates fail.
- The user must **enable paper signal logging**. While the browser
  page and bridge remain open and data are LIVE, every **qualifying
  closed M5 candle** can create at most one immutable forward
  record, keyed by strategy version + closed candle timestamp +
  BUY/SELL side. Entry/SL/TP/timestamp are frozen at the first
  recognized quote, not recalculated after the outcome.
- Nothing is logged when data are stale, when the app is closed,
  or when strategy is WAIT. This is **not** unattended cloud or
  broker trading/monitoring. Market reference ≠ an actually filled order.
- Browser storage is namespaced by the currently logged-in Supabase
  **user ID**, with authentication used only to determine the
  namespace. No HFM market data or private financial records are
  posted to Supabase. This is local-browser storage, **not
  cloud-synced**, and can disappear if storage is cleared.
- Every record begins as `PENDING`; the user can mark it
  `SKIPPED` (not attempted) or supply a reported exit price
  after at least one minute. The sign of price difference
  relative to frozen quoted entry determines win/loss/breakeven
  and **gross price R**, without claiming verified fills,
  commissions, or realized account P/L. Reviews are locked
  after first submission to discourage repeated revisions.
- Win rate denominator = only *reviewed* outcomes. The UI always
  shows total signals, number unreviewed, skipped, losses and wins
  to expose selection/reporting bias; reported win rate is
  **SELF-REPORTED, NOT BROKER VERIFIED**.
- Export JSON manually to preserve records or share them for
  independent validation. No invented wins or training based
  solely on flattering win rate. Minimum 100 reviewed signals
  before preliminary discussion of stability; even 100 is
  insufficient without fill verification and cost-adjusted
  expectancy/drawdown.

## Running Draft V4 without a Vercel Preview (Windows, no paid plan)

The Vercel Free build-rate-limit currently prevents a new immutable
Preview; **Production remains unchanged**, so the current deployed
site does NOT yet contain V4. On the same PC as the working HFM MT5
bridge:

1. Download and unzip this development branch (GitHub ZIP):
   `https://github.com/DesertNanta/market-intelligence-ai/archive/refs/heads/feat/hfm-v4-live-paper-signals.zip`.
2. Open extracted `apps\\web` in File Explorer; type `powershell` in the
   address bar to open PowerShell in that folder.
3. Copy the **existing** `apps\\web\\.env.local` (Supabase URL and
   publishable key) from the previously configured app folder into this
   `apps\\web` folder. Do not paste the key in a chat or upload it to
   GitHub. You do **not** need EODHD for the HFM read-only panel.
4. Run `npm ci`, then `npm run dev` with Node >=22; open
   `http://localhost:3000/workspace/gold` and log in. The account's
   localhost redirect URL must already be allowed in Supabase.
5. Keep MT5 HFM open, launch the existing read-only Python bridge
   in its original PowerShell window (port 8765), then click
   **Hubungkan MT5 lokal**. New V4 panel appears near the top even
   while source is WAIT/offline.
6. Enable **Aktifkan pencatatan paper**. During active US research
   session (UTC 14:00–20:00 / WITA 22:00–04:00), a qualifying
   LIVE signal automatically freezes the first observed
   Bid/Ask-based entry + SL/TP. Most candles may still be WAIT;
   this is expected, not a mandate to trade.
7. After trying on demo, choose **Masukkan hasil percobaan** next
   to the recorded signal, enter observed exit price, or choose
   **Tidak diambil**. Save/export JSON to preserve a local
   record. The journal remains visible even with MT5 offline.
8. Test by stopping bridge (Ctrl+C): current V4 goes WAIT
   immediately after freshness expires; no stale new
   paper signals should be recorded.

If login or V4 display fails, capture a screenshot of the Gold
page **without exposing credentials**. Browser localStorage is
per-user for display but not a protected broker audit trail;
do not claim independent outcome verification.

## Mandatory QC and next steps

- Fake VERIFIED HFM snapshots: BUY/SELL symmetry, current
  Bid/Ask reference, stop/tick and spread filters, stale/clock
  veto; no fabricated entry on WAIT.
- Per-account journal key isolation, immutable original
  recommendation and outcome, no duplicate per M5, skipped/
  pending excluded from win rate while still counted visibly,
  honest zero-sample statistics, and rejected malformed data.
- CI lint, TypeScript, Node/market tests, Next build, runtime.
- Manual test on same machine as HFM MT5, exact immutable
  Vercel Preview or local dev. Stop Python bridge and verify
  WAIT / no new records. Try changing browser user: previous
  user's journal must not render.
- Future: backtest V4 in consistent OHLC and then HFM tick
  Bid/Ask; independent prospective demo, session/news risk,
  durable authenticated RLS storage and explicit owner QC.
  **Do not silently promote V4 to live trading or Production.**

The user's previous five-year V1/V2/V3 comparisons were
exploratory and must not be used to claim V4 >=75% win rate.
