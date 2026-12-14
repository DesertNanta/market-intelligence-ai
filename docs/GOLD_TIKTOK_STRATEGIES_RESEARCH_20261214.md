# XAUUSD TikTok Strategy Research v1 · 14 Dec 2026

Sources: four videos by @tradebydata.id, inspected via vidIQ shortform transcripts. None of their historical profit claims has been independently replicated.

1. NY M30 buy-only: video 7718975249043311878. 09:30 ET M30 high/low, Buy Stop above high, SL below low, no TP; close/cancel ~16:00 ET.
2. NY M5 FVG: video 7718686251120856341. Anchor 09:30 ET M5 box; 3-candle FVG after breakout; BUY or SELL next candle, 2R TP, 1 trade/day, entry before 11:00 ET.
3. London ORB: video 7718314528672468276. London 08:00-09:00 range, OCO stops, NY second chance conditional on position history; no fixed TP, exit 16:55 ET.
4. H4 rolling OCO: video 7718238130339400980. At each H4 close from 09:00/10:00 WIB based on US DST, both sides of prior H4; no fixed TP, exit 16:55 ET.

IMPLEMENTED: pure read-only candidate engine; only completed HFM M5/H4 bars, quotes and contract tick size, US/UK DST via IANA timezone; separate expandable UI; official high-impact calendar gate; no signals when data unavailable.

IMPORTANT LIMITATIONS: current prototype requires full HFM bridge readiness and verified news calendar, does NOT track order fills, pending orders, OCO cancellation, max trades/day, time exits or NY backup; no paper trading automation; no impact to the existing frozen HFM V2-A monitor. For video 4, the offset is one broker tick (not guaranteed to equal one video pip). M5 FVG requires a return to the opening box before the observed breakout; fuller state replay is pending.

BEFORE FUTURE PROMOTION: event-driven backtest on owner XAUUSDc history across DST transitions and real variable spread/commission/slippage; walk-forward holdout, position journal, cancellation/exit states, demo acceptance, user approval. Video profitability claims must not be shown as verified results.
