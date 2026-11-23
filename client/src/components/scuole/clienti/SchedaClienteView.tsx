"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Clock, Download, HandCoins, Pencil, Plus, Printer, StickyNote, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Callout } from "@/components/admin/ops/Callout";
import { useAsync } from "@/components/admin/ops/useAsync";
import { useConfirm } from "@/components/admin/useConfirm";
import { pluralize } from "@/components/admin/catalog/utils";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Spinner";
import { errorMessage } from "@/lib/api/client";
import { api } from "@/lib/api/scuole";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";
import { etichettaCliente, FogliEtichette, usePreferenzeEtichette, useStampaEtichette } from "../Etichette";
import { LibroModal } from "../LibroModal";
import { prezzoCliente, STATI, tipoLibro, type AzioneLibro, type ClienteCopia, type LibroCliente, type SchedaCliente, type StatoLibro } from "../types";
import { AttesaUsatoModal } from "./AttesaUsatoModal";
import { SchedaClienteModal } from "./SchedaClienteModal";
import { StampaScheda, type TipoStampa } from "./StampaScheda";

const modificabile = (l: LibroCliente) => l.stato === "IN_LISTA" || l.stato === "PRENOTATO";
/** Libri che il cliente non ha ancora in mano e che ci sono in negozio: si danno subito (risposta 7) */
const daDare = (l: LibroCliente) => l.inNegozio > 0 && (modificabile(l) || l.stato === "CONFERMATO");
/** Copie usate di questo libro in negozio da dare subito (mai per i «New», che si trovano solo nuovi) */
const daDareUsato = (l: LibroCliente) => l.usatiInNegozio > 0 && modificabile(l) && !l.nuovaAdozione;

