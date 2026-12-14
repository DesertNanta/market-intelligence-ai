import Link from "next/link";
import { PageHeading } from "@/components/workspace-shell";
import { NewsScenarioLab } from "@/components/news-scenario-lab";

export const metadata = { title: "News Intelligence XAUUSD | Market Intelligence AI" };

export default function GoldNewsPage() {
  return <div className="space-y-5">
    <PageHeading eyebrow="MACRO RESEARCH" title="News Intelligence · XAUUSD" description="Pilot kalkulator skenario PPI dan CPI: pembacaan pre-release dan post-release dengan pengaman data, tanpa klaim probabilitas trading." />
    <Link href="/workspace/gold" className="inline-block text-sm text-cyan-300 hover:underline">← Kembali ke Analisis Gold</Link>
    <NewsScenarioLab />
  </div>;
}
