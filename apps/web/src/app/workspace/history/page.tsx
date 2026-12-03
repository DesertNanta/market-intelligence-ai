import { BookOpenText, CalendarDays, Plus, Trash2 } from "lucide-react";
import { EmptyState, PageHeading } from "@/components/workspace-shell";
import { addJournalEntry, loadWorkspaceData, removeJournalEntry } from "../actions";
import { SavedSignalMonitor } from "@/components/saved-signal-monitor";

export const dynamic = "force-dynamic";

export default async function HistoryPage({ searchParams }: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { saved, error } = await searchParams;
  const { journal, loadError, prefs } = await loadWorkspaceData();
  const format = (value: string) => {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? "Tanggal tidak tersedia" : dt.toLocaleString("id-ID", { timeZone: prefs.timezone, dateStyle: "medium", timeStyle: "short" });
  };
  return (
    <div className="space-y-6">
      <PageHeading eyebrow="DECISION JOURNAL" title="Analysis Journal" description="Simpan hipotesis dan catatan pengamatanmu secara pribadi. Ini adalah jurnal manual, bukan riwayat sinyal otomatis." />
      {saved && <div role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">Jurnal berhasil diperbarui.</div>}
      {(error || loadError) && <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{loadError || error}</div>}
      <SavedSignalMonitor/>
      <div className="grid items-start gap-6 xl:grid-cols-[.95fr_1.4fr]">
        <section className="work-card p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Plus size={19} className="text-cyan-300"/> Catatan baru</h2>
          <p className="mt-2 text-sm text-slate-400">Tuliskan alasan, risiko, data sumber, dan rencana evaluasi.</p>
          <form action={addJournalEntry} className="mt-6 space-y-5">
            <label className="block"><span className="work-label">Simbol</span><input className="work-input uppercase" name="symbol" required maxLength={20} placeholder="BBCA.JK / XAUUSD" /></label>
            <label className="block"><span className="work-label">Judul analisis</span><input className="work-input" name="title" required maxLength={100} minLength={3} placeholder="Contoh: Observasi tren weekly" /></label>
            <label className="block"><span className="work-label">Catatan</span><textarea className="work-input min-h-40 resize-y" name="body" required maxLength={3000} minLength={3} placeholder="Sumber data, timeframe, level penting, skenario, dan hal yang perlu diverifikasi..." /></label>
            <button className="work-button w-full" disabled={!!loadError} type="submit">Simpan catatan <Plus size={15}/></button>
          </form>
        </section>
        <section className="space-y-4">
          <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Catatan tersimpan</h2><span className="work-tag">{journal.length} / 80</span></div>
          {journal.length === 0 ? <EmptyState icon={BookOpenText} title="Belum ada catatan" description="Jurnal akan muncul di sini setelah kamu menyimpan analisis pertamamu." /> : journal.map((entry) => (
            <article key={entry.id} className="work-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-2"><span className="work-tag">{entry.symbol}</span><span className="flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays size={13}/>{format(entry.createdAt)}</span></div><form action={removeJournalEntry}><input type="hidden" name="id" value={entry.id}/><button type="submit" aria-label={"Hapus catatan "+entry.title} className="rounded-lg p-1 text-slate-500 hover:bg-red-500/10 hover:text-red-300"><Trash2 size={16}/></button></form></div>
              <h3 className="mt-3 text-lg font-bold text-white">{entry.title}</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-300">{entry.body}</p>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
