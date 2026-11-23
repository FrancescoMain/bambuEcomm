"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { BadgePercent, Ghost, Plus, Snowflake } from "lucide-react";
import type { Category, SeasonalTheme } from "@/lib/types";
import { api, errorMessage, revalidateStorefront } from "@/lib/api/client";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { SeasonalHero } from "@/components/shop/seasonal/look";
import { SEASONAL_PRESETS, activeSeasonalTheme, romeToday } from "@/lib/seasonal";
import { formatDate } from "@/lib/format";
import { categoryPath } from "@/lib/urls";
import { cn } from "@/lib/cn";
import { BulkDiscountModal, type BulkDiscountTarget } from "../../../catalog/BulkDiscountModal";
import { DateRangeFields } from "../../../catalog/DateRangeFields";
import { Segmented } from "../../../catalog/Segmented";
import { indentLabel, useCategories } from "../../../catalog/categories";
import { Callout } from "../../Callout";
import { Toggle } from "../../Toggle";
import { Block, Preview, SaveBar } from "../SettingsUi";
import { useSettingsForm } from "../useSettingsForm";

const THEME_ICONS: Record<SeasonalTheme, React.ComponentType<{ className?: string }>> = {
  halloween: Ghost,
  natale: Snowflake,
};

const DESCRIPTIONS: Record<SeasonalTheme, string> = {
  halloween:
    "Nel periodo scelto il sito si veste per Halloween: banner notturno in home, colori a tema, zucche e pipistrelli, e la categoria in evidenza nel menu. Finito il periodo torna tutto normale da solo.",
  natale:
    "Nel periodo scelto il sito si veste per Natale: banner con albero e regali in home, neve che scende, lucine sotto il menu, cappello di Babbo Natale sul logo e la categoria in evidenza nel menu. Finito il periodo torna tutto normale da solo.",
};

