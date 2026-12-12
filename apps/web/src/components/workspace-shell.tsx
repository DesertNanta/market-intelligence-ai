import Link from "next/link";
import { logout } from "@/app/login/actions";
import {
  Activity, BarChart3, BookOpenText, CalendarClock, ChartNoAxesCombined, ChevronRight,
  CircleHelp, Compass, Eye, Gem, LayoutDashboard, LogOut, Settings2, ShieldCheck,
  TrendingUp, Waves,
} from "lucide-react";

const sections = [
  { href: "/workspace", label: "Dashboard", icon: LayoutDashboard },
  { href: "/workspace/desk", label: "Decision Desk · Semua Pasar", icon: CalendarClock },
  { href: "/workspace/watchlist", label: "Watchlist", icon: Eye },
  { href: "/workspace/stock", label: "Analisis Saham", icon: BarChart3 },
  { href: "/workspace/gold", label: "Analisis Gold", icon: Gem },
  { href: "/workspace/scanner", label: "CSV Screener", icon: Waves },
  { href: "/workspace/history", label: "Jurnal Analisis", icon: BookOpenText },
  { href: "/workspace/system", label: "Kesiapan Sistem", icon: Activity },
  { href: "/workspace/settings", label: "Pengaturan", icon: Settings2 },
];

export function WorkspaceShell({
  children,
  email,
}: {
  children: React.ReactNode;
  email: string;
}) {
  return (
    <div className="app-layout min-h-screen text-slate-100">
      <aside className="app-sidebar">
        <Link href="/workspace" className="flex items-center gap-3 px-1 py-1" aria-label="Market Intelligence AI Home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/10 ring-1 ring-cyan-400/30">
            <ChartNoAxesCombined size={22} className="text-cyan-300" />
          </span>
          <span>
            <span className="block text-[14px] font-extrabold leading-4 tracking-tight">MARKET<span className="text-cyan-300">INTEL</span></span>
            <span className="text-[10px] font-semibold tracking-[.17em] text-slate-500">INTELLIGENCE AI</span>
          </span>
        </Link>
        <div className="mt-9 px-2 text-[10px] font-bold uppercase tracking-[.22em] text-slate-500">WORKSPACE</div>
        <nav className="mt-3 flex gap-1 overflow-x-auto md:flex-col" aria-label="Navigasi workspace">
          {sections.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="workspace-nav-item flex shrink-0 items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white">
              <Icon size={17} className="shrink-0 text-cyan-400/80" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-auto hidden md:block">
          <div className="rounded-2xl border border-cyan-400/10 bg-cyan-400/[.055] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-cyan-200"><ShieldCheck size={16} /> Data integrity</div>
            <p className="mt-2 text-xs leading-5 text-slate-400">Harga hanya berasal dari data terverifikasi atau file yang kamu impor. Tidak ada data market simulasi.</p>
          </div>
          <Link href="/workspace/settings" className="mt-5 flex items-center justify-between border-t border-white/10 px-1 pt-5">
            <span className="min-w-0">
              <span className="block truncate text-sm text-slate-200">{email}</span>
              <span className="text-xs text-slate-500">Private account</span>
            </span>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>
        </div>
      </aside>
      <div className="app-content min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 lg:px-9">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Compass size={15} className="text-cyan-400" />
            <span>Personal Market Workspace</span>
            <span className="hidden text-slate-600 sm:inline">/</span>
            <span className="hidden text-slate-300 sm:inline">Analisis berbasis data</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/5 px-3 py-1.5 text-amber-200">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Sumber data diverifikasi per modul
            </span>
            <form action={logout}>
              <button type="submit" className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white"><LogOut size={15} /> Keluar</button>
            </form>
          </div>
        </div>
        <main className="mx-auto w-full max-w-[1420px] px-5 py-7 pb-20 lg:px-9 lg:py-9">{children}</main>
        <footer className="mx-auto flex w-full max-w-[1420px] flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-5 text-xs text-slate-500 lg:px-9">
          <span className="flex items-center gap-2"><Activity size={14} /> Market Intelligence AI · Personal research workspace</span>
          <span className="flex items-center gap-2"><CircleHelp size={14} /> Bukan layanan eksekusi order broker</span>
        </footer>
      </div>
    </div>
  );
}

export function PageHeading({
  eyebrow, title, description, action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-start justify-between gap-5">
      <div>
        <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.23em] text-cyan-400"><span className="h-1 w-5 rounded-full bg-cyan-400" />{eyebrow}</p>
        <h1 className="text-3xl font-bold tracking-tight text-white md:text-[34px]">{title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon: Icon = TrendingUp, title, description, action,
}: {
  icon?: typeof TrendingUp;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-white/15 bg-slate-900/30 px-5 py-10 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-cyan-400/10 text-cyan-300"><Icon size={23} /></div>
      <h3 className="mt-4 text-lg font-semibold text-white">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
