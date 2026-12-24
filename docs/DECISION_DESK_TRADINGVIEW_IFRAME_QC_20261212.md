# Decision Desk — on-demand TradingView iframe QC (12 Dec 2026)

## Evidence and scope

Windows screenshot showed one Next.js **Console Error**: "Cannot listen to the event from the provided iframe, contentWindow is not available". Earlier hydration mismatch is no longer shown. The screenshot does not provide the JavaScript call stack, so it is **not proven** that this exact exception originates from TradingView; browser extensions and third-party libraries are also possible.

Repository inspection found that authenticated `AutomaticBuyDiscovery` automatically selected the first candidate and mounted `MarketStreamingChart` on every Decision Desk visit. That chart loads the official TradingView third-party script, which creates its own iframe. During React Strict Mode dev effect replay or quick route changes, asynchronous external script/iframe setup can race with unmount.

## Changes

- Removed implicit first-candidate chart mounting. Screener and WATCH cards retain their normal data; both can open their chart explicitly through **Tampilkan chart**. Selection is preserved only if previously user-selected and still present after refresh.
- Delayed TradingView embed script injection one browser macrotask; effect cleanup cancels pending injection and removes only its own widget DOM. This reduces duplicate iframe/script injection during development Strict Mode and makes the initial Decision Desk lighter. Do not suppress console errors globally.
- No changes to the EODHD price pipeline, HFM MT5 read-only quote source, frozen V2-A research, portfolio data, orders, or Production. No subscriptions or transactions.
- Source-structure tests verify default chart does not auto-mount and deferred script is cancelled on cleanup.

## Acceptance / diagnosis

1. Pull feature branch while keeping the HFM collector/MT5/paper monitor alive.
2. Reload `http://localhost:3000/workspace/desk` in a clean tab. Check the Next.js Issues counter before pressing **Tampilkan chart**.
3. Press **Tampilkan chart** for a WATCH or BUY card, check whether the single iframe error appears only after TradingView loads.
4. If the error persists **without opening any chart**, expand **Call Stack** in the Next.js error overlay, inspect the first non-ignored frame or Chrome Sources; test Chrome Incognito with extensions disabled. Do not misattribute the exception to the broker.
5. If the local Next.js compiler remains out of sync, restart only the independently launched web process. The integrated Windows launcher currently stops all owned children, so do not use its STOP button while an open HFM paper position exists.

**Current scope:** regression hardening, not a confirmed root-cause fix for a third-party script. PR stays draft.
