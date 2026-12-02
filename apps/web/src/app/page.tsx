import Link from "next/link";

const modules = [
  { title: "Market Overview", description: "Ringkasan kondisi pasar dan watchlist.", state: "Foundation" },
  { title: "Technical Analysis", description: "Analisis multi-timeframe dan indikator.", state: "Planned" },
  { title: "SMC / ICT", description: "Struktur pasar, liquidity, dan zona.", state: "Planned" },
  { title: "AI Market Analyst", description: "Analisis skenario dengan jejak reasoning.", state: "Planned" },
  { title: "Signal Monitor", description: "Lifecycle sinyal BUY / SELL / HOLD / WAIT.", state: "Planned" },
  { title: "Backtesting", description: "Evaluasi strategi dengan data historis.", state: "Planned" },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100 md:px-12">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-col justify-between gap-5 border-b border-slate-800 pb-8 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-400">Market Intelligence AI</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight md:text-5xl">Market workspace</h1>
            <p className="mt-3 max-w-2xl text-slate-400">Pusat analisis BEI dan XAUUSD untuk mendukung keputusan trading berbasis data.</p>
          </div>
          <Link href="/login" className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-3 text-sm font-semibold text-cyan-200 hover:bg-cyan-500/20">
            Masuk / Daftar
          </Link>
        </header>
        <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((item) => (
            <article key={item.title} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold">{item.title}</h2>
                <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-400">{item.state}</span>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-400">{item.description}</p>
            </article>
          ))}
        </section>
        <footer className="mt-10 border-t border-slate-800 pt-5 text-xs text-slate-500">
          Belum terhubung ke feed market live. Tidak ada sinyal atau harga simulasi yang ditampilkan.
        </footer>
      </div>
    </main>
  );
}
