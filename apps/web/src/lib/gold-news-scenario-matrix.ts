/**
 * Presentation-only qualitative macro scenario matrices. NEVER interpret
 * these rows as actual/forecast, a measured probability, or broker orders.
 *
 * CPI numeric example was provided by the user, and is explicitly labelled
 * illustrative rather than a universal core/headline inflation threshold.
 */
import type {UsMacroKind} from "./us-macro-high-impact.ts";

export type MacroCaseSignal=
  "STRONG BUY"|"BUY"|"WAIT"|"WAIT / SELL BIAS"|"SELL"|"STRONG SELL";
export type MacroCaseRow={
  inputs:[string,string,string];signal:MacroCaseSignal;
};
export type MacroCaseMatrix={
  kind:UsMacroKind;
  headers:[string,string,string];
  rows:MacroCaseRow[];
  description:string;
  metricCaveat:string;
};
const row=(a:string,b:string,c:string,signal:MacroCaseSignal):MacroCaseRow=>({
  inputs:[a,b,c],signal,
});
export function macroScenarioMatrix(kind:UsMacroKind):MacroCaseMatrix{
  switch(kind){
    case "CPI":return {
      kind,headers:["Core CPI MoM","Core CPI YoY","CPI MoM"],
      description:"Ilustrasi skenario CPI dari contoh pengguna. Angka BUKAN forecast, actual, atau ambang baku CPI terbaru.",
      metricCaveat:"Kekuatan sinyal bersifat ilustratif; hasil aktual harus dibandingkan dengan konsensus terverifikasi, terutama core CPI.",
      rows:[
        row("0,1%","2,8%","−0,2%","STRONG BUY"),
        row("0,1%","2,9%","−0,1%","BUY"),
        row("0,2%","2,9%","−0,1%","WAIT / SELL BIAS"),
        row("0,3%","2,9%","−0,1%","SELL"),
        row("0,3%","3,0%","0,0%","STRONG SELL"),
        row("0,4%","3,1%","0,1%","STRONG SELL"),
      ],
    };
    case "PPI":return {
      kind,headers:["Core PPI vs konsensus","Headline PPI vs konsensus","Revisi/tren inflasi"],
      description:"Skenario relatif terhadap konsensus pasar; nilai forecast dan aktual PPI belum diumpankan oleh kalender resmi.",
      metricCaveat:"PPI bukan CPI. Tekanan biaya produsen dapat diteruskan secara tidak penuh ke inflasi konsumen; perhatikan yield USD.",
      rows:[
        row("Lebih rendah","Lebih rendah","Revisi turun","STRONG BUY"),
        row("Lebih rendah","Sesuai","Tidak memperkuat inflasi","BUY"),
        row("Sesuai","Lebih tinggi","Sinyal campuran","WAIT"),
        row("Lebih tinggi","Sesuai","Tekanan inti naik","SELL"),
        row("Lebih tinggi","Lebih tinggi","Revisi naik","STRONG SELL"),
      ],
    };
    case "NFP":return {
      kind,headers:["Payroll vs konsensus","Upah vs konsensus","Pengangguran"],
      description:"Skenario NFP bersyarat; perubahan payroll, upah, pengangguran dan revisi harus ditafsirkan bersama.",
      metricCaveat:"Revisi payroll bulan sebelumnya dapat mengubah kesimpulan dari headline NFP.",
      rows:[
        row("Jauh lebih rendah","Lebih rendah","Naik","STRONG BUY"),
        row("Lebih rendah","Sesuai","Sesuai/naik","BUY"),
        row("Lebih tinggi","Lebih rendah","Naik","WAIT"),
        row("Lebih tinggi","Sesuai","Tetap/turun","SELL"),
        row("Jauh lebih tinggi","Lebih tinggi","Turun","STRONG SELL"),
      ],
    };
    case "FOMC":return {
      kind,headers:["Keputusan vs ekspektasi","Dot plot/statement","Konferensi pers"],
      description:"FOMC membutuhkan perbandingan dengan ekspektasi suku bunga, proyeksi, dan pernyataan; jam statement tidak dipastikan oleh kalender rapat.",
      metricCaveat:"Tidak ada jam keputusan resmi atau hasil meeting terverifikasi dari kalender tanggal saja.",
      rows:[
        row("Lebih dovish","Lebih dovish","Mendukung easing","STRONG BUY"),
        row("Sesuai","Dovish","Tidak berlawanan","BUY"),
        row("Sesuai","Campuran","Belum jelas","WAIT"),
        row("Sesuai","Hawkish","Menegaskan hawkish","SELL"),
        row("Lebih hawkish","Lebih hawkish","Menegaskan hawkish","STRONG SELL"),
      ],
    };
    case "PCE":return {
      kind,headers:["Core PCE vs konsensus","Headline PCE vs konsensus","Revisi/komponen"],
      description:"Skenario PCE berdasarkan selisih terhadap konsensus (bukan angka forecast yang dihasilkan aplikasi).",
      metricCaveat:"Core PCE dan rincian konsumsi perlu diperiksa; beda arah komponen dapat menghasilkan WAIT.",
      rows:[
        row("Lebih rendah","Lebih rendah","Menurun","STRONG BUY"),
        row("Lebih rendah","Sesuai","Stabil","BUY"),
        row("Sesuai","Lebih tinggi","Campuran","WAIT"),
        row("Lebih tinggi","Sesuai","Stabil/naik","SELL"),
        row("Lebih tinggi","Lebih tinggi","Meningkat","STRONG SELL"),
      ],
    };
    case "GDP":return {
      kind,headers:["GDP vs konsensus","Inflasi dalam GDP","Revisi"],
      description:"Skenario GDP relatif terhadap forecast; dampaknya pada Gold dapat bergantung pada inflasi dan yield.",
      metricCaveat:"Pertumbuhan kuat kadang disertai inflasi lemah; arah USD/yield dapat berubah.",
      rows:[
        row("Jauh lebih lemah","Lebih rendah","Turun","STRONG BUY"),
        row("Lebih lemah","Sesuai","Netral","BUY"),
        row("Sesuai","Campuran","Campuran","WAIT"),
        row("Lebih kuat","Sesuai","Netral","SELL"),
        row("Jauh lebih kuat","Lebih tinggi","Naik","STRONG SELL"),
      ],
    };
    case "RETAIL_SALES":return {
      kind,headers:["Retail Sales vs konsensus","Core/ex-auto vs konsensus","Revisi"],
      description:"Skenario Retail Sales bersyarat; rilis konsumsi dapat mengubah ekspektasi pertumbuhan, yield dan USD.",
      metricCaveat:"Headline dan core Retail Sales dapat bertolak belakang; evaluasi revisi serta komposisi penjualan.",
      rows:[
        row("Jauh lebih rendah","Lebih rendah","Turun","STRONG BUY"),
        row("Lebih rendah","Sesuai","Stabil","BUY"),
        row("Lebih tinggi","Lebih rendah","Campuran","WAIT"),
        row("Lebih tinggi","Sesuai","Stabil","SELL"),
        row("Jauh lebih tinggi","Lebih tinggi","Naik","STRONG SELL"),
      ],
    };
    default:return {
      kind,headers:["Angka aktual","Komponen pendukung","USD / Treasury yield"],
      description:"News kompleks membutuhkan beberapa komponen yang terverifikasi. Matriks tidak memiliki model valid untuk memprediksi arah dari satu angka.",
      metricCaveat:"Data, sumber, dan konteks pasar wajib diperiksa; semua baris tetap WAIT.",
      rows:[
        row("Belum tersedia","Belum lengkap","Belum dikonfirmasi","WAIT"),
        row("Di atas forecast","Komponen campuran","Belum dikonfirmasi","WAIT"),
        row("Di bawah forecast","Komponen campuran","Belum dikonfirmasi","WAIT"),
      ],
    };
  }
}
