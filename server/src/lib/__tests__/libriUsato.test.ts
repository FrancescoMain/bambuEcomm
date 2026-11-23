import { test } from "node:test";
import assert from "node:assert/strict";
import {
  codiceCopia,
  contiVenditore,
  eCodiceCopia,
  fineAttesaUsato,
  leggiGiorniAttesa,
  leggiPercentuale,
  prezziUsato,
  sogliaAttesa,
  statoCopia,
  vuoleIlNuovo,
} from "../libriUsato";

test("le percentuali vanno da 0 a 100, anche con la virgola", () => {
  assert.equal(leggiPercentuale("50"), 50);
  assert.equal(leggiPercentuale(" 37,5 "), 37.5);
  assert.equal(leggiPercentuale(0), 0);
  assert.equal(leggiPercentuale("100"), 100);
  for (const v of ["", "101", "-5", "abc", "1,234", null]) assert.equal(leggiPercentuale(v), null, String(v));
});

test("prezzi dell'usato: vendita = copertina meno lo sconto, acquisto = percentuale della copertina", () => {
  assert.deepEqual(prezziUsato(29.8, 50, 25), { prezzoVendita: 14.9, prezzoAcquisto: 7.45 });
  assert.deepEqual(prezziUsato(20.1, 40, 0), { prezzoVendita: 12.06, prezzoAcquisto: 0 });
  assert.deepEqual(prezziUsato(10, 0, 100), { prezzoVendita: 10, prezzoAcquisto: 10 });
});

test("il codice della copia ha 10 cifre e non si confonde con un ISBN", () => {
  assert.equal(codiceCopia(2026, 12), "2026000012");
  assert.equal(eCodiceCopia("2026000012"), true);
  assert.equal(eCodiceCopia("9788808196903"), false);
  assert.equal(eCodiceCopia("2026000000012"), false);
});

test("la soglia dell'attesa è oggi meno i giorni", () => {
  const oggi = new Date("2026-11-13T10:00:00Z");
  assert.equal(sogliaAttesa(10, oggi).toISOString(), "2026-11-03T10:00:00.000Z");
});

test("fine dell'attesa dell'usato: data scelta, giorni del negozio oppure mai con «solo usato»", () => {
  const dal = new Date("2026-11-20T10:00:00Z");
  const scelta = new Date("2026-11-25T10:00:00Z");
  const l = { usato: true, usatoDal: dal, attesaUsatoFino: null, soloUsato: false };
  assert.equal((fineAttesaUsato(l, 10) as Date).toISOString(), "2026-11-30T10:00:00.000Z");
  assert.equal(fineAttesaUsato({ ...l, attesaUsatoFino: scelta }, 10), scelta);
  assert.equal(fineAttesaUsato({ ...l, attesaUsatoFino: scelta, soloUsato: true }, 10), "mai");
  assert.equal(fineAttesaUsato({ ...l, usato: false, soloUsato: true }, 10), null);
  // Non ancora prenotato: l'attesa parte alla prenotazione
  assert.equal(fineAttesaUsato({ ...l, usatoDal: null }, 10), null);
});

test("si ordina nuovo chi non vuole l'usato o ha finito di aspettarlo, mai chi vuole solo l'usato", () => {
  const adesso = new Date("2026-11-23T10:00:00Z");
  const soglia = sogliaAttesa(10, adesso);
  // Stessa regola della query di vuoleIlNuovo, valutata a mano su un libro
  const valuta = (w: ReturnType<typeof vuoleIlNuovo>, l: Record<string, unknown>): boolean => {
    const ok = (c: Record<string, unknown>): boolean =>
      Object.entries(c).every(([k, v]) => {
        if (k === "OR") return (v as Record<string, unknown>[]).some(ok);
        if (v && typeof v === "object" && "lte" in v) return l[k] !== null && (l[k] as Date) <= (v as { lte: Date }).lte;
        return l[k] === v;
      });
    return ok(w as Record<string, unknown>);
  };
  const w = vuoleIlNuovo(soglia, adesso);
  const base = { usato: true, usatoDal: new Date("2026-11-20T10:00:00Z"), attesaUsatoFino: null, soloUsato: false };
  assert.equal(valuta(w, { ...base, usato: false }), true);
  assert.equal(valuta(w, base), false, "aspetta ancora con i giorni del negozio");
  assert.equal(valuta(w, { ...base, usatoDal: new Date("2026-11-01T10:00:00Z") }), true, "giorni del negozio finiti");
  assert.equal(valuta(w, { ...base, attesaUsatoFino: new Date("2026-11-22T10:00:00Z") }), true, "data scelta passata");
  assert.equal(
    valuta(w, { ...base, usatoDal: new Date("2026-11-01T10:00:00Z"), attesaUsatoFino: new Date("2026-12-01T10:00:00Z") }),
    false,
    "la data scelta vale più dei giorni del negozio"
  );
  assert.equal(valuta(w, { ...base, usatoDal: new Date("2026-10-01T10:00:00Z"), soloUsato: true }), false, "solo usato");
});

test("i giorni di attesa scritti vanno da 0 a 365", () => {
  assert.equal(leggiGiorniAttesa(0), 0);
  assert.equal(leggiGiorniAttesa("7"), 7);
  assert.equal(leggiGiorniAttesa(" 30 "), 30);
  for (const v of [-1, 366, "abc", "", "2,5", 2.5, null]) assert.equal(leggiGiorniAttesa(v), null, String(v));
});

test("stato della copia e conti del venditore: si deve solo per le copie vendute", () => {
  const c = (libroId: number | null, stato: "ASSEGNATO" | "RITIRATO" | null, pagata = false) => ({
    libroId,
    pagataAt: pagata ? new Date() : null,
    libro: stato ? { stato } : null,
  });
  assert.equal(statoCopia(c(null, null)), "IN_NEGOZIO");
  assert.equal(statoCopia(c(1, "ASSEGNATO")), "ASSEGNATA");
  assert.equal(statoCopia(c(1, "RITIRATO")), "VENDUTA");
  assert.equal(statoCopia(c(1, "RITIRATO", true)), "PAGATA");
  assert.deepEqual(
    contiVenditore([
      { stato: "IN_NEGOZIO", prezzoAcquisto: 5 },
      { stato: "ASSEGNATA", prezzoAcquisto: 4 },
      { stato: "VENDUTA", prezzoAcquisto: 7.45 },
      { stato: "VENDUTA", prezzoAcquisto: 3 },
      { stato: "PAGATA", prezzoAcquisto: 6 },
    ]),
    { inNegozio: 2, vendute: 3, daPagare: 10.45, pagato: 6 }
  );
});
