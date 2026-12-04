/**
 * Frozen research observations from owner-provided HFM XAUUSDc 5y history.
 * Never use these historical aggregates to authorize a current trade.
 *
 * Source: HFM_XAUUSDc_history_5years.json.gz.partial uploaded on 2026-12-04.
 * 2021-12-04 03:00 UTC to 2026-12-04 03:00 UTC, 353982 M5 bars.
 * SHA256 of the original owner dataset is below. Backtest is OHLC only,
 * not historical tick-by-tick ASK/BID or live account executions.
 */
export const HFM_5Y_RESEARCH_AUDIT={
  sha256:"61dcd3dd38e9122d7ec81e728d0378fdfa9840237240a2185cf1c444b25f8354",
  symbol:"XAUUSDc",
  period:"2021-12-04/2026-12-04",
  methodology:"BAR_OHLC_SIMULATION_NOT_TICK_EXACT",
  releaseDecision:"KEEP_BASELINE_READ_ONLY",
  variants:[
    {key:"BASELINE",label:"V1 RR 3–5",trades:54,
      winRate:12/54,netR:0.046792762883323125,
      last12NetR:-4.641606759155302},
    {key:"TARGET_2R",label:"V2 target 2R",trades:56,
      winRate:16/56,netR:-8.812830064779863,
      last12NetR:-6.655305389292101},
    {key:"BODY_CONFIRM_0_3",label:"V2 body M5 ≥0,3 ATR",trades:39,
      winRate:9/39,netR:0.43203990892536526,
      last12NetR:-1.453535997887978},
  ],
  stress70:[
    {key:"BASELINE",trades:24,winRate:3/24,netR:-12.248120140150405},
    {key:"TARGET_2R",trades:24,winRate:5/24,netR:-9.248120140150707},
    {key:"BODY_CONFIRM_0_3",trades:17,winRate:2/17,netR:-9.189117078392908},
  ],
  limitations:[
    "Data lima tahun yang sama telah ditinjau sebelum pemilihan kandidat; bukan out-of-sample independen.",
    "Tahun 2022–2024 hampir tidak memberi transaksi untuk baseline 50 points; sampel terlalu sedikit.",
    "Skenario 70 points tetap rugi pada seluruh varian; belum memenuhi syarat promosi.",
    "Hasil berasal dari OHLC HFM dengan rekonstruksi spread, bukan tick path dan fill order asli.",
  ],
} as const;
