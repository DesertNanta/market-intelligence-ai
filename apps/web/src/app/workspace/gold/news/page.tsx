import Link from "next/link";
import { PageHeading } from "@/components/workspace-shell";
import {GoldHighImpactNewsAnalyzerPanel} from "@/components/gold-high-impact-news-analyzer-panel";

export const metadata = { title: "News Intelligence XAUUSD | Market Intelligence AI" };

export default function GoldNewsPage() {
  return <div className="space-y-5">
    <PageHeading eyebrow="MACRO RESEARCH" title="News Intelligence · XAUUSD" description="News Analyzer lengkap untuk berita berdampak tinggi AS, disertai skenario pilihan dan verifikasi sumber." />
    <Link href="/workspace/gold" className="inline-block text-sm text-cyan-300 hover:underline">← Kembali ke Analisis Gold</Link>
    <GoldHighImpactNewsAnalyzerPanel />
  </div>;
}
