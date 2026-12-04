# QC — Gold V4 forward price observations (paper only)

**Status:** Research Preview Draft, not Production. Existing V4 strategy remains unchanged (06:00–22:00 WITA).

## User-visible improvement

The Windows HFM background monitor now follows fresh Bid/Ask quotes after a new V4 paper signal is recorded, even if the Gold browser tab is closed. In **Pantau Gold saat browser ditutup**, the optional detail panel shows:

- **TP terlihat** — sampled exit-side HFM price touched the indicative Take Profit.
- **SL terlihat** — sampled exit-side HFM price touched the indicative Stop Loss.
- **Belum pasti** — still being observed, or observation period expired without conclusive sampled touch.
- **Ada jeda data** — gap longer than 15 seconds observed during follow-up.

The monitor uses **Bid for hypothetical BUY exits** and **Ask for hypothetical SELL exits**. All prices must come from validated HFM MT5 LIVE snapshots, not synthetic values. The browser UI exposes latest five events, while JSON export preserves all 500 most recent records and their optional sampled observations.

## Strict interpretation

- **This is NOT broker fill, executed trade, P&L or proven win rate.** Without actual tick-by-tick path and order history, a sampled TP touch does not prove TP happened before SL; even samples spaced 5 seconds apart can miss an intervening level touch.
- After a recording gap exceeding 15 s, its ambiguity persists on subsequent observations and any eventual sampled TP/SL touch is flagged.
- Stop monitoring a paper event after 48 h (once another validated fresh broker quote is available). Label as **unknown**, never infer a win or loss because a later price crossed the target.
- Does **not** change the user-reported forward journal, count trades, manually reported win rate, Supabase data, other device records, or actual MT5 orders.
- Does not change core V4 signal rules, RR, entry, spread, time-window hypothesis or add unverified historical results.
- Does not fetch or publish any data to the internet or store broker credentials.
- Works only when laptop, MT5, and the Python Bridge/Node monitor are running. Browser tabs may close; if laptop/Bridge goes offline, future quotes are not observed and earlier market motion cannot be reconstructed.
- Data stored at `data/gold-v4-background-paper-signals.json`, protected from GitHub desktop updater; schema remains backward compatible with older local paper records.
- If file records are malformed or corrupt, the agent refuses to overwrite it, while warning user inside the panel. JSON export can be used for user backups; no auto-repair that fabricates outcomes.

## QC evidence needed

1. Node regression tests simulate valid HFM snapshots: BUY Bid vs ASK, SELL Ask vs Bid, SL, 15s gap, stale/clock mismatched/wrong broker, duplicate snapshot, corrupted touch metadata, 48h expiration, reload/persist, no outcomes/ROI assigned.
2. GitHub Actions: Node lint, typecheck, tests, Next build and runtime smoke; Python bridge unit and lint; Windows launcher/PowerShell checks.
3. Manual Windows QC by owner: leave MT5/Bridge running with monitor opt-in, close tab, open after true signal, inspect latest five, export, restart; verify data unchanged and no broker orders. This stage is **not** a historical holdout validation or proof of trading edge.
4. Only after all CI checks pass, fast-forward `market-v4-preview` with an expected-SHA lease; leave `main` and Production unchanged. The Desktop shortcut updates on next launch without ZIP.
