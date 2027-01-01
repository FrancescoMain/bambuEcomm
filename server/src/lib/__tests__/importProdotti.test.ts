import { test } from "node:test";
import assert from "node:assert/strict";
import { validate } from "uuid";

// Il client finto va messo PRIMA di caricare il controller, quindi `require` e non `import`
(globalThis as any).prisma = {
  category: { findFirst: async () => ({ id: 1 }) },
  product: { findFirst: async () => null, create: async () => ({}) },
};
const c = require("../../controllers/productImport.controller") as typeof import("../../controllers/productImport.controller");

const csv = "titolo;prezzo;categoria\nPenna;1,50;Scuola\nGomma;2;Scuola\n";
const UUID_V4 = "3f2b8c1e-9d4a-4e6b-8a17-5c0d2e7f9b41";
const UUID_V1 = "a8f0c6a0-5a4c-11ee-8c99-0242ac120002";

const prismaFinto = (globalThis as any).prisma;
const fetchVero = globalThis.fetch;

const nuovaRichiesta = (body?: any) =>
  ({ file: { originalname: "a.csv", buffer: Buffer.from(csv) }, body }) as any;

type Risposta = { codice: number; corpo: any; inviata: boolean; json: (b: any) => void; status: (n: number) => any };

const nuovaRisposta = (alInvio?: (corpo: any) => void): Risposta => {
  const res: Risposta = {
    codice: 200,
    corpo: undefined,
    inviata: false,
    status(n: number) {
      res.codice = n;
      return res;
    },
    json(b: any) {
      res.corpo = b;
      res.inviata = true;
      alInvio?.(b);
    },
  };
  return res;
};

// Legge lo stato di un job con l'endpoint di stato
const leggiStato = (jobId: string) => {
  const res = nuovaRisposta();
  c.getImportStatus({ query: { jobId } } as any, res as any);
  return res;
};

const pulisci = () => {
  prismaFinto.product.create = async () => ({});
  delete process.env.FRONTEND_URL;
  delete process.env.REVALIDATE_SECRET;
  globalThis.fetch = fetchVero;
};

test("AC1: la risposta arriva a importazione finita, con stato done e created 2", async () => {
  pulisci();
  let statoAllaRisposta: any;
  let creati = 0;
  prismaFinto.product.create = async () => {
    creati++;
    return {};
  };
  const res = nuovaRisposta((corpo) => {
    statoAllaRisposta = leggiStato(corpo.jobId).corpo;
  });
  await c.importProducts(nuovaRichiesta({}), res as any);

  assert.equal(res.codice, 200);
  assert.equal(res.inviata, true);
  assert.equal(creati, 2);
  assert.equal(statoAllaRisposta?.status, "done");
  assert.equal(statoAllaRisposta?.created, 2);
  assert.equal(statoAllaRisposta?.progress, 100);
});

test("AC1: la risposta contiene solo il jobId, senza alreadyActive", async () => {
  pulisci();
  const res = nuovaRisposta();
  await c.importProducts(nuovaRichiesta({}), res as any);
  assert.deepEqual(Object.keys(res.corpo), ["jobId"]);
  assert.equal(validate(res.corpo.jobId), true);
});

test("AC1: se l'importazione finisce in errore la risposta è comunque 200 e l'esito sta nello stato", async () => {
  pulisci();
  const jobId = "9b1d7e52-6c3f-4a08-b5d4-1e8a0f2c7d63";
  prismaFinto.category.findFirst = async () => {
    throw new Error("database non raggiungibile");
  };
  try {
    const res = nuovaRisposta();
    await c.importProducts(nuovaRichiesta({ jobId }), res as any);
    assert.equal(res.codice, 200);
    assert.deepEqual(res.corpo, { jobId });
    const stato = leggiStato(jobId).corpo;
    assert.equal(stato.status, "error");
    assert.equal(stato.message, "database non raggiungibile");
  } finally {
    prismaFinto.category.findFirst = async () => ({ id: 1 });
  }
});

test("AC2: un jobId UUID valido nel modulo viene usato", async () => {
  pulisci();
  const res = nuovaRisposta();
  await c.importProducts(nuovaRichiesta({ jobId: UUID_V4 }), res as any);
  assert.deepEqual(res.corpo, { jobId: UUID_V4 });
  const stato = leggiStato(UUID_V4);
  assert.equal(stato.codice, 200);
  assert.equal(stato.corpo.status, "done");
  assert.equal(stato.corpo.created, 2);
});

test("AC2: anche un UUID di un'altra versione è valido e viene usato", async () => {
  pulisci();
  const res = nuovaRisposta();
  await c.importProducts(nuovaRichiesta({ jobId: UUID_V1 }), res as any);
  assert.deepEqual(res.corpo, { jobId: UUID_V1 });
  assert.equal(leggiStato(UUID_V1).corpo.status, "done");
});