/** Scheda di prenotazione di un alunno (ex scheda cliente di GS_MAG). */
export function SchedaClienteView({
  schedaId,
  onBack,
  onChanged,
  onDeleted,
}: {
  schedaId: number;
  onBack: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const caricata = useAsync(() => api<SchedaCliente>(`/libri/clienti/${schedaId}`), [schedaId]);
  // Le azioni rispondono con la scheda aggiornata: la si mostra subito senza ricaricare
  const [aggiornata, setAggiornata] = useState<SchedaCliente | null>(null);
  const scheda = aggiornata ?? caricata.data;
  const [libroAperto, setLibroAperto] = useState<LibroCliente | null | undefined>(undefined);
  const [attesaPer, setAttesaPer] = useState<LibroCliente | null>(null);
  const [modifica, setModifica] = useState(false);
  const [lavoro, setLavoro] = useState(false);
  const [acconto, setAcconto] = useState("");
  const [appunti, setAppunti] = useState("");
  const [stampa, setStampa] = useState<TipoStampa | null>(null);
  const [nascosti, setNascosti] = useState<ReadonlySet<number>>(new Set());
  const [confirm, dialog] = useConfirm();
  const [pref] = usePreferenzeEtichette();
  const [etichette, stampaEtichette] = useStampaEtichette();

  useEffect(() => setAggiornata(null), [caricata.data]);
  useEffect(() => {
    if (scheda) setAcconto(Number(scheda.acconto) ? Number(scheda.acconto).toFixed(2).replace(".", ",") : "");
  }, [scheda?.acconto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setAppunti(scheda?.note ?? ""), [scheda?.note]);

  // Stampa: si monta il foglio, si apre la finestra di stampa del browser, poi lo si smonta
  useEffect(() => {
    if (!stampa) return;
    const fine = () => setStampa(null);
    window.addEventListener("afterprint", fine, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", fine);
    };
  }, [stampa]);

  const applica = (s: SchedaCliente) => {
    setAggiornata(s);
    onChanged();
  };

  const cambiaStato = async (azione: AzioneLibro, libri: LibroCliente[]) => {
    if (!libri.length) return;
    setLavoro(true);
    try {
      applica(await api<SchedaCliente>(`/libri/clienti/${schedaId}/stato`, { method: "POST", body: { azione, libri: libri.map((l) => l.id) } }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLavoro(false);
    }
  };

  // Il cliente non vuole più un libro già ordinato: la copia passa al primo che aspetta lo stesso libro.
  // Il negozio ha chiesto una conferma in più (3 nov 2026): un clic per sbaglio non deve annullare niente.
  const annullaOrdine = async (l: LibroCliente) => {
    const ok = await confirm({
      title: `Annullare l'ordine di «${l.titolo}»?`,
      message: "Il libro torna «in lista» e la copia ordinata passa al primo cliente che aspetta lo stesso libro, altrimenti resta per il negozio.",
      confirmLabel: "Sì, annulla l'ordine",
      danger: true,
    });
    if (!ok) return;
    setLavoro(true);
    try {
      const esito = await api<{ passatoA: ClienteCopia | null; ordine: { numero: number } | null }>("/libri/ordini/annulla-libro", {
        method: "POST",
        body: { libroId: l.id },
      });
      toast.success(
        esito.passatoA
          ? `«${l.titolo}» annullato. La copia va a ${esito.passatoA.cognome} ${esito.passatoA.nome} (scheda n. ${esito.passatoA.numero}).`
          : `«${l.titolo}» annullato. La copia resta libera nell'ordine n. ${esito.ordine?.numero}: andrà al prossimo che lo prenota.`,
        { duration: 8000 }
      );
      caricata.reload();
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLavoro(false);
    }
  };

  // Il libro c'è già in negozio: diventa «Assegnato» senza aspettare l'ordine. Se era già ordinato, la copia
  // in ordine passa al primo che aspetta lo stesso libro.
  const daiDalNegozio = async (l: LibroCliente) => {
    setLavoro(true);
    try {
      const esito = await api<{ passatoA: ClienteCopia | null; ordine: { numero: number } | null }>("/libri/magazzino/dai", {
        method: "POST",
        body: { libroId: l.id },
      });
      const copia = esito.ordine
        ? esito.passatoA
          ? ` La copia in ordine va a ${esito.passatoA.cognome} ${esito.passatoA.nome} (scheda n. ${esito.passatoA.numero}).`
          : ` La copia resta libera nell'ordine n. ${esito.ordine.numero}.`
        : "";
      toast.success(`«${l.titolo}» dato dal negozio.${copia}`, { duration: copia ? 8000 : 4000 });
      caricata.reload();
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
      caricata.reload();
    } finally {
      setLavoro(false);
    }
  };

  // La copia (nuova dal Magazzino, oppure usata) torna in negozio e il libro torna «Prenotato»
  const rimettiInNegozio = async (l: LibroCliente) => {
    setLavoro(true);
    try {
      await api(l.copiaUsata ? "/libri/usati/rimetti" : "/libri/magazzino/rimetti", { method: "POST", body: { libroId: l.id } });
      toast.success(`«${l.titolo}» rimesso in negozio: per il cliente torna «Prenotato».`);
      caricata.reload();
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLavoro(false);
    }
  };

  // Il cliente lo vuole usato (o torna al nuovo): chi aspetta l'usato si ordina nuovo dopo i giorni di attesa
  const cambiaUsato = async (l: LibroCliente) => {
    setLavoro(true);
    try {
      applica(await api<SchedaCliente>(`/libri/clienti/${schedaId}/libri/${l.id}/usato`, { method: "PATCH", body: { usato: !l.usato } }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLavoro(false);
    }
  };

  // C'è una copia usata dello stesso libro in negozio: gliela si dà subito (la più vecchia)
  const daiUsato = async (l: LibroCliente) => {
    setLavoro(true);
    try {
      await api("/libri/usati/dai", { method: "POST", body: { libroId: l.id } });
      toast.success(`«${l.titolo}»: data una copia usata.`);
      caricata.reload();
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
      caricata.reload();
    } finally {
      setLavoro(false);
    }
  };

  const salvaAcconto = async () => {
    if (!scheda) return;
    const valore = acconto.trim() || "0";
    if (Number(valore.replace(",", ".")) === Number(scheda.acconto)) return;
    try {
      applica(await api<SchedaCliente>(`/libri/clienti/${schedaId}`, { method: "PATCH", body: { acconto: valore } }));
      toast.success("Acconto salvato.");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  // Appunti liberi sul cliente (in GS_MAG si usava la casella del codice fiscale): non vanno in stampa
  const salvaAppunti = async () => {
    if (!scheda || appunti.trim() === scheda.note) return;
    try {
      applica(await api<SchedaCliente>(`/libri/clienti/${schedaId}`, { method: "PATCH", body: { note: appunti } }));
      toast.success("Appunti salvati.");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const importa = async () => {
    setLavoro(true);
    try {
      const s = await api<SchedaCliente>(`/libri/clienti/${schedaId}/importa`, { method: "POST" });
      toast.success(
        s.importazione?.libriAggiunti
          ? `${pluralize(s.importazione.libriAggiunti, "libro aggiunto", "libri aggiunti")} dalla classe.`
          : "Tutti i libri della classe erano già nella scheda."
      );
      applica(s);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLavoro(false);
    }
  };

  // Come nelle classi: niente conferma, la riga sparisce e si elimina se non si preme «Annulla»
  const eliminaLibro = (l: LibroCliente) => {
    const mostra = () =>
      setNascosti((s) => {
        const n = new Set(s);
        n.delete(l.id);
        return n;
      });
    setNascosti((s) => new Set(s).add(l.id));
    let deciso = false;
    const elimina = async () => {
      if (deciso) return;
      deciso = true;
      try {
        await api(`/libri/clienti/${schedaId}/libri/${l.id}`, { method: "DELETE" });
        caricata.reload();
        onChanged();
      } catch (e) {
        mostra();
        toast.error(errorMessage(e));
      }
    };
    toast(`«${l.titolo}» tolto dalla scheda.`, {
      duration: 5000,
      action: {
        label: "Annulla",
        onClick: () => {
          if (deciso) return;
          deciso = true;
          mostra();
        },
      },
      onAutoClose: elimina,
      onDismiss: elimina,
    });
  };

  const eliminaScheda = async () => {
    if (!scheda) return;
    const ok = await confirm({
      title: `Eliminare la scheda n. ${scheda.numero}?`,
      message: `${scheda.cognome} ${scheda.nome}, con tutti i suoi libri. Non si può annullare.`,
      confirmLabel: "Elimina scheda",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/libri/clienti/${schedaId}`, { method: "DELETE" });
      toast.success(`Scheda n. ${scheda.numero} eliminata.`);
      onDeleted();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  if (caricata.error) return <Callout tone="danger">{caricata.error}</Callout>;
  if (!scheda) return <Skeleton className="h-96" />;

  const libri = scheda.libri.filter((l) => !nascosti.has(l.id));
  const inLista = libri.filter((l) => l.stato === "IN_LISTA");
  const assegnati = libri.filter((l) => l.stato === "ASSEGNATO");
  const t = scheda.totali;

  return (
    <>
      <div className="space-y-4 print:hidden">
        <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-[15px] font-semibold text-brand-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Tutte le schede
        </button>

        <section className="card overflow-hidden">
          <header className="flex flex-col gap-4 border-b border-paper-line p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-muted">
                Scheda n. {scheda.numero} · {scheda.anno} · <span className="font-mono">{scheda.barcode}</span>
              </p>
              <h2 className="text-2xl font-extrabold">
                {scheda.cognome} {scheda.nome}
              </h2>
              <p className="text-[15px] text-ink-soft">
                {scheda.scuola.nome} · classe <strong>{scheda.classe}</strong>
                {scheda.corso ? ` · ${scheda.corso}` : ""}
                {scheda.telefono ? ` · tel. ${scheda.telefono}` : ""}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">Creata il {formatDateTime(scheda.data)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setStampa("scheda")}>
                <Printer className="h-4 w-4" /> Stampa scheda
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setStampa("lista")}>
                <Printer className="h-4 w-4" /> Lista intera
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModifica(true)} aria-label="Modifica dati">
                <Pencil className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="outline" onClick={eliminaScheda} aria-label="Elimina scheda">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </header>

          <label className="flex items-start gap-3 border-b border-paper-line px-4 py-3 sm:px-5">
            <StickyNote className="mt-2 h-5 w-5 shrink-0 text-ink-muted" />
            <textarea
              value={appunti}
              onChange={(e) => setAppunti(e.target.value)}
              onBlur={salvaAppunti}
              rows={appunti.includes("\n") ? 3 : 1}
              maxLength={1000}
              placeholder="Appunti su questo cliente (non vanno in stampa)"
              aria-label="Appunti sul cliente"
              className="w-full resize-y rounded-lg border border-transparent bg-paper/60 px-3 py-2 text-[15px] hover:border-paper-line focus:border-brand-500 focus:bg-white focus:outline-none"
            />
          </label>

          <div className="grid gap-px bg-paper-line sm:grid-cols-4">
            <Cifra label="Lista della classe" valore={formatPrice(t.lista)} nota={pluralize(libri.length, "libro", "libri")} />
            <Cifra label="Prenotati" valore={formatPrice(t.prenotati)} nota={pluralize(libri.length - inLista.length, "libro", "libri")} />
            <label className="block bg-white px-5 py-4">
              <span className="block text-sm font-semibold text-ink-muted">Acconto</span>
              <span className="mt-1 flex items-center gap-2">
                <HandCoins className="h-5 w-5 text-ink-muted" />
                <input
                  value={acconto}
                  onChange={(e) => setAcconto(e.target.value)}
                  onBlur={salvaAcconto}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label="Acconto in euro"
                  className="w-full rounded-lg border border-paper-line px-2 py-1 text-xl font-extrabold tabular-nums focus:border-brand-500 focus:outline-none"
                />
                <span className="text-lg font-bold">€</span>
              </span>
            </label>
            <Cifra label="Da pagare" valore={formatPrice(t.daPagare)} forte />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-paper-line p-4 sm:px-5">
            <Button size="sm" onClick={() => cambiaStato("prenota", inLista)} disabled={lavoro || !inLista.length}>
              Prenota tutti ({inLista.length})
            </Button>
            <Button size="sm" variant="secondary" onClick={() => cambiaStato("ritira", assegnati)} disabled={lavoro || !assegnati.length}>
              Ritira gli assegnati ({assegnati.length})
            </Button>
            <span className="flex-1" />
            <Button size="sm" variant="outline" onClick={() => setLibroAperto(null)}>
              <Plus className="h-4 w-4" /> Aggiungi libro
            </Button>
            <Button size="sm" variant="outline" onClick={importa} disabled={lavoro}>
              <Download className="h-4 w-4" /> Importa dalla classe
            </Button>
          </div>

          {libri.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-7 w-7" />}
              title="Nessun libro"
              text="«Importa dalla classe» porta i libri adottati, oppure aggiungili a mano."
            />
          ) : (
            <div className="overflow-x-auto border-t border-paper-line">
              <Legenda libri={libri} />
              <table className="w-full min-w-[1100px] text-left text-base">
                <thead className="border-b border-paper-line bg-paper/60 text-sm font-bold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th scope="col" className="w-[110px] border-l-4 border-l-transparent py-3 pl-4 pr-2">Prenota</th>
                    <th scope="col" className="px-2 py-3">Materia</th>
                    <th scope="col" className="px-2 py-3">Titolo e autori</th>
                    <th scope="col" className="px-2 py-3">Editore</th>
                    <th scope="col" className="px-2 py-3">Vol.</th>
                    <th scope="col" className="px-2 py-3">Codice</th>
                    <th scope="col" className="px-2 py-3 text-right">Prezzo</th>
                    <th scope="col" className="px-2 py-3">Nuovo o usato</th>
                    <th scope="col" className="px-2 py-3">Stato</th>
                    <th scope="col" className="py-3 pl-2 pr-5" aria-label="Azioni" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-paper-line">
                  {libri.map((l) => {
                    const preso = l.stato !== "IN_LISTA";
                    return (
                      <tr key={l.id} className={cn("align-top", STATI[l.stato].riga, !preso && "text-ink-muted")}>
                        <td className={cn("border-l-4 py-3 pl-4 pr-2", STATI[l.stato].striscia)}>
                          <input
                            type="checkbox"
                            checked={preso}
                            disabled={lavoro || !modificabile(l)}
                            onChange={() => cambiaStato(preso ? "togli" : "prenota", [l])}
                            aria-label={preso ? `Togli la prenotazione di ${l.titolo}` : `Prenota ${l.titolo}`}
                            className="h-6 w-6 cursor-pointer accent-brand-600 disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="w-[170px] px-2 py-3 text-sm font-semibold">{l.materia}</td>
                        <td className="px-2 py-3">
                          <button
                            type="button"
                            onClick={() => modificabile(l) && setLibroAperto(l)}
                            className={cn("text-left", modificabile(l) && "hover:underline")}
                            disabled={!modificabile(l)}
                          >
                            <span className={cn("block font-semibold leading-snug", preso && "text-ink")}>{l.titolo}</span>
                            <span className="block text-sm text-ink-muted">
                              {l.autori}
                              {l.nuovaAdozione ? " · New" : ""}
                            </span>
                          </button>
                        </td>
                        <td className="w-[150px] px-2 py-3 text-sm">{l.editore}</td>
                        <td className="px-2 py-3 text-lg font-bold">{l.volume}</td>
                        <td className="whitespace-nowrap px-2 py-3 font-mono text-sm">{l.isbn}</td>
                        <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">
                          {formatPrice(prezzoCliente(l))}
                          {l.prezzoUsato !== null && <span className="block text-xs text-ink-muted line-through">{formatPrice(l.prezzo)}</span>}
                        </td>
                        <td className="px-2 py-3">
                          <NuovoUsato
                            libro={l}
                            giorni={scheda.giorniAttesaUsato}
                            lavoro={lavoro}
                            onCambia={() => cambiaUsato(l)}
                            onAttesa={() => setAttesaPer(l)}
                          />
                        </td>
                        <td className="whitespace-nowrap px-2 py-3">
                          <span className={cn("rounded-full px-3 py-1 text-sm font-bold", STATI[l.stato].classe)}>{STATI[l.stato].label}</span>
                          {l.dalNegozioAt && l.stato !== "IN_LISTA" && <span className="mt-1 block text-xs text-ink-muted">dal negozio</span>}
                          {daDare(l) && <span className="mt-1 block text-xs font-bold text-leaf-ink">{l.inNegozio} in negozio</span>}
                          {daDareUsato(l) && <span className="mt-1 block text-xs font-bold text-leaf-ink">{l.usatiInNegozio} usati in negozio</span>}
                        </td>
                        <td className="whitespace-nowrap py-2 pl-2 pr-5 text-right">
                          {daDareUsato(l) && (
                            <Button size="sm" variant="secondary" onClick={() => daiUsato(l)} disabled={lavoro}>
                              Dai usato
                            </Button>
                          )}
                          {daDare(l) && (
                            <Button size="sm" variant="secondary" onClick={() => daiDalNegozio(l)} disabled={lavoro}>
                              Dai dal negozio
                            </Button>
                          )}
                          {l.stato === "CONFERMATO" && (
                            <Button size="sm" variant="ghost" onClick={() => annullaOrdine(l)} disabled={lavoro}>
                              Annulla ordine
                            </Button>
                          )}
                          {l.stato === "ASSEGNATO" && (
                            <button
                              type="button"
                              onClick={() =>
                                stampaEtichette([etichettaCliente(l.id, l.isbn, scheda)])
                              }
                              className="mr-1 rounded-full p-2 align-middle text-ink-muted transition hover:bg-paper-warm hover:text-ink"
                              aria-label={`Stampa l'etichetta di ${l.titolo}`}
                              title="Stampa l'etichetta da attaccare al libro"
                            >
                              <Tag className="h-4 w-4" />
                            </button>
                          )}
                          {l.stato === "ASSEGNATO" && (l.dalNegozioAt || l.copiaUsata) && (
                            <Button size="sm" variant="ghost" onClick={() => rimettiInNegozio(l)} disabled={lavoro}>
                              Rimetti in negozio
                            </Button>
                          )}
                          {l.stato === "ASSEGNATO" && (
                            <Button size="sm" onClick={() => cambiaStato("ritira", [l])} disabled={lavoro}>
                              Ritira
                            </Button>
                          )}
                          {l.stato === "RITIRATO" && !l.copiaUsata?.pagataAt && (
                            <Button size="sm" variant="ghost" onClick={() => cambiaStato("annullaRitiro", [l])} disabled={lavoro}>
                              Annulla ritiro
                            </Button>
                          )}
                          {modificabile(l) && (
                            <button
                              type="button"
                              onClick={() => eliminaLibro(l)}
                              className="rounded-full p-2 text-ink-muted transition hover:bg-magenta-soft hover:text-magenta-ink"
                              aria-label={`Togli ${l.titolo} dalla scheda`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {stampa && !etichette && <StampaScheda scheda={scheda} tipo={stampa} />}
      {etichette && <FogliEtichette etichette={etichette} misura={pref} />}

      <LibroModal
        open={libroAperto !== undefined}
        percorso={`/libri/clienti/${schedaId}/libri`}
        libro={libroAperto ?? null}
        onClose={() => setLibroAperto(undefined)}
        onSaved={() => {
          caricata.reload();
          onChanged();
        }}
      />
      <SchedaClienteModal open={modifica} anno={scheda.anno} scheda={scheda} onClose={() => setModifica(false)} onSaved={applica} />
      <AttesaUsatoModal
        libro={attesaPer}
        schedaId={schedaId}
        giorniNegozio={scheda.giorniAttesaUsato}
        onClose={() => setAttesaPer(null)}
        onSaved={applica}
      />
      {dialog}
    </>
  );
}

/**
 * Nuovo o usato, sempre visibile (il negozio non capiva come era stato prenotato): finché il libro non è ordinato si
 * sceglie con i due pulsanti e, se è usato, si vede (e si cambia) quanto aspetta; dopo resta scritto.
 */
function NuovoUsato({
  libro: l,
  giorni,
  lavoro,
  onCambia,
  onAttesa,
}: {
  libro: LibroCliente;
  /** Giorni di attesa del negozio */
  giorni: number;
  lavoro: boolean;
  onCambia: () => void;
  onAttesa: () => void;
}) {
  const tipo = tipoLibro(l);
  const bollino = (t: "nuovo" | "usato") =>
    t === "usato" ? "border-orange-ink bg-orange-ink text-white" : "border-sky-ink bg-sky-ink text-white";

  if (!modificabile(l) || l.nuovaAdozione) {
    return (
      <>
        <span
          className={cn(
            "inline-block rounded-full border px-3 py-1 text-sm font-extrabold uppercase",
            // Non ancora prenotato: solo il contorno, per non confondersi coi libri presi
            l.stato === "IN_LISTA" ? "border-sky-ink/40 text-sky-ink" : bollino(tipo)
          )}
          title={l.nuovaAdozione ? "Nuova adozione («New»): si trova solo nuovo" : undefined}
        >
          {tipo}
        </span>
        {l.copiaUsata && <span className="mt-1 block font-mono text-xs text-ink-muted">cod. {l.copiaUsata.codice}</span>}
      </>
    );
  }

  const attesaFinita = l.stato === "PRENOTATO" && !l.soloUsato && l.attesaUsatoFino !== null && new Date(l.attesaUsatoFino) <= new Date();
  const attesa = l.soloUsato
    ? "solo usato, mai nuovo"
    : attesaFinita
      ? "usato non trovato: va ordinato nuovo"
      : l.attesaUsatoFino
        ? `aspetta fino al ${formatDate(l.attesaUsatoFino)}`
        : `aspetta ${giorni === 1 ? "1 giorno" : `${giorni} giorni`} dalla prenotazione`;
  return (
    <>
      <span role="radiogroup" aria-label={`Nuovo o usato: ${l.titolo}`} className="inline-flex overflow-hidden rounded-full border border-paper-line bg-white">
        {(["nuovo", "usato"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tipo === t}
            disabled={lavoro}
            onClick={() => tipo !== t && onCambia()}
            className={cn(
              "px-3 py-1 text-sm font-extrabold uppercase transition disabled:opacity-60",
              tipo === t ? bollino(t) : "text-ink-muted hover:bg-paper-warm"
            )}
          >
            {t}
          </button>
        ))}
      </span>
      {l.usato && (
        <button
          type="button"
          onClick={onAttesa}
          disabled={lavoro}
          className={cn("mt-1 flex items-center gap-1 text-left text-xs font-semibold hover:underline", attesaFinita ? "text-magenta-ink" : "text-orange-ink")}
          title="Cambia quanto aspetta l'usato"
        >
          <Clock className="h-3.5 w-3.5 shrink-0" />
          {attesa}
          {l.attesaScelta && !l.soloUsato && !attesaFinita ? " (scelto)" : ""}
        </button>
      )}
    </>
  );
}

/** Che cosa vogliono dire i colori delle righe: solo gli stati presenti nella scheda. */
function Legenda({ libri }: { libri: LibroCliente[] }) {
  const presenti = (Object.keys(STATI) as StatoLibro[]).filter((s) => libri.some((l) => l.stato === s));
  if (presenti.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-paper-line px-5 py-2 text-sm text-ink-muted">
      Colori:
      {presenti.map((s) => (
        <span key={s} className={cn("rounded-full px-2.5 py-0.5 font-bold", STATI[s].classe)}>
          {STATI[s].label} {libri.filter((l) => l.stato === s).length}
        </span>
      ))}
    </div>
  );
}

function Cifra({ label, valore, nota, forte }: { label: string; valore: string; nota?: string; forte?: boolean }) {
  return (
    <div className={cn("bg-white px-5 py-4", forte && "bg-brand-50")}>
      <span className="block text-sm font-semibold text-ink-muted">{label}</span>
      <span className={cn("mt-1 block text-xl font-extrabold tabular-nums", forte && "text-2xl text-brand-800")}>{valore}</span>
      {nota && <span className="block text-sm text-ink-muted">{nota}</span>}
    </div>
  );
}
