import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export type PersonalSymbol = { symbol: string; asset: "STOCK" | "GOLD"; createdAt: string };
export type JournalEntry = { id: string; symbol: string; title: string; body: string; createdAt: string };
export type WorkspacePrefs = { market: "BOTH" | "BEI" | "GOLD"; timezone: "Asia/Jakarta" | "Asia/Makassar" | "UTC" };

const keys = {
  symbols: "personal_symbols_v1",
  journal: "personal_journal_v1",
  prefs: "workspace_prefs_v1",
} as const;
const allowedSymbol = /^[A-Z0-9][A-Z0-9.\-]{0,19}$/;
const defaultPrefs: WorkspacePrefs = { market: "BOTH", timezone: "Asia/Jakarta" };

async function authed() {
  const supabase = await createClient();
  // Always validate current authenticated user server-side before accessing ownership data.
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { supabase, uid: data.user.id };
}

function validSymbols(raw: unknown): PersonalSymbol[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is PersonalSymbol =>
    typeof v === "object" && v !== null &&
    typeof v.symbol === "string" && allowedSymbol.test(v.symbol) &&
    (v.asset === "STOCK" || v.asset === "GOLD") &&
    typeof v.createdAt === "string"
  ).slice(0, 100);
}

function validJournal(raw: unknown): JournalEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is JournalEntry =>
    typeof v === "object" && v !== null &&
    typeof v.id === "string" && typeof v.symbol === "string" &&
    typeof v.title === "string" && typeof v.body === "string" &&
    typeof v.createdAt === "string"
  ).slice(0, 80);
}

function validPrefs(raw: unknown): WorkspacePrefs {
  if (!raw || typeof raw !== "object") return defaultPrefs;
  const v = raw as Record<string, unknown>;
  return {
    market: v.market === "BEI" || v.market === "GOLD" ? v.market : "BOTH",
    timezone: v.timezone === "Asia/Makassar" || v.timezone === "UTC" ? v.timezone : "Asia/Jakarta",
  };
}

export async function loadWorkspaceData() {
  const { supabase, uid } = await authed();
  const { data, error } = await supabase.from("app_settings")
    .select("setting_key, setting_value")
    .eq("user_id", uid)
    .in("setting_key", Object.values(keys));
  if (error) {
    return {
      symbols: [] as PersonalSymbol[],
      journal: [] as JournalEntry[],
      prefs: defaultPrefs,
      loadError: "Data workspace tidak dapat dibaca. Periksa koneksi dan konfigurasi Supabase.",
    };
  }
  const find = (key: string) => data?.find((v) => v.setting_key === key)?.setting_value;
  return {
    symbols: validSymbols(find(keys.symbols)),
    journal: validJournal(find(keys.journal)),
    prefs: validPrefs(find(keys.prefs)),
    loadError: "",
  };
}

async function stored(key: string): Promise<{ uid: string; value: unknown }> {
  const { supabase, uid } = await authed();
  const { data, error } = await supabase.from("app_settings")
    .select("setting_value").eq("user_id", uid).eq("setting_key", key).maybeSingle();
  if (error) throw new Error("Tidak dapat membaca data pribadi.");
  return { uid, value: data?.setting_value };
}

async function persist(key: string, value: unknown, uid: string, revalidate: string) {
  const { supabase } = await authed();
  const { error } = await supabase.from("app_settings").upsert({
    user_id: uid, setting_key: key, setting_value: value,
  }, { onConflict: "user_id,setting_key" });
  if (error) redirect(revalidate + "?error=" + encodeURIComponent("Gagal menyimpan. Periksa izin database atau coba kembali."));
  revalidatePath("/workspace", "layout");
  redirect(revalidate + "?saved=1");
}

function field(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function addPersonalSymbol(formData: FormData) {
  "use server";
  const raw = field(formData, "symbol").toUpperCase();
  const asset = field(formData, "asset");
  const to = "/workspace/watchlist";
  if (!allowedSymbol.test(raw) || !["STOCK", "GOLD"].includes(asset)) {
    redirect(to + "?error=" + encodeURIComponent("Simbol tidak valid. Gunakan huruf, angka, titik, atau tanda hubung (maks. 20)."));
  }
  if (asset === "GOLD" && raw !== "XAUUSD") redirect(to + "?error=" + encodeURIComponent("Untuk analisis spot emas gunakan simbol XAUUSD, bukan token proksi."));
  const { uid, value } = await stored(keys.symbols);
  const current = validSymbols(value);
  if (current.some((s) => s.symbol === raw)) redirect(to + "?error=Simbol%20sudah%20ada");
  if (current.length >= 100) redirect(to + "?error=Batas%20100%20simbol%20tercapai");
  await persist(keys.symbols, [{ symbol: raw, asset, createdAt: new Date().toISOString() }, ...current], uid, to);
}

export async function removePersonalSymbol(formData: FormData) {
  "use server";
  const symbol = field(formData, "symbol").toUpperCase();
  const { uid, value } = await stored(keys.symbols);
  await persist(keys.symbols, validSymbols(value).filter((s) => s.symbol !== symbol), uid, "/workspace/watchlist");
}

export async function addJournalEntry(formData: FormData) {
  "use server";
  const symbol = field(formData, "symbol").toUpperCase();
  const title = field(formData, "title");
  const body = field(formData, "body");
  const to = "/workspace/history";
  if (!allowedSymbol.test(symbol) || title.length < 3 || title.length > 100 || body.length < 3 || body.length > 3000) {
    redirect(to + "?error=" + encodeURIComponent("Isi simbol, judul 3–100 karakter, dan catatan 3–3000 karakter."));
  }
  const { uid, value } = await stored(keys.journal);
  const next = [{
    id: crypto.randomUUID(), symbol, title, body, createdAt: new Date().toISOString(),
  }, ...validJournal(value)].slice(0, 80);
  await persist(keys.journal, next, uid, to);
}

export async function removeJournalEntry(formData: FormData) {
  "use server";
  const id = field(formData, "id");
  const { uid, value } = await stored(keys.journal);
  await persist(keys.journal, validJournal(value).filter((e) => e.id !== id), uid, "/workspace/history");
}

export async function saveWorkspacePrefs(formData: FormData) {
  "use server";
  const market = field(formData, "market");
  const timezone = field(formData, "timezone");
  if (!["BOTH", "BEI", "GOLD"].includes(market) || !["Asia/Jakarta", "Asia/Makassar", "UTC"].includes(timezone)) {
    redirect("/workspace/settings?error=Pilihan%20pengaturan%20tidak%20valid");
  }
  const { uid } = await stored(keys.prefs);
  await persist(keys.prefs, { market, timezone }, uid, "/workspace/settings");
}
