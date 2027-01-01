import { test, mock, beforeEach, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Express } from "express";
import type { AddressInfo } from "node:net";

process.env.VERCEL = "1"; // così server.ts esporta l'app senza mettersi in ascolto

// Stato e chiamate del client finto, azzerati prima di ogni test
const stato: {
  chiamate: string[];
  righeEliminate: number;
  carrelliEliminati: number;
  erroreTransazione: Error | null;
} = {
  chiamate: [],
  righeEliminate: 3,
  carrelliEliminati: 2,
  erroreTransazione: null,
};

// Il client finto va messo PRIMA di caricare l'app, quindi `require` e non `import`
(globalThis as any).prisma = {
  $transaction: (lista: Promise<unknown>[]) => {
    stato.chiamate.push("$transaction");
    if (stato.erroreTransazione) return Promise.reject(stato.erroreTransazione);
    return Promise.all(lista);
  },
  cartItem: {
    deleteMany: async () => {
      stato.chiamate.push("cartItem.deleteMany");
      return { count: stato.righeEliminate };
    },
  },
  cart: {
    deleteMany: async () => {
      stato.chiamate.push("cart.deleteMany");
      return { count: stato.carrelliEliminati };
    },
  },
  order: {
    findMany: async () => {
      stato.chiamate.push("order.findMany");
      return [];
    },
  },
};

const app = (require("../../server") as typeof import("../../server")).default;

let server: ReturnType<Express["listen"]>;
let url: string;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

beforeEach(() => {
  stato.chiamate = [];
  stato.righeEliminate = 3;
  stato.carrelliEliminati = 2;
  stato.erroreTransazione = null;
  delete process.env.CRON_SECRET;
});

test("AC1: senza CRON_SECRET, GET risponde 503 e non tocca il database", async () => {
  const r = await fetch(`${url}/api/cleanup-carts`);
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: "CRON_SECRET non configurata" });
  assert.deepEqual(stato.chiamate, []);
});

test("AC1: senza CRON_SECRET, POST risponde 503 e non tocca il database", async () => {
  const r = await fetch(`${url}/api/cleanup-carts`, { method: "POST" });
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: "CRON_SECRET non configurata" });
  assert.deepEqual(stato.chiamate, []);
});

test("AC2: segreto sbagliato, GET risponde 401 e non tocca il database", async () => {
  process.env.CRON_SECRET = "segreto-di-prova";
  const r = await fetch(`${url}/api/cleanup-carts`, {
    headers: { Authorization: "Bearer segreto-sbagliato" },
  });
  assert.equal(r.status, 401);
  assert.deepEqual(await r.json(), { error: "Unauthorized" });
  assert.deepEqual(stato.chiamate, []);
});

test("AC2: senza header Authorization, POST risponde 401 e non tocca il database", async () => {
  process.env.CRON_SECRET = "segreto-di-prova";
  const r = await fetch(`${url}/api/cleanup-carts`, { method: "POST" });
  assert.equal(r.status, 401);
  assert.deepEqual(await r.json(), { error: "Unauthorized" });
  assert.deepEqual(stato.chiamate, []);
});

test("AC3: con segreto giusto, GET risponde 200 con i quattro campi del risultato", async () => {
  process.env.CRON_SECRET = "segreto-di-prova";
  const r = await fetch(`${url}/api/cleanup-carts`, {
    headers: { Authorization: "Bearer segreto-di-prova" },
  });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.success, true);
  assert.equal(body.deletedCartItems, 3);
  assert.equal(body.deletedCarts, 2);
  assert.equal(body.cancelledAbandonedCheckouts, 0);
  assert.equal(typeof body.cutoff, "string");
  assert.ok(!Number.isNaN(Date.parse(body.cutoff)), "cutoff deve essere una data valida");
  assert.deepEqual(stato.chiamate, ["cartItem.deleteMany", "cart.deleteMany", "$transaction", "order.findMany"]);
});

test("AC3: con segreto giusto, POST risponde 200 con i quattro campi del risultato", async () => {
  process.env.CRON_SECRET = "segreto-di-prova";
  const r = await fetch(`${url}/api/cleanup-carts`, {
    method: "POST",
    headers: { Authorization: "Bearer segreto-di-prova" },
  });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.success, true);
  assert.equal(body.deletedCartItems, 3);
  assert.equal(body.deletedCarts, 2);
  assert.equal(body.cancelledAbandonedCheckouts, 0);
  assert.equal(typeof body.cutoff, "string");
  assert.ok(!Number.isNaN(Date.parse(body.cutoff)), "cutoff deve essere una data valida");
});

test("AC4: errore del database risponde 500 senza dettagli dell'errore", async () => {
  process.env.CRON_SECRET = "segreto-di-prova";
  stato.erroreTransazione = new Error("dettaglio interno: Connection refused a 10.0.0.1");
  const errore = mock.method(console, "error", () => {});
  try {
    const r = await fetch(`${url}/api/cleanup-carts`, {
      headers: { Authorization: "Bearer segreto-di-prova" },
    });
    assert.equal(r.status, 500);
    const body = await r.json();
    assert.deepEqual(body, {
      success: false,
      error: "Errore durante la pulizia dei carrelli",
    });
    assert.equal(JSON.stringify(body).includes("Connection refused"), false);
    assert.ok(errore.mock.callCount() >= 1, "console.error deve essere stato chiamato");
  } finally {
    errore.mock.restore();
  }
});

test("la risposta della pulizia finisce nel log delle richieste lente o fallite", async () => {
  process.env.CRON_SECRET = "segreto-di-prova";
  stato.erroreTransazione = new Error("errore di prova");
  const log = mock.method(console, "log", () => {});
  const errore = mock.method(console, "error", () => {});
  try {
    const r = await fetch(`${url}/api/cleanup-carts`, {
      method: "POST",
      headers: { Authorization: "Bearer segreto-di-prova" },
    });
    assert.equal(r.status, 500);
    const righe = log.mock.calls
      .map((c) => c.arguments[0])
      .filter((a) => typeof a === "string" && a.includes("/api/cleanup-carts"));
    assert.ok(
      righe.some((riga) => /POST \/api\/cleanup-carts 500 \d+ms/.test(riga as string)),
      `attesa una riga di log con metodo, URL, stato e durata, ottenute: ${JSON.stringify(righe)}`
    );
  } finally {
    log.mock.restore();
    errore.mock.restore();
  }
});
