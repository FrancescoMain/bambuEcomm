import { formatDate, formatPrice } from "@/lib/format";
import type { CopiaUsata, Venditore } from "../types";

const arrotonda = (n: number) => Math.round(n * 100) / 100;

/** Come la vede chi ha portato il libro: ancora da vendere, venduto (gli spetta la sua parte) oppure già pagato. */
const statoPerVenditore = (c: CopiaUsata) =>
  c.stato === "PAGATA" ? `Pagato il ${formatDate(c.pagataAt!)}` : c.stato === "VENDUTA" ? "Venduto, da pagare" : "Da vendere";

/**
 * Riepilogo A4 da dare a chi porta i libri usati in conto vendita (richiesta del negozio, 23 nov 2026): cosa ha
 * portato e quanto gli spetta per ogni libro. Il prezzo a cui il negozio rivende la copia non c'è (scelta di Francesco).
 */
export function StampaRiepilogoVenditore({ venditore: v }: { venditore: Venditore }) {
  const daVendere = v.copie.filter((c) => c.stato === "IN_NEGOZIO" || c.stato === "ASSEGNATA");
  const valoreDaVendere = arrotonda(daVendere.reduce((t, c) => t + Number(c.prezzoAcquisto), 0));
  return (
    <div className="hidden text-[11pt] leading-snug text-black print:block">
      <style>{"@page { size: A4; margin: 14mm; }"}</style>
      <header className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <p className="text-[16pt] font-extrabold">Cartoleria Bambù</p>
          <p>Libri usati in conto vendita · riepilogo</p>
        </div>
        <p className="text-right">{formatDate(new Date().toISOString())}</p>
      </header>

      <section className="grid grid-cols-2 gap-x-8 py-3">
        <p>
          Venditore: <strong>{v.cognome} {v.nome}</strong>
        </p>
        <p>Telefono: {v.telefono || "—"}</p>
      </section>

      <table className="w-full border-collapse text-[10pt]">
        <thead>
          <tr className="border-y border-black text-left">
            <th className="py-1 pr-2">Nr</th>
            <th className="py-1 pr-2">Nostro codice</th>
            <th className="py-1 pr-2">Libro</th>
            <th className="py-1 pr-2">Codice libro</th>
            <th className="py-1 pr-2">Portato il</th>
            <th className="py-1 pr-2">Stato</th>
            <th className="py-1 text-right">A te</th>
          </tr>
        </thead>
        <tbody>
          {v.copie.map((c, i) => (
            <tr key={c.id} className="break-inside-avoid border-b border-neutral-300 align-top">
              <td className="py-1 pr-2">{i + 1}</td>
              <td className="py-1 pr-2 font-mono font-bold">{c.codice}</td>
              <td className="py-1 pr-2">
                <strong>{c.titolo}</strong>
                <br />
                {c.editore}
                {c.volume ? ` · vol. ${c.volume}` : ""}
              </td>
              <td className="py-1 pr-2 font-mono">{c.isbn}</td>
              <td className="whitespace-nowrap py-1 pr-2">{formatDate(c.createdAt)}</td>
              <td className="py-1 pr-2">{statoPerVenditore(c)}</td>
              <td className="whitespace-nowrap py-1 text-right font-bold">{formatPrice(c.prezzoAcquisto)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="ml-auto mt-4 w-[95mm] space-y-1 text-[11pt]">
        <Riga label="Libri portati" valore={String(v.copie.length)} />
        <Riga label={`Ancora da vendere (${daVendere.length}), la tua parte`} valore={formatPrice(valoreDaVendere)} />
        <Riga label="Già pagato" valore={formatPrice(v.conti.pagato)} />
        <div className="border-t border-black pt-1">
          <Riga label="Venduti, da pagarti" valore={formatPrice(v.conti.daPagare)} forte />
        </div>
      </section>

      <p className="mt-6 text-[10pt]">La tua parte di ogni libro ti viene pagata quando il libro è venduto.</p>
    </div>
  );
}

function Riga({ label, valore, forte }: { label: string; valore: string; forte?: boolean }) {
  return (
    <p className={`flex justify-between gap-4 ${forte ? "text-[13pt] font-extrabold" : ""}`}>
      <span>{label}</span>
      <span>{valore}</span>
    </p>
  );
}