test("AC2: un jobId non valido viene sostituito da un UUID nuovo", async () => {
  pulisci();
  for (const nonValido of ["non-un-uuid", "", "3f2b8c1e-9d4a-4e6b-8a17-5c0d2e7f9b4", 12345, null]) {
    const res = nuovaRisposta();
    await c.importProducts(nuovaRichiesta({ jobId: nonValido }), res as any);
    const jobId = res.corpo.jobId;
    assert.equal(validate(jobId), true, `UUID atteso per ${String(nonValido)}`);
    assert.notEqual(jobId, nonValido);
    assert.equal(leggiStato(jobId).corpo.status, "done");
    if (typeof nonValido === "string" && nonValido !== "") {
      assert.equal(leggiStato(nonValido).codice, 404);
    }
  }
});

test("AC2: senza jobId nel modulo, o senza modulo, viene generato un UUID nuovo", async () => {
  pulisci();
  const generati = new Set<string>();
  for (const body of [{}, undefined]) {
    const res = nuovaRisposta();
    await c.importProducts(nuovaRichiesta(body), res as any);
    assert.equal(res.codice, 200);
    assert.equal(validate(res.corpo.jobId), true);
    assert.equal(leggiStato(res.corpo.jobId).corpo.status, "done");
    generati.add(res.corpo.jobId);
  }
  assert.equal(generati.size, 2);
});

test("AC3: durante l'importazione lo stato si legge, una seconda POST risponde alreadyActive e l'annullamento la ferma", async () => {
  pulisci();
  const jobId = "c4a9e0d2-7b15-4f38-9a6e-2d8b1f0e5c77";
  const altroJobId = "11111111-2222-4333-8444-555555555555";

  let segnalaAvvio = () => {};
  const avviato = new Promise<void>((r) => (segnalaAvvio = r));
  let sblocca = () => {};
  const cancello = new Promise<void>((r) => (sblocca = r));
  prismaFinto.product.create = async () => {
    segnalaAvvio();
    await cancello;
    return {};
  };

  const res1 = nuovaRisposta();
  const prima = c.importProducts(nuovaRichiesta({ jobId }), res1 as any);
  await Promise.race([
    avviato,
    prima.then(() => {
      throw new Error("la prima POST ha risposto prima che l'importazione partisse");
    }),
  ]);

  // La prima POST è ancora aperta: niente risposta, stato leggibile con il suo jobId
  assert.equal(res1.inviata, false, "la risposta non deve arrivare durante l'importazione");
  const durante = leggiStato(jobId);
  assert.equal(durante.codice, 200);
  assert.equal(durante.corpo.status, "processing");

  // Una seconda POST risponde subito con alreadyActive e il jobId di quella attiva
  const res2 = nuovaRisposta();
  await c.importProducts(nuovaRichiesta({ jobId: altroJobId }), res2 as any);
  assert.deepEqual(res2.corpo, { jobId, alreadyActive: true });
  assert.equal(leggiStato(altroJobId).codice, 404);

  // L'annullamento ferma l'importazione
  const annulla = nuovaRisposta();
  c.cancelImportJob({ body: { jobId } } as any, annulla as any);
  assert.equal(annulla.codice, 200);
  assert.equal(leggiStato(jobId).corpo.status, "cancelled");

  sblocca();
  await prima;
  assert.equal(res1.codice, 200);
  assert.deepEqual(res1.corpo, { jobId });
  assert.equal(leggiStato(jobId).corpo.status, "cancelled");
});

test("AC4: con FRONTEND_URL e REVALIDATE_SECRET la chiamata a /api/revalidate parte prima della risposta", async () => {
  pulisci();
  process.env.FRONTEND_URL = "https://negozio.example.test/";
  process.env.REVALIDATE_SECRET = "segreto-di-prova";
  const eventi: string[] = [];
  const chiamate: { url: string; init: any }[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    eventi.push("fetch");
    chiamate.push({ url: String(url), init });
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  try {
    const res = nuovaRisposta(() => eventi.push("risposta"));
    await c.importProducts(nuovaRichiesta({}), res as any);
    assert.deepEqual(eventi, ["fetch", "risposta"]);
    assert.equal(chiamate.length, 1);
    assert.equal(chiamate[0].url, "https://negozio.example.test/api/revalidate");
    assert.equal(chiamate[0].init.method, "POST");
    assert.equal(chiamate[0].init.headers["x-revalidate-secret"], "segreto-di-prova");
  } finally {
    pulisci();
  }
});

test("AC4: senza FRONTEND_URL e REVALIDATE_SECRET nessuna chiamata a /api/revalidate", async () => {
  pulisci();
  let chiamate = 0;
  globalThis.fetch = (async () => {
    chiamate++;
    return new Response("{}");
  }) as typeof fetch;
  try {
    const res = nuovaRisposta();
    await c.importProducts(nuovaRichiesta({}), res as any);
    assert.equal(res.inviata, true);
    assert.equal(chiamate, 0);
  } finally {
    pulisci();
  }
});
