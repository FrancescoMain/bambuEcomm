import { VercelRequest, VercelResponse } from "@vercel/node";
import { pulisciCarrelli } from "../src/services/cleanup.service";

/**
 * Cron Vercel (ogni notte alle 3): richiama la pulizia dei carrelli
 * (vedi services/cleanup.service.ts per il cosa e il perché).
 * Vercel invoca i cron con GET e, se CRON_SECRET è impostata, con
 * "Authorization: Bearer <CRON_SECRET>".
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const risultato = await pulisciCarrelli();
    return res.status(200).json({ success: true, ...risultato });
  } catch (error) {
    console.error("❌ Errore pulizia carrelli:", error);
    return res.status(500).json({ success: false, error: "Errore durante la pulizia dei carrelli" });
  }
}
