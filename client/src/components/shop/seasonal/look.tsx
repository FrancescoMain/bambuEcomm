import type { SeasonalTheme } from "@/lib/types";
import { HalloweenHero } from "../halloween/HalloweenHero";
import { Pumpkin } from "../halloween/art";
import { ChristmasHero } from "../natale/ChristmasHero";
import { SantaHat, Star } from "../natale/art";

/** Colori e simboli di ogni tema per barra in alto, menu e logo */
export const SEASON_LOOK: Record<
  SeasonalTheme,
  {
    topBar: string;
    /** Sfondo, testo e hover della categoria in evidenza nei menu */
    pill: string;
    MenuIcon: React.ComponentType<{ className?: string }>;
    menuIconClass: string;
    /** Decorazione appoggiata sul logo */
    LogoBadge: React.ComponentType<{ className?: string }>;
    logoBadgeClass: string;
  }
> = {
  halloween: {
    topBar: "bg-gradient-to-r from-[#1b0f2e] via-[#3b1760] to-[#1b0f2e]",
    pill: "bg-[#1b0f2e] text-orange hover:bg-[#2c1248]",
    MenuIcon: Pumpkin,
    menuIconClass: "h-6 w-6",
    LogoBadge: Pumpkin,
    logoBadgeClass: "absolute -bottom-1 -right-3 h-6 w-6 -rotate-12 sm:h-7 sm:w-7",
  },
  natale: {
    topBar: "bg-gradient-to-r from-[#8e1b2a] via-[#c22a3a] to-[#8e1b2a]",
    pill: "bg-[#0d3b2a] text-white hover:bg-[#145c3f]",
    MenuIcon: Star,
    menuIconClass: "h-5 w-5",
    LogoBadge: SantaHat,
    // Dentro l'header (sopra c'è la barra rossa): appoggiato sulla B, h-6 sotto lg e h-7 da lg
    logoBadgeClass: "absolute -left-1 -top-4 h-6 w-7 -rotate-12 sm:-top-3 lg:-left-1.5 lg:-top-4 lg:h-7 lg:w-8",
  },
};

/** Banner del tema in cima alla home (e nell'anteprima del pannello) */
export function SeasonalHero({
  tema,
  ...props
}: {
  tema: SeasonalTheme;
  titolo: string;
  sottotitolo: string;
  href: string | null;
  sconto?: number | null;
}) {
  return tema === "natale" ? <ChristmasHero {...props} /> : <HalloweenHero {...props} />;
}
