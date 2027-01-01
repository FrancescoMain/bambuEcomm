import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Un client finto al posto di Prisma: va messo PRIMA di caricare il modulo, quindi `require` e non `import`
type Ordine = Record<string, any> | null;
let ordine: Ordine = null;
let scritture: { metodo: string; args: any }[] = [];

const applica = (data: Record<string, unknown>) => {
  if (ordine) Object.assign(ordine, data);
};

(globalThis as any).prisma = {
  order: {
    findUnique: async () => {
      // legge subito e risponde dopo un'attesa vera: due consegne insieme leggono entrambe prima che una scriva
      const copia = ordine ? { ...ordine } : null;
      await new Promise((r) => setImmediate(r));
      return copia;
    },
    // controlla e scrive nello stesso istante, senza `await` in mezzo
    updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      scritture.push({ metodo: "updateMany", args });
      if (!ordine) return { count: 0 };
      const { id, emailInviataAt } = args.where as { id?: number; emailInviataAt?: null };
      if (id !== undefined && ordine.id !== id) return { count: 0 };
      if (emailInviataAt === null && ordine.emailInviataAt !== null) return { count: 0 };
      applica(args.data);
      return { count: 1 };
    },
    update: async (args: { data: Record<string, unknown> }) => {
      scritture.push({ metodo: "update", args });
      applica(args.data);
      return ordine;
    },
  },
};
const servizio = require("../../services/order.service") as typeof import("../../services/order.service");
const emailService = (require("../../services/emailService") as typeof import("../../services/emailService")).default;

const nuovoOrdine = (extra: Record<string, unknown> = {}) => ({
  id: 7,
  nome: "Giulia",
  cognome: "Verdi",
  telefono: "3331234567",
  via: "Via Roma",
  numero: "12",
  citta: "Torino",
  cap: "10100",
  stato: "Italia",
  note: null,
  guestEmail: "giulia@example.com",
  userId: null,
  user: null,
  subtotale: 40,
  costoSpedizione: 5,
  sconto: 0,
  codiceCoupon: null,
  commissionePagamento: 0,
  metodoPagamento: "stripe",
  metodoConsegna: "spedizione",
  totalAmount: 45,
  createdAt: new Date("2026-03-10T10:00:00Z"),
  richiestaFattura: false,
  ragioneSociale: null,
  partitaIva: null,
  codiceFiscale: null,
  codiceSdi: null,
  pec: null,
  emailInviataAt: null,
  orderItems: [
    {
      titolo: "Portachiavi",
      product: { titolo: "Portachiavi" },
      quantity: 2,
      priceAtPurchase: 20,
      prezzoListino: null,
      selectedVariants: null,
      personalizzazione: null,
    },
  ],
  ...extra,
});

let alCliente: any[] = [];
let alNegozio: any[] = [];
let sequenza: string[] = [];
let configurato = true;
let esitoCliente: () => Promise<boolean> = async () => true;
let statoDuranteInvio: unknown = "mai inviato";

beforeEach(() => {
  ordine = nuovoOrdine();
  scritture = [];
  alCliente = [];
  alNegozio = [];
  sequenza = [];
  configurato = true;
  statoDuranteInvio = "mai inviato";
  esitoCliente = async () => true;
  emailService.isConfigured = () => configurato;
  emailService.sendOrderConfirmationEmail = async (d: any) => {
    alCliente.push(d);
    statoDuranteInvio = ordine!.emailInviataAt;
    sequenza.push("cliente");
    await new Promise((r) => setImmediate(r));
    return esitoCliente();
  };
  emailService.sendOrderNotificationToAdmin = async (d: any) => {
    alNegozio.push(d);
    sequenza.push("negozio");
    return true;
  };
});

test("AC1: due chiamate insieme per lo stesso ordine mandano una email al cliente e una al negozio", async () => {
  const [a, b] = await Promise.all([servizio.sendOrderEmails(7), servizio.sendOrderEmails(7)]);
  assert.equal(a, true);
  assert.equal(b, true);
  assert.equal(alCliente.length, 1);
  assert.equal(alNegozio.length, 1);
  assert.equal(alCliente[0].customerEmail, "giulia@example.com");
});

test("AC1: tre chiamate insieme mandano comunque una sola email per destinatario", async () => {
  const r = await Promise.all([
    servizio.sendOrderEmails(7),
    servizio.sendOrderEmails(7),
    servizio.sendOrderEmails(7),
  ]);
  assert.deepEqual(r, [true, true, true]);
  assert.equal(alCliente.length, 1);
  assert.equal(alNegozio.length, 1);
});

