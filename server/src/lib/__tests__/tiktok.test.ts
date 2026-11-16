import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import {
  descrizioneHtml,
  eanValido,
  parametriBase,
  problemiTiktok,
  scorteDaScalare,
  type OrdineBase,
  type ProdottoTiktok,
} from "../tiktok";

const catalogo = { inventoryId: 7, priceGroupId: 105, warehouseId: "bl_205" };
const now = new Date("2026-11-16T10:00:00Z");

const prodotto = (extra: Partial<ProdottoTiktok> = {}): ProdottoTiktok => ({
  id: 42,
  titolo: "Agenda Legami 2027",
  descrizione: "Agenda giornaliera.\n\nCopertina rigida <nuova>",
  immagine: "https://res.cloudinary.com/x/a.jpg",
  immagini: ["https://res.cloudinary.com/x/b.jpg"],
  prezzo: new Prisma.Decimal("19.90"),
  prezzoScontato: null,
  scontoInizio: null,
  scontoFine: null,
  marca: "Legami",
  codice: "8051739388523",
  stock: 5,
  available: true,
  suTiktok: true,
  pesoGrammi: 350,
  lunghezzaCm: new Prisma.Decimal("21"),
  larghezzaCm: new Prisma.Decimal("15"),
  altezzaCm: new Prisma.Decimal("2.5"),
  _count: { varianti: 0 },
  tiktokSync: null,
  ...extra,
});

test("un prodotto completo è pronto per TikTok", () => {
  assert.deepEqual(problemiTiktok(prodotto()), []);
});

test("segnala foto, peso, misure e varianti mancanti", () => {
  const p = prodotto({ immagine: null, pesoGrammi: null, altezzaCm: null, _count: { varianti: 2 } });
  assert.deepEqual(problemiTiktok(p), [
    "manca la foto",
    "manca il peso",
    "mancano le misure del pacco",
    "ha varianti: per ora su TikTok vanno solo i prodotti senza varianti",
  ]);
});

test("primo invio: crea il prodotto con prezzo, scorte, peso in kg e tutte le foto", () => {
  const { params, immagini } = parametriBase(prodotto(), catalogo, { manufacturerId: 9, now });
  assert.equal(params.product_id, undefined);
  assert.equal(params.inventory_id, 7);
  assert.equal(params.sku, "BAMBU-42");
  assert.equal(params.ean, "8051739388523");
  assert.equal(params.weight, 0.35);
  assert.equal(params.height, 2.5);
  assert.deepEqual(params.prices, { 105: 19.9 });
  assert.deepEqual(params.stock, { bl_205: 5 });
  assert.equal(params.manufacturer_id, 9);
  assert.deepEqual(params.images, { "0": "url:https://res.cloudinary.com/x/a.jpg", "1": "url:https://res.cloudinary.com/x/b.jpg" });
  assert.deepEqual(immagini, ["https://res.cloudinary.com/x/a.jpg", "https://res.cloudinary.com/x/b.jpg"]);
});

test("aggiornamento con le stesse foto: non le rimanda", () => {
  const sync = { baseProductId: 2685, immagini: ["https://res.cloudinary.com/x/a.jpg", "https://res.cloudinary.com/x/b.jpg"], inviatoAt: now, errore: null };
  const { params } = parametriBase(prodotto({ tiktokSync: sync }), catalogo, { now });
  assert.equal(params.product_id, 2685);
  assert.equal(params.images, undefined);
});

test("aggiornamento con una foto in meno: la posizione vuota la cancella", () => {
  const sync = { baseProductId: 2685, immagini: ["https://res.cloudinary.com/x/a.jpg", "https://res.cloudinary.com/x/b.jpg"], inviatoAt: now, errore: null };
  const { params } = parametriBase(prodotto({ immagini: [], tiktokSync: sync }), catalogo, { now });
  assert.deepEqual(params.images, { "0": "url:https://res.cloudinary.com/x/a.jpg", "1": "" });
});

test("prodotto non disponibile: su TikTok va a scorte zero; vale il prezzo in offerta", () => {
  const p = prodotto({ available: false, prezzoScontato: new Prisma.Decimal("14.90") });
  const { params } = parametriBase(p, catalogo, { now });
  assert.deepEqual(params.stock, { bl_205: 0 });
  assert.deepEqual(params.prices, { 105: 14.9 });
});

test("solo gli EAN veri vanno a Base.com", () => {
  assert.equal(eanValido("8051739388523"), "8051739388523");
  assert.equal(eanValido("12345678"), "12345678");
  assert.equal(eanValido("LG-2027"), undefined);
  assert.equal(eanValido("123"), undefined);
  assert.equal(eanValido(null), undefined);
});

test("la descrizione diventa paragrafi HTML con il testo protetto", () => {
  assert.equal(
    descrizioneHtml("Riga uno\nriga due\n\nCopertina <rigida> & bella"),
    "<p>Riga uno<br>riga due</p><p>Copertina &lt;rigida&gt; &amp; bella</p>"
  );
  assert.equal(descrizioneHtml(null), "");
});

const ordine = (order_id: number, products: OrdineBase["products"], order_source = "tiktok"): OrdineBase => ({
  order_id,
  date_confirmed: 1794830000 + order_id,
  order_source,
  products,
});

test("scala i pezzi venduti, per id di Base o per SKU, sommando gli ordini", () => {
  const mappa = new Map([[2685, 42]]);
  const { orderIds, pezzi } = scorteDaScalare(
    [
      ordine(1, [{ product_id: "2685", sku: "BAMBU-42", quantity: 2 }]),
      ordine(2, [{ product_id: "", sku: "BAMBU-42", quantity: 1 }, { product_id: "", sku: "ALTRO", quantity: 3 }]),
      ordine(3, [{ sku: "BAMBU-7", quantity: 1 }]),
    ],
    mappa,
    new Set()
  );
  assert.deepEqual(orderIds, [1, 2, 3]);
  assert.deepEqual([...pezzi.entries()], [[42, 3], [7, 1]]);
});

test("non riscala gli ordini già scalati, né quelli manuali o i resi", () => {
  const { orderIds, pezzi } = scorteDaScalare(
    [
      ordine(1, [{ sku: "BAMBU-42", quantity: 2 }]),
      ordine(2, [{ sku: "BAMBU-42", quantity: 1 }], "personal"),
      ordine(3, [{ sku: "BAMBU-42", quantity: 1 }], "order_return"),
      ordine(4, [{ sku: "BAMBU-42", quantity: 4 }]),
      ordine(4, [{ sku: "BAMBU-42", quantity: 4 }]),
    ],
    new Map(),
    new Set([1])
  );
  assert.deepEqual(orderIds, [4]);
  assert.deepEqual([...pezzi.entries()], [[42, 4]]);
});
