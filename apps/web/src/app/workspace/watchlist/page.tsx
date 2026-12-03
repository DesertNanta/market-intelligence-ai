import Link from "next/link";
import { ArrowUpRight, CircleAlert, Eye, Plus, Trash2, TrendingUp } from "lucide-react";
import { EmptyState, PageHeading } from "@/components/workspace-shell";
import { addPersonalSymbol, loadWorkspaceData, removePersonalSymbol } from "../actions";

export const dynamic = "force-dynamic";

export default async function WatchlistPage({
  searchParams,
}: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { saved, error } = await searchParams;
  const { symbols, loadError } = await loadWorkspaceData();
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="PERSONAL MARKET TRACKER" title="My Watchlist" description="Kelola simbol instrumen pribadi. Data tersimpan di akun Supabase-mu dengan RLS, bukan pada perangkat atau daftar publik." />
      {saved && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">Perubahan watchlist berhasil disimpan.</p>}
      {(error || loadError) && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{loadError || error}</p>}
      <div className="grid gap-6 lg:grid-cols-[.9fr_1.45fr]">
        <section className="work-card h-fit p-6">
          <div className="flex items-center gap-3"><span className="rounded-xl bg-cyan-400/10 p-2 text-cyan-300"><Plus size={20} /></span><div><h2 className="font-bold">Tambahkan instrumen</h2><p className="text-xs text-slate-400">Pilih kategori dan isi ticker</p></div></div>
          <form action={addPersonalSymbol} className="mt-6 space-y-5">
            <label className="block"><span className="work-label">Kategori</span><select className="work-input" name="asset" required defaultValue="STOCK"><option value="STOCK">Saham BEI / Stock</option><option value="GOLD">Gold XAUUSD</option></select></label>
            <label className="block"><span className="work-label">Simbol instrumen</span><input name="symbol" autoCapitalize="characters" maxLength={20} required placeholder="Contoh: BBCA.JK atau XAUUSD" className="work-input uppercase" /></label>
            <p className="text-xs leading-5 text-slate-500">Ini adalah daftar simbol buatanmu. Sistem tidak mengonfirmasi ketersediaan ticker di broker atau menyediakan harga otomatis.</p>
            <button className="work-button w-full" type="submit" disabled={!!loadError}><Plus size={16} /> Simpan ke watchlist</button>
          </form>
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[.025] p-4">
            <p className="text-xs font-semibold text-slate-200">Contoh format</p>
            <div className="mt-3 flex flex-wrap gap-2"><span className="work-tag">BBCA.JK</span><span className="work-tag">TLKM.JK</span><span className="work-tag">XAUUSD</span></div>
            <p className="mt-3 text-xs leading-5 text-slate-500">PAXG adalah aset kripto, bukan pengganti harga spot XAUUSD.</p>
          </div>
        </section>
        <section className="work-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-6 py-5"><div><h2 className="font-bold">Instrumen saya</h2><p className="mt-1 text-xs text-slate-400">Dikelompokkan sesuai simbol yang kamu masukkan</p></div><span className="work-tag">{symbols.length} / 100</span></div>
          {symbols.length === 0 ? (
            <div className="p-6"><EmptyState icon={Eye} title="Watchlist masih kosong" description="Tambahkan simbol di formulir sebelah kiri untuk mulai menyusun daftar pantauanmu." /></div>
          ) : (
            <div className="overflow-x-auto"><table className="work-table"><thead><tr><th>Simbol</th><th>Kategori</th><th>Harga pasar</th><th>Aksi</th></tr></thead><tbody>
              {symbols.map(({ symbol, asset }) => (
                <tr key={symbol}>
                  <td><span className="flex items-center gap-3 font-bold text-white"><span className="grid h-9 w-9 place-items-center rounded-xl bg-white/5 text-cyan-300"><TrendingUp size={17}/></span>{symbol}</span></td>
                  <td><span className="work-tag">{asset === "GOLD" ? "GOLD" : "STOCK"}</span></td>
                  <td><span className="flex items-center gap-1.5 text-xs text-slate-500"><CircleAlert size={14}/> Tidak tersedia</span></td>
                  <td><div className="flex items-center gap-3">
                    <Link className="text-xs font-semibold text-cyan-300 hover:text-cyan-100" href={asset === "GOLD" ? "/workspace/gold" : "/workspace/stock"}>Analisis <ArrowUpRight size={13} className="inline"/></Link>
                    <form action={removePersonalSymbol}><input type="hidden" name="symbol" value={symbol}/><button aria-label={"Hapus "+symbol} title={"Hapus "+symbol} type="submit" className="rounded-lg p-1.5 text-slate-500 hover:bg-red-400/10 hover:text-red-300"><Trash2 size={15}/></button></form>
                  </div></td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </section>
      </div>
    </div>
  );
}
