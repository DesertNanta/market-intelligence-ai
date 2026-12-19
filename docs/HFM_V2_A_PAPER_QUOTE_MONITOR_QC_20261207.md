# HFM XAUUSDc V2-A — paper quote simulator (separate prospective research cohort)

Date: 2026-12-07. Branch `feat/hfm-v2-regime-pullback-research`.

## Preconditions and owner validation

Owner's first prospective decision was
`QUOTE_NOT_LIVE_CLOCK_MISMATCH`, observed 2026-12-07 22:30 WITA.
The HFM terminal tick time was diagnosed as ~+2h ahead of the Windows UTC clock.
After verifying local clock alignment, owner configured
`HFM_MT5_TICK_CLOCK_OFFSET_HOURS=2`; next candle 22:45 WITA was written
as research `WAIT / NO_M15_PULLBACK_RECLAIM`.
Thus broker quote freshness gate can pass. No BUY/SELL setup was established,
and this does not prove model profitability.

V2-A remains `NOT_READY_FOR_LIVE` (negative training results under 10/10
reference costs, negative validation under 25/25 stress costs).

## New files

- `tools/mt5_bridge/paper_v2_quote_simulator.py`
- `tools/mt5_bridge/JALANKAN_PAPER_V2_HFM.bat`
- `tools/mt5_bridge/test_paper_v2_quote_simulator.py`

**Never edit** the original
`HFM_XAUUSDc_V2A_forward_manifest.json`,
`HFM_XAUUSDc_V2A_forward_bars.jsonl`,
`HFM_XAUUSDc_V2A_signal_manifest.json`,
`HFM_XAUUSDc_V2A_signal_decisions.jsonl`,
or frozen V2-A strategy files.

## Semantics and limitations

- The paper simulator requires an *already running prospective signal monitor*,
  verifies model/source SHA256, HFM broker identity, symbol specifications,
  and creates separate `HFM_XAUUSDc_V2A_paper_manifest.json` plus
  `HFM_XAUUSDc_V2A_paper_events.jsonl`.
- All earlier research signals, including Dec 7 22:30 and 22:45 WAITs,
  are **not** converted into paper positions. The new paper cohort starts
  at its first successful initialization. Only a new BUY/SELL candidate
  observed within **45 seconds** may open an assumed paper position.
- For each candidate, the simulator re-observes a **fresh HFM bid and ask**.
  Tick timestamp must pass the existing bridge check, including any
  independently verified clock offset. Additional gate: tickAge <=15s
  and current mid price within 0.25 of closed M15 ATR from signal quote.
- Entry price model: current Ask for research BUY, current Bid for SELL,
  plus 10 MT5 points adverse slippage assumed. Explicit reference parameters
  frozen in paper manifest: SL 1.75* M15 ATR14 and TP 2R, maximum 32 M15
  bars, **one simulated open position**. Unreasonable prices or broker
  min-stop-distance rejection fail closed. **No actual MT5 order exists.**
- Exits are only triggered by repeatedly sampled *fresh Bid/Ask quotes*
  crossing SL/TP or timeout, with additional 10 adverse points at exit.
  A missed market tick between polls, disconnection, gap, spread spikes,
  tick interpolation, real slippage, stop-order execution path and
  available margin are **NOT** faithfully simulated. A resulting R number
  is **hypothetical sampled-quote gross R before commissions and swap**,
  *not real trading PnL*. The quote may gap through target or stop; the
  logged R uses the observed quote, and can diverge from theoretical TP.
- If user stops the paper monitor while a position is open, the position
  remains recorded as OPEN. On restart, it resumes sampling, but its
  missed tick path remains unknown; results are NOT independently
  verified forward execution results.
- This first paper version is **research-only QC**. Do not deploy as live
  automated trading, render executable entries, or change frozen V2
  rules based on its early outcomes.

## Windows instructions (in existing tools\\mt5_bridge PowerShell)

The original `JALANKAN_MONITOR_SINYAL_V2_HFM.bat` continues in its own
PowerShell window, with an authorized HFM MT5 terminal on same PC and
an observed clock correction `HFM_MT5_TICK_CLOCK_OFFSET_HOURS=2` only
if the +2h offset remains confirmed.

Open **a second PowerShell window** in the *same* `tools\\mt5_bridge`
folder and run:

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/paper_v2_quote_simulator.py" -OutFile ".\\paper_v2_quote_simulator.py"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/JALANKAN_PAPER_V2_HFM.bat" -OutFile ".\\JALANKAN_PAPER_V2_HFM.bat"

# Only after validating HFM tick clock continues ahead of UTC by +2 hours:
$env:HFM_MT5_TICK_CLOCK_OFFSET_HOURS="2"
.\\JALANKAN_PAPER_V2_HFM.bat
```

Expected on first success:
`{"status":"PAPER_MONITOR_INITIALIZED","tradeReady":false,"paperPosition":"NONE","eventWritten":false}`.

Thereafter `PAPER_IDLE` is normal until a **future** V2-A BUY/SELL candidate
is observed by the first signal monitor. Two local Python processes
connect to the same terminal in read-only mode; terminal compatibility
must be verified on the owner's Windows environment.

Monitor remains foreground, stop with Ctrl+C. The **original** closed
candle journal still requires occasional separate calls to
`JALANKAN_FORWARD_V2_HFM.bat` — these processes do not replace it.

## Quality gate

Synthetic offline tests in GitHub Actions: initialization,
late candidates skipped, fresh quote and price drift gate,
simulated quote crossing, idempotent hash chained ledger, tamper detection,
frozen source-hash rejection, no broker orders.

**Not yet tested by owner against actual HFM terminal.** Need QC on Windows:
two MT5 readers simultaneously, correct fresh quoted clock, no duplicated
paper logs, direction/exit semantics and unobserved tick-path caveat.
No commission/swap modelling, no validated track record, no real entries.
