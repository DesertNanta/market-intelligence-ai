import Link from "next/link";
import { ArrowRight, Bot, CloudOff, Database, ShieldAlert, Sparkles, WandSparkles } from "lucide-react";
import { EmptyState, PageHeading } from "@/components/workspace-shell";
import { loadWorkspaceData } from "../actions";

export const dynamic = "force-dynamic";

export default async function ScannerPage() {
  const { symbols, loadError } = await loadWorkspaceData();
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="INTELLIGENCE ENGINE" title="AI Market Scanner" description="Kesiapan analisis lintas instrumen, scorecard, dan konfirmasi risiko. Modul sinyal AI belum diaktifkan sampai sumber data dan pengujian strategi tersedia." />
      {loadError && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">{loadError}</p>}
      <div className="grid gap-5 lg:grid-cols-[1.3fr_.9fr]">
        <section className="work-card p-6">
          <div className="flex items-center gap-3"><span className="rounded-xl bg-violet-400/10 p-3 text-violet-300"><Bot size={23}/></span><div><h2 className="text-lg font-semibold">Confluence & AI Scoring</h2><p className="text-xs text-slate-400">Belum diaktifkan · data market tidak tersedia</p></div></div>
          <div className="mt-7"><EmptyState icon={CloudOff} title="Tidak ada sinyal trading" description="Scanner memerlukan feed OHLCV dengan metadata sumber, indikator teruji, risk veto, dan riwayat audit. Sistem tidak menghasilkan sinyal dari data kosong." action={<Link href="/workspace/stock" className="work-button-secondary">Analisis CSV secara manual <ArrowRight size={15}/></Link>}/></div>
          <div className="mt-5 flex gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-4 text-xs leading-6 text-amber-100"><ShieldAlert className="mt-0.5 shrink-0" size={16}/> Sinyal berisiko tinggi tetap harus diblokir oleh validasi data, berita berdampak tinggi, spread, dan risk/reward ketika engine sudah dibangun.</div>
        </section>
        <section className="work-card p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Database className="text-cyan-300" size={18}/> Input universe</h2>
          <p className="mt-2 text-sm text-slate-400">Simbol pribadi siap disimpan. Belum ada data harga live untuk dipindai.</p>
          <p className="mt-5 text-3xl font-bold">{symbols.length} <span className="text-sm font-normal text-slate-500">simbol tersimpan</span></p>
          <div className="mt-4 flex flex-wrap gap-2">{symbols.length ? symbols.slice(0,20).map((s) => <span key={s.symbol} className="work-tag">{s.symbol}</span>) : <span className="text-xs text-slate-500">Belum ada instrumen</span>}</div>
          <Link href="/workspace/watchlist" className="work-button-secondary mt-6 w-full"><Sparkles size={15}/> Kelola watchlist <ArrowRight size={14}/></Link>
          <div className="mt-6 space-y-4 border-t border-white/10 pt-5">
            {[
              ["Universe simbol", symbols.length ? "Tersimpan" : "Menunggu daftar"],
              ["Harga terbaru", "Unavailable"],
              ["SMC / ICT analysis", "Belum diaktifkan"],
              ["Hard risk veto", "Belum diaktifkan"],
              ["AI trade plan", "Belum diaktifkan"],
            ].map(([k,v]) => <div key={k} className="flex justify-between gap-4 text-xs"><span className="text-slate-400">{k}</span><span className="text-amber-300">{v}</span></div>)}
          </div>
        </section>
      </div>
      <p className="flex items-center gap-2 text-xs text-slate-500"><WandSparkles size={14}/> Nilai skor AI, entri, SL/TP, dan probabilitas tidak pernah diisi secara acak.</p>
    </div>
  );
}
