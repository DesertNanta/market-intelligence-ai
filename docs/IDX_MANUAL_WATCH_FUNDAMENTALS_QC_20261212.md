# BEI manual Fundamental Audit for WATCH-only candidates — QC 12 Dec 2026

## Grounded evidence and reason for change
The Windows EODHD screen obtained 8 valid EOD histories from a limited curated sample. No technical BUY qualified, so the prior pipeline correctly made **0 fundamental requests**. A separate WATCH-only panel (3 candidates) now shows UNTR (EOD close Rp25.625, RVOL20 0.67x), BBCA (Rp5.900, 0.46x), and ICBP (Rp7.200, 0.37x) for 11 Dec 2026. None of these passed RVOL20 (0.70x required); all remain WAIT.

## Implementation
- Add manual **Periksa fundamental secara manual** button on WATCH-only cards. No fundamental request occurs on page load or ordinary refresh; explicit click is required.
- New authenticated server-only `POST /api/market/fundamentals/watch`. Request accepts a single, strict IDX ticker, JSON and same-origin; validates identity via `getUser()` (not frontend-supplied account).
- The ticker must be one of the top 3 WATCH-only candidates in the user's current **HMAC-verified / 30-minute signed discovery cache**. Arbitrary tickers, stale screens, unsigned JSON, cross-user caches and symbols outside the WATCH panel are rejected **before reaching EODHD**.
- EODHD Fundamentals is called at most once for a *cache miss* under normal sequential UI use. User-specific `app_settings` stores HMAC-signed results using the existing server-only EODHD key and 24-hour TTL, bound to user ID and symbol. Duplicate clicks in a normal browser reuse results; this is **not an absolute concurrency/abuse-proof rate limiter**. The cache is per-account; backend API entitlement errors are disclosed as `UNAVAILABLE`.
- `PASS` indicates the strict existing heuristic fundamentals filter passed, `FAIL` means ratios/years/issuer identity failed, `UNAVAILABLE` means data could not be validated or entitlement unavailable. Importantly, none of these statuses change `eligibleBuy=false` or produce BUY signals.
- The scan and watch HMAC mechanism now signs **canonical JSON**, robust against Supabase JSONB object-key reordering on persistence. A previous JSON-signature snapshot may be discarded once on update and refreshed. The 30-minute scan window and 24-hour fundamental cache are separate.

## Validation
- Added synthetic tests for per-account and per-issuer signed fundamental audit, 24-hour expiry, JSONB key reordering, forged PASS/FAIL, stale/invalid fields, and UNAVAILABLE status.
- Existing watchlist ranking tests, full market tests, Next.js build, and Windows launcher offline CI are regression gates.
- Live provider entitlement, actual financial statements, and browser click flow still require a real Windows session with the user token. CI tests are synthetic and must not be labeled EODHD live PASS.

## Windows QC
1. Keep MT5/XAUUSD research running. Do not interrupt paper/forward journals for frontend updates.
2. Update branch:
   ```powershell
   cd "$env:USERPROFILE\market-intelligence-ai-v2-web"
   git pull --ff-only origin feat/hfm-v2-regime-pullback-research
   ```
3. Open `http://localhost:3000/workspace/stock` and hard-refresh. Under **Saham untuk dipantau**, click **Periksa fundamental secara manual** for **one** candidate first.
4. Report the displayed status `PASS`, `FAIL`, `UNAVAILABLE`, or an error without sending token/credentials.
5. If `SCAN_EXPIRED`, use **Perbarui daftar** once; this triggers bounded EODHD requests and updates the scan cache.
6. No BUY, order, profit, or live-execution capability is added. Do not merge draft PR or deploy Production without user QC.
