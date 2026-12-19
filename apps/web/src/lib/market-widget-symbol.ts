export type MarketWidgetMarket="IDX"|"XAUUSD";

/**
 * Only a validated single instrument reaches the public TradingView widget.
 * Sources deliberately differ: TradingView chart vs EODHD analytical EOD.
 */
export function tradingViewSymbol(market:MarketWidgetMarket,symbol:string):string|null{
  if(market==="XAUUSD")return symbol==="XAUUSD"?"OANDA:XAUUSD":null;
  if(market!=="IDX")return null;
  const ticker=symbol.trim().toUpperCase().replace(/\.JK$/,"");
  return /^[A-Z0-9]{2,7}$/.test(ticker)?"IDX:"+ticker:null;
}
