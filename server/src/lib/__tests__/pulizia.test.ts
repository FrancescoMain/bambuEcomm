import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Stato e chiamate del client finto, azzerati prima di ogni test
const ORE_48 = 48 * 60 * 60 * 1000;
const TOLLERANZA = 60 * 1000;

const stato: {
  righeEliminate: number;
  carrelliEliminati: number;
  ordiniVecchi: { id: number }[];
  ordiniAnnullabili: Set<number>;
  promozioni: Record<number, number | null>;
  erroreOrdini: Error | null;
  erroreTransazione: Error | null;
  chiamate: { nome: string; args: any }[];
} = {
  righeEliminate: 0,
  carrelliEliminati: 0,
  ordiniVecchi: [],
  ordiniAnnullabili: new Set(),
  promozioni: {},
  erroreOrdini: null,
  erroreTransazione: null,
  chiamate: [],
};

const chiamate = (nome: string) => stato.chiamate.filter((c) => c.nome === nome);

// Un client finto al posto di Prisma: va messo PRIMA di caricare il modulo, quindi `require` e non `import`
(globalThis as any).prisma = {
  $transaction: (lista: Promise<unknown>[]) => {
    stato.chiamate.push({ nome: "$transaction", args: lista.length });
    if (stato.erroreTransazione) return Promise.reject(stato.erroreTransazione);
    return Promise.all(lista);
  },
  $executeRaw: async () => 1,
  cartItem: {
    deleteMany: async (args: any) => {
      stato.chiamate.push({ nome: "cartItem.deleteMany", args });
      return { count: stato.righeEliminate };
    },
  },
  cart: {
    deleteMany: async (args: any) => {
      stato.chiamate.push({ nome: "cart.deleteMany", args });
      return { count: stato.carrelliEliminati };
    },
  },
  order: {
    findMany: async (args: any) => {
      stato.chiamate.push({ nome: "order.findMany", args });
      if (stato.erroreOrdini) throw stato.erroreOrdini;
      return stato.ordiniVecchi;
    },
    findUnique: async (args: any) => {
      stato.chiamate.push({ nome: "order.findUnique", args });
      return { promotionId: stato.promozioni[args.where.id] ?? null };
    },
    updateMany: async (args: any) => {
      stato.chiamate.push({ nome: "order.updateMany", args });
      return { count: stato.ordiniAnnullabili.has(args.where.id) ? 1 : 0 };
    },
  },
};
const { pulisciCarrelli } = require("../../services/cleanup.service") as typeof import("../../services/cleanup.service");

beforeEach(() => {
  stato.righeEliminate = 0;
  stato.carrelliEliminati = 0;
  stato.ordiniVecchi = [];
  stato.ordiniAnnullabili = new Set();
  stato.promozioni = {};
  stato.erroreOrdini = null;
  stato.erroreTransazione = null;
  stato.chiamate = [];
});

const vicinoA48OreFa = (d: unknown, prima: number, dopo: number) => {
  assert.ok(d instanceof Date, "il limite deve essere una Date");
  const atteso = (t: number) => t - ORE_48;
  assert.ok(d.getTime() >= atteso(prima) - TOLLERANZA, "limite troppo vecchio");
  assert.ok(d.getTime() <= atteso(dopo) + TOLLERANZA, "limite troppo recente");
};

test("AC1: il limite è 48 ore fa per righe, carrelli e ordini", async () => {
  const prima = Date.now();
  await pulisciCarrelli();
  const dopo = Date.now();

  const righe = chiamate("cartItem.deleteMany");
  const carrelli = chiamate("cart.deleteMany");
  const ordini = chiamate("order.findMany");
  assert.equal(righe.length, 1);
  assert.equal(carrelli.length, 1);
  assert.equal(ordini.length, 1);

  vicinoA48OreFa(righe[0].args.where.updatedAt.lt, prima, dopo);
  vicinoA48OreFa(carrelli[0].args.where.updatedAt.lt, prima, dopo);
  vicinoA48OreFa(ordini[0].args.where.createdAt.lt, prima, dopo);

  // lo stesso limite per tutti e tre
  const t = righe[0].args.where.updatedAt.lt.getTime();
  assert.equal(carrelli[0].args.where.updatedAt.lt.getTime(), t);
  assert.equal(ordini[0].args.where.createdAt.lt.getTime(), t);
});

