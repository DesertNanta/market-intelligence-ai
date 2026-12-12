import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadOfficialMacroCalendar } from "@/lib/official-macro-calendar";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;

export async function GET() {
  const supabase=await createClient();
  const { data, error }=await supabase.auth.getUser();
  if(error||!data.user) {
    return NextResponse.json({ok:false,code:"AUTH_REQUIRED",
      message:"Silakan masuk ke akun dahulu."},{status:401,headers});
  }
  try {
    const calendar=await loadOfficialMacroCalendar();
    return NextResponse.json({ok:true,calendar},{status:200,headers});
  } catch {
    // No raw vendor HTML, fetch URL query, session or token in errors.
    return NextResponse.json({ok:false,code:"OFFICIAL_CALENDAR_UNAVAILABLE",
      message:"Kalender resmi AS tidak dapat diverifikasi saat ini."},{status:503,headers});
  }
}
