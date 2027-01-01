import { test, mock } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Express } from "express";
import type { AddressInfo } from "node:net";
import { attendiLavori, runInBackground } from "../http";

type Differito = { promessa: Promise<void>; risolvi: () => void };

const differito = (): Differito => {
  let risolvi = () => {};
  const promessa = new Promise<void>((r) => {
    risolvi = r;
  });
  return { promessa, risolvi };
};

// Aspetta che la rotta abbia avviato il lavoro; se la risposta arriva prima, la prova fallisce.
const dopoAvvio = (avviato: Differito, risposta: Promise<Response>) =>
  Promise.race([
    avviato.promessa,
    risposta.then((r) => {
      throw new Error(`risposta arrivata prima dell'avvio del lavoro (stato ${r.status})`);
    }),
  ]);

// Avvia l'app su una porta libera, esegue la prova e chiude sempre il server.
const conServer = async (app: Express, prova: (url: string) => Promise<void>) => {
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  try {
    await prova(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
};

test("AC1: la risposta arriva dopo la fine del lavoro, con stato e corpo giusti", async () => {
  const lavoro = differito();
  const avviato = differito();
  const app = express();
  app.use(attendiLavori);
  app.get("/", (_req, res) => {
    runInBackground(lavoro.promessa);
    avviato.risolvi();
    res.status(201).json({ ok: true, numero: 7 });
  });
  app.get("/ping", (_req, res) => {
    res.json({ pong: true });
  });
  await conServer(app, async (url) => {
    let arrivata = false;
    const risposta = fetch(`${url}/`).then((r) => {
      arrivata = true;
      return r;
    });
    await dopoAvvio(avviato, risposta);
    // Una richiesta senza lavori fa da punto di sincronizzazione.
    assert.deepEqual(await (await fetch(`${url}/ping`)).json(), { pong: true });
    assert.equal(arrivata, false);
    lavoro.risolvi();
    const r = await risposta;
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { ok: true, numero: 7 });
  });
});

test("AC1: con express.raw la risposta arriva dopo la fine del lavoro", async () => {
  const lavoro = differito();
  const avviato = differito();
  const app = express();
  app.use(attendiLavori);
  app.post("/raw", express.raw({ type: "*/*" }), (req, res) => {
    runInBackground(lavoro.promessa);
    avviato.risolvi();
    res.status(202).json({ lunghezza: (req.body as Buffer).length });
  });
  app.get("/ping", (_req, res) => {
    res.json({ pong: true });
  });
  await conServer(app, async (url) => {
    let arrivata = false;
    const risposta = fetch(`${url}/raw`, { method: "POST", body: "ciao mondo" }).then((r) => {
      arrivata = true;
      return r;
    });
    await dopoAvvio(avviato, risposta);
    await fetch(`${url}/ping`);
    assert.equal(arrivata, false);
    lavoro.risolvi();
    const r = await risposta;
    assert.equal(r.status, 202);
    assert.deepEqual(await r.json(), { lunghezza: 10 });
  });
});

test("AC1: la risposta aspetta anche i lavori aggiunti mentre aspetta", async () => {
  const primo = differito();
  const secondo = differito();
  const avviato = differito();
  const app = express();
  app.use(attendiLavori);
  app.get("/", (_req, res) => {
    runInBackground(
      (async () => {
        await primo.promessa;
        runInBackground(secondo.promessa);
      })()
    );
    avviato.risolvi();
    res.json({ ok: true });
  });
  app.get("/ping", (_req, res) => {
    res.json({ pong: true });
  });
  await conServer(app, async (url) => {
    let arrivata = false;
    const risposta = fetch(`${url}/`).then((r) => {
      arrivata = true;
      return r;
    });
    await dopoAvvio(avviato, risposta);
    primo.risolvi();
    await fetch(`${url}/ping`);
    assert.equal(arrivata, false);
    secondo.risolvi();
    assert.deepEqual(await (await risposta).json(), { ok: true });
  });
});

test("AC1: dopo res.json le intestazioni risultano già inviate", async () => {
  const lavoro = differito();
  const avviato = differito();
  let inviate: boolean | null = null;
  const app = express();
  app.use(attendiLavori);
  app.get("/", (_req, res) => {
    runInBackground(lavoro.promessa);
    res.json({ ok: true });
    inviate = res.headersSent;
    avviato.risolvi();
  });
  await conServer(app, async (url) => {
    const risposta = fetch(`${url}/`);
    await dopoAvvio(avviato, risposta);
    assert.equal(inviate, true);
    lavoro.risolvi();
    assert.deepEqual(await (await risposta).json(), { ok: true });
  });
});

test("AC1: una seconda res.end mentre aspetta non fa nulla", async () => {
  const lavoro = differito();
  const avviato = differito();
  const app = express();
  app.use(attendiLavori);
  app.get("/", (_req, res) => {
    runInBackground(lavoro.promessa);
    res.status(200);
    res.end("uno");
    res.end("due");
    avviato.risolvi();
  });
  await conServer(app, async (url) => {
    const risposta = fetch(`${url}/`);
    await dopoAvvio(avviato, risposta);
    lavoro.risolvi();
    const r = await risposta;
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "uno");
  });
});

