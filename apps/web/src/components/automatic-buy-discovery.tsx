"use client";

import { useCallback,useEffect,useState } from "react";
import Link from "next/link";
import { ArrowRight,BarChart3,RefreshCw,ShieldAlert,Sparkles } from "lucide-react";
import type { AutomaticIdxDiscoveryResponse } from "@/app/api/market/discover/route";
import { MarketStreamingChart } from "@/components/market-streaming-chart";
import { IdxEntryReadinessPanel } from "@/components/idx-entry-readiness-panel";
import type {WatchFundamentalAudit} from "@/lib/idx-watch-fundamental-cache";
import {idxWatchFundamentalExplanation} from "@/lib/idx-fundamental-status-copy";
import { summarizeIdxScreenRejections,selectIdxTechnicalWatch } from "@/lib/idx-discovery-diagnostics";

type Payload={ok:boolean;cached?:boolean;data?:AutomaticIdxDiscoveryResponse;message?:string};
const rupiah=(n:number|null,digits=0)=>n===null?"–":
  "Rp"+n.toLocaleString("id-ID",{maximumFractionDigits:digits});
export function AutomaticBuyDiscovery() {
  const [report,setReport]=useState<AutomaticIdxDiscoveryResponse|null>(null);
  const [cached,setCached]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState<string|null>(null);
  const [fundamentalChecks,setFundamentalChecks]=useState<Record<string,WatchFundamentalAudit>>({});
  const [fundamentalErrors,setFundamentalErrors]=useState<Record<string,string>>({});
  const [fundamentalBusy,setFundamentalBusy]=useState<string|null>(null);
  const checkFundamental=useCallback(async(symbol:string)=>{
    setFundamentalBusy(symbol);
    setFundamentalErrors(errors=>({...errors,[symbol]:""}));
    try{
      const res=await fetch("/api/market/fundamentals/watch",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify({symbol}),
      });
      const body=await res.json() as {
        ok:boolean;cached?:boolean;message?:string;
        data?:WatchFundamentalAudit;
      };
      if(!res.ok||!body.ok||!body.data)
        throw Error(body.message??"Pemeriksaan fundamental tidak tersedia.");
      setFundamentalChecks(previous=>({...previous,[symbol]:body.data!}));
    }catch(error){
      setFundamentalErrors(previous=>({
        ...previous,[symbol]:error instanceof Error?error.message:"Gagal memeriksa fundamental.",
      }));
    }finally{setFundamentalBusy(null);}
  },[]);
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const response=await fetch("/api/market/discover",{
        method:"GET",credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
      });
      const body=await response.json() as Payload;
      if(!response.ok||!body.ok||!body.data)
        throw Error(body.message??"Rekomendasi pasar belum tersedia.");
      setReport(body.data);
      setFundamentalChecks({});
      setFundamentalErrors({});
      setCached(Boolean(body.cached));
      // External TradingView creates an iframe. Never auto-mount it on every
      // authenticated Desk visit or EOD reload; keep only explicit selection.
      setSelected(current=>current&&body.data!.candidates.some(x=>x.symbol===current)
        ?current:null);
    }catch(cause){
      setError(cause instanceof Error?cause.message:"Gagal memuat kandidat pasar.");
    }finally{setLoading(false);}
  },[]);
  // Start after the effect callback returns. React 19 forbids a synchronous
  // setState cascade triggered directly from the effect body.
  useEffect(()=>{
    const timer=window.setTimeout(()=>{void load();},0);
    return ()=>window.clearTimeout(timer);
  },[load]);
  const technicalWatch=report?selectIdxTechnicalWatch(report.candidates):[];
  return (
    <section className="work-card p-6" aria-label="Penemuan otomatis saham BEI yang memenuhi filter BUY">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-200">MARKET DISCOVERY · IDX</p>
          <h2 className="mt-2 flex items-center gap-2 text-xl font-semibold text-white">
            <Sparkles size={20} className="text-cyan-200"/>
            Kandidat saham BUY otomatis · tanpa kode ticker
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Aplikasi mencari saham dari EODHD Screener bila paket mendukung,
            lalu memeriksa candle asli, EMA, RSI, volume, likuiditas dan risiko.
            Hanya setup BUY yang memenuhi seluruh filter muncul sebagai kandidat prioritas.
            <strong className="text-slate-100"> Tidak ada kewajiban membeli saham yang muncul.</strong>
          </p>
        </div>
        <button type="button" disabled={loading} onClick={()=>void load()}
          className="work-button">
          <RefreshCw size={16} className={loading?"animate-spin":""}/>
          {loading?"Menyaring pasar…":"Perbarui daftar"}
        </button>
      </div>
      {loading&&!report&&<p className="mt-5 text-sm text-cyan-200" role="status">
        Membaca kandidat pasar dan mengecek histori EODHD. Jumlah permintaan dibatasi.
      </p>}
      {error&&<p role="alert" className="mt-5 rounded-lg border border-rose-300/20 p-3 text-sm text-rose-200">{error}</p>}
      {report&&(
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
            <span className="work-tag">{report.mode==="EODHD_SCREENER"
              ?"Screener EODHD aktif":"Sampel saham BEI terbatas"}</span>
            <span className="work-tag">{report.testedCount} riwayat dianalisis</span>
            <span className="work-tag">{report.topBuys.length} kandidat BUY</span>
            <span className="work-tag">{cached?"Cache akun, maks. 30 menit":"Dihitung dari provider"}</span>
          </div>
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[.02] p-4">
            <p className="text-sm font-semibold text-slate-200">
              Audit penyaringan saham · sumber EODHD
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 xl:grid-cols-6">
              {([
                ["Universe diuji",report.funnel.universeSelected],
                ["Riwayat valid",report.funnel.historyAnalyzed],
                ["Teknikal lolos",report.funnel.technicalEligible],
                ["Fundamental PASS",report.funnel.fundamentalsPassed],
                ["Fundamental UNAVAILABLE",report.funnel.fundamentalsUnavailable],
                ["BUY bersyarat",report.funnel.shortlisted],
              ] as [string,number][]).map(([label,value])=>
                <div key={label} className="rounded-lg border border-white/10 p-3">
                  <p className="text-[11px] text-slate-400">{label}</p>
                  <p className="mt-1 text-xl font-semibold text-slate-100">{value}</p>
                </div>)}
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              {report.funnel.technicalEligible===0
                ? "Tidak ada saham yang lolos teknikal. Fundamental belum diminta, sehingga angka 0 Fundamental PASS / UNAVAILABLE tidak menunjukkan kualitas laporan atau akses paket Fundamental API. "
                : `Fundamental API diperiksa pada saham yang lolos teknikal (permintaan: ${report.fundamentalRequests}). `}
              Hanya hasil yang memenuhi teknikal, volume, harga di atas Rp50,
              laporan laba dua tahun berurutan, identitas emiten, mata uang
              IDR, dan rasio fundamental yang dapat masuk daftar final.
              Tidak ada pemaksaan rekomendasi jika tidak lolos.
            </p>
          </div>
          <p className="mt-3 text-xs leading-6 text-slate-400">
            {report.coverageNote} Terakhir dihitung: {new Date(report.generatedAt).toLocaleString("id-ID")}.
            Pencarian provider menggunakan {report.providerCreditsPerDiscovery} kredit Screener
            hingga {report.priceHistoryRequests} permintaan histori EOD, serta {report.fundamentalRequests} permintaan fundamental (API terpisah).
            Jika cache 30 menit masih berlaku, tombol perbarui mengembalikan snapshot yang sama.
          </p>
          {report.topBuys.length===0?(
            <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/[.03] p-5">
              <p className="font-semibold text-amber-100">Saat ini tidak ada saham yang lolos seluruh filter BUY.</p>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                {report.funnel.technicalEligible===0
                  ? "Semua saham pada sampel gagal setidaknya satu syarat teknikal, harga, likuiditas, atau kualitas EOD. Fundamental belum diuji; alasan penolakan per saham di bawah bukan penilaian laporan keuangan."
                  : "Saham yang lolos teknikal tidak semuanya memenuhi verifikasi fundamental atau pembatasan shortlist; periksa hasil dan kegagalan data di bawah."}
                {" "}WAIT hanya berlaku untuk sampel yang dianalisis, bukan seluruh pasar BEI.
              </p>
            </div>
          ):(
            <div className="mt-5 grid gap-4 xl:grid-cols-2">
              {report.topBuys.map((item,index)=>{
                const p=item.summary;
                return (
                  <article key={item.symbol}
                    className={"rounded-xl border p-5 "+(selected===item.symbol
                      ?"border-cyan-300/40 bg-cyan-300/[.045]":"border-white/10 bg-white/[.02]")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-cyan-200">KANDIDAT #{index+1}</p>
                        <p className="mt-1 text-xl font-bold text-white">{item.symbol}.JK</p>
                        <p className="mt-1 text-xs text-slate-400">{item.name}</p>
                        <p className="mt-1 text-xs text-slate-500">Sektor: {item.sector??"Belum tersedia dari Screener"}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-400">Skor filter teknikal</p>
                        <p className="mt-1 text-2xl font-bold text-cyan-200">{item.score}/100</p>
                        <p className="text-[11px] text-amber-100">Bukan peluang profit</p>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      {[
                        ["Close EOD",rupiah(p.close)],
                        ["Entry BUY bersyarat",rupiah(p.entry)],
                        ["Stop Loss",rupiah(p.stopLoss)],
                        ["Take Profit 1",rupiah(p.takeProfit1)],
                        ["Take Profit 2",rupiah(p.takeProfit2)],
                        ["RSI14 / RVOL20",
                          (p.rsi14?.toFixed(1)??"–")+" / "+(p.relativeVolume20?.toFixed(2)??"–")+"×"],
                      ].map(([label,value])=>(
                        <div key={label} className="rounded-lg border border-white/10 bg-slate-950/20 p-3">
                          <p className="text-xs text-slate-500">{label}</p>
                          <p className="mt-1 font-semibold text-slate-100">{value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 rounded-lg border border-cyan-400/20 bg-cyan-400/[.035] p-3">
                      <p className="text-xs font-semibold text-cyan-100">
                        Fundamental EODHD: {item.fundamentals?.status??"BELUM DIVERIFIKASI"}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-slate-300">
                        ROE {item.fundamentals?.roePercent?.toFixed(1)??"–"}% ·
                        Margin bersih {item.fundamentals?.netMarginPercent?.toFixed(1)??"–"}% ·
                        P/E {item.fundamentals?.peTrailing?.toFixed(1)??"–"}× ·
                        EPS {item.fundamentals?.epsIDR?.toFixed(2)??"–"} ·
                        Pertumbuhan laba tahunan {item.fundamentals?.annualNetIncomeGrowthPercent?.toFixed(1)??"–"}%
                        (laporan {item.fundamentals?.financialYear??"–"}).
                      </p>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-slate-400">
                      EOD {p.lastTradingDate} · Jarak entry {item.entryDistancePercent?.toFixed(2)??"–"}% · Jarak SL {item.stopDistancePercent?.toFixed(2)??"–"}% · QC {p.recentQuality} ·
                      estimasi nilai transaksi 20 sesi {rupiah(item.estimated20DayTurnoverIdr)} / hari.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" onClick={()=>setSelected(item.symbol)}
                        className="work-button-secondary">
                        <BarChart3 size={14}/> Tampilkan chart
                      </button>
                      <Link href={"/workspace/stock?q="+encodeURIComponent(item.symbol)}
                        className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/20 px-3 py-2 text-xs font-semibold text-cyan-200">
                        Analisis lengkap <ArrowRight size={14}/>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {report.topBuys.length===0&&(
            <section className="mt-5 rounded-xl border border-white/10 bg-white/[.02] p-5" aria-label="Saham untuk dipantau, bukan rekomendasi BUY">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-100">
                  Saham untuk dipantau · belum memenuhi syarat BUY
                </h3>
                <span className="work-tag">WAIT · EOD</span>
              </div>
              <p className="mt-2 text-xs leading-6 text-slate-400">
                Pilihan berikut hanya dari sampel dengan setup teknikal BUY historis
                yang tertahan <strong className="text-slate-200">semata-mata karena RVOL20</strong>.
                Tidak ada transaksi yang disarankan. Fundamental belum diverifikasi,
                dan RVOL rendah atau kosong tidak boleh dianggap konfirmasi entry.
                Urutan berdasarkan RVOL valid yang paling dekat ambang 0,70×,
                bukan peluang keuntungan. Pemeriksaan fundamental hanya berjalan
                setelah tombol ditekan dan hasilnya dicache per akun hingga 24 jam.
              </p>
              {technicalWatch.length===0?(
                <p className="mt-3 text-sm text-amber-200">
                  Belum ada saham dengan hanya satu hambatan RVOL20 pada sampel saat ini.
                  Jangan memaksakan BUY.
                </p>
              ):(
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  {technicalWatch.map(item=>(
                    <article key={item.symbol} className="rounded-lg border border-white/10 bg-slate-950/20 p-4">
                      <p className="text-lg font-semibold text-white">{item.symbol}.JK</p>
                      <p className="mt-1 text-xs text-slate-400">{item.name}</p>
                      <div className="mt-3 space-y-1 text-xs text-slate-300">
                        <p>Close EOD: <strong>{rupiah(item.summary.close)}</strong></p>
                        <p>RVOL20: <strong>{item.summary.relativeVolume20===null
                          ?"Tidak tersedia":item.summary.relativeVolume20.toFixed(2)+"×"}</strong> · wajib ≥0,70×</p>
                        <p>RSI14: {item.summary.rsi14?.toFixed(1)??"Tidak tersedia"}</p>
                        <p>Nilai transaksi estimasi/hari: {rupiah(item.estimated20DayTurnoverIdr)}</p>
                        <p>Tanggal EOD: {item.summary.lastTradingDate}</p>
                        <p className="text-amber-200">Fundamental: {fundamentalChecks[item.symbol]
                          ?fundamentalChecks[item.symbol].fundamental.status
                          :"BELUM DIPERIKSA"}</p>
                      </div>
                      {fundamentalChecks[item.symbol]?(
                        <div className="mt-3 rounded-lg border border-white/10 p-3 text-xs text-slate-300">
                          <p className="font-semibold text-slate-100">
                            Hasil audit fundamental (EODHD)
                          </p>
                          <p className="mt-1 text-slate-400">
                            Diperiksa: {new Date(fundamentalChecks[item.symbol].checkedAtUTC)
                              .toLocaleString("id-ID",{timeZone:"Asia/Makassar"})} WITA
                          </p>
                          {fundamentalChecks[item.symbol].fundamental.status!=="UNAVAILABLE"&&(
                            <>
                              <p>Tahun laporan: {fundamentalChecks[item.symbol].fundamental.financialYear??"—"}</p>
                              <p>ROE: {fundamentalChecks[item.symbol].fundamental.roePercent?.toFixed(1)??"—"}% ·
                                P/E: {fundamentalChecks[item.symbol].fundamental.peTrailing?.toFixed(1)??"—"}×</p>
                              <p>Margin bersih: {fundamentalChecks[item.symbol].fundamental.netMarginPercent?.toFixed(1)??"—"}% ·
                                EPS: {fundamentalChecks[item.symbol].fundamental.epsIDR?.toFixed(2)??"—"}</p>
                            </>
                          )}
                          {fundamentalChecks[item.symbol].fundamental.reasons.map((reason,index)=>(
                            <p key={index} className="mt-1 text-amber-100">{reason}</p>
                          ))}
                          <p className="mt-2 font-semibold text-amber-200">
                            {idxWatchFundamentalExplanation(fundamentalChecks[item.symbol].fundamental.status)}
                          </p>
                        </div>
                      ):(
                        <button type="button"
                          disabled={fundamentalBusy!==null}
                          onClick={()=>void checkFundamental(item.symbol)}
                          className="work-button-secondary mt-3">
                          {fundamentalBusy===item.symbol
                            ?"Memeriksa fundamental…":"Periksa fundamental secara manual"}
                        </button>
                      )}
                      {fundamentalErrors[item.symbol]&&(
                        <p role="alert" className="mt-2 text-xs text-rose-200">
                          {fundamentalErrors[item.symbol]}
                        </p>
                      )}
                      <div className="mt-3 rounded-lg border border-white/10 p-3 text-xs leading-5 text-slate-300">
                        <p className="font-semibold text-slate-100">Sumber fundamental gratis · BEI resmi</p>
                        <p className="mt-1 text-slate-400">
                          Gunakan laporan keuangan dan laporan tahunan emiten untuk
                          memeriksa laba, utang, arus kas, serta catatan auditor.
                          Cari kode <strong>{item.symbol}</strong> dan tahun laporan di portal BEI.
                          Portal resmi belum terhubung ke ekstraksi angka otomatis,
                          sehingga tidak boleh dianggap Fundamental PASS.
                        </p>
                        <a href="https://www.idx.co.id/id/perusahaan-tercatat/laporan-keuangan-dan-tahunan"
                          target="_blank" rel="noopener noreferrer"
                          className="mt-2 inline-flex items-center gap-1 font-semibold text-cyan-200">
                          Buka laporan resmi BEI <ArrowRight size={14}/>
                        </a>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <button type="button"
                          onClick={()=>setSelected(item.symbol)}
                          className="work-button-secondary">
                          <BarChart3 size={14}/> Tampilkan chart
                        </button>
                        <Link href={"/workspace/stock?q="+encodeURIComponent(item.symbol)}
                          className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-200">
                          Analisis dan chart <ArrowRight size={14}/>
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {!selected&&report.candidates.length>0&&(
            <p className="mt-4 text-xs leading-6 text-slate-400">
              Chart TradingView pihak ketiga dimuat hanya setelah menekan
              <strong> Tampilkan chart</strong> agar iframe tidak dijalankan
              otomatis saat Decision Desk dibuka.
            </p>
          )}
          {selected&&(
            <div className="mt-5 space-y-5">
              <MarketStreamingChart market="IDX" symbol={selected}/>
              {report.topBuys.filter(item=>item.symbol===selected).map(item=>(
                <IdxEntryReadinessPanel key={item.symbol+"-"+item.summary.lastTradingDate}
                  setup={{
                    market:"IDX",symbol:item.symbol,
                    referenceDate:item.summary.lastTradingDate,
                    referenceClose:item.summary.close,decision:"BUY",
                    entry:item.summary.entry,stopLoss:item.summary.stopLoss,
                    takeProfit1:item.summary.takeProfit1,vetoes:[],
                  }}/>
              ))}
            </div>
          )}
          <details open={report.topBuys.length===0} className="mt-4 rounded-xl border border-white/10 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-200">
              Mengapa saham tidak lolos? · transparansi universe dan data
            </summary>
            {report.candidates.some(item=>!item.eligibleBuy)&&(
              <div className="mt-3 rounded-lg border border-white/10 bg-slate-950/20 p-3">
                <p className="text-xs font-semibold text-slate-200">
                  Hambatan yang paling sering muncul dalam sampel
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Satu saham bisa gagal beberapa filter sekaligus. Hitungan berikut
                  menunjukkan jumlah saham yang terkena setiap alasan, bukan total transaksi
                  atau kondisi seluruh saham di BEI.
                </p>
                <div className="mt-2 space-y-1">
                  {summarizeIdxScreenRejections(report.candidates).slice(0,6).map(item=>(
                    <div key={item.reason} className="flex gap-2 text-xs leading-5 text-slate-300">
                      <span className="min-w-16 shrink-0 font-semibold text-amber-200">
                        {item.stocks} saham
                      </span>
                      <span>{item.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="mt-3 text-xs leading-6 text-slate-400">
              Hanya {report.testedCount} saham dengan histori valid dari
              {report.candidateUniverseCount} kandidat awal terhitung. Peringkat tidak
              merepresentasikan probabilitas kemenangan atau penyaringan semua saham BEI.
            </p>
            <div className="mt-3 space-y-2">
              {report.candidates.map(item=>(
                <p key={item.symbol} className="text-xs leading-6 text-slate-400">
                  {item.symbol} · Fundamental: {item.fundamentals?.status??"BELUM DIPERIKSA (belum lolos filter teknikal)"} · {item.eligibleBuy
                    ?"BUY bersyarat (teknikal + fundamental), skor "+item.score
                    :"WAIT / tidak lolos: "+item.eligibilityReasons.join("; ")}
                </p>
              ))}
              {report.errors.map(item=>(
                <p key={item.symbol} className="text-xs text-amber-200">
                  {item.symbol} · {item.code}: {item.message}
                </p>
              ))}
            </div>
          </details>
          <div className="mt-4 flex items-start gap-2 text-xs leading-6 text-amber-100">
            <ShieldAlert size={16} className="mt-1 shrink-0"/>
            {report.notes.join(" ")} Periksa spread, fraksi BEI, corporate action,
            batas ARA/ARB, berita emiten dan risiko pribadi sebelum membuat keputusan.
          </div>
        </>
      )}
    </section>
  );
}