export function SeasonalSection() {
  const form = useSettingsForm({
    section: "tema",
    keys: ["temaStagionale"] as const,
    validate: ({ temaStagionale: t }) => {
      const errors: string[] = [];
      if (t.attivo && !t.titolo.trim()) errors.push(`Scrivi il titolo del banner di ${SEASONAL_PRESETS[t.tema].nome}.`);
      if (t.inizio && t.fine && t.fine < t.inizio) errors.push("La data di fine viene prima di quella di inizio.");
      return errors;
    },
  });
  const t = form.draft.temaStagionale;
  const set = (patch: Partial<typeof t>) => form.update("temaStagionale", (prev) => ({ ...prev, ...patch }));
  const preset = SEASONAL_PRESETS[t.tema];
  const Icon = THEME_ICONS[t.tema];

  const { categories, flat, loading, reload } = useCategories();
  const [creating, setCreating] = useState(false);
  const [discount, setDiscount] = useState<BulkDiscountTarget | null>(null);
  const findThemeCategory = (tema: SeasonalTheme) =>
    categories.find((c) => c.name.trim().toLowerCase() === SEASONAL_PRESETS[tema].categoria.nome.toLowerCase());
  const themeExisting = findThemeCategory(t.tema);
  const selected = categories.find((c) => c.id === t.categoriaId);

  // Cambiando tema si propongono testi, periodo e categoria del nuovo tema
  const chooseTheme = (tema: SeasonalTheme) => {
    if (tema === t.tema) return;
    const next = SEASONAL_PRESETS[tema];
    set({
      tema,
      titolo: next.titolo,
      sottotitolo: next.sottotitolo,
      ...next.periodo(romeToday()),
      categoriaId: findThemeCategory(tema)?.id ?? null,
    });
  };

  const createCategory = async () => {
    setCreating(true);
    try {
      const res = await api<{ category: Category }>("/categories", {
        method: "POST",
        body: { name: preset.categoria.nome, description: preset.categoria.descrizione },
      });
      await reload();
      set({ categoriaId: res.category.id });
      revalidateStorefront(["categories"]);
      toast.success(`Categoria ${preset.categoria.nome} creata`, { description: "Ricordati di salvare il tema." });
    } catch (e) {
      toast.error(errorMessage(e, "Non è stato possibile creare la categoria."));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <Block icon={<Icon className="h-5 w-5" />} title={`Tema ${preset.nome}`} description={DESCRIPTIONS[t.tema]}>
        <div>
          <Segmented
            label="Tema"
            value={t.tema}
            onChange={chooseTheme}
            options={[
              { value: "halloween", label: "Halloween", icon: <Ghost className="h-4 w-4" /> },
              { value: "natale", label: "Natale", icon: <Snowflake className="h-4 w-4" /> },
            ]}
          />
          <p className="mt-2 text-sm text-ink-muted">
            Cambiando tema ti proponiamo titolo, periodo e categoria: puoi modificarli prima di salvare.
          </p>
        </div>

        <Toggle checked={t.attivo} onChange={(attivo) => set({ attivo })} label={`Attiva il tema ${preset.nome}`} />
        <ThemeStatus tema={t.tema} attivo={t.attivo} inizio={t.inizio} fine={t.fine} dirty={form.dirty} />

        <div className={cn("space-y-5 transition-opacity", !t.attivo && "opacity-60")}>
          <div>
            <DateRangeFields
              start={t.inizio ?? ""}
              end={t.fine ?? ""}
              startLabel="Dal"
              endLabel="Al (compreso)"
              onChange={({ start, end }) => set({ inizio: start || null, fine: end || null })}
              hint="Lascia vuote le date per tenere il tema acceso finché non spegni l'interruttore."
            />
            <button
              type="button"
              onClick={() => set(preset.periodo(romeToday()))}
              className="mt-2 text-sm font-semibold text-brand-600 hover:text-brand-700"
            >
              Usa il periodo consigliato ({preset.periodoLabel})
            </button>
          </div>

          <div>
            <Select
              label="Categoria da mettere in evidenza"
              value={t.categoriaId ?? ""}
              disabled={loading}
              onChange={(e) => set({ categoriaId: e.target.value ? Number(e.target.value) : null })}
              hint="Compare per prima nel menu e i suoi prodotti vanno in home sotto il banner, prima quelli scontati."
            >
              <option value="">Nessuna</option>
              {flat.map((c) => (
                <option key={c.id} value={c.id}>
                  {indentLabel(c)}
                </option>
              ))}
            </Select>
            {!loading && !themeExisting && (
              <Button variant="outline" size="sm" className="mt-2" onClick={createCategory} disabled={creating}>
                <Plus className="h-4 w-4" />
                {creating ? "Creazione…" : `Crea la categoria ${preset.categoria.nome}`}
              </Button>
            )}
            {!loading && themeExisting && t.categoriaId !== themeExisting.id && (
              <button
                type="button"
                onClick={() => set({ categoriaId: themeExisting.id })}
                className="mt-2 text-sm font-semibold text-brand-600 hover:text-brand-700"
              >
                Usa la categoria “{themeExisting.name}”
              </button>
            )}
          </div>

          {selected && (
            <Callout tone="neutral" title={`Come aggiungere prodotti a “${selected.name}”`}>
              Apri un prodotto e spunta la categoria <strong>{selected.name}</strong> (un prodotto può stare in più
              categorie), oppure in{" "}
              <Link href="/dashboard/prodotti" className="font-semibold underline">
                Prodotti
              </Link>{" "}
              seleziona più articoli e usa <strong>Aggiungi a categoria</strong>. Ora ci sono{" "}
              <strong>{selected.productCount}</strong> prodotti.
            </Callout>
          )}

          {selected && (
            <div className="rounded-2xl border border-paper-line p-4">
              <p className="font-semibold text-ink">Sconti di {preset.nome}</p>
              <p className="mt-1 text-sm text-ink-soft">
                Sconta in un colpo tutta la categoria <strong>{selected.name}</strong>: con le date del tema lo sconto
                parte e finisce da solo. In home il banner mostra «Sconti fino al -X%» e il carosello mette per primi i
                prodotti scontati. Puoi anche scontare solo alcuni articoli da{" "}
                <Link href={`/dashboard/prodotti?categoria=${selected.id}`} className="font-semibold underline">
                  Prodotti
                </Link>
                .
              </p>
              <Button
                variant="sale"
                size="sm"
                className="mt-3"
                onClick={() =>
                  setDiscount({ kind: "category", categoryId: selected.id, range: { start: t.inizio ?? "", end: t.fine ?? "" } })
                }
              >
                <BadgePercent className="h-4 w-4" />
                Metti in sconto la categoria
              </Button>
            </div>
          )}

          <Input label="Titolo del banner" value={t.titolo} maxLength={80} onChange={(e) => set({ titolo: e.target.value })} />
          <Textarea
            label="Sottotitolo"
            rows={2}
            className="[&_textarea]:min-h-[64px]"
            value={t.sottotitolo}
            maxLength={200}
            onChange={(e) => set({ sottotitolo: e.target.value })}
          />
        </div>

        <Preview>
          <div className="pointer-events-none">
            <SeasonalHero
              tema={t.tema}
              titolo={t.titolo || preset.titolo}
              sottotitolo={t.sottotitolo}
              href={selected ? categoryPath(selected) : null}
            />
          </div>
        </Preview>
      </Block>
      <SaveBar form={form} label="Salva tema" />
      <BulkDiscountModal
        target={discount}
        categories={flat}
        onClose={() => setDiscount(null)}
        onDone={() => void reload()}
      />
    </div>
  );
}

/** Spiega in una riga se i clienti vedono il tema adesso (con le impostazioni della bozza) */
function ThemeStatus({
  tema,
  attivo,
  inizio,
  fine,
  dirty,
}: {
  tema: SeasonalTheme;
  attivo: boolean;
  inizio: string | null;
  fine: string | null;
  dirty: boolean;
}) {
  if (!attivo) return null;
  const today = romeToday();
  const visible = !!activeSeasonalTheme({ attivo, tema, inizio, fine, categoriaId: null, titolo: "", sottotitolo: "" });
  const day = (d: string) => formatDate(`${d}T12:00:00`);
  const suffix = dirty ? " (dopo il salvataggio)" : "";
  if (visible) {
    return (
      <Callout tone="success" title={`Il tema è visibile sul sito${suffix}`}>
        {fine ? `Resterà attivo fino al ${day(fine)} compreso.` : "Resterà attivo finché non spegni l'interruttore."}
      </Callout>
    );
  }
  if (inizio && today < inizio) {
    return (
      <Callout tone="info" title={`Il tema partirà da solo il ${day(inizio)}${suffix}`}>
        Fino ad allora il sito resta con la grafica normale.
      </Callout>
    );
  }
  return (
    <Callout tone="warning" title="Il periodo è già finito">
      Il tema non si vede: cambia le date (o svuotale) se vuoi riattivarlo.
    </Callout>
  );
}
