"use client";

import { CalendarClock, ShieldAlert, ExternalLink } from "lucide-react";
import type { OfficialMacroCalendar, OfficialMacroEvent } from "@/lib/official-macro-calendar";

const dateOf=(iso:string|null,day:string)=>
  iso ? new Date(iso).toLocaleString("id-ID",{
    year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",timeZoneName:"short",
  }) : day+" (hari risiko FOMC, Eastern Time)";
const label=(kind:OfficialMacroEvent["kind"])=>
  kind==="NFP"?"NFP / Employment Situation":kind==="CPI"?"CPI":
    kind==="PPI"?"PPI":"FOMC";
const officialLinks=[
  ["BLS · CPI/NFP/PPI","https://www.bls.gov/schedule/news_release/bls.ics"],
  ["Federal Reserve · FOMC","https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"],
];

export function GoldOfficialMacroPanel({
  calendar,loading,error,
}:{
  calendar:OfficialMacroCalendar|null;
  loading:boolean;
  error:boolean;
}) {
  const isBlackout=calendar?.risk==="BLACKOUT";
  const unknown=!calendar||calendar.risk==="UNKNOWN";
  return (
    <section className="work-card p-6" aria-label="Kalender ekonomi resmi XAUUSD otomatis">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <CalendarClock size={18} className="text-cyan-300"/>
          Kalender ekonomi otomatis · CPI, NFP, PPI, FOMC
        </h2>
        <span className={"rounded-lg border px-3 py-1 text-xs font-semibold "+
          (isBlackout?"border-rose-300/30 text-rose-200":
            unknown?"border-amber-300/30 text-amber-200":"border-white/20 text-slate-200")}>
          {loading?"MEMERIKSA SUMBER…":isBlackout?"BLACKOUT RESMI":
            unknown?"BELUM TERKONFIRMASI":"JADWAL TERBACA · BUKAN SINYAL"}
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-300">
        Jadwal dibaca dari sumber resmi AS di server, tanpa CSV atau API key tambahan.
        Jam rilis BLS dikonversi otomatis dari Eastern Time ke zona waktu perangkat.
        Tanggal rapat FOMC diwaspadai sepanjang hari karena halaman kalender rapat tidak
        menjamin jam keputusan.
      </p>
      {loading && <p role="status" className="mt-3 text-sm text-cyan-200">Mencocokkan kalender resmi…</p>}
      {error && !calendar && (
        <p role="alert" className="mt-3 text-sm leading-6 text-amber-200">
          Sumber kalender gagal dimuat. Status berita tidak diketahui dan pemeriksaan eksekusi
          harus tetap diblokir, bukan dianggap tidak ada event.
        </p>
      )}
      {calendar && (
        <>
          <p className="mt-3 text-xs text-slate-400">
            Diperiksa {new Date(calendar.checkedAt).toLocaleString("id-ID")} ·
            BLS {calendar.sourceStatus.BLS} · Federal Reserve {calendar.sourceStatus.FED}.
          </p>
          <p className={"mt-3 text-sm font-semibold "+(isBlackout?"text-rose-200":"text-amber-100")}>
            {isBlackout
              ? "Ada peristiwa ekonomi berisiko tinggi pada jendela saat ini. Jangan menyimpulkan entry EOD layak dieksekusi."
              : calendar.risk==="UNKNOWN"
                ? "Sumber ekonomi belum lengkap; tidak tersedia kesimpulan aman untuk trading."
                : "Belum terdeteksi blackout dari kalender yang terbaca; broker, spread, revisi jadwal, dan dampak berita tetap harus ditinjau."}
          </p>
          {calendar.blackoutEvents.length>0 && (
            <div className="mt-4 rounded-xl border border-rose-300/20 bg-rose-300/[.04] p-4">
              <p className="text-sm font-semibold text-rose-200">Peristiwa dalam blackout</p>
              {calendar.blackoutEvents.map(event=>(
                <p key={event.id} className="mt-2 text-xs text-slate-200">
                  {label(event.kind)} · {dateOf(event.startsAtIso,event.easternDate)}
                </p>
              ))}
            </div>
          )}
          <p className="mt-5 text-xs font-semibold text-slate-200">Jadwal mendatang (hingga 30 hari)</p>
          {calendar.upcomingEvents.length===0 ? (
            <p className="mt-2 text-xs leading-6 text-amber-200">
              Tidak ada acara mendatang yang berhasil dikenali. Ini bukan bukti kalender kosong.
              Verifikasi halaman resmi sebelum transaksi.
            </p>
          ):(
            <div className="mt-3 space-y-2">
              {calendar.upcomingEvents.slice(0,10).map(event=>(
                <div key={event.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-white/10 p-3 text-xs text-slate-300">
                  <span className="font-semibold text-slate-100">{label(event.kind)}</span>
                  <span>{dateOf(event.startsAtIso,event.easternDate)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 rounded-lg border border-amber-400/15 p-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-amber-100">
              <ShieldAlert size={14}/> Batas validasi jadwal resmi
            </p>
            {calendar.notes.map((note,index)=>(
              <p key={index} className="mt-2 text-xs leading-5 text-slate-400">{note}</p>
            ))}
          </div>
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-3 text-xs">
        {officialLinks.map(([name,url])=>(
          <a key={url} className="inline-flex items-center gap-1 text-cyan-200 underline"
            href={url} target="_blank" rel="noopener noreferrer">
            {name}<ExternalLink size={12}/>
          </a>
        ))}
      </div>
    </section>
  );
}
