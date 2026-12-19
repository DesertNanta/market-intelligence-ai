import type { ConditionalTradePlan } from "./conditional-trade-plan.ts";
import type { OfficialMacroCalendar } from "./official-macro-calendar.ts";

export type GoldMacroReview = "UNCHECKED" | "NO_HIGH_IMPACT_REPORTED" | "EVENT_TIME_RECORDED";
export type GoldManualRiskInput = {
  brokerBidUsd: number | null;
  brokerAskUsd: number | null;
  brokerQuoteTimeIso: string | null;
  maxAcceptableSpreadUsd: number | null;
  slippageAllowanceUsdPerOz: number | null;
  equityUsd: number | null;
  maxRiskPercent: number | null;
  ouncesPerLot: number | null;
  minimumLot: number | null;
  lotStep: number | null;
  macroReview: GoldMacroReview;
  calendarReviewedAtIso: string | null;
  eventTimeIso: string | null;
};

export type GoldSafetyFinding = {
  key: "PLAN" | "QUOTE" | "SPREAD" | "MACRO" | "EVENT" | "POSITION" | "OFFICIAL_CALENDAR" | "TARGET_AFTER_COST" | "CHASE";
  verdict: "BLOCK" | "WARN" | "PASS";
  explanation: string;
};

export type GoldExecutionReadiness = {
  version: "MANUAL_XAU_EXECUTION_READINESS_V1";
  clearance: "BLOCKED" | "MANUAL_REVIEW_REQUIRED";
  action: "NO_AUTOMATED_ORDER";
  brokerSource: "USER_ENTERED_UNVERIFIED";
  macroSource: "USER_CHECKED_OFFICIAL_CALENDAR_UNVERIFIED";
  checkedAt: string;
  referenceDate: string | null;
  direction: "BUY" | "SELL" | null;
  brokerSpreadUsd: number | null;
  priceRelativeToTrigger: "NOT_VERIFIED" | "APPROACHING" | "AT_OR_BEYOND";
  riskBudgetUsd: number | null;
  estimatedLots: number | null;
  estimatedOunces: number | null;
  modelRiskUsd: number | null;
  modelTp1Usd: number | null;
  modelTp2Usd: number | null;
  modeledRewardRisk1: number | null;
  modeledRewardRisk2: number | null;
  findings: GoldSafetyFinding[];
  caveats: string[];
};

const MINUTE = 60_000;
const isPositive = (x: number | null): x is number => x !== null && Number.isFinite(x) && x > 0;
const nonNegative = (x: number | null): x is number => x !== null && Number.isFinite(x) && x >= 0;
function parseTime(iso: string | null): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)
    || !/(Z|[+-]\d{2}:\d{2})$/.test(iso)) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/**
 * User-owned safety worksheet, NEVER a real-time quote/news validator.
 * Strictly blocks missing manual broker/calendar inputs. Even when every
 * checklist item is satisfied, no "EXECUTE" or verified trade signal exists.
 */
