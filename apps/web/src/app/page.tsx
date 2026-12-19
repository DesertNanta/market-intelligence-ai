import Link from "next/link";
import {
  Activity,ArrowRight,ArrowUpRight,BarChart3,BookOpenText,
  CheckCircle2,Clock3,LockKeyhole,ShieldCheck,TrendingUp,Wifi,
} from "lucide-react";

const features=[
  {icon:TrendingUp,title:"News High Impact XAUUSD",body:"Fokus dampak CPI, PPI, NFP, FOMC dan agenda makro lainnya. Tidak ada analisa teknikal Gold biasa."},
  {icon:BarChart3,title:"Saham BEI",body:"Scanner EOD, indikator, likuiditas dan pemeriksaan fundamental. Sinyal bersyarat menunggu konfirmasi transaksi aktual."},
  {icon:BookOpenText,title:"News & Fundamental",body:"Satu analyzer untuk CPI, PPI, NFP, FOMC dan jadwal high-impact lain yang tersedia dari sumber terhubung."},
];
export default function LandingPage(){
  return <main className="min-h-screen text-slate-100">
    <div className="mx-auto max-w-6xl px-5 md:px-10">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 py-5">
        <Link href="/" className="flex items-center gap-3">
          <span className="rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-2.5 text-emerald-200"><Activity size={21}/></span>
          <span className="text-sm font-bold tracking-tight">MARKET INTELLIGENCE AI
            <span className="block text-[10px] font-medium uppercase tracking-[.2em] text-slate-400">Research workspace</span>
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <Link className="text-sm text-slate-300 hover:text-white" href="/login">Masuk</Link>
          <Link className="work-button text-sm" href="/workspace/mobile">Buka aplikasi <ArrowUpRight size={15}/></Link>
        </div>
      </header>
      <section className="grid items-center gap-10 py-16 md:grid-cols-[1.15fr_.85fr] md:py-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/5 px-4 py-2 text-xs font-semibold text-emerald-200">
            <span className="h-2 w-2 rounded-full bg-emerald-300"/> SAHAM BEI · NEWS HIGH IMPACT XAUUSD
          </span>
          <h1 className="mt-7 text-4xl font-bold leading-tight tracking-tight text-white md:text-6xl">
            Decisions start<br/>with <span className="text-emerald-300">real data.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-8 text-slate-300">
            Satu dashboard dengan dua fokus: analisis saham BEI di support dan berita high impact yang memengaruhi XAUUSD.
            Harga saham hanya diterbitkan untuk support yang memenuhi syarat; tanpa support valid sistem menampilkan WAIT.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/workspace/mobile" className="work-button px-6 py-3">Masuk ke Market Pulse <ArrowRight size={17}/></Link>
            <Link href="/workspace/desk" className="work-button-secondary px-6 py-3">Decision Desk</Link>
          </div>
          <p className="mt-5 text-xs leading-6 text-slate-400">
            WATCH adalah peluang yang perlu konfirmasi; WAIT menandakan sumber atau setup belum memadai.
            Tidak ada order otomatis dan tidak ada janji profit.
          </p>
        </div>
        <aside className="work-card overflow-hidden p-5 md:p-6" aria-label="Pratinjau struktur fitur">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-emerald-300">MARKET PULSE</p>
              <h2 className="mt-1 text-lg font-semibold">Research-first cockpit</h2>
            </div>
            <span className="rounded-full border border-amber-300/25 px-2.5 py-1 text-[10px] text-amber-100">NO AUTO ORDER</span>
          </div>
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.025] p-4">
              <TrendingUp size={19} className="shrink-0 text-emerald-300"/>
              <div><p className="text-sm font-semibold">XAUUSD · HFM dan referensi cloud</p><p className="mt-1 text-xs text-slate-400">Harga, candle, berita, status WATCH / WAIT</p></div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.025] p-4">
              <BarChart3 size={19} className="shrink-0 text-emerald-300"/>
              <div><p className="text-sm font-semibold">BEI · IDX Scanner</p><p className="mt-1 text-xs text-slate-400">Kandidat EOD, fundamental, likuiditas, SL/TP bersyarat</p></div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.025] p-4">
              <Clock3 size={19} className="shrink-0 text-emerald-300"/>
              <div><p className="text-sm font-semibold">News Intelligence</p><p className="mt-1 text-xs text-slate-400">Kalender resmi, skenario dan blackout high-impact</p></div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs leading-5 text-slate-400">
            <Wifi size={15} className="shrink-0 text-emerald-300"/> MT5 memerlukan bridge lokal; cloud tidak mengklaim harga HFM live.
          </div>
        </aside>
      </section>
      <section className="border-t border-white/10 py-12">
        <div className="mb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-emerald-300">FUNGSI UTAMA</p>
          <h2 className="mt-2 text-2xl font-semibold">Dirancang untuk analisis yang bisa diperiksa</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {features.map(({icon:Icon,title,body})=><article className="work-card p-5" key={title}>
            <Icon size={22} className="text-emerald-300"/>
            <h3 className="mt-4 text-base font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">{body}</p>
          </article>)}
        </div>
      </section>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-7 text-xs text-slate-400">
        <div className="flex items-center gap-2"><LockKeyhole size={14}/> Workspace pribadi menggunakan Supabase Auth & RLS</div>
        <div className="flex items-center gap-2"><ShieldCheck size={14}/><CheckCircle2 size={14}/> Data terverifikasi atau WAIT · Eksekusi manual</div>
      </footer>
    </div>
  </main>;
}
