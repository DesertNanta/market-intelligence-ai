"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {RefreshCw} from "lucide-react";
import {GoldOfficialBlsResultsPanel} from "@/components/gold-official-bls-results-panel";
import {
  GOLD_HIGH_IMPACT_CATALOG,simulateGoldNewsScenario,
  goldNewsCatalog,type GoldNewsKind,type NewsImpactFamily,
  type GoldNewsBrief,type GoldNewsHub,
} from "@/lib/gold-high-impact-hub";

type Api={ok:boolean;data?:GoldNewsHub;tradeReady:false;
  automaticOrders:false;verifiedActualRelease:false;brokerQuoteLive:false};
type FamilyFilter="ALL"|NewsImpactFamily;
const families:{kind:FamilyFilter;label:string}[]=[
  {kind:"ALL",label:"Semua news"},
  {kind:"INFLATION",label:"Inflasi"},
  {kind:"LABOR",label:"Tenaga kerja"},
  {kind:"FED",label:"Fed"},
  {kind:"ACTIVITY",label:"Ekonomi"},
  {kind:"RISK",label:"Geopolitik / yield"},
];
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("id-ID",{
  maximumFractionDigits:3,
});
const when=(iso:string)=>new Date(iso).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",day:"numeric",month:"short",year:"numeric",
  hour:"2-digit",minute:"2-digit",
})+" WITA";
function parseLocal(value:string):number|null{
  if(!/^-?\d{1,7}(?:\.\d{1,4})?$/.test(value.trim()))return null;
  const n=Number(value);return Number.isFinite(n)&&Math.abs(n)<=1_000_000?n:null;
}
const phaseTitle=(e:GoldNewsBrief)=>{
  if(e.allDayEastern)return "HARI RAPAT · JAM STATEMENT BELUM TERVERIFIKASI";
  if(!e.officialScheduleVerified)return "JADWAL BELUM COCOK SUMBER RESMI";
  return {
    SCHEDULE_ONLY:"JADWAL RESMI · ANGKA BELUM TERSEDIA",
    PRE_RELEASE:"MENUNGGU RILIS",
    BLACKOUT:"NEWS BLACKOUT",
    POST_RELEASE:"PASCA RILIS",
    SCHEDULE_UNVERIFIED:"JADWAL TIDAK TERVERIFIKASI",
  }[e.phase];
};
const outputStatus=(event:GoldNewsBrief|null)=>!event?"WAIT":
  event.phase==="BLACKOUT"||event.phase==="SCHEDULE_UNVERIFIED"?
    "WAIT · PERIKSA SUMBER":event.direction==="GOLD_UP_PRESSURE"?
    "POTENSI TEKANAN NAIK GOLD":event.direction==="GOLD_DOWN_PRESSURE"?
      "POTENSI TEKANAN TURUN GOLD":event.direction==="NEUTRAL"?
        "NETRAL · BUKAN ENTRY":event.direction==="MULTI_FACTOR"?
          "MULTI-FAKTOR · WAIT":"WAIT";
