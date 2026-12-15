import Link from "next/link";
import { PageHeading } from "@/components/workspace-shell";
import { NewsScenarioLab } from "@/components/news-scenario-lab";
import {GoldCoreCpiNewsLensPanel} from "@/components/gold-core-cpi-news-lens-panel";

export const metadata = { title: "News Intelligence XAUUSD | Market Intelligence AI" };

export default function GoldNewsPage() {
  return <div className="space-y-5">
    <PageHeading eyebrow="MACRO RESEARCH" title="News Intelligence · XAUUSD" description="News Analyzer lengkap untuk berita berdampak tinggi AS, disertai skenario pilihan dan verifikasi sumber." />
    <Link href="/workspace/gold" className="inline-block text-sm text-cyan-300 hover:underline">← Kembali ke Analisis Gold</Link>
    <GoldCoreCpiNewsLensPanel />
    <details className="rounded-xl border border-white/10 p-4">
      <summary className="cursor-pointer text-sm text-cyan-200">Pilot skenario CPI/PPI lama (opsional)</summary>
      <div className="mt-3"><NewsScenarioLab /></div>
    </details>
  </div>;
}
