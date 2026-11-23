import { Router, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { authenticateToken, authorizeRole } from "../middleware/auth.middleware";
import { noStore } from "../lib/http";
import { validaLibro } from "../lib/libriScuole";
import {
  AZIONI,
  barcodeScheda,
  leggiBarcode,
  leggiImporto,
  modificabile,
  passaggio,
  totaliCliente,
  validaTestataCliente,
  type AzioneLibro,
} from "../lib/libriClienti";
import { fineAttesaUsato, giorniAttesa, leggiGiorniAttesa } from "../lib/libriUsato";

// Gestionale libri scolastici (ex GS_MAG), sezione Clienti: schede di prenotazione dei libri degli alunni.
const router = Router();
router.use(authenticateToken, authorizeRole(["SCUOLE"]), noStore);

const id = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const giaInserita = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

function errore(res: Response, e: unknown, messaggio: string) {
  console.error(messaggio, e);
  res.status(500).json({ message: messaggio });
}

const CAMPI_LIBRO = {
  isbn: true,
  materia: true,
  autori: true,
  titolo: true,
  volume: true,
  editore: true,
  prezzo: true,
  nuovaAdozione: true,
  daAcquistare: true,
  consigliato: true,
} as const;

/** Copia nella scheda i libri della classe (stessa scuola, anno e classe) che non ci sono ancora, «in lista». */
async function importaDallaClasse(
  tx: Prisma.TransactionClient,
  scheda: { id: number; scuolaId: number; anno: number; classe: string }
) {
  const classe = await tx.schedaScuola.findFirst({
    where: { scuolaId: scheda.scuolaId, anno: scheda.anno, classe: scheda.classe },
    orderBy: { id: "asc" },
    select: { libri: { select: CAMPI_LIBRO } },
  });
  if (!classe) return { classeTrovata: false, libriAggiunti: 0 };
  const { count } = await tx.schedaClienteLibro.createMany({
    data: classe.libri.map((l) => ({ ...l, schedaId: scheda.id })),
    skipDuplicates: true,
  });
  return { classeTrovata: true, libriAggiunti: count };
}

async function leggiScheda(schedaId: number) {
  const scheda = await prisma.schedaCliente.findUnique({
    where: { id: schedaId },
    include: {
      scuola: { select: { id: true, codice: true, nome: true, citta: true } },
      libri: { orderBy: { isbn: "asc" }, include: { copiaUsata: { select: { id: true, codice: true, prezzoVendita: true, pagataAt: true } } } },
    },
  });
  if (!scheda) return null;
  // Copie libere in negozio per ogni libro, nuove e usate: se ci sono, il libro si dà subito al cliente (risposta 7)
  const codici = scheda.libri.map((l) => l.isbn);
  const [giacenze, usati, giorni] = await Promise.all([
    prisma.giacenzaLibro.findMany({ where: { isbn: { in: codici }, quantita: { gt: 0 } }, select: { isbn: true, quantita: true } }),
    prisma.copiaUsata.groupBy({ by: ["isbn"], where: { isbn: { in: codici }, libroId: null }, _count: true }),
    giorniAttesa(),
  ]);
  const inNegozio = new Map(giacenze.map((g) => [g.isbn, g.quantita]));
  const usatiInNegozio = new Map(usati.map((u) => [u.isbn, u._count]));
  return {
    ...scheda,
    giorniAttesaUsato: giorni,
    libri: scheda.libri.map((l) => {
      // Fino a quando aspetta l'usato; dopo va in «Da ordinare» come nuovo («solo usato»: soloUsato e nessuna data)
      const fine = fineAttesaUsato(l, giorni);
      return {
        ...l,
        inNegozio: inNegozio.get(l.isbn) ?? 0,
        usatiInNegozio: usatiInNegozio.get(l.isbn) ?? 0,
        attesaUsatoFino: fine === "mai" ? null : fine,
        attesaScelta: !!l.attesaUsatoFino,
      };
    }),
    barcode: barcodeScheda(scheda.anno, scheda.numero),
    totali: totaliCliente(scheda.libri, scheda.acconto),
  };
}

async function rispondiScheda(res: Response, schedaId: number, stato = 200) {
  const scheda = await leggiScheda(schedaId);
  if (!scheda) res.status(404).json({ message: "Scheda non trovata." });
  else res.status(stato).json(scheda);
}

// ── Schede ───────────────────────────────────────────────────────────────

// GET /api/libri/clienti?anno=&scuolaId=&classe=&q= — elenco con i conteggi per stato e i totali.
// q: barcode letto con lo scanner, numero di scheda, oppure cognome/nome/telefono.
router.get("/", async (req: Request, res: Response) => {
  const q = String(req.query.q ?? "").trim();
  const barcode = leggiBarcode(q);
  const where: Prisma.SchedaClienteWhereInput = {};
  if (barcode) Object.assign(where, barcode);
  else {
    const anno = Number(req.query.anno);
    if (Number.isInteger(anno) && anno > 0) where.anno = anno;
    const scuolaId = id(req.query.scuolaId);
    if (scuolaId) where.scuolaId = scuolaId;
    const classe = String(req.query.classe ?? "").trim();
    if (classe) where.classe = classe;
    if (/^\d{1,6}$/.test(q)) where.OR = [{ numero: Number(q) }, { telefono: { contains: q } }];
    else if (q) {
      const parole = q.split(/\s+/).slice(0, 4);
      where.AND = parole.map((p) => ({
        OR: [
          { cognome: { contains: p, mode: "insensitive" as const } },
          { nome: { contains: p, mode: "insensitive" as const } },
          { telefono: { contains: p } },
        ],
      }));
    }
  }
  try {
    const schede = await prisma.schedaCliente.findMany({
      where,
      orderBy: [{ anno: "desc" }, { numero: "desc" }],
      take: 300,
      include: {
        scuola: { select: { nome: true } },
        libri: { select: { prezzo: true, stato: true } },
      },
    });
    res.json(
      schede.map(({ libri, ...s }) => {
        const conteggi = { IN_LISTA: 0, PRENOTATO: 0, CONFERMATO: 0, ASSEGNATO: 0, RITIRATO: 0 };
        for (const l of libri) conteggi[l.stato]++;
        return { ...s, barcode: barcodeScheda(s.anno, s.numero), conteggi, totali: totaliCliente(libri, s.acconto) };
      })
    );
  } catch (e) {
    errore(res, e, "Errore nel recupero delle schede.");
  }
});

// POST /api/libri/clienti — nuova scheda: numero = ultimo dell'anno + 1, poi i libri della classe «in lista»
router.post("/", async (req: Request, res: Response) => {
  const v = validaTestataCliente(req.body);
  if ("errore" in v) {
    res.status(400).json({ message: v.errore });
    return;
  }
  const anno = Number(req.body?.anno) || new Date().getFullYear();
  if (anno < 2000 || anno > 2100) {
    res.status(400).json({ message: "Anno non valido." });
    return;
  }
  // Tre postazioni lavorano insieme: il lock per anno assegna i numeri uno alla volta; il vincolo unico
  // con i tentativi resta come rete di sicurezza.
  for (let tentativo = 0; tentativo < 3; tentativo++) {
    try {
      const creata = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('scheda_cliente_numero'), ${anno}::int)`;
        const ultimo = await tx.schedaCliente.aggregate({ where: { anno }, _max: { numero: true } });
        const scheda = await tx.schedaCliente.create({
          data: { ...v.testata, anno, numero: (ultimo._max.numero ?? 0) + 1 },
        });
        const esito = await importaDallaClasse(tx, scheda);
        return { scheda, esito };
      });
      const scheda = await leggiScheda(creata.scheda.id);
      res.status(201).json({ ...scheda, importazione: creata.esito });
      return;
    } catch (e) {
      if (giaInserita(e)) continue;
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") {
        res.status(400).json({ message: "La scuola scelta non esiste più." });
        return;
      }
      errore(res, e, "Non è stato possibile creare la scheda.");
      return;
    }
  }
  res.status(503).json({ message: "Troppe schede create nello stesso momento, riprova." });
});

// GET /api/libri/clienti/:id
router.get("/:id", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  if (!schedaId) {
    res.status(400).json({ message: "Scheda non valida." });
    return;
  }
  try {
    await rispondiScheda(res, schedaId);
  } catch (e) {
    errore(res, e, "Errore nel recupero della scheda.");
  }
});

// PUT /api/libri/clienti/:id — dati del cliente, scuola, classe, acconto. Numero e anno non cambiano.
router.put("/:id", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  const v = validaTestataCliente(req.body);
  if (!schedaId || "errore" in v) {
    res.status(400).json({ message: "errore" in v ? v.errore : "Scheda non valida." });
    return;
  }
  try {
    await prisma.schedaCliente.update({ where: { id: schedaId }, data: v.testata });
    await rispondiScheda(res, schedaId);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      res.status(404).json({ message: "Scheda non trovata." });
    } else errore(res, e, "Non è stato possibile salvare la scheda.");
  }
});

// PATCH /api/libri/clienti/:id { acconto?, note? } — acconto (anche alla fine) e appunti, scritti nella scheda
router.patch("/:id", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  if (!schedaId) {
    res.status(400).json({ message: "Scheda non valida." });
    return;
  }
  const data: Prisma.SchedaClienteUpdateInput = {};
  if (req.body?.acconto !== undefined) {
    const acconto = leggiImporto(req.body.acconto);
    if (acconto === null) {
      res.status(400).json({ message: "L'acconto non è un importo valido." });
      return;
    }
    data.acconto = acconto;
  }
  if (req.body?.note !== undefined) data.note = String(req.body.note).trim().slice(0, 1000);
  try {
    await prisma.schedaCliente.update({ where: { id: schedaId }, data });
    await rispondiScheda(res, schedaId);
  } catch (e) {
    errore(res, e, "Non è stato possibile salvare la scheda.");
  }
});

// DELETE /api/libri/clienti/:id — solo se nessun libro è già stato ordinato al fornitore
router.delete("/:id", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  if (!schedaId) {
    res.status(400).json({ message: "Scheda non valida." });
    return;
  }
  try {
    const ordinati = await prisma.schedaClienteLibro.count({
      where: { schedaId, stato: { in: ["CONFERMATO", "ASSEGNATO", "RITIRATO"] } },
    });
    if (ordinati) {
      res.status(409).json({ message: "La scheda ha libri già ordinati al fornitore: non si può eliminare." });
      return;
    }
    await prisma.schedaCliente.delete({ where: { id: schedaId } });
    res.status(204).end();
  } catch (e) {
    errore(res, e, "Non è stato possibile eliminare la scheda.");
  }
});

// POST /api/libri/clienti/:id/importa — riporta i libri della classe che mancano (es. lista aggiornata)
router.post("/:id/importa", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  if (!schedaId) {
    res.status(400).json({ message: "Scheda non valida." });
    return;
  }
  try {
    const scheda = await prisma.schedaCliente.findUnique({ where: { id: schedaId } });
    if (!scheda) {
      res.status(404).json({ message: "Scheda non trovata." });
      return;
    }
    const esito = await prisma.$transaction((tx) => importaDallaClasse(tx, scheda));
    if (!esito.classeTrovata) {
      res.status(404).json({ message: `La classe ${scheda.classe} del ${scheda.anno} non ha ancora la lista dei libri.` });
      return;
    }
    res.json({ ...(await leggiScheda(schedaId)), importazione: esito });
  } catch (e) {
    errore(res, e, "Non è stato possibile importare i libri della classe.");
  }
});

// ── Libri della scheda ───────────────────────────────────────────────────

// POST /api/libri/clienti/:id/libri — libro aggiunto a mano: lo vuole il cliente, quindi è già prenotato
router.post("/:id/libri", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  const v = validaLibro(req.body);
  if (!schedaId || "errore" in v) {
    res.status(400).json({ message: "errore" in v ? v.errore : "Scheda non valida." });
    return;
  }
  try {
    await prisma.schedaClienteLibro.create({
      data: { schedaId, ...v.libro, stato: "PRENOTATO", prenotatoAt: new Date() },
    });
    await rispondiScheda(res, schedaId, 201);
  } catch (e) {
    if (giaInserita(e)) res.status(409).json({ message: `Codice ${v.libro.isbn} già inserito in questa scheda.` });
    else errore(res, e, "Non è stato possibile aggiungere il libro.");
  }
});

// PUT /api/libri/clienti/:id/libri/:libroId — solo libri non ancora ordinati
router.put("/:id/libri/:libroId", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  const libroId = id(req.params.libroId);
  const v = validaLibro(req.body);
  if (!schedaId || !libroId || "errore" in v) {
    res.status(400).json({ message: "errore" in v ? v.errore : "Libro non valido." });
    return;
  }
  try {
    const { count } = await prisma.schedaClienteLibro.updateMany({
      where: { id: libroId, schedaId, stato: { in: ["IN_LISTA", "PRENOTATO"] } },
      data: v.libro,
    });
    if (!count) {
      res.status(409).json({ message: "Il libro è già stato ordinato al fornitore: non si può modificare." });
      return;
    }
    await rispondiScheda(res, schedaId);
  } catch (e) {
    if (giaInserita(e)) res.status(409).json({ message: `Codice ${v.libro.isbn} già inserito in questa scheda.` });
    else errore(res, e, "Non è stato possibile salvare il libro.");
  }
});

// DELETE /api/libri/clienti/:id/libri/:libroId — solo libri non ancora ordinati
router.delete("/:id/libri/:libroId", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  const libroId = id(req.params.libroId);
  if (!schedaId || !libroId) {
    res.status(400).json({ message: "Libro non valido." });
    return;
  }
  try {
    const libro = await prisma.schedaClienteLibro.findFirst({ where: { id: libroId, schedaId }, select: { stato: true } });
    if (!libro) {
      res.status(204).end();
      return;
    }
    if (!modificabile(libro.stato)) {
      res.status(409).json({ message: "Il libro è già stato ordinato al fornitore: non si può eliminare." });
      return;
    }
    await prisma.schedaClienteLibro.deleteMany({ where: { id: libroId, schedaId, stato: { in: ["IN_LISTA", "PRENOTATO"] } } });
    res.status(204).end();
  } catch (e) {
    errore(res, e, "Non è stato possibile eliminare il libro.");
  }
});

// PATCH /api/libri/clienti/:id/libri/:libroId/usato { usato } — il cliente lo vuole usato (o di nuovo nuovo). Solo per
// i libri non ancora ordinati e mai per i «New», che si trovano solo nuovi.
router.patch("/:id/libri/:libroId/usato", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  const libroId = id(req.params.libroId);
  const usato = req.body?.usato === true;
  if (!schedaId || !libroId) {
    res.status(400).json({ message: "Libro non valido." });
    return;
  }
  try {
    const libro = await prisma.schedaClienteLibro.findFirst({ where: { id: libroId, schedaId }, select: { stato: true, nuovaAdozione: true } });
    if (!libro) {
      res.status(404).json({ message: "Libro non trovato." });
      return;
    }
    if (usato && libro.nuovaAdozione) {
      res.status(409).json({ message: "È una nuova adozione («New»): si trova solo nuovo." });
      return;
    }
    // Cambiando nuovo/usato l'attesa riparte dai giorni del negozio
    const { count } = await prisma.schedaClienteLibro.updateMany({
      where: { id: libroId, schedaId, stato: { in: ["IN_LISTA", "PRENOTATO"] } },
      data: { usato, usatoDal: usato && libro.stato === "PRENOTATO" ? new Date() : null, attesaUsatoFino: null, soloUsato: false },
    });
    if (!count) {
      res.status(409).json({ message: "Il libro è già stato ordinato o assegnato: non si cambia più." });
      return;
    }
    await rispondiScheda(res, schedaId);
  } catch (e) {
    errore(res, e, "Non è stato possibile cambiare il libro.");
  }
});

// PATCH /api/libri/clienti/:id/libri/:libroId/attesa { giorni?: number | null, soloUsato?: boolean } — quanto aspetta
// l'usato questo libro: ancora N giorni da oggi (0 = si ordina nuovo subito), «solo usato» (mai nuovo), oppure di nuovo
// i giorni del negozio (giorni null, soloUsato false). Solo per i libri usati non ancora ordinati.
router.patch("/:id/libri/:libroId/attesa", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  const libroId = id(req.params.libroId);
  const soloUsato = req.body?.soloUsato === true;
  const giorni = req.body?.giorni === null || req.body?.giorni === undefined ? null : leggiGiorniAttesa(req.body.giorni);
  if (!schedaId || !libroId || (!soloUsato && giorni === null && req.body?.giorni !== null && req.body?.giorni !== undefined)) {
    res.status(400).json({ message: "Scrivi i giorni di attesa, da 0 a 365." });
    return;
  }
  try {
    const { count } = await prisma.schedaClienteLibro.updateMany({
      where: { id: libroId, schedaId, usato: true, stato: { in: ["IN_LISTA", "PRENOTATO"] } },
      data: {
        soloUsato,
        attesaUsatoFino: soloUsato || giorni === null ? null : new Date(Date.now() + giorni * 24 * 60 * 60 * 1000),
      },
    });
    if (!count) {
      res.status(409).json({ message: "Il libro non aspetta l'usato, oppure è già stato ordinato o assegnato." });
      return;
    }
    await rispondiScheda(res, schedaId);
  } catch (e) {
    errore(res, e, "Non è stato possibile cambiare l'attesa.");
  }
});

// POST /api/libri/clienti/:id/stato { azione, libri: [id] } — prenota/togli/ritira/annulla ritiro, anche più libri.
// Cambia solo i libri che sono davvero nello stato di partenza (con tre postazioni insieme non si pestano i piedi).
router.post("/:id/stato", async (req: Request, res: Response) => {
  const schedaId = id(req.params.id);
  const azione = req.body?.azione as AzioneLibro;
  const libri = Array.isArray(req.body?.libri) ? req.body.libri.map(id).filter((n: number | null): n is number => !!n) : [];
  if (!schedaId || !AZIONI.includes(azione) || !libri.length || libri.length > 200) {
    res.status(400).json({ message: "Richiesta non valida." });
    return;
  }
  try {
    const p = passaggio(azione);
    const { count } = await prisma.schedaClienteLibro.updateMany({
      // Una copia usata già pagata al venditore è venduta: il ritiro non si annulla più
      where: { id: { in: libri }, schedaId, stato: p.da, ...(azione === "annullaRitiro" ? { NOT: { copiaUsata: { pagataAt: { not: null } } } } : {}) },
      data: p.dati,
    });
    // Chi vuole l'usato lo aspetta da quando prenota; togliendo la prenotazione l'attesa ricomincia
    if (azione === "togli") {
      await prisma.schedaClienteLibro.updateMany({ where: { id: { in: libri }, schedaId, stato: "IN_LISTA" }, data: { usatoDal: null, attesaUsatoFino: null } });
    }
    if (azione === "prenota") {
      await prisma.schedaClienteLibro.updateMany({ where: { id: { in: libri }, schedaId, usato: true, stato: "PRENOTATO", usatoDal: null }, data: { usatoDal: new Date() } });
    }
    const scheda = await leggiScheda(schedaId);
    if (!scheda) {
      res.status(404).json({ message: "Scheda non trovata." });
      return;
    }
    res.json({ ...scheda, cambiati: count });
  } catch (e) {
    errore(res, e, "Non è stato possibile cambiare lo stato.");
  }
});

export default router;
