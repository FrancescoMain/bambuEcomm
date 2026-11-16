import { Router, Request, Response } from "express";
import prisma from "../lib/prisma";
import { authenticateToken, authorizeRole } from "../middleware/auth.middleware";
import { noStore, parseIdList } from "../lib/http";
import { effectivePrice } from "../lib/pricing";
import { baseConfigurato } from "../lib/base";
import { inviaProdottiTiktok, problemiTiktok, scalaOrdiniTiktok, tiktokSelect } from "../lib/tiktok";

// Prodotti su TikTok Shop tramite Base.com (solo admin). Vedi lib/tiktok.ts.
const router = Router();
const admin = [authenticateToken, authorizeRole(["ADMIN"]), noStore];

/** Prodotti per richiesta di invio: tiene ogni chiamata entro il tempo massimo della funzione */
const MAX_PER_INVIO = 10;

// GET /api/tiktok — prodotti scelti per TikTok, cosa manca a ciascuno e stato dell'ultimo invio
router.get("/", ...admin, async (req: Request, res: Response) => {
  try {
    const prodotti = await prisma.product.findMany({
      where: { OR: [{ suTiktok: true }, { tiktokSync: { baseProductId: { not: null } } }] },
      select: tiktokSelect,
      orderBy: { titolo: "asc" },
    });
    const now = new Date();
    res.json({
      configurato: baseConfigurato(),
      prodotti: prodotti.map((p) => ({
        id: p.id,
        titolo: p.titolo,
        immagine: p.immagine,
        prezzo: effectivePrice(p, now),
        stock: p.stock,
        available: p.available,
        suTiktok: p.suTiktok,
        problemi: p.suTiktok ? problemiTiktok(p) : [],
        inviatoAt: p.tiktokSync?.inviatoAt ?? null,
        errore: p.tiktokSync?.errore ?? null,
        suBase: !!p.tiktokSync?.baseProductId,
      })),
    });
  } catch (error) {
    console.error("Errore prodotti TikTok:", error);
    res.status(500).json({ message: "Errore nel recupero dei prodotti per TikTok" });
  }
});

// POST /api/tiktok/ordini — scala dalle scorte gli ordini TikTok arrivati su Base.com
router.post("/ordini", ...admin, async (req: Request, res: Response) => {
  if (!baseConfigurato()) {
    res.status(400).json({ message: "Base.com non è ancora collegato." });
    return;
  }
  try {
    res.json(await scalaOrdiniTiktok());
  } catch (error) {
    console.error("Errore ordini TikTok:", error);
    res.status(502).json({ message: `Ordini TikTok non letti: ${error instanceof Error ? error.message : error}` });
  }
});

// POST /api/tiktok/invia { ids } — manda a Base.com (e quindi a TikTok) i prodotti indicati
router.post("/invia", ...admin, async (req: Request, res: Response) => {
  if (!baseConfigurato()) {
    res.status(400).json({ message: "Base.com non è ancora collegato." });
    return;
  }
  const ids = parseIdList(req.body?.ids);
  if (!ids.length || ids.length > MAX_PER_INVIO) {
    res.status(400).json({ message: `Indica da 1 a ${MAX_PER_INVIO} prodotti per volta.` });
    return;
  }
  try {
    res.json({ esiti: await inviaProdottiTiktok(ids) });
  } catch (error) {
    console.error("Errore invio TikTok:", error);
    res.status(502).json({ message: `Invio a Base.com non riuscito: ${error instanceof Error ? error.message : error}` });
  }
});

export default router;
