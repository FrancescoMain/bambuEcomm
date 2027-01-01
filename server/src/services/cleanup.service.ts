import prisma from "../lib/prisma";
import { failPendingOrder } from "./order.service";

/**
 * Pulizia notturna: svuota le righe di carrello non toccate da 48 ore
 * e annulla i checkout abbandonati (mai completati su Stripe) da più di 2 giorni.
 * Gli ordini con un pagamento differito in corso (bonifico/SEPA) hanno già il
 * paymentIntentId e NON vengono toccati.
 */
export const pulisciCarrelli = async (): Promise<{
  deletedCartItems: number;
  deletedCarts: number;
  cancelledAbandonedCheckouts: number;
  cutoff: string;
}> => {
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const [items, carts] = await prisma.$transaction([
    prisma.cartItem.deleteMany({ where: { updatedAt: { lt: cutoff } } }),
    prisma.cart.deleteMany({ where: { items: { none: {} }, updatedAt: { lt: cutoff } } }),
  ]);
  const stale = await prisma.order.findMany({
    where: { status: "AWAITING_PAYMENT", paymentIntentId: null, createdAt: { lt: cutoff } },
    select: { id: true },
  });
  let cancelled = 0;
  for (const o of stale) {
    // libera anche l'eventuale codice sconto prenotato
    if (await failPendingOrder(o.id, "CANCELLED")) cancelled++;
  }
  return {
    deletedCartItems: items.count,
    deletedCarts: carts.count,
    cancelledAbandonedCheckouts: cancelled,
    cutoff: cutoff.toISOString(),
  };
};
