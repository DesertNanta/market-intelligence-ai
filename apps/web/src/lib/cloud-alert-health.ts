/** Pure operational status for Gold API independent spot and owner-specific
 * Telegram receipt metadata. Never infer live broker ticks, profit or orders.
 */
export type CloudHealthResult={
  spot:{status:"FRESH"|"DELAYED"|"STALE"|"UNAVAILABLE";
    observedAt:string|null;receivedAt:string|null;price:number|null;
    ageMinutes:number|null;sampleGapMinutes:number|null;explanation:string};
  telegram:{status:"ENABLED"|"DISABLED";momentumEnabled:boolean;
    recentSent:number;recentPending:number;recentFailed:number;
    latestDeliveredAt:string|null;explanation:string};
  priceWatches:{active:number;triggered:number};
  momentum:{status:"WAIT"|"WATCH_UP"|"WATCH_DOWN";valid:boolean;
    sampleCount:number;changePct:number|null;explanation:string};
  news:{armed:number;recentSent:number};
  history:{source:string;state:string;queuedAt:string;sentAt:string|null}[];
};
type Quote={observed_at:string;received_at:string|null;price_usd_oz:string|number};
type Prefs={enabled:boolean;momentum_enabled:boolean};
type Momentum={state:string;source_observed_at:string|null;change_pct:string|number|null;
 sample_count:number;explanation:string;evaluated_at:string};
type Row={status:string};
type Receipt={source:string;state:string;queued_at:string;sent_at:string|null;
 updated_at:string};
type Input={latestQuote:Quote|null;previousQuote:Quote|null;
  prefs:Prefs|null;momentum:Momentum|null;watches:Row[];
  receipts:Receipt[];news:Row[]};
const epoch=(v:string|null|undefined)=>v?Date.parse(v):NaN;
const validPrice=(v:string|number)=>Number.isFinite(Number(v))&&
  Number(v)>100&&Number(v)<100000;
export function assessCloudAlertHealth(input:Input,now:Date=new Date()):CloudHealthResult{
  const t=now.getTime();
  const latest=input.latestQuote;
  const lastAt=epoch(latest?.observed_at);
  const oldAt=epoch(input.previousQuote?.observed_at);
  const age=Number.isFinite(lastAt)?(t-lastAt)/60000:NaN;
  const gap=Number.isFinite(oldAt)&&Number.isFinite(lastAt)?
    (lastAt-oldAt)/60000:NaN;
  const quoteValid=!!latest&&validPrice(latest.price_usd_oz)&&
    Number.isFinite(age)&&age>=-0.5&&
    (!Number.isFinite(gap)||(gap>0&&gap<=5));
  const spotStatus=!quoteValid?"UNAVAILABLE":
    age<=3?"FRESH":age<=6?"DELAYED":"STALE";
  const explanation={
    FRESH:"Sampel Gold API terbaru masih dalam batas 3 menit. Ini bukan harga HFM.",
    DELAYED:"Sampel berumur 3–6 menit. Potensi alarm terlambat; jangan anggap real-time.",
    STALE:"Sampel berumur lebih dari 6 menit. Pemantauan tidak boleh dianggap real-time.",
    UNAVAILABLE:"Sumber harga tidak valid, tanggal tidak konsisten, atau sampel hilang.",
  }[spotStatus];
  const receipts=input.receipts.filter(r=>
    ["GOLD_LEVEL","GOLD_MOMENTUM"].includes(r.source)&&
    ["SENT","PENDING","INFLIGHT","RETRY","FAILED"].includes(r.state)&&
    Number.isFinite(epoch(r.queued_at))&&epoch(r.queued_at)<=t+30000
  );
  const inDay=receipts.filter(r=>t-epoch(r.queued_at)<=24*3600_000);
  const sent=inDay.filter(r=>r.state==="SENT");
  const failed=inDay.filter(r=>r.state==="FAILED");
  const pending=inDay.filter(r=>["PENDING","INFLIGHT","RETRY"].includes(r.state));
  const latestDelivered=receipts.filter(r=>r.state==="SENT"&&Number.isFinite(epoch(r.sent_at)))
    .sort((a,b)=>epoch(b.sent_at)-epoch(a.sent_at))[0]?.sent_at??null;
  const m=input.momentum;
  const momentumFresh=!!m&&
    Number.isFinite(epoch(m.source_observed_at))&&
    Number.isFinite(epoch(m.evaluated_at))&&
    t-epoch(m.source_observed_at)>=-30000&&
    t-epoch(m.source_observed_at)<=3*60000&&
    t-epoch(m.evaluated_at)>=-30000&&
    t-epoch(m.evaluated_at)<=3*60000;
  return {
    spot:{status:spotStatus,observedAt:latest?.observed_at??null,
      receivedAt:latest?.received_at??null,
      price:quoteValid?Number(latest?.price_usd_oz):null,
      ageMinutes:Number.isFinite(age)?Math.round(age*10)/10:null,
      sampleGapMinutes:Number.isFinite(gap)?Math.round(gap*10)/10:null,
      explanation},
    telegram:{status:input.prefs?.enabled?"ENABLED":"DISABLED",
      momentumEnabled:Boolean(input.prefs?.momentum_enabled),
      recentSent:sent.length,recentPending:pending.length,
      recentFailed:failed.length,latestDeliveredAt:latestDelivered,
      explanation:input.prefs?.enabled?
        "Pengaturan Telegram aktif. Pesan baru hanya dikirim jika pemicu valid. SENT adalah ACK dari Telegram, bukan bukti pesan dibaca.":
        "Izin Telegram belum aktif. Tidak akan ada pesan otomatis untuk akun ini."},
    priceWatches:{active:input.watches.filter(w=>w.status==="ACTIVE").length,
      triggered:input.watches.filter(w=>w.status==="TRIGGERED").length},
    momentum:{status:momentumFresh&&["WAIT","WATCH_UP","WATCH_DOWN"].includes(m!.state)
        ?m!.state as "WAIT"|"WATCH_UP"|"WATCH_DOWN":"WAIT",
      valid:momentumFresh,
      sampleCount:m?.sample_count??0,
      changePct:momentumFresh&&m?.change_pct!==null&&m?.change_pct!==undefined?
        Number(m.change_pct):null,
      explanation:momentumFresh?m!.explanation:
        "Analisis momentum belum segar. Tidak ada kandidat WATCH yang dapat dipercaya."},
    news:{armed:input.news.filter(n=>["ARMED","INFLIGHT","RETRY"].includes(n.status)).length,
      recentSent:input.news.filter(n=>n.status==="SENT").length},
    history:receipts.slice(0,10).map(r=>({source:r.source,state:r.state,
      queuedAt:r.queued_at,sentAt:r.sent_at})),
  };
}
