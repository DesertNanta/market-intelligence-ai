# XAUUSDc HFM — Forward / Paper Research dashboard (local, read-only)

**Date:** 2026-12-07  
**Development branch:** `feat/hfm-v2-regime-pullback-research` (not production `main`).
**Live trading:** NOT_READY_FOR_LIVE; zero broker order execution.

## What was added

- `tools/mt5_bridge/research_dashboard_local.py`: local research summary
  parser for original Dec 4 frozen data-forward JSONL, prospective signal
  JSONL, and independently started paper event ledger.
  Validates complete SHA256 hash chains, frozen strategy source hashes and
  versioned cohort consistency. Only returns bounded, whitelisted counters,
  observed times, last technical decision, and the open/last hypothetical
  paper position. No raw account, credentials, CSV, position IDs from broker
  or raw files are sent to cloud services.
- `tools/mt5_bridge/bridge.py`: adds GET `/v1/research` to existing
  loopback-only `127.0.0.1:8765` server. Existing CORS origin restrictions
  and no-POST behavior remain. Unhealthy or corrupted journals fail closed,
  HTTP 422, instead of displaying false research statuses.
- `apps/web/src/lib/hfm-v2-research.ts`: validates exact schema, timestamps,
  counts and non-executable research states in the browser.
- `apps/web/src/components/hfm-v2-forward-research-panel.tsx`:
  secure client-side polling only after original user's local bridge consent;
  displays research counts, the last observed BUY/SELL/WAIT plus reason,
  and paper-position state. Explicitly states that *journal file presence
  does not establish live monitor process health*. HFM quotes/chart already
  exist in `HfmMt5ReadOnlyPanel`, so they are NOT duplicated.
- `apps/web/src/app/workspace/gold/page.tsx`: installs panel above existing
  HFM quote/chart and EOD data sections.
- Offline test suites for Python and TypeScript/Node plus branch workflow
  verifying Next.js lint, type-check, market test, production build.

## Windows owner test

**Prerequisites:** existing HFM MT5 terminal on *the same Windows PC*,
original forward JSONL/manifest in the existing V2 `tools\\mt5_bridge`
folder, prospective signal monitor and paper monitor previously initialized
in that same directory. Keep those two research monitors running in separate
PowerShell windows if continued observations are wanted.

### A. Install/restart the updated local bridge (in ORIGINAL journal folder)

Stop any old `JALANKAN_BRIDGE_HFM.bat` terminal with Ctrl+C first.
Do NOT stop signal/paper monitors if recording continuously.

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/bridge.py" -OutFile ".\\bridge.py"
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/DesertNanta/market-intelligence-ai/feat/hfm-v2-regime-pullback-research/tools/mt5_bridge/research_dashboard_local.py" -OutFile ".\\research_dashboard_local.py"

# Only after separately confirming HFM broker tick offset remains +2h
$env:HFM_MT5_TICK_CLOCK_OFFSET_HOURS="2"
.\\JALANKAN_BRIDGE_HFM.bat
```

The bridge runs in foreground. To inspect summary from a separate local
PowerShell window:

```powershell
Invoke-RestMethod http://127.0.0.1:8765/v1/research | Format-List
```

If HTTP 422: check frozen source files, original local manifest(s) and
hash-chained journals. Never delete/rewrite old files.

### B. Run the new web research UI from this branch

**This code is NOT merged or deployed to production `main`.** Use
the branch preview if properly configured for authenticated access, or
run a separate local checkout:

```powershell
git clone --branch feat/hfm-v2-regime-pullback-research --single-branch https://github.com/DesertNanta/market-intelligence-ai.git "$env:USERPROFILE\\market-intelligence-ai-v2-web"
cd "$env:USERPROFILE\\market-intelligence-ai-v2-web\\apps\\web"
# Set up apps/web/.env.local with existing Supabase PUBLIC variables used by local login.
# NEVER commit Supabase secret/service_role nor EODHD_API_TOKEN.
npm ci
npm run dev
```

In the authenticated browser, visit
`http://localhost:3000/workspace/gold`, select **Hubungkan jurnal HFM**
if bridge consent not yet given. This is a browser-to-loopback request,
never a Vercel server data read. Chrome/Edge may require a local network
access permission.

For actual HFM live quote and candle chart, use the existing separate
**Hubungkan MT5 lokal** control on the Gold page.

### Required manual QC

1. `/v1/health` responds with listening and `/v1/research` responds
   with symbol `XAUUSDc`, source `LOCAL_HFM_JSONL_ONLY`, and
   `tradeReady:false`.
2. UI displays exact pre-existing Dec 4 freeze, signal and paper cohort
   start times, total M15/H1 bars and BUY/SELL/WAIT counts. It shows no
   fictitious price or order readiness and does not recreate freeze.
3. A signal `WAIT` displays a factual technical rejection reason; a
   paper `NONE` displays no hypothetical entry price.
4. With bridge closed or corrupt file, UI displays error and removes
   stale data rather than claiming LIVE.
5. Running all three local read-only Python processes simultaneously
   (signal, paper, bridge) is **not yet independently Windows-tested**.
   The owner must verify the HFM terminal handles simultaneous readers.
6. Frozen V2-A source, local journal and signal/paper manifests must not
   be overwritten. If strategy is modified intentionally, separate
   forward research cohort is required.

**Limitations:** sampled paper gross R is before commissions/swaps;
intrapoll stop/target touches are not necessarily observed. Monitoring
silence is not proof of an active process. No live trade recommendation
or position execution is provided. Data from XAUUSD.FOREX (EODHD)
and HFM XAUUSDc are visually distinguished and never silently merged.
