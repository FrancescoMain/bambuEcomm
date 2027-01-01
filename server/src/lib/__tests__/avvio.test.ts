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

const net = require("node:net") as typeof import("node:net");
type Processo = ReturnType<typeof spawn>;

// Avvia il vero server su una porta libera e aspetta che sia in ascolto.
const avviaProcesso = async () => {
  const libero = net.createServer();
  await new Promise<void>((r) => libero.listen(0, "127.0.0.1", r));
  const porta = (libero.address() as AddressInfo).port;
  await new Promise((r) => libero.close(r));
  const env = { ...process.env, PORT: String(porta), VERCEL: "" };
  const p: Processo = spawn(process.execPath, ["--require", "ts-node/register/transpile-only", "src/server.ts"], {
    cwd: path.resolve(__dirname, "../../.."),
    env,
  });
  const uscita = { testo: "" };
  p.stderr?.on("data", (d) => {
    uscita.testo += String(d);
  });
  await new Promise<void>((resolve, reject) => {
    p.stdout?.on("data", (d) => {
      uscita.testo += String(d);
      if (String(d).includes("in ascolto")) resolve();
    });
    p.once("exit", () => reject(new Error(`il processo è uscito prima di partire\n${uscita.testo}`)));
  });
  return { p, porta, uscita };
};

// Aspetta l'uscita del processo; se non arriva entro il limite lo uccide e la prova fallisce.
const attendiUscita = async (p: Processo, limiteMs: number, uscita: { testo: string }) => {
  const scaduto = Symbol("scaduto");
  const timer = { id: undefined as NodeJS.Timeout | undefined };
  const esito = await Promise.race([
    once(p, "exit"),
    new Promise<symbol>((r) => {
      timer.id = setTimeout(() => r(scaduto), limiteMs);
    }),
  ]);
  clearTimeout(timer.id);
  if (esito === scaduto) {
    p.kill("SIGKILL");
    assert.fail(`il processo è ancora vivo dopo ${limiteMs} ms\n${uscita.testo}`);
  }
  return (esito as [number | null, string | null])[0];
};

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("SIGTERM: una richiesta in corso su connessione keep-alive non tiene vivo il processo dopo la risposta", async () => {
  const { p, porta, uscita } = await avviaProcesso();
  const socket = net.connect(porta, "127.0.0.1");
  socket.on("error", () => {});
  try {
    await once(socket, "connect");
    // Il corpo arriva a metà: la richiesta resta aperta finché non lo completiamo.
    socket.write(
      "POST /api/health HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: keep-alive\r\n\r\n{"
    );
    await pausa(300);
    p.kill("SIGTERM");
    await pausa(300);
    const risposta = once(socket, "data");
    socket.write("}");
    await risposta;
    const fineRisposta = Date.now();
    const codice = await attendiUscita(p, 9000, uscita);
    assert.equal(codice, 0, uscita.testo);
    assert.ok(Date.now() - fineRisposta < 3000, "il processo è rimasto vivo dopo la fine della richiesta");
  } finally {
    socket.destroy();
    p.kill("SIGKILL");
  }
});

test("SIGTERM: con un socket muto e una richiesta ferma a metà il processo esce comunque con 0 entro 10 secondi", async () => {
  const { p, porta, uscita } = await avviaProcesso();
  const muto = net.connect(porta, "127.0.0.1");
  const fermo = net.connect(porta, "127.0.0.1");
  muto.on("error", () => {});
  fermo.on("error", () => {});
  try {
    await Promise.all([once(muto, "connect"), once(fermo, "connect")]);
    fermo.write(
      "POST /api/health HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{"
    );
    await pausa(300);
    p.kill("SIGTERM");
    const codice = await attendiUscita(p, 10000, uscita);
    assert.equal(codice, 0, uscita.testo);
  } finally {
    muto.destroy();
    fermo.destroy();
    p.kill("SIGKILL");
  }
});
