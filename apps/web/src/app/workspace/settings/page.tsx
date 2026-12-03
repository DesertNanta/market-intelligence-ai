import { CircleCheck, CloudOff, Database, Fingerprint, LockKeyhole, Settings2, ShieldCheck } from "lucide-react";
import { PageHeading } from "@/components/workspace-shell";
import { loadWorkspaceData, saveWorkspacePrefs } from "../actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const { prefs, loadError } = await loadWorkspaceData();
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="WORKSPACE PREFERENCES" title="Pengaturan" description="Preferensi disimpan dalam akun Supabase dengan pengamanan Row Level Security (RLS)." />
      {params.saved && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">Preferensi berhasil disimpan.</p>}
      {(params.error || loadError) && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{loadError || params.error}</p>}
      <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_.8fr]">
        <section className="work-card p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Settings2 size={18} className="text-cyan-300"/> Preferensi umum</h2>
          <form action={saveWorkspacePrefs} className="mt-7 space-y-5">
            <label className="block"><span className="work-label">Fokus market</span><select name="market" className="work-input" defaultValue={prefs.market}><option value="BOTH">BEI + XAUUSD</option><option value="BEI">Saham BEI</option><option value="GOLD">Gold XAUUSD</option></select></label>
            <label className="block"><span className="work-label">Zona waktu tampilan jurnal</span><select name="timezone" className="work-input" defaultValue={prefs.timezone}><option value="Asia/Jakarta">WIB — Jakarta (UTC+7)</option><option value="Asia/Makassar">WITA — Makassar / Bali (UTC+8)</option><option value="UTC">UTC (UTC+0)</option></select></label>
            <p className="text-xs leading-6 text-slate-500">Perhitungan timestamp candle tetap dilakukan dalam UTC. Pengaturan zona waktu hanya memengaruhi tampilan catatan.</p>
            <button className="work-button" type="submit" disabled={!!loadError}><CircleCheck size={16}/> Simpan preferensi</button>
          </form>
        </section>
        <section className="work-card p-6">
          <h2 className="text-lg font-semibold">Privasi & keamanan</h2>
          <div className="mt-6 space-y-6">
            {[
              { icon: Fingerprint, name: "Autentikasi", text: "Akun Supabase Auth terverifikasi" },
              { icon: ShieldCheck, name: "Data pribadi", text: "RLS aktif untuk app_settings" },
              { icon: Database, name: "Watchlist & jurnal", text: "Tersimpan di database akun" },
              { icon: CloudOff, name: "Live feed", text: "Belum terhubung ke sumber pasar" },
              { icon: LockKeyhole, name: "Kunci rahasia", text: "Tidak dikirim ke browser" },
            ].map(({ icon: Icon, name, text }) => (
              <div key={name} className="flex gap-3"><span className="mt-0.5 text-cyan-300"><Icon size={18}/></span><div><p className="text-sm font-semibold">{name}</p><p className="mt-1 text-xs leading-5 text-slate-400">{text}</p></div></div>
            ))}
          </div>
          <p className="mt-6 rounded-xl bg-white/[.035] p-4 text-xs leading-6 text-slate-400">Tidak ada pemesanan order broker, sinyal otomatis, atau profit yang dijanjikan oleh aplikasi.</p>
        </section>
      </div>
    </div>
  );
}
