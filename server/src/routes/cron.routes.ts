import { Router, Request, Response } from "express";
import { noStore } from "../lib/http";
import { pulisciCarrelli } from "../services/cleanup.service";

const router = Router();

// Pulizia notturna dei carrelli (issue #15): la lancia un pianificatore
// esterno con una richiesta HTTP. GET e POST fanno la stessa cosa.
// CRON_SECRET si legge a ogni richiesta: senza è 503, segreto sbagliato è 401.
const pulizia = async (req: Request, res: Response) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    res.status(503).json({ error: "CRON_SECRET non configurata" });
    return;
  }
  if (req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    const risultato = await pulisciCarrelli();
    res.json({ success: true, ...risultato });
  } catch (error) {
    console.error("Errore durante la pulizia dei carrelli:", error);
    res
      .status(500)
      .json({ success: false, error: "Errore durante la pulizia dei carrelli" });
  }
};

router.get("/cleanup-carts", noStore, pulizia);
router.post("/cleanup-carts", noStore, pulizia);

export default router;
