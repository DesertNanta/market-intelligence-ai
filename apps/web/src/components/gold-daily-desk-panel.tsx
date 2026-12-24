"use client";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";
import type {HfmTechnicalSignal} from "@/lib/hfm-mt5-technical";
import {buildGoldEntryZoneRadar} from "@/lib/hfm-entry-zone-radar";
import {assessGoldTikTokStrategies} from "@/lib/gold-tiktok-strategies";
import {assessGoldMultiStrategyDecision} from "@/lib/gold-multi-strategy-decision";
import {combineGoldDailyOverview,type CompactWatch} from "@/lib/gold-daily-overview";
const n=(v:number|null|undefined)=>v===null||v===undefined?"—":
  v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const style={shell:"border border-[#30383d] bg-[#171d22]",
  subtle:"border border-[#333c42] bg-[#1d2429]"};
function PriceBlock({name,value}: {name:string;value:number|null}){
  return <div className="min-w-0">
    <p className="text-[11px] font-medium tracking-wide text-[#a4b0b7]">{name}</p>
    <p className="mt-1 font-semibold tabular-nums text-[#e3e9e8]">{n(value)}</p>
  </div>;
}
function CompactRow({item}:{item:CompactWatch}){
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#30383d] py-3 text-xs">
    <div className="min-w-0">
      <p className="font-semibold text-[#e0e5e5]">{item.name}</p>
      <p className="mt-1 text-[#a7b2b8]">{item.side} · {item.phase.replaceAll("_"," ").toLowerCase()}</p>
    </div>
    <div className="text-right">
      <p className="font-semibold tabular-nums text-[#e0e7e5]">
        {n(item.entryLow)}{item.entryLow!==item.entryHigh?" – "+n(item.entryHigh):""}
      </p>
      <p className="mt-1 text-[#a7b2b8]">Jarak {n(item.distance)} USD</p>
    </div>
  </div>;
}
export function GoldDailyDeskPanel({snapshot,ready,newsClear,nowMs,technicalReady,technical}:{
  snapshot:HfmMt5Snapshot|null|undefined;ready:boolean;
  newsClear:boolean;nowMs:number;technicalReady:boolean;
  technical:HfmTechnicalSignal;
}){
  const now=new Date(nowMs>0?nowMs:0);
  const radar=buildGoldEntryZoneRadar(ready?snapshot:null,newsClear,now);
  const setups=assessGoldTikTokStrategies(snapshot,ready,newsClear,now);
  const analysis=assessGoldMultiStrategyDecision(setups,snapshot,ready,newsClear,now);
  const view=combineGoldDailyOverview(radar,analysis);
  const item=view.primary;
  const quoteReady=ready&&snapshot?.quote;
  const active=technicalReady&&technical.status==="TECHNICAL_SETUP";
  const checkedAt=quoteReady?new Date(snapshot.quote!.tickAt)
    .toLocaleTimeString("id-ID",{timeZone:"Asia/Makassar",
      hour:"2-digit",minute:"2-digit",second:"2-digit"}):null;
  return <section className={"rounded-2xl p-5 sm:p-6 "+style.shell}
    aria-label="Gold simple daily decision desk">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-[#9db6b4]">
          MARKET INTELLIGENCE / GOLD
        </p>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-[#f1f2f0]">
          Ringkasan XAUUSDc
        </h2>
        <p className="mt-1 text-xs text-[#a7b2b8]">
          Semua strategi dalam satu layar · tidak perlu membaca seluruh indikator
        </p>
      </div>
      <span className={"rounded-full px-3 py-1.5 text-xs font-semibold "+
        (quoteReady?"bg-[#234036] text-[#bfdfc9]":"bg-[#33353a] text-[#d8c5ac]")}>
        {quoteReady?"HFM LIVE":"MENUNGGU HFM"}
      </span>
    </header>
    <div className="mt-5 grid gap-3 sm:grid-cols-3">
      <div className={"rounded-xl p-4 "+style.subtle}>
        <p className="text-xs text-[#a7b2b8]">Harga HFM saat ini</p>
        <p className="mt-2 text-xl font-semibold tabular-nums text-[#f0f2ef]">
          {quoteReady?n(snapshot.quote!.bid)+" / "+n(snapshot.quote!.ask):"—"}
        </p>
        <p className="mt-1 text-[11px] text-[#a4afb4]">
          Bid / Ask · {checkedAt?checkedAt+" WITA":"belum tersinkron"}
        </p>
      </div>
      <div className={"rounded-xl p-4 "+style.subtle}>
        <p className="text-xs text-[#a7b2b8]">Bias H1 + M15</p>
        <p className={"mt-2 text-xl font-semibold "+(
          radar.bias==="BULLISH"?"text-[#a8d9be]":
            radar.bias==="BEARISH"?"text-[#e0ada8]":"text-[#e3e6e5]")}>
          {radar.bias==="BULLISH"?"BUY · pantau":
            radar.bias==="BEARISH"?"SELL · pantau":"NETRAL / WAIT"}
        </p>
        <p className="mt-1 text-[11px] text-[#a4afb4]">
          Tren, bukan izin membuka posisi
        </p>
      </div>
      <div className={"rounded-xl p-4 "+style.subtle}>
        <p className="text-xs text-[#a7b2b8]">Keputusan teknikal utama</p>
        <p className={"mt-2 text-xl font-semibold "+(
          active?"text-[#b9ded1]":"text-[#e4d0b4]")}>
          {active?technical.side+" · RISET":"WAIT"}
        </p>
        <p className="mt-1 text-[11px] text-[#a4afb4]">
          {newsClear?"Kalender diperiksa · order manual":"News belum aman/terverifikasi"}
        </p>
      </div>
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      <div className={"rounded-xl p-5 "+style.subtle}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#a8b6b6]">
            Zona utama yang dipantau
          </p>
          <span className="rounded-full border border-[#434d4f] px-2.5 py-1 text-[11px] text-[#ced6d2]">
            {item?item.source==="RADAR"?"Zona teknikal":"Strategi TikTok":"WAIT"}
          </span>
        </div>
        {item?<>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className={"text-2xl font-bold "+(
                item.side==="BUY"?"text-[#acd9ba]":"text-[#e8aca6]")}>
                {item.side} · {n(item.entryLow)}
                {item.entryLow!==item.entryHigh?" – "+n(item.entryHigh):""}
              </p>
              <p className="mt-1 text-xs text-[#aeb8b8]">{item.name}</p>
            </div>
            <p className="text-xs text-[#b8c5c4]">
              {item.phase.replaceAll("_"," ")}
            </p>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-[#3a4449] pt-4 sm:grid-cols-4">
            <PriceBlock name="SL / invalidasi" value={item.stopLoss}/>
            <PriceBlock name="TP1 (model)" value={item.tp1}/>
            <PriceBlock name="TP2 (model)" value={item.tp2}/>
            <PriceBlock name="TP3 (model)" value={item.tp3}/>
          </div>
          <p className="mt-4 text-xs leading-5 text-[#bfcbc8]">
            {item.explanation}
          </p>
          <p className="mt-2 text-[11px] leading-5 text-[#a7b2b8]">
            Dekat harga broker: {n(item.distance)} USD · {item.supportingIds.length}
            {" "}strategi searah lainnya. Kesesuaian arah bukan akurasi atau win rate.
          </p>
        </>:<>
          <p className="mt-5 text-2xl font-semibold text-[#e2e6e3]">Belum ada zona dekat harga</p>
          <p className="mt-3 text-sm leading-6 text-[#bdc7c7]">{view.reason}</p>
        </>}
      </div>
      <div className={"rounded-xl p-4 "+style.subtle}>
        <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#aab5b6]">
          Konfirmasi & status
        </p>
        <p className="mt-3 text-sm leading-6 text-[#d7dfdc]">
          {view.state==="WATCH_ONLY"?
            "Radar dan strategi lama sekarang disatukan; kandidat yang bertentangan dengan tren utama tidak dipromosikan.":
            view.reason}
        </p>
        <div className="mt-4 space-y-2 text-xs text-[#c5d0cb]">
          <div className="flex justify-between border-b border-[#353d42] pb-2">
            <span>Strategi lama terpantau</span><b>{view.strategyWatchCount} / 6</b>
          </div>
          <div className="flex justify-between border-b border-[#353d42] pb-2">
            <span>BUY / SELL watch</span><b>{view.bullWatchCount} / {view.bearWatchCount}</b>
          </div>
          <div className="flex justify-between border-b border-[#353d42] pb-2">
            <span>Konflik arah</span><b>{view.conflictingCount}</b>
          </div>
          <div className="flex justify-between">
            <span>Entry siap dieksekusi</span>
            <b className="text-[#e8ccab]">BELUM</b>
          </div>
        </div>
        <p className="mt-4 text-[11px] leading-5 text-[#aab5b5]">
          Backtest tiga strategi TikTok sebelumnya negatif. Status WATCH
          adalah informasi riset, bukan rekomendasi transaksi.
        </p>
      </div>
    </div>
    {view.alternatives.length>0&&<details className="mt-4 rounded-xl border border-[#333d40] p-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#cad6d2]">
        Lihat {view.alternatives.length} zona alternatif
      </summary>
      <div className="mt-2">
        {view.alternatives.map(i=><CompactRow key={i.id} item={i}/>)}
      </div>
    </details>}
    {active&&<p className="mt-4 rounded-lg bg-[#252e30] p-3 text-xs leading-5 text-[#c6d3cb]">
      Setup teknikal lama juga terdeteksi ({technical.orderType}):
      entry {n(technical.entry)}, SL {n(technical.stopLoss)},
      TP {n(technical.takeProfit)}. Tetap rencana riset,
      bukan konfirmasi fill/order broker.
    </p>}
    <p className="mt-3 text-[11px] leading-5 text-[#a7b5b2]">
      Tidak ada order otomatis, confidence buatan, atau rekomendasi BUY/SELL
      yang dibenarkan hanya oleh jumlah strategi. Penyaringan news dan data LIVE
      tetap wajib.
    </p>
  </section>;
}