test("AC1: il limite restituito è la stessa data in formato ISO", async () => {
  const prima = Date.now();
  const r = await pulisciCarrelli();
  const dopo = Date.now();

  assert.match(r.cutoff, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const limite = chiamate("cartItem.deleteMany")[0].args.where.updatedAt.lt as Date;
  assert.equal(r.cutoff, limite.toISOString());
  const ms = new Date(r.cutoff).getTime();
  assert.ok(ms >= prima - ORE_48 - TOLLERANZA && ms <= dopo - ORE_48 + TOLLERANZA);
});

test("AC1: righe e carrelli sono cancellati nella stessa transazione e contati", async () => {
  stato.righeEliminate = 7;
  stato.carrelliEliminati = 3;
  const r = await pulisciCarrelli();

  assert.equal(chiamate("$transaction").length, 1);
  assert.equal(chiamate("$transaction")[0].args, 2);
  assert.equal(r.deletedCartItems, 7);
  assert.equal(r.deletedCarts, 3);
});

test("AC1: i carrelli cancellati sono solo quelli rimasti senza righe", async () => {
  await pulisciCarrelli();
  const where = chiamate("cart.deleteMany")[0].args.where;
  assert.deepEqual(where.items, { none: {} });
});

test("AC1: si cercano solo gli ordini in attesa di pagamento e senza paymentIntentId", async () => {
  await pulisciCarrelli();
  const args = chiamate("order.findMany")[0].args;
  assert.equal(args.where.status, "AWAITING_PAYMENT");
  assert.equal(args.where.paymentIntentId, null);
  assert.deepEqual(args.select, { id: true });
});

test("AC1: conta solo gli ordini che failPendingOrder ha davvero annullato", async () => {
  stato.ordiniVecchi = [{ id: 11 }, { id: 22 }, { id: 33 }];
  stato.ordiniAnnullabili = new Set([11, 33]); // il 22 non è più in attesa di pagamento
  const r = await pulisciCarrelli();

  assert.equal(r.cancelledAbandonedCheckouts, 2);
  const aggiornamenti = chiamate("order.updateMany");
  assert.deepEqual(aggiornamenti.map((c) => c.args.where.id), [11, 22, 33]);
  for (const c of aggiornamenti) {
    assert.equal(c.args.data.status, "CANCELLED");
    assert.equal(c.args.where.status, "AWAITING_PAYMENT");
  }
});

test("AC1: se failPendingOrder non annulla nessun ordine il conteggio è 0", async () => {
  stato.ordiniVecchi = [{ id: 5 }, { id: 6 }];
  stato.ordiniAnnullabili = new Set();
  const r = await pulisciCarrelli();
  assert.equal(r.cancelledAbandonedCheckouts, 0);
  assert.equal(chiamate("order.updateMany").length, 2);
});

test("AC1: senza ordini abbandonati non si annulla niente", async () => {
  stato.righeEliminate = 4;
  stato.carrelliEliminati = 2;
  const r = await pulisciCarrelli();
  assert.equal(r.cancelledAbandonedCheckouts, 0);
  assert.equal(chiamate("order.updateMany").length, 0);
  assert.equal(r.deletedCartItems, 4);
  assert.equal(r.deletedCarts, 2);
});

test("AC1: il risultato ha esattamente i quattro campi attesi", async () => {
  stato.righeEliminate = 9;
  stato.carrelliEliminati = 1;
  stato.ordiniVecchi = [{ id: 42 }];
  stato.ordiniAnnullabili = new Set([42]);
  const r = await pulisciCarrelli();
  assert.deepEqual(Object.keys(r).sort(), ["cancelledAbandonedCheckouts", "cutoff", "deletedCarts", "deletedCartItems"].sort());
  assert.equal(r.deletedCartItems, 9);
  assert.equal(r.deletedCarts, 1);
  assert.equal(r.cancelledAbandonedCheckouts, 1);
});

test("AC1: un errore del database sale senza essere trattenuto", async () => {
  stato.erroreOrdini = new Error("database giù");
  await assert.rejects(pulisciCarrelli(), { message: "database giù" });

  stato.erroreOrdini = null;
  stato.erroreTransazione = new Error("transazione fallita");
  await assert.rejects(pulisciCarrelli(), { message: "transazione fallita" });
  // se la transazione fallisce non si passa agli ordini
  assert.equal(chiamate("order.findMany").length, 0);
});
