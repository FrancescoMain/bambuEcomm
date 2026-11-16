/**
 * Client minimo per le API di Base.com (ex BaseLinker), usato per mandare i prodotti a TikTok Shop:
 * Bambù scrive nel catalogo di Base.com, e Base.com li pubblica e li tiene allineati su TikTok.
 *
 * Il token si genera in Base.com → Account → API e va nella variabile d'ambiente BASE_API_TOKEN.
 * Documentazione: https://api.baselinker.com/ (100 richieste al minuto).
 */

/** BASE_API_URL serve solo per le prove in locale con un Base.com finto */
const endpoint = () => process.env.BASE_API_URL || "https://api.baselinker.com/connector.php";

export class BaseError extends Error {
  constructor(
    message: string,
    public code?: string
  ) {
    super(message);
    this.name = "BaseError";
  }
}

export const baseConfigurato = (): boolean => !!process.env.BASE_API_TOKEN;

/** Chiama un metodo dell'API: restituisce la risposta o lancia BaseError se Base.com risponde ERROR. */
export async function baseCall<T = Record<string, unknown>>(
  method: string,
  parameters: Record<string, unknown> = {}
): Promise<T> {
  const token = process.env.BASE_API_TOKEN;
  if (!token) throw new BaseError("Base.com non è collegato: manca il token (BASE_API_TOKEN).");
  const res = await fetch(endpoint(), {
    method: "POST",
    headers: { "X-BLToken": token, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ method, parameters: JSON.stringify(parameters) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new BaseError(`Base.com ha risposto con l'errore ${res.status}.`);
  const data = (await res.json()) as { status?: string; error_message?: string; error_code?: string };
  if (data.status !== "SUCCESS") {
    throw new BaseError(data.error_message || "Errore sconosciuto da Base.com.", data.error_code);
  }
  return data as T;
}

/** Catalogo di Base.com in cui scrivere: quello predefinito, con il suo listino e il suo magazzino. */
export interface BaseCatalogo {
  inventoryId: number;
  priceGroupId: number;
  /** Magazzino di Base nel formato "bl_123": è l'unico tipo a cui si possono assegnare le scorte */
  warehouseId: string;
}

interface BaseInventory {
  inventory_id: number;
  is_default?: boolean;
  default_price_group?: number;
  price_groups?: number[];
  default_warehouse?: string;
  warehouses?: string[];
}

let catalogoCache: BaseCatalogo | null = null;

export async function catalogoBase(): Promise<BaseCatalogo> {
  if (catalogoCache) return catalogoCache;
  const { inventories = [] } = await baseCall<{ inventories?: BaseInventory[] }>("getInventories");
  const inv = inventories.find((i) => i.is_default) ?? inventories[0];
  if (!inv) throw new BaseError("Su Base.com non c'è ancora nessun catalogo prodotti.");
  const warehouseId = [inv.default_warehouse, ...(inv.warehouses || [])].find((w) => w?.startsWith("bl_"));
  if (!warehouseId) throw new BaseError("Il catalogo di Base.com non ha un magazzino proprio a cui assegnare le scorte.");
  const priceGroupId = Number(inv.default_price_group ?? inv.price_groups?.[0]);
  if (!priceGroupId) throw new BaseError("Il catalogo di Base.com non ha un listino prezzi.");
  catalogoCache = { inventoryId: Number(inv.inventory_id), priceGroupId, warehouseId };
  return catalogoCache;
}

let marcheCache: Map<string, number> | null = null;

/** ID del produttore su Base.com per una marca (lo crea se non c'è): TikTok la mostra come marchio. */
export async function idMarcaBase(nome: string): Promise<number> {
  const chiave = nome.trim().toLowerCase();
  if (!marcheCache) {
    const { manufacturers = [] } = await baseCall<{
      manufacturers?: { manufacturer_id: number; name?: string; manufacturer_name?: string }[];
    }>("getInventoryManufacturers");
    marcheCache = new Map(
      manufacturers.map((m) => [String(m.manufacturer_name ?? m.name ?? "").trim().toLowerCase(), Number(m.manufacturer_id)])
    );
  }
  const esistente = marcheCache.get(chiave);
  if (esistente) return esistente;
  const { manufacturer_id } = await baseCall<{ manufacturer_id: number }>("addInventoryManufacturer", {
    manufacturer_name: nome.trim().slice(0, 200),
  });
  marcheCache.set(chiave, Number(manufacturer_id));
  return Number(manufacturer_id);
}