export function assessManualGoldReadiness(
  plan: ConditionalTradePlan,
  input: GoldManualRiskInput,
  now: Date = new Date(),
): GoldExecutionReadiness {
  if (!Number.isFinite(now.valueOf())) throw new Error("Waktu pemeriksaan tidak valid.");
  const issues: GoldSafetyFinding[] = [];
  const add = (key: GoldSafetyFinding["key"], verdict: GoldSafetyFinding["verdict"], explanation: string) =>
    issues.push({ key, verdict, explanation });
  const main = plan.market === "XAUUSD" && plan.symbol === "XAUUSD"
    && plan.source === "EODHD" && plan.isRealtime === false ? plan.mainSetup : null;
  const result: GoldExecutionReadiness = {
    version: "MANUAL_XAU_EXECUTION_READINESS_V1",
    clearance: "BLOCKED", action: "NO_AUTOMATED_ORDER",
    brokerSource: "USER_ENTERED_UNVERIFIED",
    macroSource: "USER_CHECKED_OFFICIAL_CALENDAR_UNVERIFIED",
    checkedAt: now.toISOString(),
    referenceDate: plan.referenceDate,
    direction: main?.direction ?? null, brokerSpreadUsd: null,
    priceRelativeToTrigger: "NOT_VERIFIED",
    riskBudgetUsd: null, estimatedLots: null, estimatedOunces: null,
    modelRiskUsd: null, modelTp1Usd: null, modelTp2Usd: null,
    modeledRewardRisk1: null, modeledRewardRisk2: null, findings: issues,
    caveats: [
      "Broker bid/ask, spesifikasi lot dan jadwal berita dimasukkan manual; aplikasi tidak memverifikasinya terhadap feed live.",
      "Pemeriksaan kalender hanya pengakuan pengguna; sumber BLS/FOMC harus dibaca sendiri, termasuk perbedaan zona waktu.",
      "Harga entry EOD bersyarat tidak sama dengan jaminan fill. Harga broker dapat meloncat, spread berubah, dan stop loss bisa gagal membatasi rugi.",
      "Lot matematis memakai snapshot broker di/luar trigger (jika ada), bukan asumsi fill EOD. Ini tetap bukan verifikasi eksekusi; cek margin, swap, likuiditas, dan spesifikasi kontrak.",
      "Skenario XAUUSD bukan instruksi trading atau rekomendasi yang telah diuji dan tervalidasi secara live.",
    ],
  };

  const date = plan.referenceDate ? Date.parse(plan.referenceDate+"T00:00:00.000Z") : NaN;
  const nowDay = Date.parse(now.toISOString().slice(0,10)+"T00:00:00.000Z");
  if (!main || plan.decision === "WAIT" || !Number.isFinite(date)
    || date > nowDay || (nowDay-date)/86_400_000 > 4) {
    add("PLAN","BLOCK",
      "Belum ada rencana BUY/SELL XAUUSD dari EODHD yang mutakhir dan lolos veto teknikal.");
  } else {
    add("PLAN","PASS",
      "Rencana teknikal historis tersedia; perlu konfirmasi ulang saat candle EOD baru diterbitkan.");
  }

  const bid = input.brokerBidUsd, ask = input.brokerAskUsd;
  const quoteTime = parseTime(input.brokerQuoteTimeIso);
  let spread: number | null = null;
  if (!isPositive(bid) || !isPositive(ask) || ask <= bid
    || quoteTime === null || quoteTime > now.valueOf()+30_000
    || now.valueOf()-quoteTime > 3*MINUTE) {
    add("QUOTE","BLOCK",
      "Masukkan bid/ask broker positif dan waktu observasi aktual dalam 3 menit terakhir (bukan harga EODHD).");
  } else {
    spread = ask-bid;
    result.brokerSpreadUsd = spread;
    add("QUOTE","PASS",
      "Snapshot bid/ask dimasukkan pengguna; tidak membuktikan kuotasi live atau order broker.");
    if (main) {
      const sidePrice = main.direction === "BUY" ? ask : bid;
      result.priceRelativeToTrigger = main.direction === "BUY"
        ? sidePrice >= main.entry ? "AT_OR_BEYOND" : "APPROACHING"
        : sidePrice <= main.entry ? "AT_OR_BEYOND" : "APPROACHING";
      if (result.priceRelativeToTrigger === "AT_OR_BEYOND") {
        const passedDistance=Math.abs(sidePrice-main.entry);
        const initialRisk=Math.abs(main.entry-main.stopLoss);
        if(passedDistance>0.25*initialRisk){
          add("CHASE","BLOCK",
            "Harga broker melewati entry lebih dari 25% jarak stop awal. Jangan mengejar breakout dengan level lama.");
        }
        if(main.direction==="BUY"?sidePrice>=main.takeProfit1:sidePrice<=main.takeProfit1){
          add("CHASE","BLOCK",
            "Harga broker sudah melewati target TP1 sebelum entry dapat diverifikasi.");
        }
        add("QUOTE","WARN",
          "Kuotasi sudah melewati/menyamai trigger; belum diketahui apakah ada crossover atau harga entry masih bisa diisi.");
      }
    }
  }

  if (spread === null || !isPositive(input.maxAcceptableSpreadUsd)
    || spread > input.maxAcceptableSpreadUsd) {
    add("SPREAD","BLOCK",
      "Isi spread maksimum USD/oz yang dapat diterima; spread broker tidak boleh melebihinya.");
  } else {
    add("SPREAD","PASS",
      "Spread snapshot masih dalam batas yang Anda masukkan, bukan ambang dari penyedia data.");
  }

  const calendarReview = parseTime(input.calendarReviewedAtIso);
  if (input.macroReview === "UNCHECKED" || calendarReview === null
    || calendarReview > now.valueOf()+30_000
    || now.valueOf()-calendarReview > 15*MINUTE) {
    add("MACRO","BLOCK",
      "Periksa kalender BLS/FOMC resmi dan catat waktu pemeriksaan dalam 15 menit terakhir.");
  } else {
    add("MACRO","WARN",
      "Pengguna telah mengisi pemeriksaan kalender manual; hasil sumber resmi otomatis dinilai terpisah dan tidak menjamin tidak ada berita lain.");
  }
  if (input.macroReview === "EVENT_TIME_RECORDED") {
    const event = parseTime(input.eventTimeIso);
    if (event === null) {
      add("EVENT","BLOCK","Isi tanggal dan jam acara berdampak tinggi (dengan zona waktu yang benar).");
    } else {
      const delta = event-now.valueOf();
      if (delta >= -30*MINUTE && delta <= 90*MINUTE) {
        add("EVENT","BLOCK",
          "BLACKOUT MANUAL: dalam 90 menit sebelum atau 30 menit sesudah event berdampak tinggi yang dicatat.");
      } else if (delta < -30*MINUTE) {
        add("EVENT","WARN",
          "Event yang dicatat sudah lewat; periksa apakah masih ada event mendatang lain.");
      } else {
        add("EVENT","WARN",
          "Event yang dicatat berada di luar jendela blackout; jadwal belum diverifikasi otomatis.");
      }
    }
  } else if (input.macroReview === "NO_HIGH_IMPACT_REPORTED") {
    add("EVENT","WARN",
      "Tidak ada event berdampak tinggi yang dilaporkan pengguna; bukan pernyataan kalender resmi kosong.");
  }

  const risk = input.maxRiskPercent;
  const equity = input.equityUsd;
  const oz = input.ouncesPerLot;
  const step = input.lotStep;
  const minimum = input.minimumLot;
  const slippage = input.slippageAllowanceUsdPerOz;
  if (!main || spread === null || !isPositive(equity) || !isPositive(risk) || risk > 5
    || !isPositive(oz) || !isPositive(step) || !isPositive(minimum)
    || !nonNegative(slippage) || step > 1 || minimum > 100) {
    add("POSITION","BLOCK",
      "Isi modal USD, risiko 0–5%, ons per lot sesuai kontrak broker, minimum lot, langkah lot, dan slippage maksimum USD/oz.");
  } else {
    const brokerSidePrice=main.direction==="BUY"?ask:bid;
    const modeledEntry=result.priceRelativeToTrigger==="AT_OR_BEYOND"&&isPositive(brokerSidePrice)
      ?brokerSidePrice:main.entry;
    const stopDistance = Math.abs(modeledEntry-main.stopLoss);
    const modelRiskPerOz = stopDistance+spread+slippage;
    const riskBudgetUsd = equity*risk/100;
    const maxTheoreticalLots = riskBudgetUsd/(modelRiskPerOz*oz);
    const allowedLots = maxTheoreticalLots >= minimum
      ? minimum+Math.floor((maxTheoreticalLots-minimum)/step+1e-9)*step
      : 0;
    const lots = Math.floor(allowedLots*1e6+1e-7)/1e6;
    result.riskBudgetUsd = riskBudgetUsd;
    if (!Number.isFinite(lots) || lots < minimum || !Number.isFinite(modelRiskPerOz)) {
      add("POSITION","BLOCK",
        "Anggaran risiko tidak cukup untuk lot minimum broker pada stop, spread dan slippage yang diasumsikan.");
    } else {
      result.estimatedLots = lots;
      result.estimatedOunces = lots*oz;
      result.modelRiskUsd = lots*oz*modelRiskPerOz;
      const tp1NetPerOz=Math.abs(main.takeProfit1-modeledEntry)-spread-slippage;
      const tp2NetPerOz=Math.abs(main.takeProfit2-modeledEntry)-spread-slippage;
      if(!Number.isFinite(tp1NetPerOz)||!Number.isFinite(tp2NetPerOz)||
        tp1NetPerOz<=0||tp2NetPerOz<=0){
        add("TARGET_AFTER_COST","BLOCK",
          "Target TP terlampau kecil dibanding spread/slippage; tidak ada payoff positif yang dapat disimulasikan.");
      }else{
        result.modelTp1Usd=lots*oz*tp1NetPerOz;
        result.modelTp2Usd=lots*oz*tp2NetPerOz;
        result.modeledRewardRisk1=tp1NetPerOz/modelRiskPerOz;
        result.modeledRewardRisk2=tp2NetPerOz/modelRiskPerOz;
      }
      add("POSITION","WARN",
        "Lot matematis dibatasi anggaran risiko harga; cek margin, leverage, stop gap, swap dan kontrak nyata sebelum trading.");
    }
  }

  result.clearance = issues.some(item => item.verdict === "BLOCK")
    ? "BLOCKED" : "MANUAL_REVIEW_REQUIRED";
  return result;
}


