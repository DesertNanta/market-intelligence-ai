# TikTok strategies #5–#6 — 14 December 2026

Sources inspected through vidIQ (video analysis including visible chart cues):

- [New York M15 opening range / Rajandran-inspired adaptation](https://www.tiktok.com/@tradebydata.id/video/7713472111523663125). Opening range 09:30–09:45 America/New_York (21:30 WIB in US winter, 20:30 WIB DST), monitor both breakout sides. Video: SL is the *nearer* of the opposite candle end or 0.3% from hypothetical entry; TP 1% price change; one attempt each side daily, square-off at 03:45 WIB winter / 02:45 WIB summer. Risk $100/transaction and video-specific lots are NOT safe to transfer blindly; actual sizing requires contract size and financial risk authorization. Implementation: WATCH levels only, no pending or fill tracking, no daily attempts or exit claims. Historical returns reported by the creator were not independently verified.

- [SMA20/60 crossover M15 / Bank of Bolivia daily-chart strategy adaptation](https://www.tiktok.com/@tradebydata.id/video/7715994929968860417). Video: SMA20(close) above SMA60(close)=BUY; below=SELL; on close crossover reverse, always-in-market **NO STOP LOSS, NO TAKE PROFIT**. Implemented only as read-only closed-candle trend filter using a minimum 61 M15 bars. Does NOT replicate always-in-market execution, position rollover, lots, no-SL trading, or infer an entry from an alignment; returns WATCH trend only with **no entry/SL/TP**. No news guard override.

- Uploaded `IMG_4823.MP4`: 18m22s user-provided mobile screen recording; inspected selected frames with ffprobe and ffmpeg montage (MT5 XAUUSDc charts M5/M15, orders/levels drawn); no unambiguous spoken or visually specified, machine-readable trading rules extracted. Remains case-study reference only, no implementation from chart guesswork.

No modification to V2-A, MT5 order placement, official news gate, or existing other four TikTok strategy watchers. These six are **RESEARCH_ONLY**. Backtesting with independent HFM 5-year cost and session data is required before any promotion.
