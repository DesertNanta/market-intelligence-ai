import Link from "next/link";
import { login, signup } from "./actions";

type LoginPageProps = {
  searchParams: Promise<{ error?: string; message?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-12 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-xl">
        <Link href="/" className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">
          Market Intelligence AI
        </Link>
        <h1 className="mt-5 text-2xl font-bold">Masuk ke workspace</h1>
        <p className="mt-2 text-sm text-slate-400">Gunakan akun Supabase Auth untuk mengakses ruang kerja pribadi.</p>
        {params.error && <p role="alert" className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{params.error}</p>}
        {params.message && <p role="status" className="mt-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{params.message}</p>}
        <form className="mt-6 space-y-4">
          <label className="block text-sm">Email
            <input name="email" type="email" required autoComplete="email" className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-cyan-400" />
          </label>
          <label className="block text-sm">Password
            <input name="password" type="password" required minLength={10} autoComplete="current-password" className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-cyan-400" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button formAction={login} className="rounded-lg bg-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-400">Masuk</button>
            <button formAction={signup} className="rounded-lg border border-slate-700 px-4 py-3 text-sm font-semibold hover:border-slate-500">Daftar</button>
          </div>
        </form>
        <p className="mt-6 text-xs leading-5 text-slate-500">Pendaftaran memerlukan konfirmasi email. Gunakan password unik minimal 10 karakter.</p>
      </section>
    </main>
  );
}
