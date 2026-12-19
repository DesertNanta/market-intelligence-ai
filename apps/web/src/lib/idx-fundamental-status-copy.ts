export type WatchFundamentalStatus="PASS"|"FAIL"|"UNAVAILABLE";

export function idxWatchFundamentalExplanation(status:WatchFundamentalStatus):string{
  switch(status){
    case "PASS":
      return "Rasio dan laporan lolos filter fundamental yang tersedia, tetapi RVOL20 belum terkonfirmasi. Trading tetap WAIT; fundamental PASS bukan perintah BUY.";
    case "FAIL":
      return "Data fundamental berhasil diperiksa, tetapi satu atau lebih aturan fundamental tidak terpenuhi. Trading tetap WAIT.";
    case "UNAVAILABLE":
      return "Akses atau data fundamental EODHD belum dapat diverifikasi. Ini BUKAN berarti fundamental emiten buruk atau lolos. Trading tetap WAIT.";
  }
}
