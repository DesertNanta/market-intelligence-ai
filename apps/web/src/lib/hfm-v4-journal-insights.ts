/**
 * Forward research journal: per-session descriptive insights and local
 * backup restoration. No returns are inferred from unfilled paper signals.
 * A file imported here is NOT broker-verified and never changes a reviewed
 * record already present in the local account's browser.
 */
import {
  readV4ForwardRecords,v4ForwardStats,
  type HfmV4ForwardEntry,type HfmV4ForwardStats,
} from "./hfm-v4-forward-journal.ts";
import {HFM_V4_VERSION} from "./hfm-v4-paper-signal.ts";
import {v4ObservedLevelStats} from "./hfm-v4-paper-monitor.ts";

const BACKUP_SCHEMA="HFM_V4_FORWARD_PAPER_LOCAL_V1";
const MAX_BACKUP_CHARS=4_000_000;
const MAX_RECORDS=5000;
const SLOTS=[
  {label:"06.00–10.00",start:6,end:10},
  {label:"10.00–14.00",start:10,end:14},
  {label:"14.00–18.00",start:14,end:18},
  {label:"18.00–22.00",start:18,end:22},
] as const;

export type V4SessionInsight={
  label:string;
  signals:number;
  stats:HfmV4ForwardStats;
  tpTouched:number;slTouched:number;withDataGap:number;
};

export function v4SessionInsights(
  entries:HfmV4ForwardEntry[],
):V4SessionInsight[]{
  return SLOTS.map(({label,start,end})=>{
    const inWindow=entries.filter(x=>{
      const timestamp=Date.parse(x.capturedAt);
      if(!Number.isFinite(timestamp))return false;
      const hour=(new Date(timestamp).getUTCHours()+8)%24;
      return hour>=start&&hour<end;
    });
    const observed=v4ObservedLevelStats(inWindow);
    return {
      label,signals:inWindow.length,stats:v4ForwardStats(inWindow),
      tpTouched:observed.tpObserved,slTouched:observed.slObserved,
      withDataGap:observed.withDataGap,
    };
  });
}
export type V4JournalImportPlan={
  records:HfmV4ForwardEntry[];
  added:number;
  alreadyPresent:number;
  legacyWithoutAccountId:boolean;
};

const plainRecord=(v:unknown):v is Record<string,unknown>=>(
  typeof v==="object"&&v!==null&&!Array.isArray(v)
);
const validDate=(s:unknown):s is string=>
  typeof s==="string"&&s.length>=20&&s.length<=35&&
  Number.isFinite(Date.parse(s));
const positive=(v:unknown):v is number=>
  typeof v==="number"&&Number.isFinite(v)&&v>0;

/**
 * A strict, all-or-nothing import. Existing records win all conflicts:
 * no imported JSON may retroactively edit a previously reviewed result.
 * This is a backup of self-reported paper research, not actual trade history.
 */
export function planV4JournalRestore(
  existing:HfmV4ForwardEntry[],raw:string,accountId:string,
):V4JournalImportPlan{
  if(typeof raw!=="string"||raw.length>MAX_BACKUP_CHARS)
    throw Error("File terlalu besar. Batas cadangan 4 MB.");
  let parsed:unknown;
  try{parsed=JSON.parse(raw);}catch{
    throw Error("File bukan JSON yang valid.");
  }
  if(!plainRecord(parsed)||parsed.schema!==BACKUP_SCHEMA||
     !Array.isArray(parsed.records))
    throw Error("File bukan cadangan jurnal V4 yang didukung.");
  if(parsed.accountId!==undefined&&parsed.accountId!==accountId)
    throw Error("Cadangan berasal dari akun login lain.");
  if(parsed.records.length>MAX_RECORDS)
    throw Error("Cadangan melebihi 5.000 sinyal.");
  if(parsed.records.length===0)
    throw Error("Cadangan tidak berisi sinyal.");
  for(const row of parsed.records){
    if(!plainRecord(row)||
      row.strategy!==HFM_V4_VERSION||row.symbol!=="XAUUSDc"||
      (row.side!=="BUY"&&row.side!=="SELL")||
      !validDate(row.capturedAt)||!validDate(row.candleAt)||
      !validDate(row.quoteAt)||!positive(row.entry)||
      !positive(row.stopLoss)||!positive(row.takeProfit)||
      typeof row.spread!=="number"||!Number.isFinite(row.spread)||
      row.spread<0||!positive(row.plannedRr))
      throw Error("Ada sinyal dengan data tidak lengkap atau versi tidak sesuai.");
    if(Math.abs(Date.parse(row.capturedAt)-Date.parse(row.quoteAt))>15000)
      throw Error("Ada catatan waktu sinyal yang tidak konsisten.");
    if(row.side==="BUY"
      ?!(row.stopLoss<row.entry&&row.takeProfit>row.entry)
      :!(row.stopLoss>row.entry&&row.takeProfit<row.entry))
      throw Error("Ada level SL/TP yang tidak sesuai arah sinyal.");
    if(row.outcome==="REVIEWED"){
      if(!positive(row.exitPrice)||!validDate(row.reviewedAt)||
         Date.parse(row.reviewedAt)<Date.parse(row.capturedAt)+60000)
        throw Error("Ada hasil manual yang tidak lengkap.");
    }else if(row.outcome==="SKIPPED"){
      if(!validDate(row.reviewedAt))
        throw Error("Ada catatan tidak diambil tanpa waktu pemeriksaan.");
    }else if(row.outcome!=="PENDING")
      throw Error("Status hasil jurnal tidak dikenali.");
  }
  const restored=readV4ForwardRecords(JSON.stringify(parsed.records));
  if(restored.length!==parsed.records.length)
    throw Error("Cadangan memiliki duplikat atau data tidak valid; tidak ada yang dipulihkan.");
  // Validate level touch provenance if present; legacy backups may have none.
  for(let i=0;i<restored.length;i++){
    const source=parsed.records[i] as Record<string,unknown>;
    const target=restored[i];
    if(source.levelTouch!==undefined&&!target.levelTouch)
      throw Error("Ada pengamatan TP/SL tidak valid pada file.");
    if(source.lastObservedQuoteAt!==undefined&&!target.lastObservedQuoteAt)
      throw Error("Ada timestamp observasi tidak valid pada file.");
  }
  const ids=new Set(existing.map(x=>x.id));
  const additions=restored.filter(x=>!ids.has(x.id));
  if(existing.length+additions.length>MAX_RECORDS)
    throw Error("Jurnal akan melebihi 5.000 sinyal. Ekspor cadangan sebelum melanjutkan.");
  return {
    records:[...existing,...additions].sort(
      (a,b)=>Date.parse(a.capturedAt)-Date.parse(b.capturedAt)),
    added:additions.length,
    alreadyPresent:restored.length-additions.length,
    legacyWithoutAccountId:parsed.accountId===undefined,
  };
}