/**
 * Official calendar gates manual readiness; manual self-certification can
 * NEVER override missing, stale, or blackout official feed information.
 * The maximum clearance remains MANUAL_REVIEW_REQUIRED (never GO).
 */
export function applyOfficialMacroSafety(
  manual: GoldExecutionReadiness,
  official: OfficialMacroCalendar | null,
  now: Date = new Date(),
): GoldExecutionReadiness {
  if(!Number.isFinite(now.valueOf()))throw Error("Waktu pemeriksaan kalender tidak valid.");
  const findings=[...manual.findings];
  const block=(message:string)=>findings.push({
    key:"OFFICIAL_CALENDAR",verdict:"BLOCK",explanation:message,
  });
  const warn=(message:string)=>findings.push({
    key:"OFFICIAL_CALENDAR",verdict:"WARN",explanation:message,
  });
  const fetched=official?Date.parse(official.checkedAt):NaN;
  if(!official||!Number.isFinite(fetched)||
    fetched>now.valueOf()+30_000||now.valueOf()-fetched>75*MINUTE){
    block("Kalender BLS/FOMC resmi belum berhasil diverifikasi atau telah kedaluwarsa. Tidak ada izin transaksi.");
  }else if(official.risk==="BLACKOUT"){
    block("BLACKOUT OTOMATIS: jadwal resmi BLS/FOMC menunjukkan peristiwa dalam jendela risiko konservatif.");
  }else if(official.status!=="AVAILABLE"||official.risk==="UNKNOWN"){
    block("Satu atau beberapa sumber BLS/FOMC gagal atau tidak lengkap; status berita tidak boleh dianggap aman.");
  }else{
    warn("Tidak ada blackout terdeteksi dari jadwal resmi yang berhasil diambil. Kalender bisa direvisi dan tidak menyampaikan besarnya surprise berita.");
  }
  return {
    ...manual,
    findings,
    clearance: findings.some(x=>x.verdict==="BLOCK")?"BLOCKED":"MANUAL_REVIEW_REQUIRED",
  };
}
