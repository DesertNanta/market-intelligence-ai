import type {CloudIdxReport,CloudIdxCandidate} from "./cloud-idx-daily-research.ts";

export type CloudIdxDailySnapshot={
  status:"NOT_RUN"|"RUNNING"|"READY"|"WAIT"|"PARTIAL"|"UNAVAILABLE"|"STALE";
  generatedAt:string|null;
  runDate:string|null;
  scope:string;
  mode:"EODHD_SCREENER"|"CURATED_IDX_SAMPLE"|"NONE";
  selected:number;analyzed:number;fundamentalsRequested:number;
  topCandidates:CloudIdxCandidate[];
  explanation:string;
};
type DBRow={run_date:string|null;status:string;generated_at:string|null;report:unknown};
const empty=(status:CloudIdxDailySnapshot["status"],message:string,
  runDate:string|null=null,generatedAt:string|null=null):CloudIdxDailySnapshot=>({
  status,generatedAt,runDate,scope:"Cakupan belum terverifikasi.",
  mode:"NONE",selected:0,analyzed:0,fundamentalsRequested:0,
  topCandidates:[],explanation:message,
});
const rec=(x:unknown):x is Record<string,unknown>=>
  typeof x==="object"&&x!==null&&!Array.isArray(x);
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const allowable=(x:unknown):x is CloudIdxCandidate=>rec(x)&&
  typeof x.symbol==="string"&&/^[A-Z0-9]{2,7}$/.test(x.symbol)&&
  typeof x.name==="string"&&x.name.length<=100&&
  typeof x.date==="string"&&/^20\d{2}-\d{2}-\d{2}$/.test(x.date)&&
  typeof x.score==="number"&&x.score>=0&&x.score<=100&&
  positive(x.close)&&x.close>50&&positive(x.entry)&&
  positive(x.stopLoss)&&positive(x.takeProfit1)&&
  x.stopLoss<x.entry&&x.entry<x.takeProfit1&&
  x.entry<x.close&&x.entry>=x.close*0.92;

export function validateCloudIdxDailySnapshot(
  row:DBRow|null,now:Date=new Date(),
):CloudIdxDailySnapshot{
  if(!row)return empty("NOT_RUN",
    "Belum ada hasil pemindaian BEI harian. Jadwal berjalan setelah penutupan pasar.");
  if(row.status==="RUNNING")return empty("RUNNING",
    "Pemeriksaan EODHD sedang berlangsung; belum ada kandidat terverifikasi.",
    row.run_date,row.generated_at);
  const report=row.report;
  if(!rec(report)||report.version!=="IDX_DAILY_CLOUD_V1"||
    report.source!=="EODHD"||report.status!==row.status||
    !["READY","WAIT","PARTIAL","UNAVAILABLE"].includes(row.status)||
    !Number.isFinite(now.getTime())||!row.generated_at)
    return empty("UNAVAILABLE",
      "Data riset harian tidak sah atau belum lengkap.",row.run_date,row.generated_at);
  const generated=Date.parse(row.generated_at);
  const reportTime=Date.parse(String(report.generatedAt??""));
  const age=now.getTime()-generated;
  if(!Number.isFinite(generated)||!Number.isFinite(reportTime)||
    generated-reportTime< -30_000||generated-reportTime>3*3600_000||
    age< -30_000||age>96*3600_000)
    return empty("STALE",
      "Hasil scan lebih lama dari 96 jam atau timestamp tidak konsisten. Jangan memakai kandidat lama.",
      row.run_date,row.generated_at);
  const mode=report.mode;
  const list=report.topCandidates;
  const note=report.note;
  if(!["EODHD_SCREENER","CURATED_IDX_SAMPLE","NONE"].includes(String(mode))||
    !Array.isArray(list)||list.length>3||
    (row.status!=="READY"&&list.length!==0)||
    !list.every(allowable)||
    typeof note!=="string"||note.length>800||
    typeof report.scope!=="string"||report.scope.length>700)
    return empty("UNAVAILABLE","Struktur hasil EODHD tidak dapat diverifikasi.",
      row.run_date,row.generated_at);
  const selected=Number(report.selected),analyzed=Number(report.analyzed),
    funds=Number(report.fundamentalsRequested);
  if(![selected,analyzed,funds].every(Number.isSafeInteger)||
    selected<0||selected>6||analyzed<0||analyzed>selected||
    funds<0||funds>3||list.length>funds)
    return empty("UNAVAILABLE","Jumlah pemeriksaan melebihi batas yang diizinkan.",
      row.run_date,row.generated_at);
  if(row.status==="READY"&&list.length===0)
    return empty("UNAVAILABLE","Status READY tanpa kandidat terverifikasi.",
      row.run_date,row.generated_at);
  return {status:row.status as CloudIdxDailySnapshot["status"],
    generatedAt:row.generated_at,runDate:row.run_date,
    scope:report.scope,
    mode:mode as CloudIdxDailySnapshot["mode"],
    selected,analyzed,fundamentalsRequested:funds,
    topCandidates:row.status==="READY"?list:[],
    explanation:note,
  };
}
