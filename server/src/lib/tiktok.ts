import { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { effectivePrice, toNumber } from "./pricing";
import { escapeHtml } from "./http";
import { baseCall, catalogoBase, idMarcaBase, type BaseCatalogo } from "./base";

/**
 * Prodotti su TikTok Shop tramite Base.com.
 *
 * Bambù resta la fonte dei dati: il pulsante «Aggiorna su TikTok» prima scala dalle scorte
 * gli ordini arrivati da TikTok (letti da Base.com), poi riscrive su Base.com titolo, descrizione,
 * prezzo, scorte, peso e foto. Base.com li porta su TikTok (ogni ora nel piano gratuito).
 * La prima pubblicazione su TikTok (categoria e attributi) si fa una volta dal pannello di Base.com.
 */

/** TikTok accetta al massimo 9 immagini per prodotto */
const MAX_IMMAGINI = 9;
/** IVA ordinaria: su Base.com serve per i documenti, su TikTok conta solo il prezzo lordo */
const ALIQUOTA_IVA = 22;

export const tiktokSelect = {
  id: true,
  titolo: true,
  descrizione: true,
  immagine: true,
  immagini: true,
  prezzo: true,
  prezzoScontato: true,
  scontoInizio: true,
  scontoFine: true,
  marca: true,
  codice: true,
  stock: true,
  available: true,
  suTiktok: true,
  pesoGrammi: true,
  lunghezzaCm: true,
  larghezzaCm: true,
  altezzaCm: true,
  _count: { select: { varianti: true } },
  tiktokSync: { select: { baseProductId: true, immagini: true, inviatoAt: true, errore: true } },
} satisfies Prisma.ProductSelect;

export type ProdottoTiktok = Prisma.ProductGetPayload<{ select: typeof tiktokSelect }>;

/** Cosa manca perché il prodotto possa andare su TikTok (lista vuota = pronto) */
export function problemiTiktok(p: ProdottoTiktok): string[] {
  const problemi: string[] = [];
  if (!p.immagine) problemi.push("manca la foto");
  if (!p.pesoGrammi) problemi.push("manca il peso");
  if (!toNumber(p.lunghezzaCm) || !toNumber(p.larghezzaCm) || !toNumber(p.altezzaCm)) {
    problemi.push("mancano le misure del pacco");
  }
  if (p._count.varianti > 0) problemi.push("ha varianti: per ora su TikTok vanno solo i prodotti senza varianti");
  return problemi;
}

export const immaginiTiktok = (p: Pick<ProdottoTiktok, "immagine" | "immagini">): string[] =>
  [p.immagine, ...p.immagini]
    .filter((src, i, tutte): src is string => !!src && tutte.indexOf(src) === i)
    .slice(0, MAX_IMMAGINI);

/** La descrizione del pannello (testo con gli a capo) in HTML semplice, come la vuole Base.com */
export const descrizioneHtml = (testo: string | null): string =>
  (testo || "")
    .split(/\n\s*\n/)
    .map((paragrafo) => paragrafo.trim())
    .filter(Boolean)
    .map((paragrafo) => `<p>${escapeHtml(paragrafo).replace(/\n/g, "<br>")}</p>`)
    .join("");

/** Solo un EAN vero (8, 12, 13 o 14 cifre): un codice interno su TikTok verrebbe rifiutato */
export const eanValido = (codice: string | null): string | undefined => {
  const c = (codice || "").replace(/\s/g, "");
  return /^(\d{8}|\d{12,14})$/.test(c) ? c : undefined;
};

export const skuTiktok = (id: number) => `BAMBU-${id}`;

/** Parametri di addInventoryProduct per un prodotto, più le immagini da ricordare come inviate */
export function parametriBase(
  p: ProdottoTiktok,
  catalogo: BaseCatalogo,
  opzioni: { manufacturerId?: number; now?: Date } = {}
): { params: Record<string, unknown>; immagini: string[] } {
  const immagini = immaginiTiktok(p);
  const baseProductId = p.tiktokSync?.baseProductId ?? null;
  const params: Record<string, unknown> = {
    inventory_id: catalogo.inventoryId,
    sku: skuTiktok(p.id),
    tax_rate: ALIQUOTA_IVA,
    weight: (p.pesoGrammi ?? 0) / 1000,
    length: toNumber(p.lunghezzaCm),
    width: toNumber(p.larghezzaCm),
    height: toNumber(p.altezzaCm),
    prices: { [catalogo.priceGroupId]: effectivePrice(p, opzioni.now) },
    stock: { [catalogo.warehouseId]: p.available ? Math.max(0, p.stock) : 0 },
    text_fields: { name: p.titolo.slice(0, 200), description: descrizioneHtml(p.descrizione) },
  };
  if (baseProductId) params.product_id = baseProductId;
  const ean = eanValido(p.codice);
  if (ean) params.ean = ean;
  if (opzioni.manufacturerId) params.manufacturer_id = opzioni.manufacturerId;

  // Base.com riscarica le immagini a ogni invio: si mandano solo la prima volta o se sono cambiate.
  // Una posizione vuota ("") cancella la foto che c'era.
  const precedenti = p.tiktokSync?.immagini ?? [];
  const cambiate = immagini.length !== precedenti.length || immagini.some((src, i) => src !== precedenti[i]);
  if (!baseProductId || cambiate) {
    const images: Record<string, string> = {};
    const posizioni = baseProductId ? Math.max(immagini.length, precedenti.length) : immagini.length;
    for (let i = 0; i < posizioni; i++) images[String(i)] = immagini[i] ? `url:${immagini[i]}` : "";
    params.images = images;
  }
  return { params, immagini };
}

export interface EsitoInvio {
  id: number;
  titolo: string;
  ok: boolean;
  messaggio: string;
}

const messaggioErrore = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

/**
 * Manda a Base.com i prodotti indicati. Quelli tolti da TikTok (ma già inviati) vanno a scorte zero,
 * così TikTok smette di venderli; quelli a cui manca qualcosa vengono saltati con il motivo.
 */
export async function inviaProdottiTiktok(ids: number[]): Promise<EsitoInvio[]> {
  const prodotti = await prisma.product.findMany({ where: { id: { in: ids } }, select: tiktokSelect, orderBy: { id: "asc" } });
  const catalogo = await catalogoBase();
  const esiti: EsitoInvio[] = [];

  const daSpegnere = prodotti.filter((p) => !p.suTiktok && p.tiktokSync?.baseProductId);
  if (daSpegnere.length) {
    try {
      await baseCall("updateInventoryProductsStock", {
        inventory_id: catalogo.inventoryId,
        products: Object.fromEntries(daSpegnere.map((p) => [String(p.tiktokSync!.baseProductId), { [catalogo.warehouseId]: 0 }])),
      });
      await prisma.tiktokSync.updateMany({
        where: { productId: { in: daSpegnere.map((p) => p.id) } },
        data: { inviatoAt: new Date(), errore: null },
      });
      esiti.push(...daSpegnere.map((p) => ({ id: p.id, titolo: p.titolo, ok: true, messaggio: "Tolto da TikTok (scorte a zero)" })));
    } catch (e) {
      esiti.push(...daSpegnere.map((p) => ({ id: p.id, titolo: p.titolo, ok: false, messaggio: messaggioErrore(e) })));
    }
  }

  for (const p of prodotti.filter((p) => p.suTiktok)) {
    const problemi = problemiTiktok(p);
    if (problemi.length) {
      esiti.push({ id: p.id, titolo: p.titolo, ok: false, messaggio: `Non inviato: ${problemi.join(", ")}` });
      continue;
    }
    try {
      const manufacturerId = p.marca?.trim() ? await idMarcaBase(p.marca) : undefined;
      const { params, immagini } = parametriBase(p, catalogo, { manufacturerId });
      const risposta = await baseCall<{ product_id: number; warnings?: Record<string, unknown> }>("addInventoryProduct", params);
      const dati = { baseProductId: Number(risposta.product_id), immagini, inviatoAt: new Date(), errore: null };
      await prisma.tiktokSync.upsert({ where: { productId: p.id }, create: { productId: p.id, ...dati }, update: dati });
      const avvisi = Object.values(risposta.warnings || {}).flatMap((v) => (typeof v === "object" && v ? Object.values(v) : [v]));
      esiti.push({
        id: p.id,
        titolo: p.titolo,
        ok: true,
        messaggio: (p.tiktokSync?.baseProductId ? "Aggiornato" : "Inviato per la prima volta") +
          (avvisi.length ? ` (avvisi di Base.com: ${avvisi.join("; ")})` : ""),
      });
    } catch (e) {
      const errore = messaggioErrore(e);
      await prisma.tiktokSync.upsert({ where: { productId: p.id }, create: { productId: p.id, errore }, update: { errore } });
      esiti.push({ id: p.id, titolo: p.titolo, ok: false, messaggio: errore });
    }
  }
  return esiti;
}

// ---------------------------------------------------------------------------
// Scorte: gli ordini TikTok arrivano su Base.com e vanno scalati anche in Bambù,
// altrimenti il prossimo invio rimetterebbe su TikTok le scorte di prima.
// ---------------------------------------------------------------------------

export interface OrdineBase {
  order_id: number;
  date_confirmed: number;
  order_source: string;
  products: { product_id?: string; sku?: string; quantity: number }[];
}

/** Pezzi da scalare per prodotto di Bambù, dagli ordini non ancora scalati */
export function scorteDaScalare(
  ordini: OrdineBase[],
  baseAProdotto: Map<number, number>,
  giaScalati: Set<number>
): { orderIds: number[]; pezzi: Map<number, number> } {
  const orderIds: number[] = [];
  const pezzi = new Map<number, number>();
  for (const ordine of ordini) {
    if (giaScalati.has(ordine.order_id) || orderIds.includes(ordine.order_id)) continue;
    // Gli ordini creati a mano su Base.com e i resi non sono vendite su TikTok
    if (ordine.order_source === "personal" || ordine.order_source === "order_return") continue;
    orderIds.push(ordine.order_id);
    for (const riga of ordine.products || []) {
      const daSku = /^BAMBU-(\d+)$/.exec(riga.sku || "");
      const productId = baseAProdotto.get(Number(riga.product_id)) ?? (daSku ? Number(daSku[1]) : undefined);
      const quantita = Number(riga.quantity) || 0;
      if (productId && quantita > 0) pezzi.set(productId, (pezzi.get(productId) || 0) + quantita);
    }
  }
  return { orderIds, pezzi };
}

/** Legge da Base.com gli ordini confermati e scala le scorte dei prodotti venduti. */
export async function scalaOrdiniTiktok(): Promise<{ ordini: number; pezzi: number }> {
  const sync = await prisma.tiktokSync.findMany({
    where: { baseProductId: { not: null } },
    select: { productId: true, baseProductId: true, inviatoAt: true },
  });
  if (!sync.length) return { ordini: 0, pezzi: 0 };
  const baseAProdotto = new Map(sync.map((s) => [s.baseProductId as number, s.productId]));

  // Dal primo invio (al massimo 30 giorni indietro): prima non c'erano prodotti nostri da vendere
  const primoInvio = Math.min(...sync.map((s) => (s.inviatoAt ?? new Date()).getTime()));
  let da = Math.floor(Math.max(primoInvio, Date.now() - 30 * 86_400_000) / 1000);
  const ordini: OrdineBase[] = [];
  for (let pagina = 0; pagina < 20; pagina++) {
    const { orders = [] } = await baseCall<{ orders?: OrdineBase[] }>("getOrders", {
      date_confirmed_from: da,
      get_unconfirmed_orders: false,
    });
    ordini.push(...orders);
    if (orders.length < 100) break;
    da = orders[orders.length - 1].date_confirmed + 1;
  }
  if (!ordini.length) return { ordini: 0, pezzi: 0 };

  const giaScalati = new Set(
    (
      await prisma.baseOrdineScalato.findMany({
        where: { orderId: { in: ordini.map((o) => o.order_id) } },
        select: { orderId: true },
      })
    ).map((o) => o.orderId)
  );
  const { orderIds, pezzi } = scorteDaScalare(ordini, baseAProdotto, giaScalati);
  if (!orderIds.length) return { ordini: 0, pezzi: 0 };

  await prisma.$transaction(async (tx) => {
    // Se un altro invio li ha appena scalati, la chiave primaria fa fallire tutto: niente doppio scalo
    await tx.baseOrdineScalato.createMany({ data: orderIds.map((orderId) => ({ orderId })) });
    for (const [productId, quantita] of pezzi) {
      await tx.$executeRaw`UPDATE "Product" SET stock = GREATEST(stock - ${quantita}, 0) WHERE id = ${productId}`;
    }
  });
  return { ordini: orderIds.length, pezzi: [...pezzi.values()].reduce((a, b) => a + b, 0) };
}
