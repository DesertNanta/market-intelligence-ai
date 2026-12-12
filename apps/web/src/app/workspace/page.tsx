import Link from "next/link";
import { Activity, ArrowRight, ArrowUpRight, BarChart3, BookOpenText, CircleAlert, Clock3, CloudOff, Database, Eye, FileUp, Layers3, LockKeyhole, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { EmptyState, PageHeading } from "@/components/workspace-shell";
import { loadWorkspaceData } from "./actions";

export const dynamic = "force-dynamic";

const workspaces = [
  { href: "/workspace/stock", icon: BarChart3, label: "Cari Saham BEI", text: "Masukkan kode atau nama saham; ambil data EOD otomatis setelah API diaktifkan.", chip: "AUTO EOD API" },
  { href: "/workspace/gold", icon: TrendingUp, label: "Gold XAUUSD", text: "Harga HFM MT5 lokal read-only, riset M5 dan peringatan berita besar USD; belum ada order otomatis.", chip: "HFM READ-ONLY" },
  { href: "/workspace/watchlist", icon: Eye, label: "My Watchlist", text: "Daftar simbol pribadi yang tersimpan di akun.", chip: "PERSISTENT" },
  { href: "/workspace/history", icon: BookOpenText, label: "Analysis Journal", text: "Catatan dan observasi trading pribadi.", chip: "PERSISTENT" },
];

export default async function WorkspaceHome() {
  const { symbols, journal, loadError } = await loadWorkspaceData();
  const eodConfigured = Boolean(process.env.EODHD_API_TOKEN?.trim());
  const stocks = symbols.filter((s) => s.asset === "STOCK");
  const gold = symbols.filter((s) => s.asset === "GOLD");
  return (
    <div className="space-y-7">
      <PageHeading
        eyebrow="YOUR TRADING DESK"
        title="Market Overview"
        description="Buka Decision Desk untuk memantau saham BEI, Gold HFM, dan berita besar AS dalam satu layar. Data harus lolos QC sumber sebelum digunakan."
        action={<Link href="/workspace/desk" className="work-button"><Activity size={16} /> Buka Decision Desk <ArrowUpRight size={15} /></Link>}
      />
      {loadError && <div role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-sm text-rose-200">{loadError}</div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: "Watchlist", value: symbols.length.toString(), hint: "Simbol personal", icon: Eye, tone: "cyan" },
          { title: "Saham BEI", value: stocks.length.toString(), hint: "Ditambahkan manual", icon: BarChart3, tone: "blue" },
          { title: "Emas XAUUSD", value: gold.length.toString(), hint: "Instrumen dalam watchlist", icon: TrendingUp, tone: "violet" },
          { title: "Jurnal", value: journal.length.toString(), hint: "Catatan tersimpan", icon: BookOpenText, tone: "emerald" },
        ].map(({ title, value, hint, icon: Icon, tone }) => (
          <article key={title} className="work-card p-5">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm font-medium text-slate-400">{title}</p>
              <span className={"rounded-xl p-2 " + (tone === "cyan" ? "bg-cyan-400/10 text-cyan-300" : tone === "blue" ? "bg-blue-400/10 text-blue-300" : tone === "violet" ? "bg-violet-400/10 text-violet-300" : "bg-emerald-400/10 text-emerald-300")}><Icon size={18} /></span>
            </div>
            <p className="mt-5 text-3xl font-bold tracking-tight text-white">{value}</p>
            <p className="mt-1 text-xs text-slate-500">{hint}</p>
          </article>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
        <section className="work-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-6 py-5">
            <div><p className="text-xs font-bold tracking-widest text-cyan-400">YOUR TERMINAL</p><h2 className="mt-1 text-lg font-semibold">Analisis Market</h2></div>
            <span className="work-tag"><CloudOff size={13} className="mr-1" /> NO LIVE QUOTES</span>
          </div>
          <div className="relative min-h-[285px] overflow-hidden bg-[radial-gradient(ellipse_at_50%_50%,rgba(8,145,178,.09),transparent_70%)] p-6">
            <div className="pointer-events-none absolute inset-0 opacity-25" style={{ backgroundImage: "linear-gradient(rgba(100,116,139,.16) 1px,transparent 1px),linear-gradient(90deg,rgba(100,116,139,.16) 1px,transparent 1px)", backgroundSize: "44px 44px" }} />
            <div className="relative z-10 mx-auto flex max-w-md flex-col items-center justify-center py-9 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-300"><FileUp size={30} /></span>
              <h3 className="mt-5 text-xl font-bold">Analisis saham tanpa CSV</h3>
              <p className="mt-3 text-sm leading-6 text-slate-400">Ketik kode BBCA, BBRI, atau nama perusahaan untuk meminta analisis harga harian dari API EODHD setelah token server dikonfigurasi. Mode CSV tetap tersedia jika layanan belum aktif.</p>
              <Link href="/workspace/stock" className="work-button mt-5">Cari saham BEI <ArrowRight size={16} /></Link>
            </div>
          </div>
        </section>
        <section className="work-card p-6">
          <div className="flex items-center gap-2 text-sm font-semibold"><Activity size={17} className="text-cyan-300" /> System readiness</div>
          <p className="mt-2 text-xs leading-5 text-slate-400">Status fitur disajikan berdasarkan implementasi, bukan angka market buatan.</p>
          <div className="mt-6 space-y-5">
            {[
              { label: "Autentikasi", value: "Aktif", icon: ShieldCheck, yes: true },
              { label: "Workspace pribadi", value: "Aktif", icon: LockKeyhole, yes: true },
              { label: "Watchlist & jurnal", value: "Aktif", icon: Database, yes: true },
              { label: "Indikator & CSV", value: "Aktif", icon: Layers3, yes: true },
              { label: "EODHD historical API", value: eodConfigured ? "Terhubung (perlu uji)" : "Menunggu token", icon: CloudOff, yes: eodConfigured },
              { label: "Streaming harga live", value: "Belum tersedia", icon: CloudOff, yes: false },
              { label: "AI signals", value: "Belum tersedia", icon: Sparkles, yes: false },
            ].map(({ label, value, icon: Icon, yes }) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-3 text-sm text-slate-300"><Icon size={16} className="text-slate-500" />{label}</span>
                <span className={"text-xs font-semibold " + (yes ? "text-emerald-300" : "text-amber-300")}>{value}</span>
              </div>
            ))}
          </div>
          <p className="mt-6 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3 text-xs leading-5 text-amber-100"><CircleAlert size={15} className="mr-1 inline" /> Tidak ada rekomendasi BUY/SELL otomatis sebelum mesin sinyal dan sumber datanya lolos pengujian.</p>
        </section>
      </div>
      <section>
        <div className="mb-4 flex items-center justify-between">
          <div><h2 className="text-xl font-bold">Explore workspace</h2><p className="mt-1 text-sm text-slate-400">Pilih fitur sesuai kebutuhan analisis.</p></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {workspaces.map(({ href, icon: Icon, label, text, chip }) => (
            <Link key={href} href={href} className="work-card group flex min-h-[186px] flex-col p-5 transition-colors hover:border-cyan-400/40">
              <div className="flex items-center justify-between"><span className="rounded-xl bg-white/[.055] p-2.5 text-cyan-300"><Icon size={20} /></span><ArrowUpRight size={17} className="text-slate-600 group-hover:text-cyan-300" /></div>
              <h3 className="mt-4 font-semibold">{label}</h3>
              <p className="mt-1 text-xs leading-5 text-slate-400">{text}</p>
              <span className="mt-auto pt-3 text-[10px] font-bold tracking-widest text-slate-500">{chip}</span>
            </Link>
          ))}
        </div>
      </section>
      {symbols.length === 0 && (
        <section className="mt-2">
          <EmptyState icon={Eye} title="Mulai dengan watchlist pertamamu" description="Simpan simbol seperti BBCA.JK atau XAUUSD secara pribadi. Tanpa feed, simbol tidak akan diberi angka harga yang tidak terverifikasi." action={<Link href="/workspace/watchlist" className="work-button">Buka watchlist <ArrowRight size={16}/></Link>} />
        </section>
      )}
      <p className="flex items-center gap-2 text-xs text-slate-500"><Clock3 size={14} /> Analisis EOD otomatis menggunakan data historis setelah aktivasi API; harga streaming real-time belum tersedia.</p>
    </div>
  );
}