const nowOf=(iso:string)=>Date.parse(iso);
export function GoldHighImpactNewsAnalyzerPanel(){
  const [hub,setHub]=useState<GoldNewsHub|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const [now,setNow]=useState(0);
  const [family,setFamily]=useState<FamilyFilter>("ALL");
  const [selectedId,setSelectedId]=useState("");
  const [scenarioKind,setScenarioKind]=useState<GoldNewsKind>("CPI");
  const [manualForecast,setManualForecast]=useState("");
  const [previous,setPrevious]=useState("");
  const [forecast,setForecast]=useState("");
  const [actual,setActual]=useState("");
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setLoading(true);
    try{
      const res=await fetch("/api/macro/gold-high-impact",{
        method:"GET",credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(28000),
      });
      const value=await res.json() as Api;
      if(!res.ok||value.ok!==true||value.data?.version!=="GOLD_HIGH_IMPACT_HUB_V1"||
        value.data.orderAction!=="WAIT"||
        value.data.confidence!==null||value.data.tradeReady!==false||
        value.data.automaticOrders!==false||value.tradeReady!==false||
        value.automaticOrders!==false||value.verifiedActualRelease!==false||
        value.brokerQuoteLive!==false||
        !Array.isArray(value.data.events)||!Array.isArray(value.data.categories)||
        !Number.isFinite(nowOf(value.data.checkedAtUTC))||
        Date.now()-nowOf(value.data.checkedAtUTC)>20*60_000)
        throw Error("Data high-impact belum terverifikasi.");
      setHub(value.data);setError("");
    }catch{
      setHub(null);
      setError("News Analyzer belum dapat membaca sumber resmi atau data provider. Tidak ada sinyal entry.");
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{
    const initial=window.setTimeout(()=>{setNow(Date.now());void load();},0);
    const tick=window.setInterval(()=>setNow(Date.now()),1000);
    const poll=window.setInterval(()=>void load(),60_000);
    const onVisible=()=>{if(document.visibilityState==="visible"){
      setNow(Date.now());void load();
    }};
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{window.clearTimeout(initial);window.clearInterval(tick);
      window.clearInterval(poll);document.removeEventListener("visibilitychange",onVisible);};
  },[load]);
  const visible=useMemo(()=>(hub?.events??[]).filter(event=>
    family==="ALL"||goldNewsCatalog(event.kind)?.family===family
  ),[hub,family]);
  const active=visible.find(event=>event.id===selectedId)??
    visible.filter(e=>nowOf(e.releaseAtUTC)<=now&&
      now-nowOf(e.releaseAtUTC)<2*86400_000).slice(-1)[0]??
    visible.find(e=>nowOf(e.releaseAtUTC)>=now-30*60_000)??
    visible.slice(-1)[0]??null;
  const quickMacro=(["CPI","PPI"] as const).map(kind=>{
    const events=(hub?.events??[]).filter(e=>e.kind===kind);
    return {kind,event:events.filter(e=>nowOf(e.releaseAtUTC)<=now).slice(-1)[0]??
      events.find(e=>nowOf(e.releaseAtUTC)>now)??null};
  });
  const officialActual=active?.officialPublished??null;
  const manualNumber=parseLocal(manualForecast);
  const simulatedDirection=officialActual&&manualNumber!==null?
    officialActual.value===manualNumber?"NEUTRAL":
      officialActual.value<manualNumber?"BIAS BUY GOLD":"BIAS SELL GOLD":null;
  const useOfficialActual=officialActual!==null&&active?.actual===null;
  const upcoming=visible.filter(event=>nowOf(event.releaseAtUTC)>now&&
    event.officialScheduleVerified).length;
  const impact=active?goldNewsCatalog(active.kind):null;
  const simulation=simulateGoldNewsScenario(scenarioKind,
    parseLocal(previous),parseLocal(forecast),parseLocal(actual));
  const minutes=active&&now?
    Math.ceil((nowOf(active.releaseAtUTC)-now)/60_000):null;
  const countdown=active&&!active.allDayEastern&&minutes!==null&&minutes>0?
    minutes>=1440?Math.ceil(minutes/1440)+" hari":
      Math.floor(minutes/60)+"j "+minutes%60+"m":
    "—";
  return <section aria-label="News Analyzer semua berita high-impact Gold"
    className="rounded-2xl border border-[#36443f] bg-[#1b2325] p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold tracking-widest text-[#a5c9b7]">
          NEWS ANALYZER · ALL HIGH IMPACT
        </p>
        <h3 className="mt-1 text-lg font-semibold text-[#eaf0eb]">
          High-Impact News → Forecast → Actual → Gold
        </h3>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-[#b6c5ba]">
          Mencakup inflasi, tenaga kerja, FOMC, aktivitas AS, yield dan risiko
          geopolitik. Setiap jenis berita memiliki logika dan sumber berbeda.
        </p>
      </div>
      <button type="button" className="work-button-secondary text-xs"
        disabled={loading} onClick={()=>void load()}>
        <RefreshCw size={14} className={loading?"animate-spin":""}/>
        {loading?"Memeriksa…":"Perbarui"}
      </button>
    </div>
    <div className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Pilihan cepat CPI PPI">
      {quickMacro.map(({kind,event})=><div key={kind}
        className="rounded-xl border border-sky-300/25 bg-sky-300/[.025] p-3">
        <p className="text-sm font-semibold text-white">
          {kind==="CPI"?"CPI · Consumer Price Index":"PPI · Producer Price Index"}
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-300">
          {event?(nowOf(event.releaseAtUTC)<=now?"Rilis terakhir: ":"Jadwal berikut: ")+
            when(event.releaseAtUTC):"Jadwal CPI/PPI belum tersedia dari kalender resmi."}
        </p>
        {event&&<p className="mt-1 text-xs text-sky-100">
          {event.officialPublished?
            "Aktual seri BLS: "+fmt(event.officialPublished.value)+"% m/m":
            "Angka aktual BLS belum tersedia"}
        </p>}
        <div className="mt-2 flex flex-wrap gap-3">
          {event&&<button type="button" onClick={()=>{
            setFamily("ALL");setSelectedId(event.id);setManualForecast("");
          }} className="text-xs font-semibold text-sky-200 underline">
            Buka {kind}
          </button>}
          <a href={kind==="CPI"?"https://www.bls.gov/schedule/news_release/cpi.htm":
            "https://www.bls.gov/schedule/news_release/ppi.htm"}
            target="_blank" rel="noopener noreferrer"
            className="text-xs text-slate-300 underline">Jadwal BLS</a>
        </div>
      </div>)}
    </div>
    <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
      <div className="rounded-xl border border-white/10 p-3">
        <p className="text-[#b2c3b4]">Kalender resmi BLS / Fed / BEA / Census</p>
        <p className="mt-1 font-semibold text-[#e4ede5]">
          {hub?.officialCalendarStatus==="AVAILABLE"?"TERHUBUNG":
    hub?.officialCalendarStatus==="PARTIAL"?"SEBAGIAN TERHUBUNG":"BELUM TERVERIFIKASI"}
        </p>
      </div>
      <div className="rounded-xl border border-white/10 p-3">
        <p className="text-[#b2c3b4]">Economic Events · Forecast / Actual</p>
        <p className="mt-1 font-semibold text-[#e4ede5]">
          {hub?.providerEventsStatus==="AVAILABLE"?"EODHD TERSEDIA":"BELUM TERSEDIA"}
        </p>
      </div>
    </div>
    {hub&&hub.providerEventsStatus==="UNAVAILABLE"&&
      <p className="mt-2 text-xs leading-5 text-amber-100">
        Forecast/actual dari Economic Events: {hub.providerReason??"Belum tersedia."}
        {" "}Angka CPI/PPI resmi BLS dicari dari sumber publik terpisah.
      </p>}
    {hub&&<p className="mt-3 text-xs leading-5 text-amber-100">
      Sumber terverifikasi per lembaga: BLS {hub.officialSourceHealth.bls} ·
      Federal Reserve {hub.officialSourceHealth.fed} ·
      BEA {hub.officialSourceHealth.bea} ·
      Census {hub.officialSourceHealth.census}.
      Jika ada yang belum terverifikasi, jadwal yang terlihat tidak
      membuktikan tidak ada news lain.
    </p>}
    <div className="mt-3 flex flex-wrap gap-2" aria-label="Filter grup berita">
      {families.map(entry=><button type="button" key={entry.kind}
        aria-pressed={family===entry.kind}
        onClick={()=>{setFamily(entry.kind);setSelectedId("");}}
        className={"rounded-full border px-3 py-2 text-xs "+
          (family===entry.kind?"border-[#9ecab2] bg-[#2e493c] text-white":
            "border-[#3b4e43] text-[#c6d4c8]")}>
        {entry.label}
      </button>)}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-semibold text-[#d8e8dc]">
        {upcoming} jadwal resmi mendatang · {visible.length} event ditemukan pada filter
      </p>
      <p className="text-[11px] text-[#aebfb0]">18 kelompok risiko · tidak semua feed terhubung</p>
    </div>
    <label className="mt-2 block text-xs text-[#bfcebf]">
      Pilih berita yang ingin dianalisis
      <select className="work-input mt-2 w-full"
        value={active?.id??""}
        onChange={e=>setSelectedId(e.target.value)}
        disabled={!visible.length}>
        {!visible.length&&<option value="">Belum ada jadwal dari sumber terhubung</option>}
        {visible.map(event=><option key={event.id} value={event.id}>
          {event.kind} · {event.label.slice(0,65)} · {when(event.releaseAtUTC)}
          {event.officialScheduleVerified?" · resmi":" · provider-only"}
        </option>)}
      </select>
    </label>
    <div className="mt-3 rounded-xl bg-[#242e2e] p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#e5efe8]">
            {active?.label??"Belum ada rilis yang terverifikasi untuk filter ini"}
          </p>
          <p className="mt-1 text-xs text-[#becfc0]">
            {active?(active.allDayEastern?
              "Tanggal rapat (jam statement belum diverifikasi) · "+when(active.releaseAtUTC):
              when(active.releaseAtUTC)):
              "Tidak membuat jadwal atau angka rilis fiktif"}
          </p>
          <p className="mt-2 text-xs font-medium text-[#efd5a6]">
            {active?phaseTitle(active):"WAIT · DATA BELUM TERVERIFIKASI"}
          </p>
        </div>
        <div className="text-right text-xs">
          <p className="text-[#b8c5b8]">Countdown</p>
          <p className="mt-1 font-mono font-semibold text-[#f2dfbc]">{countdown}</p>
        </div>
      </div>
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {[
        ["Previous",active?.previous??null],
        ["Forecast",active?.estimate??null],
        ["Actual",useOfficialActual?officialActual.value:active?.actual??null],
      ].map(([label,value])=><div key={String(label)}
        className="rounded-lg border border-[#394540] p-3">
        <p className="text-[11px] text-[#b7c9b9]">{label}</p>
        <p className="mt-1 text-lg font-semibold tabular-nums text-[#e8f0e8]">
          {fmt(value as number|null)}
        </p>
      </div>)}
    </div>
    <p className="mt-2 text-[11px] leading-5 text-[#b7c7bb]">
      {useOfficialActual&&officialActual?
        "Actual berasal dari "+(officialActual.source==="BLS_OFFICIAL_PRESS_RELEASE"?
          "ringkasan rilis resmi BLS":"seri bulanan BLS")+
          " untuk "+officialActual.label+" ("+officialActual.period+
          ", % m/m). Publikasi dapat diperbarui; bukan bukti reaksi pasar.":
        active?.measureLabel?
          "Metrik: "+active.measureLabel+" · satuan angka mengikuti sumber EODHD.":
          "Kalender hanya memastikan jadwal, bukan previous/forecast/actual."}
      {" "}Forecast dari provider, bila tersedia, belum disertifikasi sebagai konsensus historis.
    </p>
    {active&&["CPI","PPI"].includes(active.kind)&&<div
      className="mt-3 rounded-xl border border-sky-300/20 p-3"
      aria-label="Skenario bias BUY SELL CPI PPI">
      <p className="text-xs font-semibold text-sky-100">Skenario {active.kind} · BUY / SELL Gold</p>
      <p className="mt-2 text-xs leading-5 text-slate-300">
        {active.kind==="CPI"?
          "Bandingkan Core CPI m/m dengan forecast Core CPI m/m atau headline dengan headline.":
          "Bandingkan headline PPI m/m dengan forecast headline PPI m/m."}
        {" "}Actual lebih rendah dari forecast yang setara:
        {" "}<strong className="text-emerald-200">BIAS BUY Gold</strong>.
        Actual lebih tinggi:{" "}
        <strong className="text-rose-200">BIAS SELL Gold</strong>.
        Aktual sama atau data tidak dapat dibandingkan: WAIT.
      </p>
      {officialActual&&<div className="mt-3 space-y-2">
        <p className="text-xs text-slate-200">
          Hasil publikasi BLS: <strong>{fmt(officialActual.value)}% m/m</strong> ·
          {" "}{officialActual.label}, periode {officialActual.period}.
        </p>
        <label className="block text-xs text-slate-300">
          Opsional: forecast {officialActual.label} (% m/m) dari sumber Anda
          <input type="number" step="any" inputMode="decimal"
            className="work-input mt-1 w-full sm:max-w-xs"
            placeholder="Forecast manual, bukan otomatis"
            value={manualForecast} onChange={e=>setManualForecast(e.target.value)}/>
        </label>
        {simulatedDirection&&<p className="text-sm font-semibold text-amber-100">
          {simulatedDirection} · SIMULASI FORECAST MANUAL
        </p>}
        <p className="text-xs leading-5 text-amber-100">
          Angka BLS dapat dikoreksi dan bukan bukti surprise pada detik rilis.
          Forecast yang Anda isi tidak terverifikasi aplikasi.
          Konfirmasi reaksi USD/yield dan candle XAUUSD tetap dibutuhkan.
        </p>
      </div>}
      {!officialActual&&<p className="mt-2 text-xs text-amber-100">
        Actual resmi BLS belum dapat dibaca. Aplikasi tidak mengarang actual atau
        memberi order BUY/SELL tanpa hasil dan forecast yang cocok.
      </p>}
    </div>}
    <div className="mt-3 rounded-xl border border-[#485047] p-3">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="text-xs font-semibold text-[#dde8dc]">Bias riset Gold</p>
        <p className="text-sm font-semibold text-[#ecd5ad]">
          {active?.direction==="GOLD_UP_PRESSURE"?"BIAS BUY GOLD · NEWS":
            active?.direction==="GOLD_DOWN_PRESSURE"?"BIAS SELL GOLD · NEWS":
            outputStatus(active)}
        </p>
      </div>
      <p className="mt-2 text-xs leading-5 text-[#c9d8ca]">
        {active?.reason??"Jadwal atau data angka belum tersedia; bias WAIT."}
      </p>
      <p className="mt-2 text-xs leading-5 text-[#b7cbbc]">
        {active?.scenario??"Arah Gold memerlukan rilis terverifikasi, USD/yield, dan konfirmasi harga HFM."}
      </p>
      {active?.deltaActualForecast!==null&&active?.deltaActualForecast!==undefined&&
        <p className="mt-2 text-xs text-[#d8e4d9]">
          Actual − Forecast: {fmt(active.deltaActualForecast)}
          {" "}· dari provider, bukan angka BLS/BEA yang sudah dicocokkan.
        </p>}
    </div>
    {active&&<GoldOfficialBlsResultsPanel event={active}/>}
    {active?.kind==="CPI"&&<details className="mt-3 rounded-lg border border-[#36433d] p-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#d1e2d3]">
        Metode Core CPI m/m · kini tergabung dalam analisis inflasi
      </summary>
      <p className="mt-2 text-xs leading-5 text-[#b9cbbb]">
        Bandingkan Core CPI m/m actual vs forecast dengan satuan identik.
        Angka di bawah konsensus dapat mendukung Gold; di atas konsensus
        dapat menekan Gold. Pastikan headline CPI, revisi, USD, yield,
        candle tertutup dan spread. Ini skenario riset, bukan entry news.
        Tidak ada panel CPI terpisah atau pemanggilan provider ganda.
      </p>
    </details>}
    <details className="mt-3 border-t border-[#36433d] pt-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#d1e2d3]">
        Faktor yang harus dikonfirmasi untuk {active?.kind??"news ini"}
      </summary>
      <p className="mt-2 text-xs leading-5 text-[#b9cbbb]">
        {impact?.explanation??"Sumber dan komponen berita belum dapat dipastikan."}
      </p>
      <ul className="mt-2 list-disc pl-5 text-xs leading-6 text-[#bdcfbe]">
        {(impact?.keyFactors??["USD","Treasury yield","Spread dan candle tertutup"])
          .map(factor=><li key={factor}>{factor}</li>)}
      </ul>
      {impact&&<a href={impact.officialUrl} target="_blank"
        rel="noopener noreferrer" className="mt-2 inline-block text-xs font-medium text-[#b1dac4] underline">
        Periksa sumber asli: {impact.source}
      </a>}
    </details>
    <details className="mt-3 border-t border-[#36433d] pt-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#d1e2d3]">
        Simulasi manual (bukan data rilis) · semua kategori
      </summary>
      <p className="mt-2 text-xs leading-5 text-[#bfcebe]">
        Masukkan angka dalam satuan yang sama, tanpa mengunggahnya ke server.
        Data pribadi ini hanya simulasi. Untuk FOMC, ISM, GDP dan berita
        kualitatif, satu angka tidak cukup untuk menyimpulkan arah.
      </p>
      <label className="mt-3 block text-xs text-[#c7d8c7]">
        Jenis rilis untuk simulasi
        <select className="work-input mt-1 w-full" value={scenarioKind}
          onChange={e=>{setScenarioKind(e.target.value as GoldNewsKind);
            setPrevious("");setForecast("");setActual("");}}>
          {GOLD_HIGH_IMPACT_CATALOG.map(c=><option key={c.kind} value={c.kind}>
            {c.label}
          </option>)}
        </select>
      </label>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          {label:"Previous",value:previous,set:setPrevious},
          {label:"Forecast",value:forecast,set:setForecast},
          {label:"Actual",value:actual,set:setActual},
        ].map(control=><label key={control.label}
          className="text-[11px] text-[#c6d2c6]">
          {control.label}
          <input className="work-input mt-1 w-full" type="number"
            inputMode="decimal" step="any" placeholder="—"
            value={control.value} onChange={e=>control.set(e.target.value)}/>
        </label>)}
      </div>
      <p className="mt-3 text-xs font-semibold text-[#ead2ad]">
        {simulation.status}: {simulation.message}
      </p>
    </details>
    <details className="mt-3 border-t border-[#36433d] pt-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#d1e2d3]">
        Cakupan semua 18 kategori berita dan sumbernya
      </summary>
      <div className="mt-2 space-y-2">
        {GOLD_HIGH_IMPACT_CATALOG.map(c=><div key={c.kind}
          className="rounded-lg border border-white/10 p-3 text-xs text-[#c5d6c7]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{c.label}</strong>
            <span className="text-[#c0ceb9]">
              {c.autoSchedule==="SUPPORTED"?"Jadwal resmi dapat diperiksa":
                c.autoSchedule==="UNSCHEDULED"?"Tidak terjadwal":
                  "Jadwal otomatis belum terhubung"}
            </span>
          </div>
          <p className="mt-1 leading-5">{c.explanation}</p>
          <a href={c.officialUrl} target="_blank" rel="noopener noreferrer"
            className="mt-1 inline-block text-[#bee0c7] underline">
            {c.source}
          </a>
        </div>)}
      </div>
    </details>
    {error&&<p role="alert" className="mt-3 text-xs text-amber-200">{error}</p>}
    <div className="mt-4 space-y-2 border-t border-[#3b4840] pt-3 text-[11px] leading-5 text-[#b4c6b7]">
      <p>{hub?.sourceCoverage??"Cakupan kalender masih harus diverifikasi di server."}</p>
      <p>Keputusan entry: <strong className="text-[#f1d1a2]">WAIT</strong>.
        Tidak ada entry otomatis atau probabilitas kemenangan buatan.
        Semua sinyal tetap memerlukan pemeriksaan reaksi Gold, USD,
        yield, spread, dan harga HFM aktual.</p>
      {hub&&<p>Data hub diperiksa {when(hub.checkedAtUTC)}.</p>}
    </div>
  </section>;
}
