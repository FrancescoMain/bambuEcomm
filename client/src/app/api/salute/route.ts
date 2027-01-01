import { NextResponse } from "next/server";
import { API_URL } from "@/lib/api/server";

export const dynamic = "force-dynamic";

/** Dice se sito e API rispondono, senza scaricare nessuna pagina. */
export async function GET() {
  try {
    const res = await fetch(`${API_URL}/health`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.ok) return NextResponse.json({ ok: true });
  } catch {
    // rete assente o tempo scaduto: vale come API non raggiungibile
  }
  return NextResponse.json({ ok: false }, { status: 503 });
}
