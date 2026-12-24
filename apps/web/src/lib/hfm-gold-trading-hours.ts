/**
 * Informational HFM regular XAUUSD schedule only. Cent account XAUUSDc
 * sessions/holidays can differ: never use this estimate to turn STALE into
 * LIVE or to authorize a trade.
 *
 * HFM's published regular XAUUSD daily break: 23:57:59–01:05 SERVER time.
 * Server winter GMT+2, summer GMT+3 from last March to last October Sunday.
 * Source: https://www.hfm.com/int/id/trading-instruments/metals
 */
export type HfmGoldScheduleEstimate={
  isEstimatedDailyBreak:boolean;
  serverOffsetHours:2|3;
  witaBreakWindow:string;
  reason:string;
};

function lastSundayAtOneUtc(year:number,monthIndex:number):number{
  const last=new Date(Date.UTC(year,monthIndex+1,0));
  const lastSunday=last.getUTCDate()-last.getUTCDay();
  return Date.UTC(year,monthIndex,lastSunday,1);
}

export function assessHfmGoldTradingHours(
  now:Date,
):HfmGoldScheduleEstimate|null{
  const ms=now.getTime();
  if(!Number.isFinite(ms))return null;
  const year=now.getUTCFullYear();
  const summer=ms>=lastSundayAtOneUtc(year,2)&&
    ms<lastSundayAtOneUtc(year,9);
  const offset:2|3=summer?3:2;
  const server=new Date(ms+offset*3600_000);
  const seconds=server.getUTCHours()*3600+
    server.getUTCMinutes()*60+server.getUTCSeconds();
  const inDailyBreak=seconds>=23*3600+57*60+59||
    seconds<1*3600+5*60;
  return {
    isEstimatedDailyBreak:inDailyBreak,
    serverOffsetHours:offset,
    witaBreakWindow:offset===2?"05.58–07.05 WITA":"04.58–06.05 WITA",
    reason:inDailyBreak
      ?"Waktu sekarang berada dalam perkiraan jeda perdagangan harian HFM XAUUSD reguler."
      :"Waktu sekarang di luar perkiraan jeda harian HFM XAUUSD reguler.",
  };
}
