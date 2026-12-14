export type NewsKind = "CPI" | "PPI";
export type NewsScenarioInput = {
  previous: number | null;
  forecast: number | null;
  actual: number | null;
  ppiPrevious?: number | null;
  ppiLatest?: number | null;
  corePcePrevious?: number | null;
  corePceLatest?: number | null;
  priceConfirmed?: boolean;
  spreadChecked?: boolean;
  /** Schedule is confirmed and the 45-minute release blackout has ended. */
  releaseWindowPassed?: boolean;
  /** Manual data input provenance is acknowledged; not a server-side verification. */
  actualSourceConfirmed?: boolean;
};
export type NewsScenarioResult = {
  phase: "PRE_RELEASE" | "POST_RELEASE";
  bias: "DOVISH" | "HAWKISH" | "MIXED" | "UNKNOWN";
  decision: "WAIT" | "BUY_CANDIDATE" | "SELL_CANDIDATE";
  reasons: string[];
  surprise: number | null;
};
const valid = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= -10 && n <= 100;

/** Educational scenario classification only; not a probability or execution signal. */
export function analyzeInflationRelease(input: NewsScenarioInput, kind: NewsKind): NewsScenarioResult {
  const seriesLabel = kind === "PPI" ? "Headline PPI" : "Core CPI";
  const { previous, forecast, actual } = input;
  const reasons: string[] = [];
  if (!valid(previous) || !valid(forecast) || (actual !== null && !valid(actual))) {
    return { phase: actual === null ? "PRE_RELEASE" : "POST_RELEASE", bias: "UNKNOWN", decision: "WAIT", surprise: null, reasons: [`Data ${seriesLabel} tidak lengkap atau di luar rentang; periksa sumber resmi.`] };
  }
  const down = forecast < previous - 0.000001;
  const up = forecast > previous + 0.000001;
  let dovish = down ? 1 : 0;
  let hawkish = up ? 1 : 0;
  reasons.push(down ? `${seriesLabel}: forecast lebih rendah dari previous.` : up ? `${seriesLabel}: forecast lebih tinggi dari previous.` : `${seriesLabel}: forecast tidak berubah dari previous.`);
  if (valid(input.ppiPrevious) && valid(input.ppiLatest)) {
    if (input.ppiLatest < input.ppiPrevious) { dovish++; reasons.push(kind === "PPI" ? "Core PPI melambat (konteks dovish)." : "PPI melambat (konteks dovish)."); }
    else if (input.ppiLatest > input.ppiPrevious) { hawkish++; reasons.push(kind === "PPI" ? "Core PPI meningkat (konteks hawkish)." : "PPI meningkat (konteks hawkish)."); }
  }
  if (valid(input.corePcePrevious) && valid(input.corePceLatest)) {
    if (input.corePceLatest < input.corePcePrevious) { dovish++; reasons.push("Core PCE melambat."); }
    else if (input.corePceLatest > input.corePcePrevious) { hawkish++; reasons.push("Core PCE meningkat."); }
  }
  const bias = dovish > hawkish ? "DOVISH" : hawkish > dovish ? "HAWKISH" : "MIXED";
  if (actual === null) {
    reasons.push("Data aktual belum tersedia: tidak boleh menganggap forecast sebagai hasil rilis atau memberi probabilitas 81% tanpa kalibrasi.");
    return { phase: "PRE_RELEASE", bias, decision: "WAIT", reasons, surprise: null };
  }
  const surprise = Math.round((actual - forecast) * 1000) / 1000;
  if (Math.abs(surprise) < 0.000001) {
    reasons.push("Aktual sesuai forecast. Tanpa kejutan inflasi; arah harga tidak dapat ditentukan dari angka ini saja.");
    return { phase: "POST_RELEASE", bias, decision: "WAIT", reasons, surprise };
  }
  const direction = surprise < 0 ? "BUY_CANDIDATE" : "SELL_CANDIDATE";
  reasons.push(surprise < 0 ? "Aktual di bawah forecast: kejutan inflasi lebih dingin, kondisional mendukung gold." : "Aktual di atas forecast: kejutan inflasi lebih panas, kondisional menekan gold.");
  if (!input.releaseWindowPassed || !input.actualSourceConfirmed) {
    reasons.push("Rilis resmi belum terkonfirmasi, blackout 45 menit belum lewat, atau sumber actual belum dinyatakan. Tetap WAIT.");
    return { phase: "POST_RELEASE", bias, decision: "WAIT", reasons, surprise };
  }
  if (!input.priceConfirmed || !input.spreadChecked) {
    reasons.push("Belum ada konfirmasi arah harga dan/atau verifikasi spread. Tahan entry selama spike/slippage.");
    return { phase: "POST_RELEASE", bias, decision: "WAIT", reasons, surprise };
  }
  reasons.push("Konfirmasi diisi manual, bukan feed terverifikasi. Periksa revisi, yield, USD, dan manajemen risiko sebelum memutuskan.");
  return { phase: "POST_RELEASE", bias, decision: direction, reasons, surprise };
}

/** Backward-compatible Core CPI analysis. */
export function analyzeCoreCpi(input: NewsScenarioInput): NewsScenarioResult {
  return analyzeInflationRelease(input, "CPI");
}
