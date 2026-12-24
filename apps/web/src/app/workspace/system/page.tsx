import { PageHeading } from "@/components/workspace-shell";
import { SystemReadinessPanel } from "@/components/system-readiness-panel";

export const dynamic="force-dynamic";
export const metadata={
  title:"Kesiapan Sistem & Rencana Rilis | Market Intelligence AI",
};

export default function SystemReadinessPage() {
  const eodConfigured=Boolean(process.env.EODHD_API_TOKEN?.trim());
  return <div className="space-y-6">
    <PageHeading eyebrow="RELEASE READINESS · 8–15 DESEMBER 2026"
      title="Kesiapan Sistem Market Intelligence AI"
      description="Pantau koneksi lokal, kualitas bukti, status layanan dan target pengembangan 7 hari. Status PASS hanya untuk pemeriksaan yang benar-benar dilakukan; sinyal trading real tetap membutuhkan validasi terpisah."/>
    <SystemReadinessPanel eodConfigured={eodConfigured}/>
  </div>;
}
