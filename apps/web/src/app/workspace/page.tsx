import { redirect } from "next/navigation";
import { logout } from "@/app/login/actions";
import { createClient } from "@/lib/supabase/server";

// Authenticated workspace must render per request, never during build-time prerendering.
export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) redirect("/login");

  const email = typeof data.claims.email === "string" ? data.claims.email : "Pengguna terverifikasi";
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">Private workspace</p>
            <h1 className="mt-2 text-3xl font-bold">Selamat datang</h1>
            <p className="mt-2 text-sm text-slate-400">{email}</p>
          </div>
          <form action={logout}><button className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:border-slate-500">Keluar</button></form>
        </div>
        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <h2 className="text-lg font-semibold">Akun berhasil diverifikasi</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">Autentikasi Supabase menjadi fondasi workspace. Modul market, database pengguna, dan sinyal belum diaktifkan.</p>
          <p className="mt-4 text-xs text-amber-300">Belum ada data harga live atau rekomendasi trading pada tahap ini.</p>
        </section>
      </div>
    </main>
  );
}
