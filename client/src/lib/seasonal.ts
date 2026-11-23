import type { CategoryNode, SeasonalTheme, StoreSettings } from "./types";

/** Tema in corso e la sua categoria (se scelta nel pannello ed esistente) */
export type ActiveSeason = { tema: SeasonalTheme; category: CategoryNode | null };

/** Data di oggi a Roma nel formato AAAA-MM-GG (il periodo segue il calendario del negozio) */
export const romeToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** Tema stagionale da applicare adesso, oppure null (interruttore spento o fuori dal periodo) */
export const activeSeasonalTheme = (
  t: StoreSettings["temaStagionale"] | undefined,
  now = new Date()
): SeasonalTheme | null => {
  if (!t?.attivo) return null;
  const today = romeToday(now);
  if (t.inizio && today < t.inizio) return null;
  if (t.fine && today > t.fine) return null;
  return t.tema;
};

/** Testi e periodo proposti dal pannello per ogni tema */
export const SEASONAL_PRESETS: Record<
  SeasonalTheme,
  {
    nome: string;
    titolo: string;
    sottotitolo: string;
    categoria: { nome: string; descrizione: string };
    /** Periodo consigliato a partire da oggi (AAAA-MM-GG) */
    periodo: (today: string) => { inizio: string; fine: string };
    periodoLabel: string;
  }
> = {
  halloween: {
    nome: "Halloween",
    titolo: "Halloween da Bambù",
    sottotitolo: "Costumi, trucchi, decorazioni e dolcetti per una notte da brividi",
    categoria: { nome: "Halloween", descrizione: "Costumi, trucchi, decorazioni e idee per la notte di Halloween." },
    periodo: (today) => {
      const year = today.slice(0, 4);
      return { inizio: `${year}-10-15`, fine: `${year}-11-02` };
    },
    periodoLabel: "15 ottobre – 2 novembre",
  },
  natale: {
    nome: "Natale",
    titolo: "Natale da Bambù",
    sottotitolo: "Idee regalo, calendari dell'Avvento e decorazioni per le feste",
    categoria: { nome: "Natale", descrizione: "Idee regalo, calendari dell'Avvento e decorazioni per le feste." },
    // Il periodo scavalca l'anno: fino all'Epifania vale quello partito a dicembre
    periodo: (today) => {
      const year = Number(today.slice(0, 4));
      const start = today.slice(5) <= "01-06" ? year - 1 : year;
      return { inizio: `${start}-12-01`, fine: `${start + 1}-01-06` };
    },
    periodoLabel: "1 dicembre – 6 gennaio",
  },
};
