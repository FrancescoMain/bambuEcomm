"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Drawer";
import { Button } from "@/components/ui/Button";
import { errorMessage } from "@/lib/api/client";
import { api } from "@/lib/api/scuole";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { LibroCliente, SchedaCliente } from "../types";

type Scelta = "negozio" | "giorni" | "solo";
const GIORNO = 24 * 60 * 60 * 1000;

/**
 * Quanto aspetta l'usato questo libro (richiesta del negozio, 23 nov 2026): i giorni del negozio, giorni scelti al
 * momento per questo cliente, oppure «solo usato» per chi non vuole il nuovo. Finita l'attesa va in «Da ordinare».
 */
export function AttesaUsatoModal({
  libro,
  schedaId,
  giorniNegozio,
  onClose,
  onSaved,
}: {
  libro: LibroCliente | null;
  schedaId: number;
  giorniNegozio: number;
  onClose: () => void;
  onSaved: (s: SchedaCliente) => void;
}) {
  const [scelta, setScelta] = useState<Scelta>("negozio");
  const [giorni, setGiorni] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!libro) return;
    setScelta(libro.soloUsato ? "solo" : libro.attesaScelta ? "giorni" : "negozio");
    // Giorni che mancano alla data già scelta (o quelli del negozio, da cui partire)
    const restanti = libro.attesaScelta && libro.attesaUsatoFino ? Math.max(0, Math.ceil((new Date(libro.attesaUsatoFino).getTime() - Date.now()) / GIORNO)) : giorniNegozio;
    setGiorni(String(restanti));
  }, [libro, giorniNegozio]);

  const n = /^\d{1,3}$/.test(giorni.trim()) ? Number(giorni.trim()) : null;
  const valido = scelta !== "giorni" || (n !== null && n <= 365);

  const salva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!libro || !valido) return;
    setSalvando(true);
    try {
      const body = scelta === "solo" ? { soloUsato: true } : { soloUsato: false, giorni: scelta === "giorni" ? n : null };
      onSaved(await api<SchedaCliente>(`/libri/clienti/${schedaId}/libri/${libro.id}/attesa`, { method: "PATCH", body }));
      toast.success(
        scelta === "solo"
          ? `«${libro.titolo}»: solo usato, non si ordina nuovo.`
          : scelta === "giorni" && n === 0
            ? `«${libro.titolo}»: niente attesa, va subito in «Da ordinare» come nuovo.`
            : `«${libro.titolo}»: attesa dell'usato aggiornata.`
      );
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal open={!!libro} onClose={onClose} title="Quanto aspetta l'usato?">
      {libro && (
        <form onSubmit={salva} className="space-y-4">
          <p className="text-[15px] text-ink-soft">
            <strong className="text-ink">{libro.titolo}</strong>
            {libro.volume ? ` · vol. ${libro.volume}` : ""}
          </p>
          <Opzione
            attiva={scelta === "negozio"}
            onScegli={() => setScelta("negozio")}
            titolo={`Giorni del negozio (${giorniNegozio})`}
            testo={`Aspetta ${giorniNegozio === 1 ? "1 giorno" : `${giorniNegozio} giorni`} dalla prenotazione, poi si ordina nuovo.`}
          />
          <Opzione
            attiva={scelta === "giorni"}
            onScegli={() => setScelta("giorni")}
            titolo="Giorni scelti per questo cliente"
            testo={
              n === null
                ? "Scrivi quanti giorni aspetta ancora, da oggi."
                : n === 0
                  ? "Niente attesa: va subito in «Da ordinare» come nuovo."
                  : `Aspetta fino al ${formatDate(new Date(Date.now() + n * GIORNO).toISOString())}, poi si ordina nuovo.`
            }
          >
            <span className="mt-2 flex items-center gap-2">
              <input
                value={giorni}
                onChange={(e) => {
                  setGiorni(e.target.value.replace(/\D/g, "").slice(0, 3));
                  setScelta("giorni");
                }}
                inputMode="numeric"
                aria-label="Giorni di attesa da oggi"
                className="w-20 rounded-xl border border-paper-line bg-white px-3 py-2 text-center text-lg font-bold tabular-nums focus:border-brand-500 focus:outline-none"
              />
              <span className="font-semibold">giorni da oggi</span>
            </span>
          </Opzione>
          <Opzione
            attiva={scelta === "solo"}
            onScegli={() => setScelta("solo")}
            titolo="Solo usato"
            testo="Non si ordina mai nuovo: aspetta finché arriva una copia usata."
          />
          <div className="flex flex-col-reverse gap-2 border-t border-paper-line pt-4 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={salvando}>
              Annulla
            </Button>
            <Button type="submit" loading={salvando} disabled={!valido}>
              Salva
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function Opzione({
  attiva,
  onScegli,
  titolo,
  testo,
  children,
}: {
  attiva: boolean;
  onScegli: () => void;
  titolo: string;
  testo: string;
  children?: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-2xl border-2 p-4 transition",
        attiva ? "border-brand-500 bg-brand-50" : "border-paper-line hover:border-brand-200"
      )}
    >
      <input type="radio" checked={attiva} onChange={onScegli} className="mt-1 h-5 w-5 shrink-0 accent-brand-600" />
      <span className="min-w-0">
        <span className="block font-bold">{titolo}</span>
        <span className="block text-sm text-ink-soft">{testo}</span>
        {children}
      </span>
    </label>
  );
}