test("AC1: fuori da una richiesta il lavoro parte e basta", async () => {
  let partito = false;
  const lavoro = (async () => {
    partito = true;
  })();
  runInBackground(lavoro);
  await lavoro;
  assert.equal(partito, true);
});

test("AC2: un lavoro fallito non cambia la risposta", async () => {
  const errore = mock.method(console, "error", () => {});
  try {
    const app = express();
    app.use(attendiLavori);
    app.get("/", (_req, res) => {
      runInBackground(Promise.reject(new Error("lavoro rotto")));
      res.status(201).json({ ok: true });
    });
    await conServer(app, async (url) => {
      const r = await fetch(`${url}/`);
      assert.equal(r.status, 201);
      assert.deepEqual(await r.json(), { ok: true });
    });
    assert.equal(errore.mock.callCount() >= 1, true);
    assert.equal(errore.mock.calls[0].arguments[0], "Errore attività in background:");
  } finally {
    errore.mock.restore();
  }
});

test("AC2: un lavoro fallito non fa saltare l'attesa degli altri lavori", async () => {
  const errore = mock.method(console, "error", () => {});
  try {
    const lento = differito();
    const avviato = differito();
    const app = express();
    app.use(attendiLavori);
    app.get("/", (_req, res) => {
      runInBackground(Promise.reject(new Error("lavoro rotto")));
      runInBackground(lento.promessa);
      avviato.risolvi();
      res.status(203).json({ ok: true });
    });
    app.get("/ping", (_req, res) => {
      res.json({ pong: true });
    });
    await conServer(app, async (url) => {
      let arrivata = false;
      const risposta = fetch(`${url}/`).then((r) => {
        arrivata = true;
        return r;
      });
      await dopoAvvio(avviato, risposta);
      await fetch(`${url}/ping`);
      assert.equal(arrivata, false);
      lento.risolvi();
      const r = await risposta;
      assert.equal(r.status, 203);
      assert.deepEqual(await r.json(), { ok: true });
    });
  } finally {
    errore.mock.restore();
  }
});

test("AC3: senza lavori la risposta è immediata", async () => {
  const app = express();
  app.use(attendiLavori);
  app.get("/", (_req, res) => {
    res.status(200).json({ ok: true });
  });
  await conServer(app, async (url) => {
    const r = await fetch(`${url}/`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
  });
});

test("AC3: senza lavori funziona anche una risposta con express.raw", async () => {
  const app = express();
  app.use(attendiLavori);
  app.post("/raw", express.raw({ type: "*/*" }), (req, res) => {
    res.status(202).json({ lunghezza: (req.body as Buffer).length });
  });
  await conServer(app, async (url) => {
    const r = await fetch(`${url}/raw`, { method: "POST", body: "abc" });
    assert.equal(r.status, 202);
    assert.deepEqual(await r.json(), { lunghezza: 3 });
  });
});

test("AC4: la richiesta senza lavori risponde mentre l'altra aspetta ancora", async () => {
  const lavoro = differito();
  const avviato = differito();
  const app = express();
  app.use(attendiLavori);
  app.get("/lenta", (_req, res) => {
    runInBackground(lavoro.promessa);
    avviato.risolvi();
    res.status(201).json({ chi: "lenta" });
  });
  app.get("/veloce", (_req, res) => {
    res.status(200).json({ chi: "veloce" });
  });
  await conServer(app, async (url) => {
    let lentaArrivata = false;
    const lenta = fetch(`${url}/lenta`).then((r) => {
      lentaArrivata = true;
      return r;
    });
    await dopoAvvio(avviato, lenta);
    const veloce = await fetch(`${url}/veloce`);
    assert.equal(veloce.status, 200);
    assert.deepEqual(await veloce.json(), { chi: "veloce" });
    assert.equal(lentaArrivata, false);
    lavoro.risolvi();
    const r = await lenta;
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { chi: "lenta" });
  });
});

test("AC4: il lavoro di una richiesta non ritarda una richiesta successiva", async () => {
  const lavoroA = differito();
  const avviatoA = differito();
  const lavoroB = differito();
  const avviatoB = differito();
  const app = express();
  app.use(attendiLavori);
  app.get("/a", (_req, res) => {
    runInBackground(lavoroA.promessa);
    avviatoA.risolvi();
    res.json({ chi: "a" });
  });
  app.get("/b", (_req, res) => {
    runInBackground(lavoroB.promessa);
    avviatoB.risolvi();
    res.json({ chi: "b" });
  });
  await conServer(app, async (url) => {
    let aArrivata = false;
    let bArrivata = false;
    const a = fetch(`${url}/a`).then((r) => {
      aArrivata = true;
      return r;
    });
    await dopoAvvio(avviatoA, a);
    const b = fetch(`${url}/b`).then((r) => {
      bArrivata = true;
      return r;
    });
    await dopoAvvio(avviatoB, b);
    // Finisce il lavoro di B: B risponde, A (ancora in attesa) no.
    lavoroB.risolvi();
    assert.deepEqual(await (await b).json(), { chi: "b" });
    assert.equal(bArrivata, true);
    assert.equal(aArrivata, false);
    lavoroA.risolvi();
    assert.deepEqual(await (await a).json(), { chi: "a" });
  });
});
