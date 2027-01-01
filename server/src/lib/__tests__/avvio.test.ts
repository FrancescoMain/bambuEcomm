import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Express } from "express";

// Client finto: va messo PRIMA di caricare l'app, che importa prisma da lib/prisma.ts.
let queryRaw: () => Promise<unknown> = async () => [];
(globalThis as any).prisma = { $queryRaw: () => queryRaw(), $disconnect: async () => {} };
// Così server.ts esporta l'app senza mettersi in ascolto.
process.env.VERCEL = "1";
const app = (require("../../server") as typeof import("../../server")).default as Express;

// Avvia l'app su una porta libera, esegue la prova e chiude sempre il server.
const conServer = async (prova: (url: string) => Promise<void>) => {
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  try {
    await prova(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
};

// Imposta (o toglie, con undefined) una variabile d'ambiente per la durata della prova.
const conVariabile = async (nome: string, valore: string | undefined, prova: () => Promise<void>) => {
  const prima = process.env[nome];
  if (valore === undefined) delete process.env[nome];
  else process.env[nome] = valore;
  try {
    await prova();
  } finally {
    if (prima === undefined) delete process.env[nome];
    else process.env[nome] = prima;
  }
};

after(() => {
  // Il client finto non tiene aperto nulla, ma lasciamo l'ambiente come lo abbiamo trovato.
  delete (globalThis as any).prisma;
});

test("AC1: il processo che riceve SIGTERM esce con codice 0", async () => {
  const env = { ...process.env, PORT: "0", VERCEL: "" };
  delete env.K_REVISION;
  const p = spawn(process.execPath, ["--require", "ts-node/register/transpile-only", "src/server.ts"], {
    cwd: path.resolve(__dirname, "../../.."),
    env,
  });
  let uscita = "";
  p.stdout.on("data", (d) => {
    uscita += String(d);
    if (String(d).includes("in ascolto")) p.kill("SIGTERM");
  });
  p.stderr.on("data", (d) => {
    uscita += String(d);
  });
  const [codice, segnale] = await once(p, "exit");
  assert.equal(segnale, null, `il processo è stato ucciso dal segnale ${segnale}\n${uscita}`);
  assert.equal(codice, 0, uscita);
});

test("AC2: /api/health risponde 200 con revision uguale a K_REVISION", async () => {
  queryRaw = async () => [];
  await conVariabile("K_REVISION", "bambu-api-00042-xyz", async () => {
    await conServer(async (url) => {
      const r = await fetch(`${url}/api/health`);
      assert.equal(r.status, 200);
      const corpo = (await r.json()) as Record<string, unknown>;
      assert.equal(corpo.ok, true);
      assert.equal(corpo.revision, "bambu-api-00042-xyz");
    });
  });
});

test("AC2: un'altra revisione dà un altro valore", async () => {
  queryRaw = async () => [];
  await conVariabile("K_REVISION", "bambu-api-00043-abc", async () => {
    await conServer(async (url) => {
      const corpo = (await (await fetch(`${url}/api/health`)).json()) as Record<string, unknown>;
      assert.equal(corpo.revision, "bambu-api-00043-abc");
    });
  });
});

test("AC2: senza K_REVISION, revision è null", async () => {
  queryRaw = async () => [];
  await conVariabile("K_REVISION", undefined, async () => {
    await conServer(async (url) => {
      const r = await fetch(`${url}/api/health`);
      assert.equal(r.status, 200);
      const corpo = (await r.json()) as Record<string, unknown>;
      assert.ok("revision" in corpo, "il campo revision manca");
      assert.equal(corpo.revision, null);
    });
  });
});

test("AC2: con K_REVISION vuota, revision è null", async () => {
  queryRaw = async () => [];
  await conVariabile("K_REVISION", "", async () => {
    await conServer(async (url) => {
      const corpo = (await (await fetch(`${url}/api/health`)).json()) as Record<string, unknown>;
      assert.equal(corpo.revision, null);
    });
  });
});

test("AC2: revision viene dopo region e gli altri campi restano", async () => {
  queryRaw = async () => [];
  await conVariabile("K_REVISION", "bambu-api-00044-def", async () => {
    await conVariabile("VERCEL_REGION", "fra1", async () => {
      await conServer(async (url) => {
        const corpo = (await (await fetch(`${url}/api/health`)).json()) as Record<string, unknown>;
        assert.deepEqual(Object.keys(corpo), ["ok", "dbMs", "region", "revision"]);
        assert.equal(corpo.region, "fra1");
        assert.equal(corpo.revision, "bambu-api-00044-def");
      });
    });
  });
});

test("AC2: la risposta 503 non cambia e non ha revision", async () => {
  queryRaw = async () => {
    throw new Error("database non raggiungibile");
  };
  await conVariabile("K_REVISION", "bambu-api-00045-ghi", async () => {
    await conServer(async (url) => {
      const r = await fetch(`${url}/api/health`);
      assert.equal(r.status, 503);
      assert.deepEqual(await r.json(), { ok: false, error: "database non raggiungibile" });
    });
  });
});
