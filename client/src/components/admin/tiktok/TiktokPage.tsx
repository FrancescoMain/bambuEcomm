"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Music2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageTitle } from "@/components/admin/PageTitle";
import { Callout } from "@/components/admin/ops/Callout";
import { ProductThumb } from "@/components/admin/catalog/ProductThumb";
import { pluralize } from "@/components/admin/catalog/utils";
import { Badge } from "@/components/ui/Badge";
import { Button, LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Spinner";
import { api, errorMessage } from "@/lib/api/client";
import { formatPrice } from "@/lib/format";

type ProdottoTiktok = {
  id: number;
  titolo: string;
  immagine: string | null;
  prezzo: number;
  stock: number;
  available: boolean;
  suTiktok: boolean;
  problemi: string[];
  inviatoAt: string | null;
  errore: string | null;
  suBase: boolean;
};

type Esito = { id: number; titolo: string; ok: boolean; messaggio: string };

/** Prodotti per richiesta: il server ne accetta al massimo 10 */
const PER_INVIO = 10;

const dataOra = (iso: string) =>
  new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Stato({ p, esito }: { p: ProdottoTiktok; esito?: Esito }) {
  if (esito) return <Badge tone={esito.ok ? "brand" : "sale"}>{esito.ok ? "Inviato ora" : "Non inviato"}</Badge>;
  if (!p.suTiktok) return <Badge tone="neutral">Tolto da TikTok</Badge>;
  if (p.problemi.length) return <Badge tone="orange">Da completare</Badge>;
  if (p.errore) return <Badge tone="sale">Errore</Badge>;
  if (p.inviatoAt) return <Badge tone="brand">Inviato il {dataOra(p.inviatoAt)}</Badge>;
  return <Badge tone="sky">Pronto, mai inviato</Badge>;
}

export function TiktokPage() {
  const [dati, setDati] = useState<{ configurato: boolean; prodotti: ProdottoTiktok[] } | null>(null);
  const [inCorso, setInCorso] = useState<string | null>(null);
  const [esiti, setEsiti] = useState<Map<number, Esito>>(new Map());

  const carica = useCallback(async () => {
    try {
      setDati(await api("/tiktok"));
    } catch (e) {
      toast.error(errorMessage(e, "Non è stato possibile caricare i prodotti per TikTok."));
    }
  }, []);

  useEffect(() => {
    void carica();
  }, [carica]);

  const aggiorna = async () => {
    if (!dati) return;
    const ids = dati.prodotti.map((p) => p.id);
    const nuovi = new Map<number, Esito>();
    setEsiti(nuovi);
    try {
      // Prima gli ordini arrivati da TikTok, così le scorte inviate sono già al netto delle vendite
      setInCorso("Leggo gli ordini arrivati da TikTok…");
      const ordini = await api<{ ordini: number; pezzi: number }>("/tiktok/ordini", { method: "POST" });
      if (ordini.ordini) {
        toast.info(`${pluralize(ordini.ordini, "ordine TikTok", "ordini TikTok")}: scalati ${pluralize(ordini.pezzi, "pezzo", "pezzi")} dalle scorte.`);
      }
      for (let i = 0; i < ids.length; i += PER_INVIO) {
        setInCorso(`Invio a Base.com: ${Math.min(i + PER_INVIO, ids.length)} di ${ids.length}…`);
        const { esiti: parziali } = await api<{ esiti: Esito[] }>("/tiktok/invia", {
          method: "POST",
          body: { ids: ids.slice(i, i + PER_INVIO) },
        });
        parziali.forEach((e) => nuovi.set(e.id, e));
        setEsiti(new Map(nuovi));
      }
      const falliti = [...nuovi.values()].filter((e) => !e.ok).length;
      if (falliti) toast.warning(`${pluralize(falliti, "prodotto non inviato", "prodotti non inviati")}: guarda il motivo nell'elenco.`);
      else toast.success("Tutto inviato a Base.com: su TikTok arriva entro un'ora.");
    } catch (e) {
      toast.error(errorMessage(e, "Aggiornamento non riuscito."));
    } finally {
      setInCorso(null);
      void carica();
    }
  };

  if (!dati) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const scelti = dati.prodotti.filter((p) => p.suTiktok);
  const pronti = scelti.filter((p) => !p.problemi.length).length;

  return (
    <div>
      <PageTitle
        title="TikTok Shop"
        description="I prodotti scelti vanno su TikTok tramite Base.com. Premi «Aggiorna su TikTok» dopo aver cambiato prezzi, scorte o foto."
        actions={
          <Button onClick={() => void aggiorna()} loading={!!inCorso} disabled={!dati.configurato || !dati.prodotti.length}>
            {!inCorso && <RefreshCw className="h-4 w-4" />} Aggiorna su TikTok
          </Button>
        }
      />

      <div className="mb-6 space-y-3">
        {!dati.configurato && (
          <Callout tone="warning" title="Base.com non è ancora collegato">
            Serve il token API di Base.com (Account → API) nella variabile BASE_API_TOKEN del server.
          </Callout>
        )}
        {inCorso && <Callout tone="info">{inCorso}</Callout>}
        <Callout tone="neutral" title="Come funziona">
          1. In <Link href="/dashboard/prodotti" className="font-semibold underline">Prodotti</Link> seleziona gli articoli e
          scegli «Metti su TikTok», poi completa peso e misure del pacco. 2. Premi «Aggiorna su TikTok»: gli ordini arrivati da
          TikTok vengono scalati dalle scorte e i prodotti vanno a Base.com. 3. La prima volta, pubblicali su TikTok dal pannello
          di Base.com scegliendo la categoria; dopo, prezzi e scorte si allineano da soli entro un&apos;ora.
        </Callout>
      </div>

      {dati.prodotti.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Music2 className="h-7 w-7" />}
            title="Nessun prodotto scelto per TikTok"
            text="Seleziona i prodotti nell'elenco e usa «Metti su TikTok»."
            action={<LinkButton href="/dashboard/prodotti">Vai ai prodotti</LinkButton>}
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <p className="border-b border-paper-line px-4 py-3 text-sm text-ink-muted">
            {pluralize(scelti.length, "prodotto scelto", "prodotti scelti")}, {pluralize(pronti, "pronto", "pronti")} da inviare
          </p>
          <ul className="divide-y divide-paper-line">
            {dati.prodotti.map((p) => {
              const esito = esiti.get(p.id);
              const nota = esito?.messaggio ?? (p.problemi.length ? `Da completare: ${p.problemi.join(", ")}` : p.errore);
              return (
                <li key={p.id} className="flex items-start gap-3 px-4 py-3">
                  <ProductThumb src={p.immagine} size={48} dimmed={!p.suTiktok} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/dashboard/prodotti/${p.id}`} className="line-clamp-2 font-semibold hover:underline">
                      {p.titolo}
                    </Link>
                    <p className="text-sm text-ink-muted">
                      {formatPrice(p.prezzo)} · {p.available ? pluralize(p.stock, "pezzo", "pezzi") : "non disponibile"}
                    </p>
                    {nota && (
                      <p className={esito?.ok ? "mt-1 text-sm text-brand-700" : "mt-1 text-sm text-magenta-ink"}>{nota}</p>
                    )}
                    <div className="mt-1.5 sm:hidden">
                      <Stato p={p} esito={esito} />
                    </div>
                  </div>
                  <div className="hidden shrink-0 sm:block">
                    <Stato p={p} esito={esito} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
