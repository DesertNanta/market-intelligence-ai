/**
 * Fixed third-party TradingView XAUUSD technical-analysis widget options.
 * The widget displays TradingView's own BUY/SELL/NEUTRAL aggregate.
 * We cannot read iframe decisions or broker quote/entry data from it.
 */
export type GoldWidgetInterval="15m"|"1h"|"4h"|"1D";
export const goldWidgetIntervals=[
  {value:"15m",label:"15 menit"},
  {value:"1h",label:"1 jam"},
  {value:"4h",label:"4 jam"},
  {value:"1D",label:"Harian"},
] as const;
export const goldTechnicalWidgetScript=
  "https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js";
export const goldTechnicalSymbol="OANDA:XAUUSD";

export function technicalGoldWidgetOptions(interval:GoldWidgetInterval){
  if(!goldWidgetIntervals.some(x=>x.value===interval))
    throw Error("Timeframe widget XAUUSD tidak valid.");
  return {
    interval,
    width:"100%",
    isTransparent:true,
    height:"100%",
    symbol:goldTechnicalSymbol,
    showIntervalTabs:false,
    displayMode:"single",
    locale:"en",
    colorTheme:"dark",
  } as const;
}
