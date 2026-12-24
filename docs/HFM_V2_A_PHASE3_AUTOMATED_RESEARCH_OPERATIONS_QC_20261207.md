# HFM XAUUSDc V2-A — Phase 3 Automated Research Operations QC

**Date:** 2026-12-07  
**Research branch:** `feat/hfm-v2-regime-pullback-research` (draft PR #39)  
**Status:** research-only, NOT_READY_FOR_LIVE. No MT5 orders.

## Goal and evidence separation

Three independent capabilities are provided without replacing the original
Dec 4 2026 frozen strategy and the prospective signal/paper cohorts:

1. An **opt-in continuous forward closed-bar collector** appends HFM
   XAUUSDc M15/H1 data after freeze to the **existing** hash-chained
   `HFM_XAUUSDc_V2A_forward_bars.jsonl`. It runs the existing
   `forward_v2_journal.collect` at 30-second intervals, uses the **same
   `.HFM_XAUUSDc_V2A_forward.lock`** as the manual collector, and
   never makes a new manifest. It writes a *separate*, replaceable
   heartbeat `HFM_XAUUSDc_V2A_collector_health.json`.
   Catch-up is allowed for closed candles **after** the original freeze,
   never before. It does not retroactively synthesize signal decisions.
2. The research-only bridge `/v1/research` now optionally adds
   `health`. On Windows, a best-effort **Win32_Process CIM** command-line
   scan looks for existing foreground signal monitor, paper monitor, and
   opt-in automatic collector, cross-checking the **presence** of local
   lock files. `PROCESS_MATCH` is only process-name/lock evidence, NOT
   proof that the specific PID uses the correct cohort folder or that
   MT5 reading remains healthy. Failed/unavailable process scanning
   produces `UNKNOWN`, never a guessed RUNNING or OFFLINE. No raw
   process command lines, accounts, IDs, or local file paths are
   returned to the web. Collector heartbeat freshness is separate.
3. Paper analysis includes only already **validated hash-chained CLOSE
   events** from the prospective paper simulator: win/loss/flat counts,
   win rate, gross R average and total, PF if at least one actual
   paper loss exists, gross R drawdown, and up to 50 recent cumulative
   gross R points. **No** commission, swap, real fill, intrapoll path
   guarantee, broker net PnL, or implied strategy profit. Empty sample
   means win rate/PF/average R are null (UI shows `—`). A threshold of
   30 completed paper observations is only a minimum reporting sample,
   **not** a profitability or deployment approval.

The browser still connects directly to `http://127.0.0.1:8765/v1/research`
after existing local consent. No journal data is sent through a Vercel
server, Supabase, or GitHub. `tradeReady:false` is unchanged.

### New/updated files

- NEW `tools/mt5_bridge/auto_forward_v2_collector.py`
- NEW `tools/mt5_bridge/JALANKAN_AUTO_FORWARD_V2_HFM.bat`
- NEW `tools/mt5_bridge/research_monitor_health.py`
- NEW `tools/mt5_bridge/research_paper_analytics.py`
- UPDATED `tools/mt5_bridge/research_dashboard_local.py`
- UPDATED `apps/web/src/lib/hfm-v2-research.ts`
- NEW `apps/web/src/components/hfm-v2-operations-panel.tsx`
- UPDATED `apps/web/src/components/hfm-v2-forward-research-panel.tsx`
- Synthetic tests `tools/mt5_bridge/test_phase3_v2_operations.py`,
  `tools/mt5_bridge/test_research_dashboard_local.py`,
  and `apps/web/tests/hfm-v2-research.test.mjs`

**DO NOT overwrite** original `HFM_XAUUSDc_V2A_forward_manifest.json`,
`HFM_XAUUSDc_V2A_forward_bars.jsonl`,
`HFM_XAUUSDc_V2A_signal_manifest.json`,
`HFM_XAUUSDc_V2A_signal_decisions.jsonl`,
`HFM_XAUUSDc_V2A_paper_manifest.json`,
`HFM_XAUUSDc_V2A_paper_events.jsonl`,
the 3 SHA-frozen V2-A strategy files, or the already frozen signal/paper
Python modules (`forward_v2_signal_monitor.py` /
`paper_v2_quote_simulator.py`). Do not reset locks while any process runs.

## Windows installation on original research folder

The user has the original HFM market research files under
`C:\\Users\\LOQ\\Downloads\\market-intelligence-ai-feat-hfm-5y-history-quality-audit V2\\market-intelligence-ai-feat-hfm-5y-history-quality-audit\\tools\\mt5_bridge`.

Open **a NEW PowerShell** in this existing folder (do not create a
different journal folder). Keep the original signal and paper monitors
running, do not delete anything:

```powershell
$base = "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge"
Invoke-WebRequest "$base/auto_forward_v2_collector.py" -OutFile ".\\auto_forward_v2_collector.py"
Invoke-WebRequest "$base/JALANKAN_AUTO_FORWARD_V2_HFM.bat" -OutFile ".\\JALANKAN_AUTO_FORWARD_V2_HFM.bat"
Invoke-WebRequest "$base/research_monitor_health.py" -OutFile ".\\research_monitor_health.py"
Invoke-WebRequest "$base/research_paper_analytics.py" -OutFile ".\\research_paper_analytics.py"
Invoke-WebRequest "$base/research_dashboard_local.py" -OutFile ".\\research_dashboard_local.py"
```

**Start collector in its OWN PowerShell** in this folder:

```powershell
.\\JALANKAN_AUTO_FORWARD_V2_HFM.bat
```

Output first cycle may read `FORWARD_COLLECTOR_OK` with
`newBars:0` or positive counts. When output is quiet, the collector
still runs at a 30-second cadence. HTTP health reports last heartbeat.
Do **not** run the separate *manual* forward collector while the
automatic one holds the shared lock.

**Restart ONLY the old bridge terminal** (Ctrl+C, then run bridge BAT),
to load the new imported Python modules; the signal and paper monitor
processes can remain running. The manual +2h tick correction still needs
confirmation when restarting in a new shell:

```powershell
$env:HFM_MT5_TICK_CLOCK_OFFSET_HOURS="2"  # Only if verified still +2h
.\\JALANKAN_BRIDGE_HFM.bat
```

Read new endpoint in another PowerShell:

```powershell
$research = Invoke-RestMethod http://127.0.0.1:8765/v1/research
$research.health | Format-List
$research.paper.analytics | Format-List
```

`UNKNOWN` for process observation is an explicit non-verification,
not proof of shutdown; on Windows CIM may be disallowed. Collector
heartbeat `OK` that remains fresh is complementary evidence, NOT
proof of symbol/session validity. Check the local terminal if needed.

## Update locally cloned web UI

Stop only `npm.cmd run dev` (Ctrl+C), not MT5/HFM monitors, then:

```powershell
cd "$env:USERPROFILE\\market-intelligence-ai-v2-web"
git pull --ff-only origin feat/hfm-v2-regime-pullback-research
cd .\\apps\\web
npm.cmd run dev
```

The previously configured `apps/web/.env.local` should remain
unchanged. Open `http://localhost:3000/workspace/gold` and check
`Phase 3 · Monitor Health` and `Phase 3 · Paper Trading Analytics`.
Do not claim the existing WAIT-only research cohort has a win rate.

## QC and deployment gates

- Branch CI: Python compile/unit tests; Node/Next.js lint, typecheck,
  market regression tests and production build. On GitHub CI these use
  synthetic offline fixtures only.
- Required manual Windows QC: HFM concurrent access with **four** local
  read-only processes (signal, paper, automatic forward collector,
  localhost bridge); Windows CIM process evidence; collector heartbeat;
  M15/H1 count growth after newly completed bars; no modified original
  freeze/journals; no misreported profit factor from zero trades.
- No order placement; no live performance guarantee. Keep PR #39 in
  Draft until manual QC and security review are complete.
