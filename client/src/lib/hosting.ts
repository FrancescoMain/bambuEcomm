import { connection } from "next/server";

export const suGoogle = process.env.HOSTING === "google";

// Su Google le pagine si calcolano a ogni visita, non una volta in build
export async function allaVisita(): Promise<void> {
  if (suGoogle) await connection();
}