test("AC1: la prenotazione usa updateMany con emailInviataAt null e lascia la data scritta", async () => {
  assert.equal(await servizio.sendOrderEmails(7), true);
  const prenota = scritture.find((s) => s.metodo === "updateMany");
  assert.ok(prenota, "manca la prenotazione con updateMany");
  assert.equal(prenota.args.where.id, 7);
  assert.equal(prenota.args.where.emailInviataAt, null);
  assert.ok(prenota.args.data.emailInviataAt instanceof Date);
  assert.ok(ordine!.emailInviataAt instanceof Date);
});

test("AC1: prima il cliente, poi il negozio", async () => {
  await servizio.sendOrderEmails(7);
  assert.deepEqual(sequenza, ["cliente", "negozio"]);
});

test("AC1: una chiamata dopo l'invio riuscito non manda niente e restituisce true", async () => {
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 1);
  assert.equal(alNegozio.length, 1);
});

test("ordine assente: true e nessuna email", async () => {
  ordine = null;
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 0);
  assert.equal(alNegozio.length, 0);
});

test("ordine con emailInviataAt già scritto: true e nessuna email", async () => {
  ordine = nuovoOrdine({ emailInviataAt: new Date("2026-03-10T11:00:00Z") });
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 0);
  assert.equal(alNegozio.length, 0);
  assert.equal(scritture.length, 0);
});

test("AC2: invio al cliente fallito (false): false, emailInviataAt di nuovo null, nessuna email al negozio", async () => {
  esitoCliente = async () => false;
  assert.equal(await servizio.sendOrderEmails(7), false);
  assert.ok(statoDuranteInvio instanceof Date, "durante l'invio l'ordine doveva essere già prenotato");
  assert.equal(ordine!.emailInviataAt, null);
  assert.equal(alCliente.length, 1);
  assert.equal(alNegozio.length, 0);
});

test("AC2: invio al cliente fallito con eccezione: false, emailInviataAt di nuovo null, nessuna email al negozio", async () => {
  esitoCliente = async () => {
    throw new Error("SMTP giù");
  };
  assert.equal(await servizio.sendOrderEmails(7), false);
  assert.ok(statoDuranteInvio instanceof Date, "durante l'invio l'ordine doveva essere già prenotato");
  assert.equal(ordine!.emailInviataAt, null);
  assert.equal(alNegozio.length, 0);
});

test("AC2: dopo un invio fallito una chiamata successiva invia", async () => {
  esitoCliente = async () => false;
  assert.equal(await servizio.sendOrderEmails(7), false);
  esitoCliente = async () => true;
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 2);
  assert.equal(alNegozio.length, 1);
  assert.ok(ordine!.emailInviataAt instanceof Date);
});

test("AC2: dopo un'eccezione una chiamata successiva invia", async () => {
  esitoCliente = async () => {
    throw new Error("SMTP giù");
  };
  assert.equal(await servizio.sendOrderEmails(7), false);
  esitoCliente = async () => true;
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alNegozio.length, 1);
});

test("AC3: servizio email non configurato: true e nessuna scrittura sull'ordine", async () => {
  configurato = false;
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(scritture.length, 0);
  assert.equal(ordine!.emailInviataAt, null);
});

test("AC3: servizio non configurato con email del cliente: chiama la conferma al cliente", async () => {
  configurato = false;
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 1);
  assert.equal(alCliente[0].customerEmail, "giulia@example.com");
});

test("AC3: servizio non configurato e conferma che fallisce: true e nessuna scrittura", async () => {
  configurato = false;
  esitoCliente = async () => false;
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(scritture.length, 0);
});

test("AC3: servizio non configurato e ordine senza email del cliente: true, nessuna conferma e nessuna scrittura", async () => {
  configurato = false;
  ordine = nuovoOrdine({ guestEmail: null });
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 0);
  assert.equal(scritture.length, 0);
});

test("AC4: ordine senza email del cliente: parte solo quella al negozio", async () => {
  ordine = nuovoOrdine({ guestEmail: null });
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 0);
  assert.equal(alNegozio.length, 1);
  assert.ok(ordine!.emailInviataAt instanceof Date);
});

test("AC4: ordine senza email del cliente, due chiamate insieme: una sola email al negozio", async () => {
  ordine = nuovoOrdine({ guestEmail: null });
  const r = await Promise.all([servizio.sendOrderEmails(7), servizio.sendOrderEmails(7)]);
  assert.deepEqual(r, [true, true]);
  assert.equal(alCliente.length, 0);
  assert.equal(alNegozio.length, 1);
});

test("AC4: con l'email dell'utente registrato la conferma va a quell'indirizzo", async () => {
  ordine = nuovoOrdine({
    guestEmail: null,
    user: { id: 3, name: "Marco Bianchi", email: "marco@example.com" },
  });
  assert.equal(await servizio.sendOrderEmails(7), true);
  assert.equal(alCliente.length, 1);
  assert.equal(alCliente[0].customerEmail, "marco@example.com");
  assert.equal(alNegozio.length, 1);
});
