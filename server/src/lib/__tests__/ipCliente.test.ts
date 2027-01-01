import { test } from "node:test";
import assert from "node:assert/strict";
import { ipCliente, rateLimit } from "../http";

const richiesta = (xff?: string, remoteAddress?: string) =>
  ({
    headers: xff === undefined ? {} : { "x-forwarded-for": xff },
    socket: { remoteAddress },
  }) as any;

/** Esegue `fn` con K_SERVICE impostato (o tolto se `valore` è undefined) e poi lo rimette com'era. */
const conKService = <T>(valore: string | undefined, fn: () => T): T => {
  const prima = process.env.K_SERVICE;
  if (valore === undefined) delete process.env.K_SERVICE;
  else process.env.K_SERVICE = valore;
  try {
    return fn();
  } finally {
    if (prima === undefined) delete process.env.K_SERVICE;
    else process.env.K_SERVICE = prima;
  }
};

const rispostaFinta = () => {
  const res: any = {
    codice: undefined as number | undefined,
    corpo: undefined as unknown,
    status(c: number) {
      res.codice = c;
      return res;
    },
    json(corpo: unknown) {
      res.corpo = corpo;
      return res;
    },
  };
  return res;
};

test("AC1: senza K_SERVICE prende il primo valore di x-forwarded-for", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta("1.1.1.1, 2.2.2.2", "10.0.0.1")), "1.1.1.1");
  });
});

test("AC1: senza K_SERVICE con tre valori resta il primo", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta("9.9.9.9, 8.8.8.8, 2.2.2.2", "10.0.0.1")), "9.9.9.9");
  });
});

test("AC1: senza K_SERVICE un valore solo è quel valore, senza spazi", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta("  3.3.3.3  ", "10.0.0.1")), "3.3.3.3");
  });
});

test("AC1: senza K_SERVICE gli spazi attorno al primo valore si tolgono", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta("   1.1.1.1  ,2.2.2.2", "10.0.0.1")), "1.1.1.1");
  });
});

test("AC1: senza K_SERVICE un primo valore vuoto ripiega su remoteAddress", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta(" , 2.2.2.2", "10.0.0.1")), "10.0.0.1");
  });
});

test("AC2: con K_SERVICE prende l'ultimo valore di x-forwarded-for", () => {
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta("9.9.9.9, 8.8.8.8, 2.2.2.2", "10.0.0.1")), "2.2.2.2");
  });
});

test("AC2: con K_SERVICE e due valori prende il secondo", () => {
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta("1.1.1.1, 2.2.2.2", "10.0.0.1")), "2.2.2.2");
  });
});

test("AC2: con K_SERVICE un valore solo è quel valore", () => {
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta("3.3.3.3", "10.0.0.1")), "3.3.3.3");
  });
});

test("AC2: con K_SERVICE gli spazi attorno all'ultimo valore si tolgono", () => {
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta("9.9.9.9,   2.2.2.2   ", "10.0.0.1")), "2.2.2.2");
  });
});

test("AC2: con K_SERVICE un ultimo valore vuoto ripiega su remoteAddress", () => {
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta("9.9.9.9, ", "10.0.0.1")), "10.0.0.1");
  });
});

test("AC2: K_SERVICE si legge a ogni chiamata, non al caricamento", () => {
  const req = richiesta("1.1.1.1, 2.2.2.2", "10.0.0.1");
  conKService(undefined, () => {
    assert.equal(ipCliente(req), "1.1.1.1");
    process.env.K_SERVICE = "bambu-api";
    assert.equal(ipCliente(req), "2.2.2.2");
    delete process.env.K_SERVICE;
    assert.equal(ipCliente(req), "1.1.1.1");
  });
});

test("AC3: senza K_SERVICE e senza intestazione usa remoteAddress", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta(undefined, "10.0.0.1")), "10.0.0.1");
  });
});

test("AC3: con K_SERVICE e senza intestazione usa remoteAddress", () => {
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta(undefined, "10.0.0.1")), "10.0.0.1");
  });
});

test("AC3: senza K_SERVICE, senza intestazione e senza remoteAddress restituisce unknown", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta(undefined, undefined)), "unknown");
  });
});

test("AC3: con K_SERVICE, senza intestazione e senza remoteAddress restituisce unknown", () => {
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta(undefined, undefined)), "unknown");
  });
});

test("AC3: con intestazione vuota e senza remoteAddress restituisce unknown", () => {
  conKService(undefined, () => {
    assert.equal(ipCliente(richiesta("", undefined)), "unknown");
  });
  conKService("bambu-api", () => {
    assert.equal(ipCliente(richiesta("  ", undefined)), "unknown");
  });
});

test("AC4: con K_SERVICE, stesso ultimo valore e primo diverso, la seconda richiesta riceve 429", () => {
  conKService("bambu-api", () => {
    const limite = rateLimit(1, 60000);
    const res1 = rispostaFinta();
    let passate = 0;
    limite(richiesta("5.5.5.5, 2.2.2.2", "10.0.0.1"), res1, () => passate++);
    assert.equal(passate, 1);
    assert.equal(res1.codice, undefined);

    const res2 = rispostaFinta();
    limite(richiesta("6.6.6.6, 2.2.2.2", "10.0.0.1"), res2, () => passate++);
    assert.equal(passate, 1);
    assert.equal(res2.codice, 429);
    assert.equal(typeof (res2.corpo as any)?.message, "string");
  });
});

test("AC4: con K_SERVICE, ultimi valori diversi non si bloccano a vicenda", () => {
  conKService("bambu-api", () => {
    const limite = rateLimit(1, 60000);
    let passate = 0;
    limite(richiesta("5.5.5.5, 2.2.2.2", "10.0.0.1"), rispostaFinta(), () => passate++);
    const res2 = rispostaFinta();
    limite(richiesta("5.5.5.5, 3.3.3.3", "10.0.0.1"), res2, () => passate++);
    assert.equal(passate, 2);
    assert.equal(res2.codice, undefined);
  });
});

test("AC4: senza K_SERVICE resta il primo valore: stesso primo valore, seconda richiesta 429", () => {
  conKService(undefined, () => {
    const limite = rateLimit(1, 60000);
    let passate = 0;
    limite(richiesta("5.5.5.5, 2.2.2.2", "10.0.0.1"), rispostaFinta(), () => passate++);
    const res2 = rispostaFinta();
    limite(richiesta("5.5.5.5, 3.3.3.3", "10.0.0.1"), res2, () => passate++);
    assert.equal(passate, 1);
    assert.equal(res2.codice, 429);
  });
});
