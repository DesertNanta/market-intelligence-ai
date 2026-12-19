import Link from "next/link";
import { PageHeading } from "@/components/workspace-shell";
import {GoldHighImpactNewsAnalyzerPanel} from "@/components/gold-high-impact-news-analyzer-panel";

export const metadata = { title: "News Intelligence XAUUSD | Market Intelligence AI" };

export default function GoldNewsPage() {
  return <div className="space-y-5">
    <PageHeading eyebrow="MACRO RESEARCH" title="News High Impact · XAUUSD" description="Fokus CPI, PPI, NFP, FOMC dan berita makro berdampak tinggi lain. Skenario actual versus forecast merupakan analisa dampak news, bukan analisa teknikal Gold biasa." />
    <Link href="/workspace" className="inline-block text-sm text-cyan-300 hover:underline">← Kembali ke Dashboard</Link>
    <GoldHighImpactNewsAnalyzerPanel />
  </div>;
}
