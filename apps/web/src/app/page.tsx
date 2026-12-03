import Link from "next/link";
import { Activity, ArrowRight, ArrowUpRight, BarChart3, BookOpenText, CheckCircle2, CloudOff, Database, FileUp, LockKeyhole, ShieldCheck, TrendingUp } from "lucide-react";

const features = [
  { icon: BarChart3, title: "Analisis saham BEI", text: "Indikator deterministik SMA, EMA, RSI, ATR dari CSV OHLCV pilihanmu." },
  { icon: TrendingUp, title: "Analisis Gold XAUUSD", text: "Identitas XAUUSD terpisah dari token proksi. Data historis berasal dari file milikmu." },
  { icon: BookOpenText, title: "Watchlist & jurnal", text: "Simpan simbol dan catatan pribadi melalui autentikasi Supabase dan RLS." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen text-slate-100">
      <div className="mx-auto max-w-7xl px-5 md:px-10">
        <nav className="flex items-center justify-between border-b border-white/10 py-6" aria-label="Navigasi utama">
          <Link href="/" className="flex items-center gap-3"><span className="rounded-xl border border-cyan-300/20 bg-cyan-400/10 p-2.5 text-cyan-300"><Activity size={23}/></span><span className="text-sm font-black tracking-tight">MARKET<span className="text-cyan-300">INTEL</span><span className="block text-[10px] tracking-[.2em] text-slate-500">INTELLIGENCE AI</span></span></Link>
          <div className="flex items-center gap-3"><Link href="/login" className="px-3 py-2 text-sm font-semibold text-slate-300 hover:text-white">Masuk</Link><Link href="/workspace" className="work-button">Buka Workspace <ArrowUpRight size={16}/></Link></div>
        </nav>
        <div className="grid items-center gap-16 py-20 lg:grid-cols-[1.12fr_.88fr] lg:py-28">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/[.06] px-4 py-2 text-xs font-semibold text-cyan-200"><span className="h-2 w-2 rounded-full bg-cyan-400" /> PERSONAL MARKET RESEARCH</div>
            <h1 className="mt-8 text-5xl font-extrabold leading-[1.12] tracking-[-.035em] text-white md:text-6xl">Decisions start<br/>with <span className="text-cyan-300">real data.</span></h1>
            <p className="mt-6 max-w-xl text-base leading-8 text-slate-400 md:text-lg">Workspace analisis saham Indonesia dan emas XAUUSD, dibangun untuk keputusan lebih terukur. Kelola watchlist, pelajari candle historis, hitung indikator, dan catat tesis trading secara pribadi.</p>
            <div className="mt-9 flex flex-wrap items-center gap-3"><Link href="/workspace" className="work-button px-6 py-4">Masuk ke workspace <ArrowRight size={17}/></Link><Link href="/login" className="work-button-secondary px-6 py-4">Buat akun pribadi</Link></div>
            <div className="mt-9 flex flex-wrap items-center gap-5 text-xs text-slate-500"><span className="flex items-center gap-2"><ShieldCheck size={16} className="text-emerald-300"/> Supabase Auth & RLS</span><span className="flex items-center gap-2"><Database size={16} className="text-cyan-300"/> Data asli, tanpa mock</span><span className="flex items-center gap-2"><LockKeyhole size={16} className="text-slate-300"/> Personal workspace</span></div>
          </div>
          <div className="relative">
            <div className="pointer-events-none absolute -inset-10 rounded-full bg-cyan-400/5 blur-3xl"/>
            <div className="work-card relative overflow-hidden p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-5"><div><p className="text-xs tracking-widest text-slate-500">MARKET DESK</p><p className="mt-1 text-lg font-bold">Data Integrity First</p></div><span className="work-tag"><CloudOff size={13} className="mr-1"/> LIVE FEED OFF</span></div>
              <div className="mt-6 grid grid-cols-3 gap-3">{[
                ["Technical","SMA · EMA"],["Momentum","RSI (14)"],["Volatility","ATR (14)"],
              ].map(([label,value])=><div key={label} className="rounded-xl border border-white/10 bg-white/[.025] p-3"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-2 text-xs font-bold text-white">{value}</p></div>)}</div>
              <div className="mt-6 flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-cyan-500/20 bg-[radial-gradient(ellipse_at_center,rgba(8,145,178,.1),transparent_70%)] text-center"><FileUp size={30} className="text-cyan-300"/><p className="mt-3 text-sm font-semibold">Unggah CSV OHLCV milikmu</p><p className="mt-2 max-w-[270px] text-xs leading-5 text-slate-400">Candlestick tampil setelah file tervalidasi. Tidak ada harga simulasi.</p></div>
              <div className="mt-6 space-y-3">{[
                ["Sumber data","CSV pengguna"],["Perhitungan","Deterministik"],["Keamanan akses","RLS per akun"],["Sinyal otomatis","Belum diaktifkan"],
              ].map(([label,value])=><div key={label} className="flex justify-between border-b border-white/[.055] pb-2 text-xs"><span className="text-slate-400">{label}</span><span className="font-semibold text-slate-200">{value}</span></div>)}</div>
            </div>
          </div>
        </div>
        <section className="border-t border-white/10 py-16">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold tracking-[.24em] text-cyan-300">BUILT FOR CLARITY</p><h2 className="mt-3 text-3xl font-bold">Tools untuk keputusan terukur</h2></div><p className="max-w-sm text-sm text-slate-400">Fitur tersedia sekarang dengan sumber data yang jujur dan batasan yang jelas.</p></div>
          <div className="grid gap-4 md:grid-cols-3">{features.map(({icon:Icon,title,text})=><article key={title} className="work-card p-6"><span className="inline-flex rounded-xl bg-cyan-400/10 p-3 text-cyan-300"><Icon size={23}/></span><h3 className="mt-5 text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-7 text-slate-400">{text}</p><span className="mt-6 inline-flex items-center gap-2 text-xs text-emerald-300"><CheckCircle2 size={14}/> Tersedia pada MVP</span></article>)}</div>
        </section>
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 py-7 text-xs text-slate-500"><span>Market Intelligence AI · Personal analytics</span><span>Fungsi analisis bukan saran investasi atau eksekusi order.</span></footer>
      </div>
    </div>
  );
}
