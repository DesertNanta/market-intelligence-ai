/**
 * Directional PRE-news research advice, only derived from independently
 * source-verified daily macro context; not a forecast, order or live fill.
 * The BUY/SELL scenario is hypothetical until actual and consensus arrive.
 */
import type {UsMacroKind} from "./us-macro-high-impact.ts";
import type {GoldFundamentalOutlook} from "./gold-fundamental-evidence.ts";

export type PreNewsPhase="PRE_RELEASE"|"BLACKOUT"|"POST_RELEASE"|
  "DATE_ONLY"|"NO_EVENT";
export type GoldPreNewsAdvice={
  phase:PreNewsPhase;
  direction:"BUY"|"SELL"|"WAIT";
  heading:string;
  recommendation:string;
  reason:string;
  scenarioBuy:string;
  scenarioSell:string;
  countdownMinutes:number|null;
  reviewAtUTC:string|null;
  confidence:"LOW"|"LOW_MODERATE"|"NOT_ESTIMATED";
  orderAction:"WAIT";tradeReady:false;
};
function cases(kind:UsMacroKind):[string,string]{
  switch(kind){
    case "CPI":case "PPI":case "PCE":
      return [
        "Jika inflasi inti/utama lebih rendah dari konsensus, perhatikan reaksi Gold yang menguat.",
        "Jika inflasi inti/utama lebih tinggi dari konsensus, perhatikan reaksi Gold yang melemah.",
      ];
    case "NFP":
      return [
        "Payroll dan upah lebih lemah serta pengangguran naik dapat mendukung Gold.",
        "Payroll dan upah lebih kuat serta pengangguran turun dapat menekan Gold.",
      ];
    case "FOMC":
      return [
        "Pernyataan, dot plot, dan konferensi Fed lebih dovish dari ekspektasi dapat mendukung Gold.",
        "Pernyataan, dot plot, dan konferensi Fed lebih hawkish dari ekspektasi dapat menekan Gold.",
      ];
    case "GDP":case "RETAIL_SALES":
      return [
        "Pertumbuhan/konsumsi lebih lemah dari konsensus dapat mendukung Gold jika yield dan USD turun.",
        "Pertumbuhan/konsumsi lebih kuat dari konsensus dapat menekan Gold jika yield dan USD naik.",
      ];
    case "UNEMPLOYMENT":case "JOBLESS_CLAIMS":
      return [
        "Pengangguran/klaim melebihi perkiraan bisa mendukung Gold jika USD/yield turun.",
        "Pengangguran/klaim di bawah perkiraan bisa menekan Gold jika USD/yield naik.",
      ];
    case "JOLTS":case "ADP":
      return [
        "Lowongan/payroll swasta lebih lemah dapat mendukung Gold jika USD/yield turun.",
        "Lowongan/payroll swasta lebih kuat dapat menekan Gold jika USD/yield naik.",
      ];
    default:
      return [
        "Kenaikan Gold memerlukan konfirmasi berbagai komponen rilis, USD dan yield.",
        "Penurunan Gold memerlukan konfirmasi berbagai komponen rilis, USD dan yield.",
      ];
  }
}
function nyDay(ms:number):string{
  const parts=new Intl.DateTimeFormat("en-CA",{
    timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
  }).formatToParts(new Date(ms));
  const get=(name:string)=>parts.find(p=>p.type===name)?.value??"";
  return get("year")+"-"+get("month")+"-"+get("day");
}
export function recommendGoldBeforeNews(
  outlook:GoldFundamentalOutlook,now:Date=new Date(),
):GoldPreNewsAdvice{
  const t=now.valueOf();
  if(!Number.isFinite(t))throw Error("Invalid clock");
  const event=outlook.event;
  const [buy,sell]=cases(event?.kind??"CPI");
  const make=(phase:PreNewsPhase,direction:"BUY"|"SELL"|"WAIT",
    recommendation:string,reason:string,minutes:number|null,
    reviewAtUTC:string|null):GoldPreNewsAdvice=>({
    phase,direction,heading:direction==="WAIT"?"WAIT · BELUM ADA BIAS KUAT":
      direction+" BIAS · PRA-NEWS",
    recommendation,reason,
    scenarioBuy:buy,scenarioSell:sell,
    countdownMinutes:minutes,reviewAtUTC,
    confidence:direction==="WAIT"?"NOT_ESTIMATED":outlook.confidence,
    orderAction:"WAIT",tradeReady:false,
  });
  if(!event)return make("NO_EVENT","WAIT",
    "Pantau jadwal resmi; belum ada saran arah spesifik.",
    outlook.reason,null,null);
  const release=Date.parse(event.atUTC);
  if(!Number.isFinite(release))return make("NO_EVENT","WAIT",
    "Waktu berita tidak dapat diverifikasi.",outlook.reason,null,null);
  const sourceOk=outlook.sourceVerified&&
    (outlook.bias==="BUY"||outlook.bias==="SELL")&&
    outlook.confidence!=="NOT_ESTIMATED";
  const dir:"BUY"|"SELL"|"WAIT"=sourceOk?outlook.bias:"WAIT";
  const directionReason=dir==="WAIT"
    ?"Yield dan proksi dolar belum mendukung satu arah dengan data terverifikasi."
    :outlook.reason;
  if(event.allDayEastern){
    const today=nyDay(t),meeting=nyDay(release);
    if(meeting<today)return make("POST_RELEASE","WAIT",
      "Tanggal rapat telah berlalu. Tinjau hasil resmi terlebih dahulu.",
      "Kalender tanggal saja tidak menyediakan waktu keputusan.",null,null);
    const isDay=meeting===today;
    return make(isDay?"BLACKOUT":"DATE_ONLY",dir,
      dir==="WAIT"
        ?"Siapkan kedua skenario dovish/hawkish; belum ada arah fundamental pasti."
        :"Skenario pra-FOMC: pantau kecenderungan "+dir+
          ", tetapi batalkan jika pernyataan/dot plot/konferensi tidak mendukungnya.",
      (isDay?"Tanggal FOMC aktif: semua entry WAIT. ":"Jam keputusan belum diverifikasi. ")+
        directionReason,null,null);
  }
  const minutes=Math.ceil((release-t)/60_000);
  if(minutes<=0){
    return make("POST_RELEASE","WAIT",
      "Rilis telah dijadwalkan berlalu. Periksa angka aktual, konsensus, dan reaksi harga; jangan gunakan bias pra-news sebagai sinyal pasca-news.",
      "Data fundamental pra-news tidak memuat hasil aktual yang terverifikasi.",
      minutes,new Date(release+45*60_000).toISOString());
  }
  const blackout=minutes<=30||outlook.newsBlackout;
  const guidance=dir==="WAIT"
    ?"Siapkan dua skenario BUY dan SELL; jangan memaksakan satu arah."
    :"Saran awal: prioritaskan skenario "+dir+
      " setelah hasil berita dan reaksi Gold mengonfirmasi. Jika data berlawanan, batalkan bias.";
  return make(blackout?"BLACKOUT":"PRE_RELEASE",dir,guidance,
    (blackout?"Jendela berita sudah dekat: ENTRY WAIT. ":"Bias konteks makro sebelum rilis. ")+
      directionReason,minutes,new Date(release+45*60_000).toISOString());
}
