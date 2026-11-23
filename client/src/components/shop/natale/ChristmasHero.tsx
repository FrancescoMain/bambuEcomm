import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ChristmasTree, Gift } from "./art";
import { ChristmasSnow } from "./ChristmasSnow";

/** Banner natalizio in cima alla home: neve, albero acceso e lo sconto più alto della categoria */
export function ChristmasHero({
  titolo,
  sottotitolo,
  href,
  sconto = null,
}: {
  titolo: string;
  sottotitolo: string;
  href: string | null;
  /** Sconto più alto in corso sui prodotti della categoria (in %), se c'è */
  sconto?: number | null;
}) {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#0d3b2a] via-[#145c3f] to-[#0a2c20] text-white">
      {/* neve lontana, ferma */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 opacity-50"
        style={{
          backgroundImage:
            "radial-gradient(2px 2px at 9% 18%, #fff 50%, transparent 51%), radial-gradient(1.5px 1.5px at 24% 62%, #fff 50%, transparent 51%), radial-gradient(2px 2px at 41% 30%, #fff 50%, transparent 51%), radial-gradient(1.5px 1.5px at 58% 12%, #fff 50%, transparent 51%), radial-gradient(2px 2px at 71% 48%, #fff 50%, transparent 51%), radial-gradient(1.5px 1.5px at 86% 22%, #fff 50%, transparent 51%), radial-gradient(2px 2px at 94% 66%, #fff 50%, transparent 51%)",
        }}
      />
      <ChristmasSnow className="absolute -z-10" tone="text-white/80" />
      {/* cumulo di neve su cui poggiano albero e pacchi */}
      <svg
        aria-hidden
        viewBox="0 0 100 20"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 -z-10 h-10 w-full text-white/90 sm:h-14"
      >
        <path d="M0 12q8-7 18-3t20 1 22-4 20 3 20-2V20H0z" fill="currentColor" />
      </svg>

      <div className="grid items-center gap-6 p-7 sm:p-10 md:grid-cols-[minmax(0,1fr)_auto] lg:p-14">
        <div className="max-w-xl">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex w-fit items-center rounded-full bg-[#d62839] px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
              Speciale Natale
            </span>
            {sconto ? (
              <span className="inline-flex w-fit items-center rounded-full bg-[#f6c445] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#0d3b2a]">
                Sconti fino al -{sconto}%
              </span>
            ) : null}
          </div>
          <h2 className="mt-4 text-balance text-4xl font-extrabold leading-[1.05] text-white sm:text-5xl lg:text-6xl">
            {titolo}
          </h2>
          {sottotitolo && <p className="mt-3 max-w-md text-lg text-white/80">{sottotitolo}</p>}
          {href && (
            <Link
              href={href}
              className="group mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-[#d62839] px-6 py-3.5 text-[15px] font-bold text-white shadow-lg shadow-black/20 transition hover:bg-[#e8394a]"
            >
              Scopri i regali
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
        <div className="flex items-end justify-center gap-1 md:justify-end" aria-hidden>
          <Gift className="h-14 w-14 sm:h-20 sm:w-20 lg:h-24 lg:w-24" />
          <ChristmasTree className="h-32 w-28 sm:h-48 sm:w-40 lg:h-60 lg:w-48" />
          <Gift className="h-11 w-11 sm:h-16 sm:w-16 lg:h-20 lg:w-20" box="#f6c445" ribbon="#d62839" />
        </div>
      </div>
    </section>
  );
}
