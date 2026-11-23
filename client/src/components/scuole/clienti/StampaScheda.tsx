import { formatDate, formatPrice } from "@/lib/format";
import { prezzoCliente, STATI, tipoLibro, type LibroCliente, type SchedaCliente } from "../types";

/** «scheda» = solo i libri prenotati (come Mike_Cliente.rpt); «lista» = tutti i libri della classe, divisi in due. */
export type TipoStampa = "scheda" | "lista";

const TITOLI: Record<TipoStampa, string> = {
  scheda: "Prenotazione libri scolastici",
  lista: "Lista completa dei libri della classe",
};

/**
 * Foglio A4 per la stampa del browser: visibile solo in stampa. Il layout di Mike_Cliente.rpt non lo
 * conosciamo ancora (aspettiamo una stampa d'esempio dal negozio), quindi è una versione semplice.
 * Nella lista intera i prenotati e quelli non prenotati stanno in due tabelle separate (richiesta del 23 nov 2026).
 */
export function StampaScheda({ scheda, tipo }: { scheda: SchedaCliente; tipo: TipoStampa }) {
  const prenotati = scheda.libri.filter((l) => l.stato !== "IN_LISTA");
  const nonPrenotati = scheda.libri.filter((l) => l.stato === "IN_LISTA");
  const t = scheda.totali;
  return (
    <div className="hidden text-[11pt] leading-snug text-black print:block">
      <style>{"@page { size: A4; margin: 14mm; }"}</style>
      <header className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <p className="text-[16pt] font-extrabold">Cartoleria Bambù</p>
          <p>{TITOLI[tipo]}</p>
        </div>
        <div className="text-right">
          <p className="text-[14pt] font-extrabold">
            Scheda n. {scheda.numero} / {scheda.anno}
          </p>
          <p className="font-mono">{scheda.barcode}</p>
          <p>{formatDate(scheda.data)}</p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-x-8 py-3">
        <p>
          Alunno: <strong>{scheda.cognome} {scheda.nome}</strong>
        </p>
        <p>Telefono: {scheda.telefono || "—"}</p>
        <p>
          Scuola: <strong>{scheda.scuola.nome}</strong>
        </p>
        <p>
          Classe: <strong>{scheda.classe}</strong>
          {scheda.corso ? ` · ${scheda.corso}` : ""}
        </p>
      </section>

      {tipo === "scheda" ? (
        <TabellaLibri libri={prenotati} conStato />
      ) : (
        <>
          <Sezione titolo="Libri prenotati" libri={prenotati} vuota="Nessun libro prenotato." conStato />
          <Sezione titolo="Libri non prenotati" libri={nonPrenotati} vuota="Tutti i libri della lista sono prenotati." tratteggiata />
        </>
      )}

      <section className="ml-auto mt-4 w-[70mm] space-y-1 text-[11pt]">
        {tipo === "lista" && <Riga label="Totale lista" valore={formatPrice(t.lista)} />}
        <Riga label="Totale prenotati" valore={formatPrice(t.prenotati)} />
        <Riga label="Acconto" valore={formatPrice(t.acconto)} />
        <div className="border-t border-black pt-1">
          <Riga label="Da pagare" valore={formatPrice(t.daPagare)} forte />
        </div>
      </section>
    </div>
  );
}

/** Un gruppo della lista intera, col titolo ben visibile e il numero di libri. */
function Sezione({
  titolo,
  libri,
  vuota,
  conStato,
  tratteggiata,
}: {
  titolo: string;
  libri: LibroCliente[];
  vuota: string;
  conStato?: boolean;
  tratteggiata?: boolean;
}) {
  return (
    <section className="mt-3 break-inside-auto">
      <h2 className={`mb-1 border-2 px-2 py-1 text-[12pt] font-extrabold uppercase ${tratteggiata ? "border-dashed border-black" : "border-black bg-black text-white"}`}>
        {titolo} ({libri.length})
      </h2>
      {libri.length ? <TabellaLibri libri={libri} conStato={conStato} /> : <p className="py-1 italic">{vuota}</p>}
    </section>
  );
}

/** Colonne fisse: le due tabelle della lista intera restano allineate */
const COLONNE = ["4%", "14%", "31%", "12%", "4%", "12%", "6%", "7%", "10%"];

function TabellaLibri({ libri, conStato }: { libri: LibroCliente[]; conStato?: boolean }) {
  return (
    <table className="w-full table-fixed border-collapse text-[10pt]">
      <colgroup>
        {COLONNE.map((w, i) => (
          <col key={i} style={{ width: w }} />
        ))}
      </colgroup>
      <thead>
        <tr className="border-y border-black text-left">
          <th className="py-1 pr-2">Nr</th>
          <th className="py-1 pr-2">Materia</th>
          <th className="py-1 pr-2">Titolo e autori</th>
          <th className="py-1 pr-2">Editore</th>
          <th className="py-1 pr-2">Vol.</th>
          <th className="py-1 pr-2">Codice</th>
          <th className="py-1 pr-2">N/U</th>
          <th className="py-1 pr-2 text-right">Prezzo</th>
          <th className="py-1">{conStato ? "Stato" : ""}</th>
        </tr>
      </thead>
      <tbody>
        {libri.map((l, i) => (
          <tr key={l.id} className="break-inside-avoid border-b border-neutral-300 align-top">
            <td className="py-1 pr-2">{i + 1}</td>
            <td className="py-1 pr-2">{l.materia}</td>
            <td className="py-1 pr-2">
              <strong>{l.titolo}</strong>
              <br />
              {l.autori}
            </td>
            <td className="py-1 pr-2">{l.editore}</td>
            <td className="py-1 pr-2 font-bold">{l.volume}</td>
            <td className="py-1 pr-2 font-mono">{l.isbn}</td>
            <td className="py-1 pr-2 font-bold uppercase">{tipoLibro(l)}</td>
            <td className="whitespace-nowrap py-1 pr-2 text-right">{formatPrice(prezzoCliente(l))}</td>
            <td className="py-1">{conStato ? STATI[l.stato].label : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Riga({ label, valore, forte }: { label: string; valore: string; forte?: boolean }) {
  return (
    <p className={`flex justify-between ${forte ? "text-[13pt] font-extrabold" : ""}`}>
      <span>{label}</span>
      <span>{valore}</span>
    </p>
  );
}
